import { currentUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { newId } from "@/lib/ids";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  const rows = await q(
    `SELECT d.*, m.body AS message_body, r.title AS room_title
       FROM decisions d
       LEFT JOIN messages m ON m.id = d.message_id
       LEFT JOIN rooms r ON r.id = d.room_id
      ORDER BY d.decided_at DESC`
  );
  return Response.json({
    decisions: (rows as any[]).map((row) => ({
      id: row.id,
      title: row.title,
      reason: row.reason,
      decidedBy: row.decided_by,
      decidedAt: row.decided_at ? new Date(row.decided_at).toISOString() : null,
      messageId: row.message_id || null,
      roomId: row.room_id || null,
      roomTitle: row.room_title || null,
      messageBody: row.message_body || null,
    })),
  });
}

/** A decision is recorded by the admin; it can point at the message it came from. */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });
  if (user.role !== "admin") return Response.json({ error: "forbidden" }, { status: 403 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }
  const title = String(payload.title || "").trim().slice(0, 200);
  if (!title) return Response.json({ error: "title مطلوب" }, { status: 400 });
  const reason = String(payload.reason || "").trim().slice(0, 1000);
  const messageId = payload.messageId ? String(payload.messageId) : null;

  let roomId = payload.roomId ? String(payload.roomId) : null;
  if (messageId && !roomId) {
    const row = await q(`SELECT room_id FROM messages WHERE id = $1`, [messageId]);
    roomId = (row as any[])[0]?.room_id || null;
  }

  // The decision's own date and author come from the message it was said in.
  // With no source message there is no date and no owner: it says so plainly
  // instead of borrowing the moment someone typed it in.
  let decidedBy = "بدون مصدر";
  let decidedAt: string | null = null;
  if (messageId) {
    const source = await q(`SELECT author_name, created_at FROM messages WHERE id = $1`, [messageId]);
    const row = (source as any[])[0];
    if (row) {
      decidedBy = String(row.author_name);
      decidedAt = new Date(row.created_at).toISOString();
    }
  }

  const id = newId();
  await q(
    `INSERT INTO decisions (id, title, reason, decided_by, decided_at, message_id, room_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [id, title, reason, decidedBy, decidedAt, messageId, roomId]
  );
  return Response.json({ ok: true, id });
}
