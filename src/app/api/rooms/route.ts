import { currentUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { privateRoom, publicRoom } from "@/lib/space";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  const shared = await publicRoom();
  const mine = await privateRoom(user);

  const counts = await one<any>(
    `SELECT (SELECT count(*)::int FROM messages WHERE room_id = $1) AS pub,
            (SELECT count(*)::int FROM messages WHERE room_id = $2) AS priv`,
    [shared.id, mine.id]
  );

  return Response.json({
    rooms: [
      { id: shared.id, kind: "public", title: "العامة", messageCount: Number(counts?.pub || 0) },
      { id: mine.id, kind: "private", title: "رومي", messageCount: Number(counts?.priv || 0) },
    ],
  });
}
