import { currentUser } from "@/lib/auth";
import { one, q } from "@/lib/db";
import { canSee, getRoom } from "@/lib/space";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The pins of one room, newest first. */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  const roomId = new URL(req.url).searchParams.get("room") || "";
  const room = roomId ? await getRoom(roomId) : null;
  if (!room || !(await canSee(room, user))) return Response.json({ error: "notfound" }, { status: 404 });

  const rows = await q(
    `SELECT p.message_id, p.created_at, m.body, m.author_name, m.seq
       FROM room_pins p JOIN messages m ON m.id = p.message_id
      WHERE p.room_id = $1 ORDER BY p.created_at DESC`,
    [room.id]
  );
  return Response.json({
    pins: (rows as any[]).map((row) => ({
      id: row.message_id,
      roomId: room.id,
      roomTitle: room.title,
      body: row.body,
      authorName: row.author_name,
      seq: Number(row.seq),
      createdAt: new Date(row.created_at).toISOString(),
    })),
  });
}

/** Pin or unpin one message. Membership is the only permission needed. */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }
  const messageId = String(payload.messageId || "");
  const pinned = payload.pinned !== false;

  const message = await one(`SELECT id, room_id FROM messages WHERE id = $1`, [messageId]);
  if (!message) return Response.json({ error: "notfound" }, { status: 404 });
  const room = await getRoom(String(message.room_id));
  if (!room || !(await canSee(room, user))) return Response.json({ error: "notfound" }, { status: 404 });

  if (pinned) {
    await q(
      `INSERT INTO room_pins (room_id, message_id, created_by) VALUES ($1, $2, $3)
       ON CONFLICT (room_id, message_id) DO NOTHING`,
      [room.id, messageId, user.id]
    );
  } else {
    await q(`DELETE FROM room_pins WHERE room_id = $1 AND message_id = $2`, [room.id, messageId]);
  }
  return Response.json({ ok: true, pinned, roomId: room.id, messageId });
}
