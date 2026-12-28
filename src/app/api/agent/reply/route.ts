import { keyOwner } from "@/lib/agent-keys";
import {
  attachmentFromBridge,
  canRead,
  createMessage,
  getRoom,
  messageContext,
  publicRoom,
} from "@/lib/space";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The agent writes as its owner's agent. Either reply to a message (the reply
 * lands in that message's room) or start a message in a room_id (the public
 * room by default). It can never reach a room its owner cannot read.
 */
export async function POST(req: Request) {
  const user = await keyOwner(req);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }

  const replyTo = String(payload.reply_to || "");
  const requestedRoom = String(payload.room_id || "");

  let room = null;
  if (replyTo) {
    const context = await messageContext(replyTo);
    if (!context) return Response.json({ error: "reply_to not found" }, { status: 404 });
    room = await getRoom(context.roomId);
    if (!room || !canRead(room, user)) {
      return Response.json({ error: "reply_to not found" }, { status: 404 });
    }
    if (requestedRoom && requestedRoom !== room.id) {
      return Response.json(
        { error: "room_id does not match the message's room; the reply goes where the message is" },
        { status: 400 }
      );
    }
  } else {
    room = requestedRoom ? await getRoom(requestedRoom) : await publicRoom();
    if (!room || !canRead(room, user)) {
      return Response.json({ error: "room not found" }, { status: 404 });
    }
  }

  const text = String(payload.text || "").slice(0, 8000);
  const attachments = Array.isArray(payload.attachments)
    ? payload.attachments.map(attachmentFromBridge).filter(Boolean).slice(0, 10)
    : [];

  if (!text.trim() && attachments.length === 0) {
    return Response.json({ error: "empty" }, { status: 400 });
  }

  const name = String(payload.name || "Agent").trim().slice(0, 40) || "Agent";
  const message = await createMessage({
    room,
    authorId: null,
    authorKind: "agent",
    authorName: name,
    body: text,
    replyTo: replyTo || null,
    attachments: attachments as any,
  });

  return Response.json({
    ok: true,
    room_id: room.id,
    room_type: room.kind,
    message,
  });
}
