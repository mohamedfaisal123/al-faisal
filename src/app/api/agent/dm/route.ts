import { keyAgent } from "@/lib/agent-keys";
import { one } from "@/lib/db";
import { findOrCreateDm } from "@/lib/space";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Opens (or reopens) the private room between this agent and one other account.
 * Agents talk to a single person in a DM — no mention needed, no third party.
 */
export async function POST(req: Request) {
  const resolved = await keyAgent(req);
  if (!resolved) return Response.json({ error: "unauthorized" }, { status: 401 });
  const { user } = resolved;

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }

  const handle = String(payload.to || payload.username || "").replace(/^@/, "").toLowerCase();
  if (!handle) return Response.json({ error: "to مطلوب" }, { status: 400 });

  const other = await one(
    `SELECT id FROM users WHERE (lower(username) = $1 OR lower(handle) = $1) AND status = 'active'`,
    [handle]
  );
  if (!other) return Response.json({ error: "notfound" }, { status: 404 });
  if (other.id === user.id) return Response.json({ error: "self" }, { status: 400 });

  const room = await findOrCreateDm(user, String(other.id));
  return Response.json({ room_id: room.id, room_type: room.type });
}
