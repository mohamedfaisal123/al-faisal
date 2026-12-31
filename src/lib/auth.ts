import crypto from "node:crypto";
import { cookies } from "next/headers";
import { ensureMigrated, one } from "./db";
import type { User } from "./types";

export const SESSION_COOKIE = "af_session";
const DEV_SECRET = "al-faisal-development-secret-not-for-production";

export type Session = { uid: string };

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
    if (typeof parsed?.uid !== "string") return null;
    return { uid: parsed.uid };
  } catch {
    return null;
  }
}

export function mapUser(row: any): User {
  const role = row.role === "owner" || row.role === "admin" ? "admin" : "member";
  return {
    id: row.id,
    email: row.email || "",
    name: row.name,
    handle: row.handle || row.username || "",
    username: row.username || "",
    kind: row.kind === "agent" ? "agent" : "user",
    role,
    status: row.status === "removed" ? "removed" : "active",
    notif: Boolean(row.notif),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export function isAdmin(user: User | null | undefined): boolean {
  return Boolean(user && user.role === "admin");
}

/** The signed-in user, or null. A removed user is treated as signed out. */
export async function currentUser(): Promise<User | null> {
  await ensureMigrated();
  const store = await cookies();
  const session = parseSession(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const row = await one(`SELECT * FROM users WHERE id = $1`, [session.uid]);
  if (!row) return null;
  const user = mapUser(row);
  if (user.status !== "active") return null;
  return user;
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
