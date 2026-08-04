import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../lib/http";
import { jsonError, noStore } from "../lib/http";
import { generateId, nowIso } from "../lib/crypto";
import { ARTICLE_SELECT, mapArticleDetail, mapArticleList, type ArticleRow } from "../lib/db";
import { requireAuth } from "../middleware/auth";
import { isValidSlug, slugify } from "../../shared/slug";
import { sanitizeHtml, tiptapJsonToHtml } from "../../shared/html";
import {
  allowedStatusTransition,
  canCreateArticle,
  canDeleteArticle,
  canEditArticle,
  canPreviewArticle,
  canPublishArticle,
  canReturnToDraft,
  canSubmitForPublishing,
  canUnpublishArticle,
  canViewAllArticles,
} from "../../shared/permissions";

const emptyDoc = { type: "doc", content: [{ type: "paragraph" }] };

const articleBodySchema = z.object({
  title: z.string().trim().min(1).max(200),
  slug: z.string().trim().min(1).max(120).optional(),
  excerpt: z.string().trim().max(500).optional().default(""),
  coverImageUrl: z.string().max(2000).nullable().optional(),
  coverImageAlt: z.string().trim().max(300).nullable().optional(),
  contentJson: z.unknown().optional(),
  contentHtml: z.string().max(500_000).optional(),
  seoTitle: z.string().trim().max(60).nullable().optional(),
  seoDescription: z.string().trim().max(160).nullable().optional(),
  category: z.string().trim().min(1).max(80).optional(),
  // Intentionally NOT accepting status / created_by / role — mass assignment protection
});

const statusSchema = z.object({
  status: z.enum(["draft", "ready", "published"]),
});

export const articleRoutes = new Hono<AppEnv>();

articleRoutes.use("*", requireAuth);

articleRoutes.get("/", async (c) => {
  noStore(c);
  const user = c.get("user");
  const q = (c.req.query("q") || "").trim();
  const status = c.req.query("status");
  const authorId = c.req.query("authorId");
  const page = Math.max(Number(c.req.query("page") || 1), 1);
  const limit = Math.min(Math.max(Number(c.req.query("limit") || 20), 1), 100);
  const offset = (page - 1) * limit;

  const where: string[] = [];
  const binds: unknown[] = [];

  if (!canViewAllArticles(user)) {
    where.push("a.created_by = ?");
    binds.push(user.id);
  } else if (authorId) {
    where.push("a.created_by = ?");
    binds.push(authorId);
  }

  if (status && ["draft", "ready", "published"].includes(status)) {
    where.push("a.status = ?");
    binds.push(status);
  }

  if (q) {
    where.push("(a.title LIKE ? OR a.slug LIKE ? OR a.excerpt LIKE ?)");
    const like = `%${q.replace(/%/g, "").replace(/_/g, "")}%`;
    binds.push(like, like, like);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const countRow = await c.env.DB.prepare(
    `SELECT COUNT(*) AS c FROM articles a ${whereSql}`,
  )
    .bind(...binds)
    .first<{ c: number }>();

  const { results } = await c.env.DB.prepare(
    `SELECT ${ARTICLE_SELECT}
     FROM articles a
     JOIN users u ON u.id = a.created_by
     ${whereSql}
     ORDER BY a.updated_at DESC
     LIMIT ? OFFSET ?`,
  )
    .bind(...binds, limit, offset)
    .all<ArticleRow>();

  const total = countRow?.c ?? 0;
  return c.json({
    data: (results || []).map(mapArticleList),
    meta: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 0,
    },
  });
});

articleRoutes.get("/:id", async (c) => {
  noStore(c);
  const user = c.get("user");
  const id = c.req.param("id");

  const row = await c.env.DB.prepare(
    `SELECT ${ARTICLE_SELECT}
     FROM articles a
     JOIN users u ON u.id = a.created_by
     WHERE a.id = ?`,
  )
    .bind(id)
    .first<ArticleRow>();

  if (!row) return jsonError(c, 404, "NOT_FOUND", "Article not found");

  if (!canPreviewArticle(user, { status: row.status, createdBy: row.created_by })) {
    return jsonError(c, 403, "FORBIDDEN", "Not allowed to view this article");
  }

  return c.json({ data: mapArticleDetail(row) });
});

articleRoutes.post("/", async (c) => {
  noStore(c);
  const user = c.get("user");
  if (!canCreateArticle(user)) {
    return jsonError(c, 403, "FORBIDDEN", "Not allowed to create articles");
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 400, "INVALID_JSON", "Request body must be JSON");
  }

  const parsed = articleBodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, 400, "VALIDATION_ERROR", "Invalid article payload", flattenZod(parsed.error));
  }

  const title = parsed.data.title;
  let slug = parsed.data.slug ? parsed.data.slug.trim().toLowerCase() : slugify(title);
  if (!isValidSlug(slug)) {
    return jsonError(c, 400, "INVALID_SLUG", "Slug must be lowercase kebab-case");
  }

  slug = await ensureUniqueSlug(c.env.DB, slug);

  const contentJson = parsed.data.contentJson ?? emptyDoc;
  const contentHtml = sanitizeHtml(
    parsed.data.contentHtml ?? tiptapJsonToHtml(contentJson),
  );

  const id = generateId();
  const now = nowIso();
  const coverUrl = normalizeNullableUrl(parsed.data.coverImageUrl);
  const coverAlt = parsed.data.coverImageAlt ?? null;
  const category = (parsed.data.category || "Blog").trim() || "Blog";
  const seoTitle = emptyToNull(parsed.data.seoTitle);
  const seoDescription = emptyToNull(parsed.data.seoDescription);
  const excerpt = parsed.data.excerpt || "";

  await c.env.DB.prepare(
    `INSERT INTO articles (
      id, title, slug, excerpt, cover_image_url, cover_image_alt,
      content_json, content_html, seo_title, seo_description, category,
      status, created_by, created_at, updated_at, published_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, NULL)`,
  )
    .bind(
      id,
      title,
      slug,
      excerpt,
      coverUrl,
      coverAlt,
      JSON.stringify(contentJson),
      contentHtml,
      seoTitle,
      seoDescription,
      category,
      user.id,
      now,
      now,
    )
    .run();

  const row = await fetchArticle(c.env.DB, id);
  return c.json({ data: mapArticleDetail(row!) }, 201);
});

articleRoutes.put("/:id", async (c) => {
  noStore(c);
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await fetchArticle(c.env.DB, id);
  if (!existing) return jsonError(c, 404, "NOT_FOUND", "Article not found");

  if (!canEditArticle(user, { status: existing.status, createdBy: existing.created_by })) {
    return jsonError(c, 403, "FORBIDDEN", "Not allowed to edit this article");
  }

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 400, "INVALID_JSON", "Request body must be JSON");
  }

  const parsed = articleBodySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, 400, "VALIDATION_ERROR", "Invalid article payload", flattenZod(parsed.error));
  }

  // Authors may edit slug only while draft (edit gate already enforced above)
  const slug = parsed.data.slug ? parsed.data.slug.trim().toLowerCase() : existing.slug;
  if (!isValidSlug(slug)) {
    return jsonError(c, 400, "INVALID_SLUG", "Slug must be lowercase kebab-case");
  }
  if (slug !== existing.slug) {
    // Admin can change slug even on published; author only on draft (already gated)
    if (existing.status === "published" && user.role !== "admin") {
      return jsonError(c, 403, "FORBIDDEN", "Cannot change slug of a published article");
    }
    const clash = await c.env.DB.prepare("SELECT id FROM articles WHERE slug = ? AND id != ?")
      .bind(slug, id)
      .first();
    if (clash) return jsonError(c, 409, "SLUG_EXISTS", "Slug is already in use");
  }

  const contentJson = parsed.data.contentJson ?? JSON.parse(existing.content_json || "{}");
  const contentHtml = sanitizeHtml(
    parsed.data.contentHtml ?? tiptapJsonToHtml(contentJson),
  );
  const now = nowIso();

  await c.env.DB.prepare(
    `UPDATE articles SET
      title = ?, slug = ?, excerpt = ?, cover_image_url = ?, cover_image_alt = ?,
      content_json = ?, content_html = ?, seo_title = ?, seo_description = ?,
      category = ?, updated_at = ?
     WHERE id = ?`,
  )
    .bind(
      parsed.data.title,
      slug,
      parsed.data.excerpt || "",
      normalizeNullableUrl(parsed.data.coverImageUrl) ?? existing.cover_image_url,
      parsed.data.coverImageAlt !== undefined ? parsed.data.coverImageAlt : existing.cover_image_alt,
      JSON.stringify(contentJson),
      contentHtml,
      emptyToNull(parsed.data.seoTitle) ?? null,
      emptyToNull(parsed.data.seoDescription) ?? null,
      (parsed.data.category || existing.category || "Blog").trim(),
      now,
      id,
    )
    .run();

  const row = await fetchArticle(c.env.DB, id);
  return c.json({ data: mapArticleDetail(row!) });
});

articleRoutes.post("/:id/status", async (c) => {
  noStore(c);
  const user = c.get("user");
  const id = c.req.param("id");

  const existing = await fetchArticle(c.env.DB, id);
  if (!existing) return jsonError(c, 404, "NOT_FOUND", "Article not found");

  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 400, "INVALID_JSON", "Request body must be JSON");
  }

  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, 400, "VALIDATION_ERROR", "Invalid status");
  }

  const next = parsed.data.status;
  const ctx = { status: existing.status, createdBy: existing.created_by };

  if (!allowedStatusTransition(user, ctx, next)) {
    // More specific messages
    if (next === "ready" && !canSubmitForPublishing(user, ctx)) {
      return jsonError(c, 403, "FORBIDDEN", "Not allowed to submit this article for publishing");
    }
    if (next === "published" && !canPublishArticle(user)) {
      return jsonError(c, 403, "FORBIDDEN", "Only admins can publish articles");
    }
    if (next === "draft" && existing.status === "published" && !canUnpublishArticle(user)) {
      return jsonError(c, 403, "FORBIDDEN", "Only admins can unpublish articles");
    }
    if (next === "draft" && existing.status === "ready" && !canReturnToDraft(user, ctx)) {
      return jsonError(c, 403, "FORBIDDEN", "Only admins can return articles to draft");
    }
    return jsonError(c, 403, "FORBIDDEN", "Status transition not allowed");
  }

  const now = nowIso();
  let publishedAt: string | null = existing.published_at;

  if (next === "published") {
    publishedAt = existing.published_at || now;
  } else if (existing.status === "published") {
    // Unpublish / return from published
    publishedAt = null;
  }

  await c.env.DB.prepare(
    `UPDATE articles SET status = ?, published_at = ?, updated_at = ? WHERE id = ?`,
  )
    .bind(next, publishedAt, now, id)
    .run();

  const row = await fetchArticle(c.env.DB, id);
  return c.json({ data: mapArticleDetail(row!) });
});

articleRoutes.delete("/:id", async (c) => {
  noStore(c);
  const user = c.get("user");
  if (!canDeleteArticle(user)) {
    return jsonError(c, 403, "FORBIDDEN", "Only admins can delete articles");
  }

  const id = c.req.param("id");
  const existing = await fetchArticle(c.env.DB, id);
  if (!existing) return jsonError(c, 404, "NOT_FOUND", "Article not found");

  await c.env.DB.prepare("DELETE FROM articles WHERE id = ?").bind(id).run();
  return c.json({ data: { ok: true } });
});

async function fetchArticle(db: D1Database, id: string): Promise<ArticleRow | null> {
  return (
    (await db
      .prepare(
        `SELECT ${ARTICLE_SELECT}
         FROM articles a
         JOIN users u ON u.id = a.created_by
         WHERE a.id = ?`,
      )
      .bind(id)
      .first<ArticleRow>()) || null
  );
}

async function ensureUniqueSlug(db: D1Database, base: string, excludeId?: string): Promise<string> {
  let candidate = base || "article";
  let i = 0;
  while (i < 50) {
    const row = excludeId
      ? await db.prepare("SELECT id FROM articles WHERE slug = ? AND id != ?").bind(candidate, excludeId).first()
      : await db.prepare("SELECT id FROM articles WHERE slug = ?").bind(candidate).first();
    if (!row) return candidate;
    i += 1;
    candidate = `${base}-${i + 1}`;
  }
  return `${base}-${generateId().slice(0, 8)}`;
}

function emptyToNull(v: string | null | undefined): string | null {
  if (v === undefined || v === null) return null;
  const t = v.trim();
  return t ? t : null;
}

function normalizeNullableUrl(v: string | null | undefined): string | null {
  if (v === undefined) return null;
  if (v === null || v === "") return null;
  const t = v.trim();
  if (!t) return null;
  // Allow relative /media/ paths and https
  if (t.startsWith("/media/") || t.startsWith("https://") || t.startsWith("http://")) return t.slice(0, 2000);
  return null;
}

function flattenZod(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}
