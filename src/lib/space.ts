import { one, q } from "./db";
import { newId } from "./ids";
import { kindOf } from "./mentions";
import type { Attachment, MessageWithAttachments, User } from "./types";

export type RoomType = "public" | "space" | "dm" | "agent_dm";

export type Peer = { kind: "user" | "agent"; id: string; name: string; handle: string };

export type Room = {
  id: string;
  type: RoomType;
  title: string;
  description: string;
  slug: string | null;
  position: number;
  ownerId: string | null;
  createdAt: string;
};

export type RoomView = Room & {
  peer: Peer | null;
  members: Peer[];
  unread?: number;
  pinnedCount?: number;
  lastMessageAt?: string | null;
};

const MESSAGE_SELECT = `
  SELECT m.seq, m.id, m.body, m.reply_to, m.mentioned, m.created_at,
         m.author_id, m.author_name, m.author_kind,
         COALESCE((
           SELECT json_agg(json_build_object(
             'id', a.id, 'name', a.name, 'mime', a.mime, 'size', a.size,
             'url', a.url, 'kind', a.kind
           ) ORDER BY a.created_at)
           FROM attachments a WHERE a.message_id = m.id
         ), '[]'::json) AS attachments
  FROM messages m
`;

export function mapMessage(row: any): MessageWithAttachments {
  return {
    id: row.id,
    seq: Number(row.seq),
    author: {
      id: row.author_id || null,
      name: row.author_name,
      kind: (row.author_kind || "user") as "user" | "agent",
    },
    body: row.body || "",
    replyTo: row.reply_to || null,
    mentioned: Array.isArray(row.mentioned) ? row.mentioned : [],
    createdAt: new Date(row.created_at).toISOString(),
    attachments: (Array.isArray(row.attachments) ? row.attachments : []).map((a: any) => ({
      id: a.id,
      name: a.name,
      mime: a.mime,
      size: Number(a.size) || 0,
      url: a.url,
      kind: a.kind,
    })),
  };
}

export function mapRoom(row: any): Room {
  const type = (row.type || (row.kind === "public" ? "public" : "space")) as RoomType;
  return {
    id: row.id,
    type,
    title: row.title,
    description: row.description || "",
    slug: row.slug || null,
    position: Number(row.position || 0),
    ownerId: row.owner_id || null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

/* ---------------------------------------------------------------- rooms --- */

export async function publicRoom(): Promise<Room> {
  const existing = await one(`SELECT * FROM rooms WHERE type = 'public' LIMIT 1`);
  if (existing) return mapRoom(existing);
  const row = await one(
    `INSERT INTO rooms (id, kind, owner_id, title, type) VALUES ($1, 'public', NULL, 'العامة', 'public')
     ON CONFLICT DO NOTHING RETURNING *`,
    [newId()]
  );
  if (row) return mapRoom(row);
  return mapRoom(await one(`SELECT * FROM rooms WHERE type = 'public' LIMIT 1`));
}

/** The user's own space: them and their agent, nobody else. */
export async function spaceRoom(user: User): Promise<Room> {
  let room = await one(`SELECT * FROM rooms WHERE type = 'space' AND owner_id = $1 LIMIT 1`, [user.id]);
  if (!room) {
    const created = await one(
      `INSERT INTO rooms (id, kind, owner_id, title, type) VALUES ($1, 'private', $2, 'رومي', 'space')
       ON CONFLICT DO NOTHING RETURNING *`,
      [newId(), user.id]
    );
    room = created || (await one(`SELECT * FROM rooms WHERE type = 'space' AND owner_id = $1 LIMIT 1`, [user.id]));
  }
  const mapped = mapRoom(room);
  await addMember(mapped.id, "user", user.id);
  const agent = await one(`SELECT id FROM agents WHERE owner_id = $1`, [user.id]);
  if (agent) await addMember(mapped.id, "agent", agent.id);
  return mapped;
}

export async function getRoom(id: string): Promise<Room | null> {
  const row = await one(`SELECT * FROM rooms WHERE id = $1`, [id]);
  return row ? mapRoom(row) : null;
}

export async function addMember(roomId: string, kind: "user" | "agent", id: string): Promise<void> {
  await q(
    `INSERT INTO room_members (room_id, member_kind, member_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
    [roomId, kind, id]
  );
}

export async function membersOf(roomId: string): Promise<Peer[]> {
  const rows = await q(
    `SELECT m.member_kind, m.member_id,
            COALESCE(u.name, a.name) AS name,
            COALESCE(u.handle, a.handle) AS handle
       FROM room_members m
       LEFT JOIN users u ON m.member_kind = 'user' AND u.id = m.member_id
       LEFT JOIN agents a ON m.member_kind = 'agent' AND a.id = m.member_id
      WHERE m.room_id = $1
      ORDER BY m.member_kind, name`,
    [roomId]
  );
  return rows.map((r: any) => ({
    kind: r.member_kind as "user" | "agent",
    id: r.member_id,
    name: r.name || "—",
    handle: r.handle || "",
  }));
}

/** Membership is the only access rule. */
export async function isMember(roomId: string, user: User): Promise<boolean> {
  const row = await one(
    `SELECT 1 AS ok FROM room_members WHERE room_id = $1 AND member_kind = 'user' AND member_id = $2`,
    [roomId, user.id]
  );
  return Boolean(row);
}

export async function isAgentMember(roomId: string, agentId: string): Promise<boolean> {
  const row = await one(
    `SELECT 1 AS ok FROM room_members WHERE room_id = $1 AND member_kind = 'agent' AND member_id = $2`,
    [roomId, agentId]
  );
  return Boolean(row);
}

export async function ensurePublicMembership(user: User): Promise<void> {
  const room = await publicRoom();
  await addMember(room.id, "user", user.id);
}

export function isAdminUser(user: User | null | undefined): boolean {
  return Boolean(user && user.role === "admin");
}

/**
 * The one access rule. An admin sees every room; everybody else sees the shared
 * room and the rooms they are a member of, nothing else.
 */
export async function canSee(room: Room, user: User): Promise<boolean> {
  if (isAdminUser(user)) return true;
  if (room.type === "public") return true;
  return isMember(room.id, user);
}

export async function listRooms(user: User): Promise<RoomView[]> {
  await ensurePublicMembership(user);
  const admin = isAdminUser(user);
  const rows = await q(
    `SELECT r.*, lm.last_at FROM rooms r
      ${admin ? "" : "JOIN room_members m ON m.room_id = r.id AND m.member_kind = 'user' AND m.member_id = $1"}
      LEFT JOIN LATERAL (SELECT MAX(created_at) AS last_at FROM messages WHERE room_id = r.id) lm ON true
      WHERE r.type IN ('public', 'space', 'dm', 'agent_dm')
      ORDER BY CASE r.type WHEN 'public' THEN 0 WHEN 'space' THEN 1 ELSE 2 END,
               r.position, r.created_at`,
    admin ? [] : [user.id]
  );
  const views: RoomView[] = [];
  for (const row of rows) {
    const room = mapRoom(row);
    const members = await membersOf(room.id);
    const peer =
      room.type === "dm" || room.type === "agent_dm"
        ? members.find((m) => !(m.kind === "user" && m.id === user.id)) || null
        : null;
    // A private room is named after the two sides, never after one of them.
    const title =
      room.type === "dm" || room.type === "agent_dm"
        ? members.map((m) => m.name).join(" ↔ ") || room.title
        : room.title;
    views.push({
      ...room,
      title,
      members,
      peer,
      lastMessageAt: row.last_at ? new Date(row.last_at).toISOString() : null,
    });
  }
  return views;
}

async function roomWithExactMembers(type: RoomType, wanted: { kind: "user" | "agent"; id: string }[]): Promise<Room | null> {
  const rows = await q(`SELECT id FROM rooms WHERE type = $1`, [type]);
  for (const row of rows) {
    const members = await membersOf(row.id);
    if (members.length !== wanted.length) continue;
    const match = wanted.every((w) => members.some((m) => m.kind === w.kind && m.id === w.id));
    if (match) return mapRoom(await one(`SELECT * FROM rooms WHERE id = $1`, [row.id]));
  }
  return null;
}

export async function findOrCreateDm(user: User, otherUserId: string): Promise<Room> {
  const existing = await roomWithExactMembers("dm", [
    { kind: "user", id: user.id },
    { kind: "user", id: otherUserId },
  ]);
  if (existing) return existing;
  const row = await one(
    `INSERT INTO rooms (id, kind, owner_id, title, type) VALUES ($1, 'dm', NULL, 'خاصة', 'dm') RETURNING *`,
    [newId()]
  );
  const room = mapRoom(row);
  await addMember(room.id, "user", user.id);
  await addMember(room.id, "user", otherUserId);
  return room;
}

/** A room between a user and somebody's agent; the agent's owner is a member too. */
export async function findOrCreateAgentDm(user: User, agentId: string, agentOwnerId: string): Promise<Room> {
  const wanted: { kind: "user" | "agent"; id: string }[] = [
    { kind: "agent", id: agentId },
    { kind: "user", id: user.id },
  ];
  if (agentOwnerId && agentOwnerId !== user.id) wanted.push({ kind: "user", id: agentOwnerId });
  const existing = await roomWithExactMembers("agent_dm", wanted);
  if (existing) return existing;
  const row = await one(
    `INSERT INTO rooms (id, kind, owner_id, title, type) VALUES ($1, 'agent_dm', $2, 'مع وكيل', 'agent_dm') RETURNING *`,
    [newId(), agentOwnerId || null]
  );
  const room = mapRoom(row);
  for (const w of wanted) await addMember(room.id, w.kind, w.id);
  return room;
}

/* ------------------------------------------------------------- messages --- */

export async function loadMessages(options: {
  roomId: string;
  after?: number;
  before?: number;
  limit?: number;
}): Promise<MessageWithAttachments[]> {
  const limit = Math.min(Math.max(options.limit ?? 30, 1), 100);
  if (typeof options.after === "number") {
    const rows = await q(
      `${MESSAGE_SELECT} WHERE m.room_id = $1 AND m.seq > $2 ORDER BY m.seq ASC LIMIT $3`,
      [options.roomId, options.after, limit]
    );
    return rows.map(mapMessage);
  }
  if (typeof options.before === "number") {
    const rows = await q(
      `${MESSAGE_SELECT} WHERE m.room_id = $1 AND m.seq < $2 ORDER BY m.seq DESC LIMIT $3`,
      [options.roomId, options.before, limit]
    );
    return rows.reverse().map(mapMessage);
  }
  const rows = await q(
    `${MESSAGE_SELECT} WHERE m.room_id = $1 ORDER BY m.seq DESC LIMIT $2`,
    [options.roomId, limit]
  );
  return rows.reverse().map(mapMessage);
}

export type IncomingAttachment = { name: string; url: string; mime?: string; size?: number };

/** Turns "@handle" into "u:<userId>" / "a:<agentId>" refs against the live directory. */
export async function resolveMentions(body: string): Promise<string[]> {
  const handles = new Set<string>();
  for (const match of (body || "").matchAll(/@([a-zA-Z0-9._-]{2,40})/g)) {
    handles.add(match[1].toLowerCase());
  }
  if (!handles.size) return [];
  const refs: string[] = [];
  for (const handle of handles) {
    const user = await one(
      `SELECT id FROM users WHERE (lower(username) = $1 OR lower(handle) = $1) AND status = 'active'`,
      [handle]
    );
    if (user) refs.push(`u:${user.id}`);
  }
  return refs;
}

export async function createMessage(input: {
  room: Room;
  authorId: string | null;
  authorKind: "user" | "agent";
  authorName: string;
  body: string;
  replyTo?: string | null;
  attachments?: IncomingAttachment[];
  mentioned?: string[];
}): Promise<MessageWithAttachments> {
  const id = newId();
  const mentioned = input.mentioned ?? (await resolveMentions(input.body || ""));

  await q(
    `INSERT INTO messages (id, room_id, author_id, author_kind, author_name, body, reply_to, mentioned)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, input.room.id, input.authorId, input.authorKind, input.authorName, input.body || "", input.replyTo || null, mentioned]
  );

  for (const att of input.attachments || []) {
    if (!att?.url) continue;
    const name = (att.name || "file").slice(0, 200);
    const mime = att.mime || "";
    await q(
      `INSERT INTO attachments (id, message_id, name, mime, size, url, kind)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [newId(), id, name, mime, Math.max(0, Math.round(att.size || 0)), att.url, kindOf(mime, name)]
    );
  }

  return (await getMessageById(id)) as MessageWithAttachments;
}

export async function getMessageById(id: string): Promise<MessageWithAttachments | null> {
  const row = await one(`${MESSAGE_SELECT} WHERE m.id = $1`, [id]);
  return row ? mapMessage(row) : null;
}

export async function messageContext(id: string) {
  const row = await one(`SELECT room_id, author_id, author_kind FROM messages WHERE id = $1`, [id]);
  return row
    ? {
        roomId: row.room_id as string,
        authorId: (row.author_id as string) || null,
        authorKind: (row.author_kind as string) || "user",
      }
    : null;
}

/* ---------------------------------------------------------------- agent --- */

/**
 * What an agent has to read: messages in the rooms it is a member of that it did
 * not write itself, newest last. The public room is one of its rooms.
 */
export async function agentQueue(agentId: string, since: string | null) {
  const params: unknown[] = [agentId];
  let sql = `${MESSAGE_SELECT}
    JOIN rooms r ON r.id = m.room_id
    JOIN room_members rm
      ON rm.room_id = m.room_id AND rm.member_kind = 'user' AND rm.member_id = $1
    WHERE m.author_id IS DISTINCT FROM $1
      AND NOT EXISTS (
        SELECT 1 FROM messages rep WHERE rep.reply_to = m.id AND rep.author_kind = 'agent'
      )`;
  if (since) {
    params.push(since);
    sql += ` AND m.created_at > $${params.length}`;
  }
  sql += ` ORDER BY m.seq ASC LIMIT 100`;
  const rows = await q(sql, params);

  const roomRows = await q(
    `SELECT DISTINCT r.id, r.type FROM rooms r
       JOIN room_members rm ON rm.room_id = r.id AND rm.member_kind = 'user' AND rm.member_id = $1`,
    [agentId]
  );
  const typeById = new Map<string, string>(roomRows.map((r: any) => [r.id, r.type]));
  const roomOf = new Map<string, string>();
  if (rows.length) {
    const pairs = await q(`SELECT id, room_id FROM messages WHERE id = ANY($1::text[])`, [rows.map((r: any) => r.id)]);
    for (const p of pairs) roomOf.set(p.id, p.room_id);
  }

  return rows.map((row: any) => {
    const roomId = roomOf.get(row.id) || "";
    return {
      message: mapMessage(row),
      roomId,
      roomType: (typeById.get(roomId) || "space") as RoomType,
    };
  });
}

export function attachmentFromBridge(input: any): IncomingAttachment | null {
  if (typeof input === "string" && input.trim()) {
    const name = input.split("?")[0].split("/").pop() || "file";
    return { name, url: input };
  }
  if (input && typeof input.url === "string" && input.url.trim()) {
    return {
      name: typeof input.name === "string" && input.name ? input.name : "file",
      url: input.url,
      mime: typeof input.mime === "string" ? input.mime : undefined,
      size: typeof input.size === "number" ? input.size : 0,
    };
  }
  return null;
}

export type { Attachment };
