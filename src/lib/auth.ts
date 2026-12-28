import crypto from "node:crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "af_session";
const DEV_SECRET = "al-faisal-development-secret-not-for-production";

export type Session = { email: string; name: string };

function secret(): string {
  const fromEnv = (process.env.AUTH_SECRET || "").trim();
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET is not set. Add it to the environment.");
  }
  return DEV_SECRET;
}

function sign(value: string): string {
  return crypto.createHmac("sha256", secret()).update(value).digest("base64url");
}

export function serializeSession(session: Session): string {
  const payload = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function parseSession(token: string | undefined | null): Session | null {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot < 1) return null;
  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = sign(payload);
  if (
    signature.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof parsed?.email !== "string") return null;
    return { email: parsed.email, name: typeof parsed.name === "string" ? parsed.name : "" };
  } catch {
    return null;
  }
}

export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  return parseSession(store.get(SESSION_COOKIE)?.value);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw.trim());
}

export function displayName(rawName: string, email: string): string {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (name) return name.slice(0, 60);
  const local = email.split("@")[0] || "عضو";
  return local.replace(/[._-]+/g, " ").slice(0, 60);
}
