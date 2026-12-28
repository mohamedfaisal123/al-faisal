import { bridgeIdentity } from "@/lib/keys";
import { getMessageById, getRoomById, attachmentFromBridge, createMessage } from "@/lib/rooms";
import { one } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Muse and Instinct both reply here, each with its own key. */
export async function POST(req: Request) {
  const identity = bridgeIdentity(req);
  if (!identity) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }

  const replyTo = String(payload.reply_to || "");
  if (!replyTo) return Response.json({ error: "reply_to is required" }, { status: 400 });

  const original = await getMessageById(replyTo);
  if (!original) return Response.json({ error: "reply_to not found" }, { status: 404 });

  const row = await one(`SELECT room_id FROM messages WHERE id = $1`, [replyTo]);
  const room = row ? await getRoomById(row.room_id) : null;
  if (!room) return Response.json({ error: "room not found" }, { status: 404 });

  const text = String(payload.text || "").slice(0, 8000);
  const attachments = Array.isArray(payload.attachments)
    ? payload.attachments.map(attachmentFromBridge).filter(Boolean).slice(0, 10)
    : [];

  if (!text.trim() && attachments.length === 0) {
    return Response.json({ error: "empty" }, { status: 400 });
  }

  const message = await createMessage({
    room,
    author:
      identity === "muse"
        ? { email: "muse@al-faisal.local", name: "Muse", kind: "muse" }
        : { email: "instinct@al-faisal.local", name: "Instinct", kind: "instinct" },
    body: text,
    replyTo,
    attachments: attachments as any,
  });

  return Response.json({ ok: true, message });
}
