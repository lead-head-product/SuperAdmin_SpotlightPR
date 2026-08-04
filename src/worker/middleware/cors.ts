import type { Context, Next } from "hono";
import type { AppEnv } from "../lib/http";
import { getOrigins } from "../lib/http";

/**
 * CORS rules:
 * - Public read endpoints: allow public site origin (and local dev) without credentials
 * - Admin endpoints: same-origin preferred; allow admin origin with credentials for local vite proxy
 * - Never use unrestricted "*" for authenticated endpoints
 */
export async function corsMiddleware(c: Context<AppEnv>, next: Next) {
  const path = new URL(c.req.url).pathname;
  const origin = c.req.header("Origin");
  const { admin, publicSite } = getOrigins(c.env);

  const isPublicApi =
    path.startsWith("/api/public/") ||
    path.startsWith("/api/v1/") ||
    path === "/blog-sitemap.xml" ||
    path === "/rss.xml";

  const isMedia = path.startsWith("/media/");

  const allowedPublic = new Set([
    publicSite,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
  ]);

  const allowedAdmin = new Set([
    admin,
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8787",
    "http://127.0.0.1:8787",
  ]);

  if (c.req.method === "OPTIONS") {
    if (isPublicApi || isMedia) {
      if (origin && allowedPublic.has(origin)) {
        c.header("Access-Control-Allow-Origin", origin);
        c.header("Vary", "Origin");
        c.header("Access-Control-Allow-Methods", "GET, OPTIONS");
        c.header("Access-Control-Allow-Headers", "Accept, Content-Type");
        c.header("Access-Control-Max-Age", "86400");
      }
      return c.body(null, 204);
    }

    if (origin && allowedAdmin.has(origin)) {
      c.header("Access-Control-Allow-Origin", origin);
      c.header("Vary", "Origin");
      c.header("Access-Control-Allow-Credentials", "true");
      c.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      c.header("Access-Control-Allow-Headers", "Accept, Content-Type");
      c.header("Access-Control-Max-Age", "86400");
      return c.body(null, 204);
    }

    return c.body(null, 204);
  }

  await next();

  if (isPublicApi || isMedia) {
    if (origin && allowedPublic.has(origin)) {
      c.header("Access-Control-Allow-Origin", origin);
      c.header("Vary", "Origin");
    }
  } else if (path.startsWith("/api/")) {
    if (origin && allowedAdmin.has(origin)) {
      c.header("Access-Control-Allow-Origin", origin);
      c.header("Access-Control-Allow-Credentials", "true");
      c.header("Vary", "Origin");
    }
  }
}
