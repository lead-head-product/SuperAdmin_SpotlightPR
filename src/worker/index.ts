import { Hono } from "hono";
import type { AppEnv } from "./lib/http";
import { corsMiddleware } from "./middleware/cors";
import { loadSession } from "./middleware/auth";
import { authRoutes } from "./routes/auth";
import { articleRoutes } from "./routes/articles";
import { mediaRoutes } from "./routes/media";
import { userRoutes } from "./routes/users";
import { publicRoutes, v1Routes } from "./routes/public";
import { ARTICLE_SELECT, type ArticleRow } from "./lib/db";
import { getOrigins } from "./lib/http";

const app = new Hono<AppEnv>();

app.use("*", corsMiddleware);
app.use("/api/*", loadSession);

// Security headers
app.use("*", async (c, next) => {
  await next();
  c.header("X-Content-Type-Options", "nosniff");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("X-Frame-Options", "DENY");
  if (!c.res.headers.has("Cache-Control") && c.req.path.startsWith("/api/")) {
    c.header("Cache-Control", "no-store");
  }
});

app.get("/api/health", (c) => c.json({ ok: true, service: "spotlight-pr-cms" }));

app.route("/api/auth", authRoutes);
app.route("/api/admin/articles", articleRoutes);
app.route("/api/admin/media", mediaRoutes);
app.route("/api/admin/users", userRoutes);
app.route("/api/public", publicRoutes);
app.route("/api/v1", v1Routes);

// Serve media from R2
app.get("/media/*", async (c) => {
  const key = c.req.path.replace(/^\/media\//, "");
  if (!key || key.includes("..")) {
    return c.json({ error: { code: "NOT_FOUND", message: "Not found" } }, 404);
  }

  const object = await c.env.MEDIA.get(key);
  if (!object) {
    return c.json({ error: { code: "NOT_FOUND", message: "Not found" } }, 404);
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("Cache-Control", object.httpMetadata?.cacheControl || "public, max-age=31536000, immutable");
  headers.set("X-Content-Type-Options", "nosniff");

  return new Response(object.body, { headers });
});

// Dynamic sitemap of published posts
app.get("/blog-sitemap.xml", async (c) => {
  const { publicSite } = getOrigins(c.env);
  const { results } = await c.env.DB.prepare(
    `SELECT slug, published_at, updated_at FROM articles
     WHERE status = 'published' AND published_at IS NOT NULL
     ORDER BY published_at DESC`,
  ).all<{ slug: string; published_at: string; updated_at: string }>();

  const urls = (results || [])
    .map((row) => {
      const lastmod = (row.updated_at || row.published_at).slice(0, 10);
      return `  <url>
    <loc>${escapeXml(`${publicSite}/blog/${row.slug}`)}</loc>
    <lastmod>${lastmod}</lastmod>
  </url>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    },
  });
});

// RSS feed
app.get("/rss.xml", async (c) => {
  const { publicSite } = getOrigins(c.env);
  const { results } = await c.env.DB.prepare(
    `SELECT ${ARTICLE_SELECT}
     FROM articles a
     JOIN users u ON u.id = a.created_by
     WHERE a.status = 'published' AND a.published_at IS NOT NULL
     ORDER BY a.published_at DESC
     LIMIT 50`,
  ).all<ArticleRow>();

  const items = (results || [])
    .map((row) => {
      const link = `${publicSite}/blog/${row.slug}`;
      return `  <item>
    <title>${escapeXml(row.title)}</title>
    <link>${escapeXml(link)}</link>
    <guid isPermaLink="true">${escapeXml(link)}</guid>
    <pubDate>${new Date(row.published_at!).toUTCString()}</pubDate>
    <description>${escapeXml(row.excerpt || "")}</description>
  </item>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Spotlight PR Blog</title>
    <link>${escapeXml(publicSite + "/blog")}</link>
    <description>Published articles from Spotlight PR</description>
${items}
  </channel>
</rss>`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    },
  });
});

app.notFound(async (c) => {
  // API 404s as JSON
  if (c.req.path.startsWith("/api/") || c.req.path.startsWith("/media/")) {
    return c.json({ error: { code: "NOT_FOUND", message: "Not found" } }, 404);
  }

  // SPA fallback via Workers Static Assets
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }

  return c.text("Not found", 404);
});

app.onError((err, c) => {
  console.error("Worker error:", err);
  return c.json(
    { error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" } },
    500,
  );
});

export default app;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
