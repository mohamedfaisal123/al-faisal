import { keyOwner } from "@/lib/agent-keys";
import { agentQueue } from "@/lib/space";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await keyOwner(req);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const url = new URL(req.url);
  const sinceRaw = url.searchParams.get("since");
  let since: string | null = null;
  if (sinceRaw) {
    const parsed = new Date(sinceRaw);
    if (Number.isNaN(parsed.getTime())) {
      return Response.json({ error: "invalid_since" }, { status: 400 });
    }
    since = parsed.toISOString();
  }

  const items = await agentQueue(user, since);
  const base = (process.env.APP_URL || "").replace(/\/+$/, "");

  return Response.json({
    now: new Date().toISOString(),
    count: items.length,
    messages: items.map(({ message, roomId, roomType }) => ({
      id: message.id,
      room_id: roomId,
      room_type: roomType,
      owner: { name: user.name },
      space_url: `${base}/space`,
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
