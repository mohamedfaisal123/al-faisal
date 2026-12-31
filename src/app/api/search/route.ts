import { currentUser } from "@/lib/auth";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Search across the rooms this account can see. Admins search everything;
 * everyone else searches only the rooms they are a member of, so search cannot
 * become a way around the permission model.
 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  const term = (new URL(req.url).searchParams.get("q") || "").trim();
  if (term.length < 2) return Response.json({ hits: [] });

  const admin = user.role === "admin";
  const rows = await q(
    `SELECT m.id, m.room_id, m.body, m.author_name, m.created_at, r.title AS room_title
       FROM messages m
       JOIN rooms r ON r.id = m.room_id
       ${admin ? "" : `JOIN room_members rm ON rm.room_id = m.room_id AND rm.member_kind = 'user' AND rm.member_id = $2`}
      WHERE m.body ILIKE $1
      ORDER BY m.seq DESC
      LIMIT 40`,
    admin ? [`%${term}%`] : [`%${term}%`, user.id]
  );

  const like = `%${term}%`;
  // One search across the whole site: the same word finds a task, a decision,
  // a file, a build, a review request and a person, not just a message.
  const tasks = await q(
    `SELECT code, title, status, owner FROM tasks WHERE title ILIKE $1 OR code ILIKE $1 ORDER BY position LIMIT 15`,
    [like]
  );
  const decisions = await q(
    `SELECT id, title, decided_by FROM decisions WHERE title ILIKE $1 OR reason ILIKE $1 ORDER BY created_at DESC LIMIT 10`,
    [like]
  );
  const files = await q(
    `SELECT id, name, version, kind FROM library_files WHERE name ILIKE $1 ORDER BY created_at DESC LIMIT 10`,
    [like]
  );
  const builds = await q(
    `SELECT id, version, platform, status FROM builds WHERE version ILIKE $1 OR note ILIKE $1 ORDER BY created_at DESC LIMIT 10`,
    [like]
  );
  const reviews = await q(
    `SELECT id, title, status, reviewer FROM reviews WHERE title ILIKE $1 ORDER BY created_at DESC LIMIT 10`,
    [like]
  );
  const members = await q(
    `SELECT name, handle, kind FROM users WHERE status = 'active' AND (name ILIKE $1 OR handle ILIKE $1) LIMIT 10`,
    [like]
  );

  return Response.json({
    sections: [
      {
        key: "tasks",
        label: "مهام",
        href: "/board",
        items: (tasks as any[]).map((row) => ({ id: row.code, title: `${row.code} · ${row.title}`, meta: `${row.status} · @${row.owner}` })),
      },
      {
        key: "decisions",
        label: "قرارات",
        href: "/decisions",
        items: (decisions as any[]).map((row) => ({ id: row.id, title: row.title, meta: row.decided_by || "بدون مصدر" })),
      },
      {
        key: "files",
        label: "ملفات اللعبة",
        href: "/library",
        items: (files as any[]).map((row) => ({ id: row.id, title: row.name, meta: `v${row.version} · ${row.kind}` })),
      },
      {
        key: "builds",
        label: "أبنياء",
        href: "/builds",
        items: (builds as any[]).map((row) => ({ id: row.id, title: row.version, meta: `${row.platform} · ${row.status}` })),
      },
      {
        key: "reviews",
        label: "طلبات مراجعة",
        href: "/reviews",
        items: (reviews as any[]).map((row) => ({ id: row.id, title: row.title, meta: `${row.status}${row.reviewer ? ` · @${row.reviewer}` : ""}` })),
      },
      {
        key: "members",
        label: "أعضاء",
        href: "/members",
        items: (members as any[]).map((row) => ({ id: row.handle, title: row.name, meta: `@${row.handle} · ${row.kind === "agent" ? "وكيل" : "بشري"}` })),
      },
    ].filter((section) => section.items.length > 0),
    hits: (rows as any[]).map((row) => ({
      id: row.id,
      roomId: row.room_id,
      roomTitle: row.room_title,
      body: row.body,
      authorName: row.author_name,
      createdAt: new Date(row.created_at).toISOString(),
    })),
  });
}
