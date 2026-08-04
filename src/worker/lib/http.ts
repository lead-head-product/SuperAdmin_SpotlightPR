import type { Context } from "hono";
import type { ApiErrorBody } from "../../shared/types";

export type AppEnv = {
  Bindings: Env;
  Variables: {
    user: {
      id: string;
      email: string;
      name: string;
      role: "admin" | "author";
      active: boolean;
    };
    sessionId: string;
  };
};

export function jsonError(
  c: Context<AppEnv>,
  status: number,
  code: string,
  message: string,
  fields?: Record<string, string>,
) {
  const body: ApiErrorBody = {
    error: { code, message, ...(fields ? { fields } : {}) },
  };
  return c.json(body, status as 400);
}

export function noStore(c: Context<AppEnv>) {
  c.header("Cache-Control", "no-store");
}

export function publicCache(c: Context<AppEnv>) {
  c.header("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
}

export function parseCookies(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export const SESSION_COOKIE = "sp_session";
export const SESSION_DAYS = 14;

export function sessionCookieHeader(token: string, maxAgeSeconds: number, secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookieHeader(secure: boolean): string {
  const parts = [`${SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function isSecureRequest(c: Context<AppEnv>): boolean {
  const url = new URL(c.req.url);
  if (url.protocol === "https:") return true;
  const proto = c.req.header("x-forwarded-proto");
  return proto === "https";
}

export function getOrigins(env: Env): { admin: string; publicSite: string } {
  return {
    admin: (env.ADMIN_ORIGIN || "http://localhost:5173").replace(/\/$/, ""),
    publicSite: (env.PUBLIC_SITE_ORIGIN || "https://spotlightpr.io").replace(/\/$/, ""),
  };
}
