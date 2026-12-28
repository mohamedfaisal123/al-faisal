import { bridgeIdentity } from "@/lib/keys";
import { museQueue } from "@/lib/rooms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Muse bridge: messages that mention @muse and have no Muse reply yet. */
export async function GET(req: Request) {
  if (bridgeIdentity(req) !== "muse") {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const since = url.searchParams.get("since");
  const room = url.searchParams.get("room");

  let sinceIso: string | null = null;
  if (since) {
    const parsed = new Date(since);
    if (Number.isNaN(parsed.getTime())) {
      return Response.json({ error: "invalid_since" }, { status: 400 });
    }
    sinceIso = parsed.toISOString();
  }

  const rows = await museQueue(sinceIso, room);
  const base = (process.env.APP_URL || "").replace(/\/+$/, "");

  return Response.json({
    now: new Date().toISOString(),
    count: rows.length,
    messages: rows.map(({ message, room: r }) => ({
      id: message.id,
      room: r,
      room_url: `${base}/room/${r.slug}`,
      author: message.author,
      text: message.body,
      created_at: message.createdAt,
      attachments: message.attachments.map((a) => ({
        name: a.name,
        url: a.url.startsWith("http") ? a.url : `${base}${a.url}`,
        kind: a.kind,
      })),
    })),
  });
}
