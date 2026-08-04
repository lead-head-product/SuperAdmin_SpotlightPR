import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../lib/http";
import { jsonError, noStore } from "../lib/http";
import { generateId, hashPassword, nowIso } from "../lib/crypto";
import type { UserRow } from "../lib/db";
import { mapUser } from "../lib/db";
import { requireAdmin, requireAuth } from "../middleware/auth";

const createUserSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().email().max(320),
  password: z.string().min(10).max(200),
  role: z.enum(["admin", "author"]),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  email: z.string().email().max(320).optional(),
  password: z.string().min(10).max(200).optional(),
  role: z.enum(["admin", "author"]).optional(),
  active: z.boolean().optional(),
});

export const userRoutes = new Hono<AppEnv>();

userRoutes.use("*", requireAuth, requireAdmin);

userRoutes.get("/", async (c) => {
  noStore(c);
  const { results } = await c.env.DB.prepare(
    `SELECT id, email, name, password_hash, role, active, created_at, updated_at
     FROM users ORDER BY created_at ASC`,
  ).all<UserRow>();

  return c.json({
    data: (results || []).map((row) => mapUser(row)),
  });
});

userRoutes.post("/", async (c) => {
  noStore(c);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 400, "INVALID_JSON", "Request body must be JSON");
  }

  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, 400, "VALIDATION_ERROR", "Invalid user payload", flattenZod(parsed.error));
  }

  const id = generateId();
  const now = nowIso();
  const email = parsed.data.email.trim().toLowerCase();
  const passwordHash = await hashPassword(parsed.data.password);

  try {
    await c.env.DB.prepare(
      `INSERT INTO users (id, email, name, password_hash, role, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    )
      .bind(id, email, parsed.data.name, passwordHash, parsed.data.role, now, now)
      .run();
  } catch {
    return jsonError(c, 409, "EMAIL_EXISTS", "A user with this email already exists");
  }

  const user = await c.env.DB.prepare(
    `SELECT id, email, name, password_hash, role, active, created_at, updated_at FROM users WHERE id = ?`,
  )
    .bind(id)
    .first<UserRow>();

  return c.json({ data: mapUser(user!) }, 201);
});

userRoutes.patch("/:id", async (c) => {
  noStore(c);
  const id = c.req.param("id");
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 400, "INVALID_JSON", "Request body must be JSON");
  }

  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, 400, "VALIDATION_ERROR", "Invalid user payload", flattenZod(parsed.error));
  }

  const existing = await c.env.DB.prepare(
    `SELECT id, email, name, password_hash, role, active, created_at, updated_at FROM users WHERE id = ?`,
  )
    .bind(id)
    .first<UserRow>();

  if (!existing) return jsonError(c, 404, "NOT_FOUND", "User not found");

  const currentUser = c.get("user");
  // Prevent admin from disabling themselves
  if (id === currentUser.id && parsed.data.active === false) {
    return jsonError(c, 400, "INVALID_OPERATION", "You cannot disable your own account");
  }

  // Prevent demoting the last active admin
  if (
    existing.role === "admin" &&
    existing.active === 1 &&
    (parsed.data.role === "author" || parsed.data.active === false)
  ) {
    const adminCount = await c.env.DB.prepare(
      `SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND active = 1`,
    ).first<{ c: number }>();
    if ((adminCount?.c ?? 0) <= 1) {
      return jsonError(c, 400, "LAST_ADMIN", "Cannot disable or demote the last active admin");
    }
  }

  const name = parsed.data.name ?? existing.name;
  const email = parsed.data.email ? parsed.data.email.trim().toLowerCase() : existing.email;
  const role = parsed.data.role ?? existing.role;
  const active =
    parsed.data.active === undefined ? existing.active : parsed.data.active ? 1 : 0;
  const passwordHash = parsed.data.password
    ? await hashPassword(parsed.data.password)
    : existing.password_hash;
  const now = nowIso();

  try {
    await c.env.DB.prepare(
      `UPDATE users SET name = ?, email = ?, role = ?, active = ?, password_hash = ?, updated_at = ?
       WHERE id = ?`,
    )
      .bind(name, email, role, active, passwordHash, now, id)
      .run();
  } catch {
    return jsonError(c, 409, "EMAIL_EXISTS", "A user with this email already exists");
  }

  // Invalidate sessions if disabled
  if (active === 0) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
  }

  const user = await c.env.DB.prepare(
    `SELECT id, email, name, password_hash, role, active, created_at, updated_at FROM users WHERE id = ?`,
  )
    .bind(id)
    .first<UserRow>();

  return c.json({ data: mapUser(user!) });
});

function flattenZod(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}
