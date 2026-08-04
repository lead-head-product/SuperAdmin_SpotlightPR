/**
 * Password hashing parameters shared by the Worker and create-admin script.
 *
 * Cloudflare Workers Web Crypto rejects PBKDF2 iteration counts above 100_000.
 * Keep hash + verify in sync with this single constant.
 */
export const PBKDF2_ITERATIONS = 100_000;
export const PBKDF2_HASH = "SHA-256" as const;
export const PBKDF2_KEY_BITS = 256;
