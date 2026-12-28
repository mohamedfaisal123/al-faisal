import { one, q } from "./db";
import { newId } from "./ids";
import { extractMentions, kindOf } from "./mentions";
import type { Attachment, Member, MessageWithAttachments, Room } from "./types";
import type { Session } from "./auth";
import { notifyInstinct } from "./mail";

const MESSAGE_SELECT = `
  SELECT m.seq, m.id, m.body, m.reply_to, m.mentioned, m.created_at,
         m.author_email, m.author_name, m.author_kind,
         m.instinct_status, m.instinct_error,
         COALESCE((
           SELECT json_agg(json_build_object(
             'id', a.id, 'name', a.name, 'mime', a.mime, 'size', a.size,
             'url', a.url, 'kind', a.kind
           ) ORDER BY a.created_at)
           FROM attachments a WHERE a.message_id = m.id
         ), '[]'::json) AS attachments
  FROM messages m
`;

export function mapRoom(row: any): Room {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export function mapMember(row: any): Member {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role === "owner" ? "owner" : "member",
    joinedAt: new Date(row.joined_at).toISOString(),
    removedAt: row.removed_at ? new Date(row.removed_at).toISOString() : null,
  };
}

export function mapMessage(row: any): MessageWithAttachments {
  return {
    id: row.id,
    seq: Number(row.seq),
    author: {
      email: row.author_email,
      name: row.author_name,
      kind: (row.author_kind || "user") as "user" | "muse" | "instinct",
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
    instinctStatus: row.instinct_status || null,
    instinctError: row.instinct_error || null,
  };
}

export async function getRoomBySlug(slug: string): Promise<Room | null> {
  const row = await one(`SELECT * FROM rooms WHERE slug = $1`, [slug]);
  return row ? mapRoom(row) : null;
}

export async function getRoomById(id: string): Promise<Room | null> {
  const row = await one(`SELECT * FROM rooms WHERE id = $1`, [id]);
  return row ? mapRoom(row) : null;
}

export async function listMembers(roomId: string): Promise<Member[]> {
  const rows = await q(
    `SELECT * FROM members WHERE room_id = $1 AND removed_at IS NULL ORDER BY joined_at ASC`,
    [roomId]
  );
  return rows.map(mapMember);
}

export type RoomAccess =
  | { ok: true; room: Room; member: Member }
  | { ok: false; status: 401 | 403 | 404; reason: "unauth" | "removed" | "notfound" };

/** Session holder opens a room: joins automatically unless the owner removed them. */
export async function accessRoom(slug: string, session: Session | null): Promise<RoomAccess> {
  if (!session) return { ok: false, status: 401, reason: "unauth" };
  const room = await getRoomBySlug(slug);
  if (!room) return { ok: false, status: 404, reason: "notfound" };

  const existing = await one(
    `SELECT * FROM members WHERE room_id = $1 AND email = $2`,
    [room.id, session.email]
  );
  if (existing) {
    if (existing.removed_at) return { ok: false, status: 403, reason: "removed" };
    return { ok: true, room, member: mapMember(existing) };
  }

  const row = await one(
    `INSERT INTO members (id, room_id, email, name, role)
     VALUES ($1, $2, $3, $4, 'member')
     ON CONFLICT (room_id, email) DO UPDATE SET name = EXCLUDED.name
     RETURNING *`,
    [newId(), room.id, session.email, session.name || session.email]
  );
  return { ok: true, room, member: mapMember(row) };
}

export async function loadMessages(options: {
  roomId: string;
  after?: number;
  before?: number;
  limit?: number;
}): Promise<MessageWithAttachments[]> {
  const limit = Math.min(Math.max(options.limit ?? 30, 1), 100);
  if (typeof options.after === "number") {
    const rows = await q(`${MESSAGE_SELECT} WHERE m.room_id = $1 AND m.seq > $2 ORDER BY m.seq ASC LIMIT $3`, [
      options.roomId,
      options.after,
      limit,
    ]);
    return rows.map(mapMessage);
  }
  if (typeof options.before === "number") {
    const rows = await q(
      `${MESSAGE_SELECT} WHERE m.room_id = $1 AND m.seq < $2 ORDER BY m.seq DESC LIMIT $3`,
      [options.roomId, options.before, limit]
    );
    return rows.reverse().map(mapMessage);
  }
  const rows = await q(`${MESSAGE_SELECT} WHERE m.room_id = $1 ORDER BY m.seq DESC LIMIT $2`, [
    options.roomId,
    limit,
  ]);
  return rows.reverse().map(mapMessage);
}

export type IncomingAttachment = { name: string; url: string; mime?: string; size?: number };

export async function createMessage(input: {
  room: Room;
  author: { email: string; name: string; kind: "user" | "muse" | "instinct" };
  body: string;
  replyTo?: string | null;
  attachments?: IncomingAttachment[];
}): Promise<MessageWithAttachments> {
  const members = await listMembers(input.room.id);
  const mentioned = extractMentions(input.body || "", members);
  const id = newId();

  await q(
    `INSERT INTO messages (id, room_id, author_email, author_name, author_kind, body, reply_to, mentioned)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      input.room.id,
      input.author.email,
      input.author.name,
      input.author.kind,
      input.body || "",
      input.replyTo || null,
      mentioned,
    ]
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

  let message = await getMessageById(id);

  if (mentioned.includes("instinct") && message) {
    const result = await notifyInstinct(input.room, message);
    await q(`UPDATE messages SET instinct_status = $1, instinct_error = $2 WHERE id = $3`, [
      result.status,
      result.error || null,
      id,
    ]);
    message = (await getMessageById(id)) as MessageWithAttachments;
  }

  return message as MessageWithAttachments;
}

export async function getMessageById(id: string): Promise<MessageWithAttachments | null> {
  const row = await one(`${MESSAGE_SELECT} WHERE m.id = $1`, [id]);
  return row ? mapMessage(row) : null;
}

/** Messages that mention @muse and have no reply from Muse yet. */
export async function museQueue(since: string | null, roomSlug?: string | null) {
  const params: unknown[] = [];
  let sql = `${MESSAGE_SELECT}
    JOIN rooms r ON r.id = m.room_id
    WHERE 'muse' = ANY(m.mentioned)
      AND NOT EXISTS (
        SELECT 1 FROM messages rep WHERE rep.reply_to = m.id AND rep.author_kind = 'muse'
      )`;
  if (since) {
    params.push(since);
    sql += ` AND m.created_at > $${params.length}`;
  }
  if (roomSlug) {
    params.push(roomSlug);
    sql += ` AND r.slug = $${params.length}`;
  }
  sql += ` ORDER BY m.seq ASC LIMIT 100`;

  const rows = await q(sql, params);
  const rooms = await q(`SELECT * FROM rooms`);
  const roomById = new Map(rooms.map((r) => [r.id, mapRoom(r)]));
  return rows.map((row: any) => {
    const room = roomById.get(row.room_id);
    return {
      message: mapMessage(row),
      room: room
        ? { slug: room.slug, title: room.title }
        : { slug: "", title: "" },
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
