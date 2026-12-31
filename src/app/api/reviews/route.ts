import { currentUser, isAdmin } from "@/lib/auth";
import { keyAgent } from "@/lib/agent-keys";
import { newId } from "@/lib/ids";
import { one, q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES = new Set(["open", "done", "declined"]);

function shape(row: any) {
  return {
    id: row.id,
    title: row.title,
    target: row.target || "",
    note: row.note || "",
    requestedBy: row.requested_by || "",
    reviewer: row.reviewer || "",
    status: row.status,
    createdAt: new Date(row.created_at).toISOString(),
    resolvedAt: row.resolved_at ? new Date(row.resolved_at).toISOString() : null,
  };
}

/** Review requests: what needs a second pair of eyes, on what, from whom. */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const rows = await q(
    `SELECT * FROM reviews
      ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, created_at DESC LIMIT 200`
  );
  return Response.json({ reviews: rows.map(shape) });
}

export async function POST(req: Request) {
  const user = await currentUser();
  const agent = user ? null : await keyAgent(req);
  if (!user && !agent) return Response.json({ error: "unauthorized" }, { status: 401 });

  const payload = await req.json().catch(() => ({}));
  const title = String(payload.title || "").trim().slice(0, 140);
  if (!title) return Response.json({ error: "no_title" }, { status: 400 });

  const id = newId();
  const requestedBy = user ? user.name : agent?.agent.name || "agent";
  await q(
    `INSERT INTO reviews (id, title, target, note, requested_by, reviewer)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      id,
      title,
      String(payload.target || "").slice(0, 200) || null,
      String(payload.note || "").slice(0, 500) || null,
      requestedBy,
      String(payload.reviewer || "").replace(/^@/, "").slice(0, 40) || null,
    ]
  );
  return Response.json({ ok: true, review: { id, title, requestedBy } });
}

/** The reviewer named on the request, or the admin, closes it. */
export async function PATCH(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const payload = await req.json().catch(() => ({}));
  const id = String(payload.id || "");
  const status = String(payload.status || "");
  if (!id || !STATUSES.has(status)) return Response.json({ error: "bad_request" }, { status: 400 });

  const row = await one(`SELECT reviewer, requested_by FROM reviews WHERE id = $1`, [id]);
  if (!row) return Response.json({ error: "not_found" }, { status: 404 });

  const handle = (user.handle || "").toLowerCase();
  const allowed =
    isAdmin(user) ||
    String(row.reviewer || "").toLowerCase() === handle ||
    String(row.requested_by || "") === user.name;
  if (!allowed) return Response.json({ error: "forbidden" }, { status: 403 });

  await q(`UPDATE reviews SET status = $1, resolved_at = CASE WHEN $1 = 'open' THEN NULL ELSE now() END WHERE id = $2`, [status, id]);
  return Response.json({ ok: true, id, status });
}
