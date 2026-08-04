import { Hono } from "hono";
import type { AppEnv } from "../lib/http";
import { getOrigins, jsonError, publicCache } from "../lib/http";
import { ARTICLE_SELECT, type ArticleRow } from "../lib/db";
import { isValidSlug } from "../../shared/slug";

export const publicRoutes = new Hono<AppEnv>();

function imageObj(url: string | null, alt: string | null) {
  if (!url) return null;
  return { url: absoluteMediaUrl(url), alt: alt || "" };
}

function absoluteMediaUrl(url: string): string {
  // Leave absolute URLs as-is; relative /media/ paths stay relative so consumers
  // can resolve against the CMS origin (VITE_BLOG_API_URL).
  return url;
}

function mapPublicSummary(row: ArticleRow) {
  const featured = imageObj(row.cover_image_url, row.cover_image_alt);
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    author: row.author_name || "Spotlight PR",
    category: row.category || "Blog",
    featuredImage: featured,
    coverImage: featured,
    publishedAt: row.published_at!,
    updatedAt: row.updated_at || null,
  };
}

function mapPublicDetail(row: ArticleRow, publicSiteOrigin: string) {
  const summary = mapPublicSummary(row);
  const featured = summary.featuredImage;
  return {
    ...summary,
    contentHtml: row.content_html,
    seoTitle: row.seo_title,
    seoDescription: row.seo_description,
    canonicalUrl: `${publicSiteOrigin}/blog/${row.slug}`,
    socialImage: featured,
  };
}

async function listPublished(
  db: D1Database,
  page: number,
  limit: number,
  category?: string,
) {
  const where = ["a.status = 'published'", "a.published_at IS NOT NULL"];
  const binds: unknown[] = [];

  if (category) {
    where.push("a.category = ?");
    binds.push(category);
  }

  const whereSql = where.join(" AND ");
  const offset = (page - 1) * limit;

  const countRow = await db
    .prepare(`SELECT COUNT(*) AS c FROM articles a WHERE ${whereSql}`)
    .bind(...binds)
    .first<{ c: number }>();

  const { results } = await db
    .prepare(
      `SELECT ${ARTICLE_SELECT}
       FROM articles a
       JOIN users u ON u.id = a.created_by
       WHERE ${whereSql}
       ORDER BY a.published_at DESC, a.id DESC
       LIMIT ? OFFSET ?`,
    )
    .bind(...binds, limit, offset)
    .all<ArticleRow>();

  const { results: catRows } = await db
    .prepare(
      `SELECT DISTINCT category FROM articles WHERE status = 'published' AND published_at IS NOT NULL ORDER BY category ASC`,
    )
    .all<{ category: string }>();

  const total = countRow?.c ?? 0;
  return {
    rows: results || [],
    categories: (catRows || []).map((r) => r.category),
    total,
    totalPages: Math.ceil(total / limit) || 0,
  };
}

// ── Simplified public API (as specified) ────────────────────────────────────

publicRoutes.get("/articles", async (c) => {
  publicCache(c);
  const page = Math.max(Number(c.req.query("page") || 1), 1);
  const limit = Math.min(Math.max(Number(c.req.query("limit") || 20), 1), 100);
  const category = c.req.query("category")?.trim();

  const { rows, total, totalPages } = await listPublished(c.env.DB, page, limit, category);

  return c.json({
    data: rows.map(mapPublicSummary),
    meta: { page, limit, total, totalPages },
  });
});

publicRoutes.get("/articles/:slug", async (c) => {
  publicCache(c);
  const slug = c.req.param("slug");
  if (!isValidSlug(slug)) {
    return jsonError(c, 404, "NOT_FOUND", "Article not found");
  }

  const row = await c.env.DB.prepare(
    `SELECT ${ARTICLE_SELECT}
     FROM articles a
     JOIN users u ON u.id = a.created_by
     WHERE a.slug = ? AND a.status = 'published' AND a.published_at IS NOT NULL`,
  )
    .bind(slug)
    .first<ArticleRow>();

  if (!row) return jsonError(c, 404, "NOT_FOUND", "Article not found");

  const { publicSite } = getOrigins(c.env);
  return c.json({ data: mapPublicDetail(row, publicSite) });
});

// ── Compatibility API for existing spotlightpr.io frontend ──────────────────

export const v1Routes = new Hono<AppEnv>();

v1Routes.get("/posts", async (c) => {
  publicCache(c);
  const page = Math.max(Number(c.req.query("page") || 1), 1);
  const limit = Math.min(Math.max(Number(c.req.query("limit") || 9), 1), 100);
  const category = c.req.query("category")?.trim();

  const { rows, categories, total, totalPages } = await listPublished(
    c.env.DB,
    page,
    limit,
    category,
  );

  return c.json({
    data: rows.map(mapPublicSummary),
    categories,
    meta: { page, limit, total, totalPages },
  });
});

v1Routes.get("/posts/:slug", async (c) => {
  publicCache(c);
  const slug = c.req.param("slug");
  if (!isValidSlug(slug)) {
    return jsonError(c, 404, "NOT_FOUND", "Article not found");
  }

  const row = await c.env.DB.prepare(
    `SELECT ${ARTICLE_SELECT}
     FROM articles a
     JOIN users u ON u.id = a.created_by
     WHERE a.slug = ? AND a.status = 'published' AND a.published_at IS NOT NULL`,
  )
    .bind(slug)
    .first<ArticleRow>();

  if (!row) return jsonError(c, 404, "NOT_FOUND", "Article not found");

  const { publicSite } = getOrigins(c.env);
  return c.json({ data: mapPublicDetail(row, publicSite) });
});
