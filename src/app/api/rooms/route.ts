import { getSession } from "@/lib/auth";
import { newId, roomSlug } from "@/lib/ids";
import { one, q } from "@/lib/db";
import { listMembers, mapRoom } from "@/lib/rooms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return Response.json({ rooms: [] });
  const rows = await q(
    `SELECT r.*, m.role,
            (SELECT max(created_at) FROM messages WHERE room_id = r.id) AS last_at,
            (SELECT count(*) FROM messages WHERE room_id = r.id) AS message_count
     FROM rooms r
     JOIN members m ON m.room_id = r.id
     WHERE m.email = $1 AND m.removed_at IS NULL
     ORDER BY COALESCE((SELECT max(created_at) FROM messages WHERE room_id = r.id), r.created_at) DESC`,
    [session.email]
  );
  return Response.json({
    rooms: rows.map((row: any) => ({
      slug: row.slug,
      title: row.title,
      role: row.role,
      messageCount: Number(row.message_count) || 0,
      lastAt: row.last_at ? new Date(row.last_at).toISOString() : null,
    })),
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return Response.json({ error: "سجّل الدخول أولًا" }, { status: 401 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    payload = {};
  }

  const title = String(payload.title || "").trim().slice(0, 80) || "غرفة المراسلات";
  const id = newId();
  const slug = roomSlug();

  const roomRow = await one(
    `INSERT INTO rooms (id, slug, title, created_by) VALUES ($1, $2, $3, $4) RETURNING *`,
    [id, slug, title, session.email]
  );
  await one(
    `INSERT INTO members (id, room_id, email, name, role) VALUES ($1, $2, $3, $4, 'owner')
     ON CONFLICT (room_id, email) DO UPDATE SET role = 'owner' RETURNING *`,
    [newId(), id, session.email, session.name]
  );

  const room = mapRoom(roomRow);
  return Response.json({
    room: { slug: room.slug, title: room.title, createdAt: room.createdAt },
    members: await listMembers(room.id),
  });
}
