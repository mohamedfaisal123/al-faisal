import { getSession } from "@/lib/auth";
import { accessRoom, createMessage, loadMessages } from "@/lib/rooms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const slug = url.searchParams.get("slug") || "";
  const afterRaw = url.searchParams.get("after");
  const beforeRaw = url.searchParams.get("before");
  const limitRaw = url.searchParams.get("limit");

  const session = await getSession();
  const access = await accessRoom(slug, session);
  if (!access.ok) {
    return Response.json({ error: access.reason }, { status: access.status });
  }

  const limit = limitRaw ? Number(limitRaw) : 30;
  const messages = await loadMessages({
    roomId: access.room.id,
    after: afterRaw !== null && afterRaw !== "" ? Number(afterRaw) : undefined,
    before: beforeRaw !== null && beforeRaw !== "" ? Number(beforeRaw) : undefined,
    limit,
  });

  return Response.json({
    messages,
    hasMore: messages.length >= Math.min(Math.max(limit || 30, 1), 100),
    lastSeq: messages.length ? messages[messages.length - 1].seq : null,
  });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return Response.json({ error: "unauth" }, { status: 401 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }

  const slug = String(payload.slug || "");
  const access = await accessRoom(slug, session);
  if (!access.ok) {
    return Response.json({ error: access.reason }, { status: access.status });
  }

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
    room: access.room,
    author: { email: access.member.email, name: access.member.name, kind: "user" },
    body,
    replyTo: typeof payload.replyTo === "string" ? payload.replyTo : null,
    attachments,
  });

  return Response.json({ message });
}
