/**
 * Create the first admin (or an additional admin) via D1.
 *
 * Usage:
 *   npm run create-admin -- --email admin@example.com --password 'long-password' --name 'Admin'
 *   npm run create-admin:remote -- --email admin@example.com --password 'long-password' --name 'Admin'
 *
 * Password is hashed with PBKDF2-SHA256 (same as the Worker).
 * Never commit real passwords.
 */

import { execFileSync } from "node:child_process";
import { randomBytes, pbkdf2Sync } from "node:crypto";
import { randomUUID } from "node:crypto";
import { PBKDF2_ITERATIONS, PBKDF2_KEY_BITS } from "../src/shared/password";

function arg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function bufferToBase64Url(buf: Buffer): string {
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

/** Same format as Worker hashPassword: pbkdf2$sha256$iterations$salt$hash */
function hashPassword(password: string, iterations: number = PBKDF2_ITERATIONS): string {
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, iterations, PBKDF2_KEY_BITS / 8, "sha256");
  return `pbkdf2$sha256$${iterations}$${bufferToBase64Url(salt)}$${bufferToBase64Url(hash)}`;
}

function sqlEscape(value: string): string {
  return value.replace(/'/g, "''");
}

const email = (arg("email") || "").trim().toLowerCase();
const password = arg("password") || "";
const name = (arg("name") || "Admin").trim();
const remote = hasFlag("remote");

if (!email || !password) {
  console.error(`Usage:
  npm run create-admin -- --email admin@example.com --password 'your-long-password' --name 'Admin Name'
  npm run create-admin:remote -- --email admin@example.com --password 'your-long-password' --name 'Admin Name'`);
  process.exit(1);
}

if (password.length < 10) {
  console.error("Password must be at least 10 characters.");
  process.exit(1);
}

const id = randomUUID();
const now = new Date().toISOString();
const passwordHash = hashPassword(password);

const sql = `INSERT INTO users (id, email, name, password_hash, role, active, created_at, updated_at)
VALUES ('${sqlEscape(id)}', '${sqlEscape(email)}', '${sqlEscape(name)}', '${sqlEscape(passwordHash)}', 'admin', 1, '${now}', '${now}');`;

const args = [
  "d1",
  "execute",
  "spotlightpr-cms-db",
  remote ? "--remote" : "--local",
  "--command",
  sql,
];

console.log(`Creating admin ${email} (${remote ? "remote" : "local"} D1)…`);
try {
  execFileSync("npx", ["wrangler", ...args], { stdio: "inherit" });
  console.log("Done. You can log in with that email/password.");
  console.log("Tip: rotate/remove BOOTSTRAP_SECRET after first admin exists.");
} catch {
  console.error("Failed. Ensure migrations have been applied and the email is unique.");
  process.exit(1);
}
