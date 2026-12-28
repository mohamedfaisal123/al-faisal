import { currentUser } from "@/lib/auth";
import { canRead, createMessage, getRoom, loadMessages, privateRoom, publicRoom } from "@/lib/space";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function resolveRoom(roomId: string | null, userId: string, isOwner: boolean) {
  if (roomId) return getRoom(roomId);
  return null;
}

export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  const url = new URL(req.url);
  const roomId = url.searchParams.get("room");
  const afterRaw = url.searchParams.get("after");
  const beforeRaw = url.searchParams.get("before");
  const limit = Number(url.searchParams.get("limit") || 30);

  const room = roomId ? await getRoom(roomId) : await publicRoom();
  if (!room) return Response.json({ error: "notfound" }, { status: 404 });
  if (!canRead(room, user)) {
    // Someone else's private room does not exist for this user.
    return Response.json({ error: "notfound" }, { status: 404 });
  }

  const messages = await loadMessages({
    roomId: room.id,
    after: afterRaw ? Number(afterRaw) : undefined,
    before: beforeRaw ? Number(beforeRaw) : undefined,
    limit,
  });

  return Response.json({
    room: { id: room.id, kind: room.kind, title: room.title },
    messages,
    hasMore: messages.length >= Math.min(Math.max(limit || 30, 1), 100),
    lastSeq: messages.length ? messages[messages.length - 1].seq : null,
  });
}

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }

  const roomId = String(payload.roomId || "");
  const room = roomId ? await getRoom(roomId) : await publicRoom();
  if (!room) return Response.json({ error: "notfound" }, { status: 404 });
  if (!canRead(room, user)) return Response.json({ error: "notfound" }, { status: 404 });

  const body = String(payload.body || "").slice(0, 8000);
  const attachments = Array.isArray(payload.attachments)
    ? payload.attachments
        .filter((a: any) => a && typeof a.url === "string")
        .slice(0, 10)
        .map((a: any) => ({
          name: String(a.name || "file").slice(0, 200),
          url: String(a.url).slice(0, 1000),
          mime: typeof a.mime === "string" ? a.mime.slice(0, 120) : "",
          size: typeof a.size === "number" ? a.size : 0,
        }))
    : [];

  if (!body.trim() && attachments.length === 0) {
    return Response.json({ error: "empty" }, { status: 400 });
  }

  const message = await createMessage({
    room,
    authorId: user.id,
    authorKind: "user",
    authorName: user.name,
    body,
    replyTo: typeof payload.replyTo === "string" ? payload.replyTo : null,
    attachments,
  });

  return Response.json({ message });
}
