import crypto from "node:crypto";

/**
 * Password hashing with scrypt from Node's standard library: no native build,
 * no extra dependency, and the hash is stored as `scrypt$salt$key`.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, 32);
  return `scrypt$${salt.toString("hex")}$${key.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string | null | undefined): boolean {
  if (!stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  try {
    const salt = Buffer.from(parts[1], "hex");
    const expected = Buffer.from(parts[2], "hex");
    const actual = crypto.scryptSync(password, salt, expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

/** A username: latin letters, digits, dot, dash, underscore. */
export function normalizeUsername(raw: string): string {
  return (raw || "").trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[-._]+|[-._]+$/g, "").slice(0, 32);
}

export function isUsername(raw: string): boolean {
  const value = normalizeUsername(raw);
  return value.length >= 3 && /^[a-z0-9][a-z0-9._-]*$/.test(value);
}

export function isStrongEnough(password: string): boolean {
  return typeof password === "string" && password.length >= 6;
}
