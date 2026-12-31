import { currentUser } from "@/lib/auth";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user || user.role !== "admin") {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const rows = await q(
    `SELECT u.id, u.email, u.name, u.role, u.status, u.created_at,
            (SELECT count(*)::int FROM messages m JOIN rooms r ON r.id = m.room_id
               WHERE r.owner_id = u.id OR m.author_id = u.id) AS message_count,
            (SELECT count(*)::int FROM api_keys k WHERE k.user_id = u.id AND k.revoked_at IS NULL) AS key_count,
            (SELECT max(m.created_at) FROM messages m JOIN rooms r ON r.id = m.room_id
               WHERE r.owner_id = u.id OR m.author_id = u.id) AS last_at
     FROM users u ORDER BY u.created_at ASC`
  );
  return Response.json({
    users: rows.map((r: any) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      role: r.role,
      status: r.status,
      createdAt: new Date(r.created_at).toISOString(),
      messageCount: Number(r.message_count) || 0,
      keyCount: Number(r.key_count) || 0,
      lastAt: r.last_at ? new Date(r.last_at).toISOString() : null,
    })),
  });
}
