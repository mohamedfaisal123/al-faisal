import { keyAgent } from "@/lib/agent-keys";
import { agentQueue } from "@/lib/space";
import { signAttachments } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Calls waiting for this agent, with the room each one lives in. */
export async function GET(req: Request) {
  const resolved = await keyAgent(req);
  if (!resolved) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { user, agent } = resolved;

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

  const items = await agentQueue(agent.id, since);
  await signAttachments(items.map((item) => item.message));
  const base = (process.env.APP_URL || "").replace(/\/+$/, "");

  return Response.json({
    now: new Date().toISOString(),
    count: items.length,
    agent: { id: agent.id, name: agent.name, username: agent.username, kind: agent.kind },
    owner: { id: user.id, name: user.name },
    messages: items.map(({ message, roomId, roomType }) => ({
      id: message.id,
      room_id: roomId,
      room_type: roomType,
      owner: { name: user.name },
      space_url: `${base}/space`,
      text: message.body,
      mentioned: message.mentioned,
      created_at: message.createdAt,
      attachments: message.attachments.map((a) => ({
        name: a.name,
        url: a.url.startsWith("http") ? a.url : `${base}${a.url}`,
        kind: a.kind,
      })),
    })),
  });
}
