import { currentUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { agentByOwner } from "@/lib/agents";
import { canSee, createMessage, getRoom, loadMessages, publicRoom } from "@/lib/space";
import { signAttachments } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  // Access comes from membership (admins see everything). A room you are not in
  // does not exist for you.
  if (!(await canSee(room, user))) {
    return Response.json({ error: "notfound" }, { status: 404 });
  }

  const messages = await loadMessages({
    roomId: room.id,
    after: afterRaw ? Number(afterRaw) : undefined,
    before: beforeRaw ? Number(beforeRaw) : undefined,
    limit,
  });

  const signed = await signAttachments(messages);

  // Opening a room reads it: remember where this account stopped so the unread
  // counter starts from here next time.
  const newest = messages.reduce((max, m) => Math.max(max, m.seq), 0);
  if (newest > 0) {
    await q(
      `UPDATE room_members SET last_read_seq = GREATEST(last_read_seq, $3)
        WHERE room_id = $1 AND member_kind = 'user' AND member_id = $2`,
      [room.id, user.id, newest]
    );
  }

  return Response.json({
    room: { id: room.id, type: room.type, title: room.title, description: room.description },
    messages: signed,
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
  if (!(await canSee(room, user))) {
    return Response.json({ error: "notfound" }, { status: 404 });
  }

  const body = String(payload.body || "").slice(0, 8000);
  const attachments = Array.isArray(payload.attachments) ? payload.attachments.slice(0, 10) : [];
  if (!body.trim() && attachments.length === 0) {
    return Response.json({ error: "empty" }, { status: 400 });
  }

  const replyTo = payload.replyTo ? String(payload.replyTo) : null;
  const message = await createMessage({
    room,
    authorId: user.id,
    authorKind: "user",
    authorName: user.name,
    body,
    replyTo,
    attachments,
  });

  // Who should be notified: people by id, agents by id, never the author.
  const agent = await agentByOwner(user.id);
  const people = message.mentioned
    .filter((ref) => ref.startsWith("u:"))
    .map((ref) => ref.slice(2))
    .filter((id) => id !== user.id);
  const agents = message.mentioned
    .filter((ref) => ref.startsWith("a:"))
    .map((ref) => ref.slice(2))
    .filter((id) => id !== agent?.id);

  const [signedMessage] = await signAttachments([message]);

  return Response.json({
    message: signedMessage,
    room_id: room.id,
    room_type: room.type,
    notified: { people, agents },
  });
}
