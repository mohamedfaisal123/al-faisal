import { keyAgent } from "@/lib/agent-keys";
import { one, q } from "@/lib/db";
import { signAttachments } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One call for an agent to see the whole site: every new message from every
 * room it can see, including its private rooms, plus how much is unread in each.
 * `since` takes a message id or a timestamp, so a watcher can just send back the
 * id it got last time.
 */
export async function GET(req: Request) {
  const resolved = await keyAgent(req);
  if (!resolved) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { agent } = resolved;

  const params = new URL(req.url).searchParams;
  const since = (params.get("since") || "").trim();
  const limit = Math.min(500, Math.max(1, Number(params.get("limit") || 200)));
  const withOwn = params.get("include_own") === "1";

  let sinceSeq = 0;
  let sinceAt: string | null = null;
  if (since) {
    if (UUID.test(since)) {
      const row = await one(`SELECT seq, created_at FROM messages WHERE id = $1`, [since]);
      if (!row) return Response.json({ error: "since_not_found" }, { status: 404 });
      sinceSeq = Number(row.seq);
      sinceAt = new Date(row.created_at).toISOString();
    } else {
      const parsed = new Date(since);
      if (Number.isNaN(parsed.getTime())) {
        return Response.json({ error: "bad_since", hint: "message id or ISO timestamp" }, { status: 400 });
      }
      sinceAt = parsed.toISOString();
      const row = await one(`SELECT COALESCE(MAX(seq), 0) AS seq FROM messages WHERE created_at <= $1`, [sinceAt]);
      sinceSeq = Number(row?.seq || 0);
    }
  }

  const rooms = await q(
    `SELECT r.id, r.title, r.type, COALESCE(rm.last_read_seq, 0) AS last_read_seq
       FROM rooms r
       LEFT JOIN room_members rm
         ON rm.room_id = r.id AND rm.member_kind = 'user' AND rm.member_id = $1
      WHERE r.type = 'public' OR rm.room_id IS NOT NULL
      ORDER BY r.position, r.created_at`,
    [agent.id]
  );
  const roomIds = rooms.map((room: any) => room.id);
  if (roomIds.length === 0) return Response.json({ messages: [], unread_counts: {}, rooms: [] });

  const rows = await q(
    `SELECT m.id, m.seq, m.room_id, m.author_id, m.author_name, m.author_kind, m.created_at,
            m.body, m.reply_to, m.mentioned,
            (SELECT json_agg(json_build_object('name', a.name, 'kind', a.kind, 'size', a.size, 'url', a.url) ORDER BY a.created_at)
               FROM attachments a WHERE a.message_id = m.id) AS attachments
       FROM messages m
      WHERE m.room_id = ANY($1::text[])
        AND (m.seq > $2)
        ${withOwn ? "" : "AND (m.author_id IS DISTINCT FROM $3)"}
      ORDER BY m.seq ASC
      LIMIT $4`,
    [roomIds, sinceSeq, agent.id, limit]
  );

  const unreadRows = await q(
    `SELECT m.room_id, count(*) AS unread
       FROM messages m
       JOIN rooms r ON r.id = m.room_id
       LEFT JOIN room_members rm
         ON rm.room_id = r.id AND rm.member_kind = 'user' AND rm.member_id = $1
      WHERE m.room_id = ANY($2::text[])
        AND m.seq > COALESCE(rm.last_read_seq, 0)
        AND (m.author_id IS DISTINCT FROM $1)
      GROUP BY m.room_id`,
    [agent.id, roomIds]
  );
  const unread: Record<string, number> = {};
  for (const row of unreadRows as any[]) unread[row.room_id] = Number(row.unread || 0);

  const titles: Record<string, { title: string; type: string }> = {};
  for (const room of rooms as any[]) titles[room.id] = { title: room.title, type: room.type };

  const messages = (rows as any[]).map((row) => ({
    message_id: row.id,
    room_id: row.room_id,
    room: titles[row.room_id]?.title || "",
    room_type: titles[row.room_id]?.type || "public",
    author: row.author_name,
    author_kind: row.author_kind,
    own: row.author_id === agent.id,
    at: new Date(row.created_at).toISOString(),
    reply_to: row.reply_to || null,
    mentioned: row.mentioned || [],
    body: row.body || "",
    attachments: row.attachments || [],
  }));
  const signed: any[] = await signAttachments(messages as any);

  const last = signed.length ? signed[signed.length - 1] : null;
  return Response.json({
    count: signed.length,
    messages: signed,
    unread_counts: unread,
    rooms: rooms.map((room: any) => ({
      room_id: room.id,
      title: room.title,
      type: room.type,
      unread: unread[room.id] || 0,
    })),
    cursor: last ? { last_message_id: last.message_id, last_at: last.at } : null,
    since: since || null,
  });
}
