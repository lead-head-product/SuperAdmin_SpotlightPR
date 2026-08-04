import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../lib/http";
import {
  SESSION_COOKIE,
  SESSION_DAYS,
  clearSessionCookieHeader,
  isSecureRequest,
  jsonError,
  noStore,
  sessionCookieHeader,
} from "../lib/http";
import {
  addDaysIso,
  generateId,
  generateToken,
  hashPassword,
  nowIso,
  sha256Hex,
  verifyPassword,
} from "../lib/crypto";
import type { UserRow } from "../lib/db";
import { mapUser } from "../lib/db";
import { requireAuth } from "../middleware/auth";

const loginSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(1).max(200),
});

const bootstrapSchema = z.object({
  email: z.string().email().max(320),
  password: z.string().min(10).max(200),
  name: z.string().trim().min(1).max(120),
  bootstrapSecret: z.string().min(1).max(200),
});

export const authRoutes = new Hono<AppEnv>();

authRoutes.post("/login", async (c) => {
  noStore(c);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 400, "INVALID_JSON", "Request body must be JSON");
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, 400, "VALIDATION_ERROR", "Invalid credentials payload");
  }

  const email = parsed.data.email.trim().toLowerCase();
  const user = await c.env.DB.prepare(
    `SELECT id, email, name, password_hash, role, active, created_at, updated_at
     FROM users WHERE email = ?`,
  )
    .bind(email)
    .first<UserRow>();

  // Generic error to avoid account enumeration
  const fail = () => jsonError(c, 401, "INVALID_CREDENTIALS", "Invalid email or password");

  if (!user || user.active !== 1) return fail();

  const ok = await verifyPassword(parsed.data.password, user.password_hash);
  if (!ok) return fail();

  // Rotate: remove old sessions for this user optionally keep multi-device — we keep multiple sessions
  const sessionId = generateId();
  const token = generateToken(32);
  const tokenHash = await sha256Hex(token);
  const now = nowIso();
  const expires = addDaysIso(SESSION_DAYS);

  await c.env.DB.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(sessionId, user.id, tokenHash, expires, now)
    .run();

  c.header(
    "Set-Cookie",
    sessionCookieHeader(token, SESSION_DAYS * 24 * 60 * 60, isSecureRequest(c)),
  );

  return c.json({ data: mapUser(user) });
});

authRoutes.post("/logout", requireAuth, async (c) => {
  noStore(c);
  const sessionId = c.get("sessionId");
  if (sessionId) {
    await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(sessionId).run();
  }
  c.header("Set-Cookie", clearSessionCookieHeader(isSecureRequest(c)));
  return c.json({ data: { ok: true } });
});

authRoutes.get("/me", requireAuth, async (c) => {
  noStore(c);
  const user = c.get("user");
  return c.json({ data: user });
});

/**
 * One-time bootstrap: create the first admin when no users exist.
 * Requires BOOTSTRAP_SECRET env/secret. Disabled once any user exists.
 */
authRoutes.post("/bootstrap", async (c) => {
  noStore(c);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return jsonError(c, 400, "INVALID_JSON", "Request body must be JSON");
  }

  const parsed = bootstrapSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(c, 400, "VALIDATION_ERROR", "Invalid bootstrap payload", {
      details: "name, email, password (min 10), bootstrapSecret required",
    });
  }

  const expected = c.env.BOOTSTRAP_SECRET;
  if (!expected || parsed.data.bootstrapSecret !== expected) {
    return jsonError(c, 403, "FORBIDDEN", "Invalid bootstrap secret");
  }

  const countRow = await c.env.DB.prepare("SELECT COUNT(*) AS c FROM users").first<{ c: number }>();
  if ((countRow?.c ?? 0) > 0) {
    return jsonError(c, 409, "ALREADY_INITIALIZED", "An admin already exists. Use the Users panel.");
  }

  const id = generateId();
  const now = nowIso();
  const passwordHash = await hashPassword(parsed.data.password);
  const email = parsed.data.email.trim().toLowerCase();

  try {
    await c.env.DB.prepare(
      `INSERT INTO users (id, email, name, password_hash, role, active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'admin', 1, ?, ?)`,
    )
      .bind(id, email, parsed.data.name.trim(), passwordHash, now, now)
      .run();
  } catch {
    return jsonError(c, 409, "CONFLICT", "Could not create admin (email may already exist)");
  }

  // Auto-login
  const sessionId = generateId();
  const token = generateToken(32);
  const tokenHash = await sha256Hex(token);
  await c.env.DB.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(sessionId, id, tokenHash, addDaysIso(SESSION_DAYS), now)
    .run();

  c.header(
    "Set-Cookie",
    sessionCookieHeader(token, SESSION_DAYS * 24 * 60 * 60, isSecureRequest(c)),
  );

  return c.json(
    {
      data: {
        id,
        email,
        name: parsed.data.name.trim(),
        role: "admin" as const,
        active: true,
        createdAt: now,
        updatedAt: now,
      },
    },
    201,
  );
});

// Silence unused import warning for SESSION_COOKIE if tree-shaken oddly
void SESSION_COOKIE;
