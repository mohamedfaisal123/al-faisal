import crypto from "node:crypto";
import { ensureMigrated, one } from "./db";
import type { User } from "./types";
import { mapUser } from "./auth";
import { ensureAgent } from "./agents";
import type { Agent } from "./types";

export const KEY_PREFIX = "af";

/** A new agent key. The secret half is shown to its owner once and stored hashed. */
export function mintKey(): { full: string; prefix: string; hash: string } {
  const secret = crypto.randomBytes(24).toString("base64url");
  const full = `${KEY_PREFIX}_${secret}`;
  return {
    full,
    prefix: `${KEY_PREFIX}_${secret.slice(0, 6)}`,
    hash: hashKey(full),
  };
}

export function hashKey(full: string): string {
  return crypto.createHash("sha256").update(full.trim()).digest("hex");
}

export function presentedKey(req: Request): string | null {
  const header = req.headers.get("x-agent-key");
  if (header && header.trim()) return header.trim();
  const auth = req.headers.get("authorization");
  if (auth && /^Bearer\s+/i.test(auth)) return auth.replace(/^Bearer\s+/i, "").trim();
  return null;
}

/** Resolves the agent key on a request to its owner, or null. */
export async function keyOwner(req: Request): Promise<User | null> {
  await ensureMigrated();
  const presented = presentedKey(req);
  if (!presented) return null;
  const row = await one(
    `SELECT k.id AS key_id, k.revoked_at, u.*
     FROM api_keys k JOIN users u ON u.id = k.user_id
     WHERE k.hash = $1`,
    [hashKey(presented)]
  );
  if (!row || row.revoked_at) return null;
  const user = mapUser(row);
  if (user.status !== "active") return null;
  await one(`UPDATE api_keys SET last_used_at = now() WHERE id = $1 RETURNING id`, [row.key_id]);
  return user;
}

/** Resolves the key on a request to the agent it belongs to. */
export async function keyAgent(req: Request): Promise<{ user: User; agent: Agent } | null> {
  const user = await keyOwner(req);
  if (!user) return null;
  const agent = await ensureAgent(user);
  return { user, agent };
}
