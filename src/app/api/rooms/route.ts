import { currentUser } from "@/lib/auth";

import { one, q } from "@/lib/db";
import { findOrCreateDm, listRooms, spaceRoom } from "@/lib/space";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  // Make sure the personal space exists before listing.
  await spaceRoom(user);
  const rooms = await listRooms(user);

  const counts = await q(
    `SELECT room_id, count(*)::int AS n FROM messages
      WHERE room_id = ANY($1::text[]) GROUP BY room_id`,
    [rooms.map((r) => r.id)]
  );
  const byRoom = new Map<string, number>();
  for (const row of counts as any[]) byRoom.set(row.room_id, Number(row.n));

  return Response.json({
    rooms: rooms.map((room) => ({
      ...room,
      messageCount: byRoom.get(room.id) || 0,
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

  return Response.json({ error: "type غير معروف" }, { status: 400 });
}
