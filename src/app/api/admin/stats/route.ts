import { currentUser } from "@/lib/auth";
import { one } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user || user.role !== "owner") {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const row = await one<any>(
    `SELECT (SELECT count(*)::int FROM users WHERE status = 'active') AS users,
            (SELECT count(*)::int FROM users WHERE status = 'removed') AS removed,
            (SELECT count(*)::int FROM messages) AS messages,
            (SELECT count(*)::int FROM attachments) AS attachments,
            (SELECT count(*)::int FROM api_keys WHERE revoked_at IS NULL) AS keys,
            (SELECT count(*)::int FROM messages WHERE created_at > now() - interval '1 day') AS last_day`
  );
  return Response.json({
    users: Number(row?.users || 0),
    removed: Number(row?.removed || 0),
    messages: Number(row?.messages || 0),
    attachments: Number(row?.attachments || 0),
    keys: Number(row?.keys || 0),
    lastDay: Number(row?.last_day || 0),
  });
}
