import { one, dbMode, ensureMigrated } from "@/lib/db";
import { storageMode } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  await ensureMigrated();
  const counts = await one<any>(
    `SELECT (SELECT count(*)::int FROM users) AS users,
            (SELECT count(*)::int FROM messages) AS messages,
            (SELECT count(*)::int FROM attachments) AS attachments,
            (SELECT count(*)::int FROM api_keys) AS keys`
  );
  return Response.json({
    ok: true,
    database: dbMode(),
    storage: storageMode(),
    counts: {
      users: Number(counts?.users || 0),
      messages: Number(counts?.messages || 0),
      attachments: Number(counts?.attachments || 0),
      keys: Number(counts?.keys || 0),
    },
    time: new Date().toISOString(),
  });
}
