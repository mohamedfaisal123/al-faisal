import { currentUser } from "@/lib/auth";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * What happened today, counted from the site's own rows: messages per room,
 * decisions written, tasks moved, builds recorded, reviews opened and closed.
 * Nothing is generated or guessed; every number is a count of a stored row.
 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const raw = new URL(req.url).searchParams.get("day") || "";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : new Date().toISOString().slice(0, 10);
  const from = `${day}T00:00:00Z`;
  const to = `${day}T23:59:59.999Z`;

  const rooms = await q(
    `SELECT r.id, r.title, r.type, count(m.id) AS messages, max(m.created_at) AS last_at
       FROM rooms r
       LEFT JOIN messages m ON m.room_id = r.id AND m.created_at BETWEEN $1 AND $2
      GROUP BY r.id, r.title, r.type
      HAVING count(m.id) > 0
      ORDER BY count(m.id) DESC`,
    [from, to]
  );

  const authors = await q(
    `SELECT m.author_name, m.author_kind, count(*) AS messages
       FROM messages m
      WHERE m.created_at BETWEEN $1 AND $2
      GROUP BY m.author_name, m.author_kind
      ORDER BY count(*) DESC`,
    [from, to]
  );

  const decisions = await q(
    `SELECT d.title, d.decided_by, d.decided_at FROM decisions d WHERE d.created_at BETWEEN $1 AND $2 ORDER BY d.created_at`,
    [from, to]
  );

  const tasks = await q(
    `SELECT code, title, status, owner, assignee, due_date FROM tasks WHERE updated_at BETWEEN $1 AND $2 ORDER BY updated_at`,
    [from, to]
  );

  const builds = await q(`SELECT version, platform, status, built_by FROM builds WHERE created_at BETWEEN $1 AND $2 ORDER BY created_at`, [from, to]);
  const reviews = await q(`SELECT title, reviewer, status FROM reviews WHERE created_at BETWEEN $1 AND $2 ORDER BY created_at`, [from, to]);

  const totalMessages = rooms.reduce((sum: number, row: any) => sum + Number(row.messages || 0), 0);

  return Response.json({
    day,
    totals: {
      messages: totalMessages,
      rooms: rooms.length,
      decisions: decisions.length,
      tasksMoved: tasks.length,
      builds: builds.length,
      reviews: reviews.length,
    },
    rooms: (rooms as any[]).map((row) => ({
      id: row.id,
      title: row.title,
      type: row.type,
      messages: Number(row.messages || 0),
      lastAt: row.last_at ? new Date(row.last_at).toISOString() : null,
    })),
    authors: (authors as any[]).map((row) => ({ name: row.author_name, kind: row.author_kind, messages: Number(row.messages || 0) })),
    decisions: (decisions as any[]).map((row) => ({ title: row.title, by: row.decided_by, at: row.decided_at ? new Date(row.decided_at).toISOString() : null })),
    tasks: (tasks as any[]).map((row) => ({ code: row.code, title: row.title, status: row.status, owner: row.owner, assignee: row.assignee || "" })),
    builds: builds as any[],
    reviews: reviews as any[],
  });
}
