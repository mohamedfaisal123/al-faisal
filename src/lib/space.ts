import { one, q } from "./db";
import { newId } from "./ids";
import { extractMentions, kindOf } from "./mentions";
import type { Attachment, MessageWithAttachments, Room, User } from "./types";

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
    author: { name: row.author_name, kind: (row.author_kind || "user") as "user" | "agent" },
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
  return {
    id: row.id,
    kind: row.kind === "public" ? "public" : "private",
    ownerId: row.owner_id || null,
    title: row.title,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export async function publicRoom(): Promise<Room> {
  const existing = await one(`SELECT * FROM rooms WHERE kind = 'public' LIMIT 1`);
  if (existing) return mapRoom(existing);
  const row = await one(
    `INSERT INTO rooms (id, kind, owner_id, title) VALUES ($1, 'public', NULL, 'العامة')
     ON CONFLICT DO NOTHING RETURNING *`,
    [newId()]
  );
  if (row) return mapRoom(row);
  return mapRoom(await one(`SELECT * FROM rooms WHERE kind = 'public' LIMIT 1`));
}

export async function privateRoom(user: User): Promise<Room> {
  const existing = await one(`SELECT * FROM rooms WHERE kind = 'private' AND owner_id = $1 LIMIT 1`, [user.id]);
  if (existing) return mapRoom(existing);
  const row = await one(
    `INSERT INTO rooms (id, kind, owner_id, title) VALUES ($1, 'private', $2, 'رومي')
     ON CONFLICT DO NOTHING RETURNING *`,
    [newId(), user.id]
  );
  if (row) return mapRoom(row);
  return mapRoom(await one(`SELECT * FROM rooms WHERE kind = 'private' AND owner_id = $1 LIMIT 1`, [user.id]));
}

export async function getRoom(id: string): Promise<Room | null> {
  const row = await one(`SELECT * FROM rooms WHERE id = $1`, [id]);
  return row ? mapRoom(row) : null;
}

export function canRead(room: Room, user: User): boolean {
  if (room.kind === "public") return true;
  return room.ownerId === user.id;
}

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

export async function createMessage(input: {
  room: Room;
  authorId: string | null;
  authorKind: "user" | "agent";
  authorName: string;
  body: string;
  replyTo?: string | null;
  attachments?: IncomingAttachment[];
}): Promise<MessageWithAttachments> {
  const id = newId();
  const mentioned = extractMentions(input.body || "");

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
  const row = await one(`SELECT room_id, author_id FROM messages WHERE id = $1`, [id]);
  return row ? { roomId: row.room_id as string, authorId: (row.author_id as string) || null } : null;
}

/** Messages in this user's space that call the agent and have no agent reply yet. */
/** Calls to an agent: in its owner's private room, or ones the owner made in public. */
export async function agentQueue(user: User, since: string | null) {
  const params: unknown[] = [user.id];
  let sql = `${MESSAGE_SELECT}
    JOIN rooms r ON r.id = m.room_id
    WHERE 'agent' = ANY(m.mentioned)
      AND NOT EXISTS (
        SELECT 1 FROM messages rep WHERE rep.reply_to = m.id AND rep.author_kind = 'agent'
      )
      AND (
        (r.kind = 'private' AND r.owner_id = $1)
        OR (r.kind = 'public' AND m.author_id = $1)
      )`;
  if (since) {
    params.push(since);
    sql += ` AND m.created_at > $${params.length}`;
  }
  sql += ` ORDER BY m.seq ASC LIMIT 100`;
  const rows = await q(sql, params);

  // Attach the room each message lives in, so the agent replies in the right place.
  const roomRows = await q(`SELECT id, kind FROM rooms`);
  const kindById = new Map<string, string>(roomRows.map((r: any) => [r.id, r.kind]));
  const roomByMessage = await q(
    `SELECT id, room_id FROM messages WHERE id = ANY($1::text[])`,
    [rows.map((r: any) => r.id)]
  );
  const roomOf = new Map<string, string>(roomByMessage.map((r: any) => [r.id, r.room_id]));

  return rows.map((row: any) => {
    const roomId = roomOf.get(row.id) || "";
    return {
      message: mapMessage(row),
      roomId,
      roomType: (kindById.get(roomId) === "public" ? "public" : "private") as "public" | "private",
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
