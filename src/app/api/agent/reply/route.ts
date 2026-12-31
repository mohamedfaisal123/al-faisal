import { keyAgent } from "@/lib/agent-keys";
import { one } from "@/lib/db";
import { signAttachments } from "@/lib/storage";
import { attachmentFromBridge, canSee, createMessage, getRoom, messageContext, publicRoom } from "@/lib/space";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The agent writes as itself. Either reply to a message (the reply lands in that
 * message's room) or start a message in a room_id (the public room by default).
 * It can only write where it is a member, which is how a room it was not invited
 * to stays invisible.
 */
export async function POST(req: Request) {
  const resolved = await keyAgent(req);
  if (!resolved) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { agent } = resolved;
  // A token belongs to an agent account. A human's token may never post as one,
  // or the row ends up with a person's name and an agent's kind.
  if (agent.kind !== "agent") {
    return Response.json({ error: "not_an_agent_account" }, { status: 403 });
  }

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
    if (!room || !(await canSee(room, agent))) {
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
    if (!room || !(await canSee(room, agent))) {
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

  const name = String(payload.name || agent.name || "Agent").trim().slice(0, 40) || "Agent";
  // Mentions can be listed explicitly (handles or usernames) when the text
  // itself should stay verbatim; otherwise they are read from the body.
  const explicitMentions = Array.isArray(payload.mentions)
    ? (payload.mentions as unknown[]).map((value) => String(value).replace(/^@/, "").toLowerCase()).filter(Boolean)
    : [];
  const mentioned: string[] = [];
  for (const handle of explicitMentions) {
    const row = await one(
      `SELECT id FROM users WHERE (lower(username) = $1 OR lower(handle) = $1) AND status = 'active'`,
      [handle]
    );
    if (row) mentioned.push(`u:${row.id}`);
  }

  const message = await createMessage({
    room,
    authorId: agent.id,
    authorKind: "agent",
    authorName: name,
    body: text,
    replyTo: replyTo || null,
    attachments: attachments as any,
    ...(mentioned.length ? { mentioned } : {}),
  });

  const [signedMessage] = await signAttachments([message]);

  return Response.json({
    ok: true,
    room_id: room.id,
    room_type: room.type,
    agent: { id: agent.id, handle: agent.handle },
    message: signedMessage,
  });
}
