import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../lib/http";
import { SESSION_COOKIE, jsonError, parseCookies } from "../lib/http";
import { sha256Hex } from "../lib/crypto";
import type { UserRow } from "../lib/db";
import { mapUser } from "../lib/db";

export const loadSession = createMiddleware<AppEnv>(async (c, next) => {
  const cookies = parseCookies(c.req.header("Cookie"));
  const token = cookies[SESSION_COOKIE];
  if (!token) {
    await next();
    return;
  }

  const tokenHash = await sha256Hex(token);
  const row = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.name, u.password_hash, u.role, u.active, u.created_at, u.updated_at,
            s.id AS session_id, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
  )
    .bind(tokenHash)
    .first<UserRow & { session_id: string; expires_at: string }>();

  if (!row) {
    await next();
    return;
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(row.session_id).run();
    await next();
    return;
  }

  if (row.active !== 1) {
    await next();
    return;
  }

  const user = mapUser(row);
  c.set("user", {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    active: user.active,
  });
  c.set("sessionId", row.session_id);
  await next();
});

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) {
    return jsonError(c, 401, "UNAUTHORIZED", "Authentication required");
  }
  await next();
});

export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get("user");
  if (!user) {
    return jsonError(c, 401, "UNAUTHORIZED", "Authentication required");
  }
  if (user.role !== "admin") {
    return jsonError(c, 403, "FORBIDDEN", "Admin role required");
  }
  await next();
});
