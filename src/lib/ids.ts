import crypto from "node:crypto";

const ALPHABET = "abcdefghijkmnopqrstuvwxyz23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function newId(): string {
  return crypto.randomUUID();
}

// 24 random characters from a 56-letter alphabet: ~139 bits, unguessable.
export function roomSlug(length = 24): string {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
}

export function randomKey(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}
