import { Hono } from "hono";
import type { AppEnv } from "../lib/http";
import { jsonError, noStore } from "../lib/http";
import { generateId, nowIso } from "../lib/crypto";
import type { MediaRow } from "../lib/db";
import { mapMedia } from "../lib/db";
import { requireAuth } from "../middleware/auth";
import { canManageMedia, canUploadMedia } from "../../shared/permissions";

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

const MAGIC: Array<{ type: string; check: (b: Uint8Array) => boolean }> = [
  { type: "image/jpeg", check: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  {
    type: "image/png",
    check: (b) =>
      b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a,
  },
  {
    type: "image/webp",
    check: (b) =>
      b[0] === 0x52 &&
      b[1] === 0x49 &&
      b[2] === 0x46 &&
      b[3] === 0x46 &&
      b[8] === 0x57 &&
      b[9] === 0x45 &&
      b[10] === 0x42 &&
      b[11] === 0x50,
  },
  {
    type: "image/gif",
    check: (b) => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38,
  },
];

function detectType(bytes: Uint8Array): string | null {
  for (const m of MAGIC) {
    if (m.check(bytes)) return m.type;
  }
  return null;
}

function extForType(type: string): string {
  switch (type) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    default:
      return "bin";
  }
}

interface UploadFile {
  name?: string;
  size: number;
  type: string;
  arrayBuffer: () => Promise<ArrayBuffer>;
}

function isUploadFile(value: unknown): value is UploadFile {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return typeof v.arrayBuffer === "function" && typeof v.size === "number";
}

export const mediaRoutes = new Hono<AppEnv>();

mediaRoutes.use("*", requireAuth);

mediaRoutes.get("/", async (c) => {
  noStore(c);
  const user = c.get("user");
  if (!canManageMedia(user)) {
    return jsonError(c, 403, "FORBIDDEN", "Not allowed to list media");
  }

  const limit = Math.min(Math.max(Number(c.req.query("limit") || 50), 1), 100);
  const { results } = await c.env.DB.prepare(
    `SELECT id, key, url, filename, content_type, size_bytes, width, height, alt, uploaded_by, created_at
     FROM media ORDER BY created_at DESC LIMIT ?`,
  )
    .bind(limit)
    .all<MediaRow>();

  return c.json({ data: (results || []).map(mapMedia) });
});

mediaRoutes.post("/upload", async (c) => {
  noStore(c);
  const user = c.get("user");
  if (!canUploadMedia(user)) {
    return jsonError(c, 403, "FORBIDDEN", "Not allowed to upload media");
  }

  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    return jsonError(c, 400, "INVALID_FORM", "Expected multipart form data");
  }

  const file = form.get("file");
  if (!isUploadFile(file)) {
    return jsonError(c, 400, "VALIDATION_ERROR", "Missing file field");
  }

  if (file.size <= 0 || file.size > MAX_BYTES) {
    return jsonError(c, 413, "FILE_TOO_LARGE", `File must be between 1 byte and ${MAX_BYTES} bytes`);
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  const detected = detectType(buffer);
  if (!detected || !ALLOWED_TYPES.has(detected)) {
    return jsonError(
      c,
      400,
      "INVALID_FILE_TYPE",
      "Only JPEG, PNG, WebP, and GIF images are allowed",
    );
  }

  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const id = generateId();
  const ext = extForType(detected);
  const key = `blog/${yyyy}/${mm}/${id}.${ext}`;
  const originalName = file.name?.slice(0, 200) || "upload";

  await c.env.MEDIA.put(key, buffer, {
    httpMetadata: {
      contentType: detected,
      cacheControl: "public, max-age=31536000, immutable",
    },
    customMetadata: {
      uploadedBy: user.id,
      originalName,
    },
  });

  const url = `/media/${key}`;
  const alt = typeof form.get("alt") === "string" ? String(form.get("alt")).slice(0, 300) : null;
  const createdAt = nowIso();

  await c.env.DB.prepare(
    `INSERT INTO media (id, key, url, filename, content_type, size_bytes, width, height, alt, uploaded_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?)`,
  )
    .bind(id, key, url, originalName || `${id}.${ext}`, detected, file.size, alt, user.id, createdAt)
    .run();

  const row = await c.env.DB.prepare(
    `SELECT id, key, url, filename, content_type, size_bytes, width, height, alt, uploaded_by, created_at
     FROM media WHERE id = ?`,
  )
    .bind(id)
    .first<MediaRow>();

  return c.json({ data: mapMedia(row!) }, 201);
});

mediaRoutes.delete("/:id", async (c) => {
  noStore(c);
  const user = c.get("user");
  if (user.role !== "admin") {
    return jsonError(c, 403, "FORBIDDEN", "Only admins can delete media");
  }

  const id = c.req.param("id");
  const row = await c.env.DB.prepare(
    `SELECT id, key, url, filename, content_type, size_bytes, width, height, alt, uploaded_by, created_at
     FROM media WHERE id = ?`,
  )
    .bind(id)
    .first<MediaRow>();

  if (!row) return jsonError(c, 404, "NOT_FOUND", "Media not found");

  await c.env.MEDIA.delete(row.key);
  await c.env.DB.prepare("DELETE FROM media WHERE id = ?").bind(id).run();

  return c.json({ data: { ok: true } });
});
