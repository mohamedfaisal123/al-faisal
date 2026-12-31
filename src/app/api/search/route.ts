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

  return Response.json({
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
