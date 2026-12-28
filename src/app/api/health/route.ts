import { one, dbMode } from "@/lib/db";
import { mailConfigured } from "@/lib/mail";
import { storageMode } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const counts = await one<any>(
    `SELECT (SELECT count(*) FROM rooms) AS rooms,
            (SELECT count(*) FROM messages) AS messages,
            (SELECT count(*) FROM attachments) AS attachments,
            (SELECT count(*) FROM members) AS members`
  );
  return Response.json({
    ok: true,
    database: dbMode(),
    storage: storageMode(),
    mail: mailConfigured() ? "configured" : "not_configured",
    keys: {
      muse: Boolean((process.env.MUSE_KEY || "").trim()),
      instinct: Boolean((process.env.INSTINCT_KEY || "").trim()),
    },
    counts: {
      rooms: Number(counts?.rooms || 0),
      messages: Number(counts?.messages || 0),
      attachments: Number(counts?.attachments || 0),
      members: Number(counts?.members || 0),
    },
    time: new Date().toISOString(),
  });
}
