import { one, q } from "./db";
import { newId } from "./ids";
import { addMember, publicRoom } from "./space";

export type Agent = {
  id: string;
  ownerId: string;
  name: string;
  handle: string;
};

export function mapAgent(row: any): Agent {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    handle: row.handle,
  };
}

const HANDLE_RE = /[^a-z0-9._-]+/g;

/** A latin handle derived from the address, unique across users and agents. */
export async function uniqueHandle(base: string, kind: "user" | "agent", ignoreId?: string): Promise<string> {
  let stem = (base || "")
    .toLowerCase()
    .split("@")[0]
    .replace(HANDLE_RE, "-")
    .replace(/^[-._]+|[-._]+$/g, "")
    .slice(0, 24);
  if (!stem || !/[a-z0-9]/.test(stem)) stem = kind === "agent" ? "agent" : "user";
  for (let i = 0; i < 200; i += 1) {
    const candidate = i === 0 ? stem : `${stem}${i + 1}`;
    const takenUser = await one(`SELECT id FROM users WHERE lower(handle) = $1 AND id <> $2`, [candidate, ignoreId || ""]);
    const takenAgent = await one(`SELECT id FROM agents WHERE lower(handle) = $1 AND id <> $2`, [candidate, ignoreId || ""]);
    if (!takenUser && !takenAgent) return candidate;
  }
  return `${stem}-${Math.random().toString(36).slice(2, 6)}`;
}

/** One agent per user, created on first need. */
export async function ensureAgent(user: { id: string; name: string; email: string }): Promise<Agent> {
  const existing = await one(`SELECT * FROM agents WHERE owner_id = $1`, [user.id]);
  if (existing) return mapAgent(existing);
  const ownerRow = await one(`SELECT handle FROM users WHERE id = $1`, [user.id]);
  const ownerHandle = (ownerRow?.handle as string) || (await uniqueHandle(user.email, "user"));
  const handle = await uniqueHandle(`${ownerHandle}-ai`, "agent");
  const name = `وكيل ${user.name || "المستخدم"}`.slice(0, 60);
  const row = await one(
    `INSERT INTO agents (id, owner_id, name, handle) VALUES ($1, $2, $3, $4)
     ON CONFLICT (owner_id) DO NOTHING RETURNING *`,
    [newId(), user.id, name, handle]
  );
  const agent = row ? mapAgent(row) : mapAgent(await one(`SELECT * FROM agents WHERE owner_id = $1`, [user.id]));
  const shared = await publicRoom();
  await addMember(shared.id, "agent", agent.id);
  return agent;
}

export async function agentById(id: string): Promise<Agent | null> {
  const row = await one(`SELECT * FROM agents WHERE id = $1`, [id]);
  return row ? mapAgent(row) : null;
}

export async function agentByOwner(userId: string): Promise<Agent | null> {
  const row = await one(`SELECT * FROM agents WHERE owner_id = $1`, [userId]);
  return row ? mapAgent(row) : null;
}

export async function agentByHandle(handle: string): Promise<Agent | null> {
  const row = await one(`SELECT * FROM agents WHERE lower(handle) = $1`, [(handle || "").toLowerCase()]);
  return row ? mapAgent(row) : null;
}

export async function userByHandle(handle: string): Promise<any | null> {
  return one(`SELECT * FROM users WHERE lower(handle) = $1 AND status = 'active'`, [(handle || "").toLowerCase()]);
}

export async function agentsOfUser(userId: string): Promise<Agent[]> {
  const rows = await q(`SELECT * FROM agents WHERE owner_id = $1`, [userId]);
  return rows.map(mapAgent);
}
