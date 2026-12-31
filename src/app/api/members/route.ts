import { currentUser } from "@/lib/auth";
import { one, q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A member's profile, built only from what the site already knows: the rooms
 * they are in, what they wrote, the tasks they own, the decisions they made,
 * the builds and files they added. Nothing is typed in by hand.
 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const handle = (new URL(req.url).searchParams.get("handle") || "").replace(/^@/, "").toLowerCase();

  if (!handle) {
    const rows = await q(
      `SELECT u.id, u.name, u.handle, u.kind, u.role, u.created_at,
              (SELECT count(*) FROM messages m WHERE m.author_id = u.id) AS messages
         FROM users u WHERE u.status = 'active'
        ORDER BY messages DESC, u.name`
    );
    return Response.json({
      members: (rows as any[]).map((row) => ({
        name: row.name,
        handle: row.handle,
        kind: row.kind || "user",
        role: row.role,
        messages: Number(row.messages || 0),
        since: row.created_at ? new Date(row.created_at).toISOString() : null,
      })),
    });
  }

  const account = await one(
    `SELECT id, name, handle, kind, role, created_at FROM users
      WHERE status = 'active' AND (lower(handle) = $1 OR lower(username) = $1)`,
    [handle]
  );
  if (!account) return Response.json({ error: "not_found" }, { status: 404 });

  const counts = await one(
    `SELECT
       (SELECT count(*) FROM messages WHERE author_id = $1) AS messages,
       (SELECT max(created_at) FROM messages WHERE author_id = $1) AS last_message,
       (SELECT count(*) FROM room_members WHERE member_id = $1 AND member_kind = 'user') AS rooms,
       (SELECT count(*) FROM tasks WHERE lower(owner) = $2) AS tasks_owned,
       (SELECT count(*) FROM tasks WHERE lower(owner) = $2 AND status = 'done') AS tasks_done,
       (SELECT count(*) FROM tasks WHERE lower(assignee) = $2) AS tasks_assigned,
       (SELECT count(*) FROM decisions WHERE lower(decided_by) LIKE '%' || $2 || '%' OR decided_by = $4) AS decisions,
       (SELECT count(*) FROM builds WHERE built_by = $3) AS builds,
       (SELECT count(*) FROM library_files WHERE uploader_name = $3) AS files,
       (SELECT count(*) FROM reviews WHERE requested_by = $3) AS reviews_asked,
       (SELECT count(*) FROM reviews WHERE lower(reviewer) = $2) AS reviews_given`,
    [account.id, handle, account.name, account.name]
  );

  const rooms = await q(
    `SELECT r.title, r.type, max(m.created_at) AS last_at, count(m.id) AS messages
       FROM room_members rm
       JOIN rooms r ON r.id = rm.room_id
       LEFT JOIN messages m ON m.room_id = r.id AND m.author_id = $1
      WHERE rm.member_id = $1 AND rm.member_kind = 'user'
      GROUP BY r.title, r.type ORDER BY count(m.id) DESC LIMIT 12`,
    [account.id]
  );

  const recent = await q(
    `SELECT m.id, m.body, m.created_at, r.title AS room
       FROM messages m JOIN rooms r ON r.id = m.room_id
      WHERE m.author_id = $1 ORDER BY m.created_at DESC LIMIT 5`,
    [account.id]
  );

  return Response.json({
    member: {
      name: account.name,
      handle: account.handle,
      kind: account.kind || "user",
      role: account.role,
      since: account.created_at ? new Date(account.created_at).toISOString() : null,
    },
    stats: {
      messages: Number(counts?.messages || 0),
      lastMessage: counts?.last_message ? new Date(counts.last_message).toISOString() : null,
      rooms: Number(counts?.rooms || 0),
      tasksOwned: Number(counts?.tasks_owned || 0),
      tasksDone: Number(counts?.tasks_done || 0),
      tasksAssigned: Number(counts?.tasks_assigned || 0),
      decisions: Number(counts?.decisions || 0),
      builds: Number(counts?.builds || 0),
      files: Number(counts?.files || 0),
      reviewsAsked: Number(counts?.reviews_asked || 0),
      reviewsGiven: Number(counts?.reviews_given || 0),
    },
    rooms: (rooms as any[]).map((row) => ({
      title: row.title,
      type: row.type,
      messages: Number(row.messages || 0),
      lastAt: row.last_at ? new Date(row.last_at).toISOString() : null,
    })),
    recent: (recent as any[]).map((row) => ({
      id: row.id,
      body: String(row.body || "").slice(0, 160),
      at: new Date(row.created_at).toISOString(),
      room: row.room,
    })),
  });
}
