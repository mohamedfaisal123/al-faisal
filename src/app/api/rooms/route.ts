import { currentUser } from "@/lib/auth";

import { one, q } from "@/lib/db";
import { findOrCreateDm, listRooms, mapRoom } from "@/lib/space";
import { newId } from "@/lib/ids";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  // No personal scratch room any more: the team works in topic rooms and DMs.
  const rooms = await listRooms(user);

  const ids = rooms.map((r) => r.id);
  const counts = await q(
    `SELECT room_id, count(*)::int AS n FROM messages
      WHERE room_id = ANY($1::text[]) GROUP BY room_id`,
    [ids]
  );
  const byRoom = new Map<string, number>();
  for (const row of counts as any[]) byRoom.set(row.room_id, Number(row.n));

  // Unread is "written by someone else since I last opened the room".
  const unreadRows = await q(
    `SELECT m.room_id, count(*)::int AS n
       FROM messages m
       JOIN room_members rm
         ON rm.room_id = m.room_id AND rm.member_kind = 'user' AND rm.member_id = $2
      WHERE m.room_id = ANY($1::text[])
        AND m.seq > rm.last_read_seq
        AND m.author_id IS DISTINCT FROM $2
      GROUP BY m.room_id`,
    [ids, user.id]
  );
  const unreadBy = new Map<string, number>();
  for (const row of unreadRows as any[]) unreadBy.set(row.room_id, Number(row.n));

  const pinRows = await q(
    `SELECT room_id, count(*)::int AS n FROM room_pins WHERE room_id = ANY($1::text[]) GROUP BY room_id`,
    [ids]
  );
  const pinsBy = new Map<string, number>();
  for (const row of pinRows as any[]) pinsBy.set(row.room_id, Number(row.n));

  return Response.json({
    rooms: rooms.map((room) => ({
      ...room,
      messageCount: byRoom.get(room.id) || 0,
      unread: unreadBy.get(room.id) || 0,
      pinnedCount: pinsBy.get(room.id) || 0,
    })),
  });
}

/** Starts (or reopens) a room with a person or with somebody's agent. */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    payload = {};
  }

  const type = String(payload.type || "");
  if (type === "dm") {
    const otherId = String(payload.userId || "");
    if (!otherId) return Response.json({ error: "userId مطلوب" }, { status: 400 });
    if (otherId === user.id) return Response.json({ error: "مش ممكن تبدأ محادثة مع نفسك" }, { status: 400 });
    const other = await one(`SELECT id FROM users WHERE id = $1 AND status = 'active'`, [otherId]);
    if (!other) return Response.json({ error: "notfound" }, { status: 404 });
    const room = await findOrCreateDm(user, otherId);
    return Response.json({ room });
  }

  if (type === "agent_dm") {
    // With agents as accounts this is the same two-member room as a DM.
    const agentId = String(payload.agentId || payload.userId || "");
    if (!agentId) return Response.json({ error: "agentId مطلوب" }, { status: 400 });
    const other = await one(`SELECT id FROM users WHERE id = $1 AND status = 'active'`, [agentId]);
    if (!other) return Response.json({ error: "notfound" }, { status: 404 });
    const room = await findOrCreateDm(user, agentId);
    return Response.json({ room });
  }

  if (type === "public") {
    // The admin opens a topic room for the whole team.
    if (user.role !== "admin") return Response.json({ error: "forbidden" }, { status: 403 });
    const title = String(payload.title || "").trim().slice(0, 60);
    if (!title) return Response.json({ error: "title مطلوب" }, { status: 400 });
    const slug =
      String(payload.slug || "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, "-")
        .replace(/^-+|-+$/g, "") || null;
    const description = String(payload.description || "").trim().slice(0, 200);
    const position = Number(payload.position ?? 9);
    const room = await one(
      `INSERT INTO rooms (id, kind, owner_id, title, type, slug, description, position)
       VALUES ($1, 'topic', NULL, $2, 'public', $3, $4, $5) RETURNING *`,
      [newId(), title, slug, description, position]
    );
    if (!room) return Response.json({ error: "تعذّر إنشاء الروم" }, { status: 500 });
    await q(
      `INSERT INTO room_members (room_id, member_kind, member_id)
       SELECT $1, 'user', u.id FROM users u WHERE u.status = 'active' ON CONFLICT DO NOTHING`,
      [room.id]
    );
    return Response.json({ room: mapRoom(room) });
  }

  return Response.json({ error: "type غير معروف" }, { status: 400 });
}
