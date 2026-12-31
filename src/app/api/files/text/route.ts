import { currentUser, isAdmin } from "@/lib/auth";
import { one } from "@/lib/db";
import { getObjectText, objectKeyFromUrl } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CHARS = 20000;

/**
 * A code file is shown as text inside the message. The reader must be able to
 * see the message it came with, or be the admin, before any bytes are read.
 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const raw = new URL(req.url).searchParams.get("key") || "";
  // The chat hands over a signed URL; the storage key is what we read by.
  const key = objectKeyFromUrl(raw) || raw;
  if (!key) return Response.json({ error: "no_key" }, { status: 400 });

  if (!isAdmin(user)) {
    const allowed = await one(
      `SELECT 1 AS ok FROM attachments a
         JOIN messages m ON m.id = a.message_id
         JOIN room_members rm ON rm.room_id = m.room_id AND rm.member_kind = 'user' AND rm.member_id = $1
        WHERE a.url = $2 LIMIT 1`,
      [user.id, key]
    );
    const inLibrary = await one(`SELECT 1 AS ok FROM library_files WHERE key = $1 LIMIT 1`, [key]);
    if (!allowed && !inLibrary) return Response.json({ error: "not_found" }, { status: 404 });
  }

  const text = await getObjectText(key, MAX_CHARS);
  if (text === null) return Response.json({ error: "not_text" }, { status: 415 });
  return Response.json({ text, truncated: text.length >= MAX_CHARS });
}
