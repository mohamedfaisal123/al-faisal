import { currentUser } from "@/lib/auth";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES = new Set(["open", "doing", "done"]);

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });
  const rows = await q(`SELECT * FROM tasks ORDER BY position, code`);
  return Response.json({
    tasks: (rows as any[]).map((row) => ({
      id: row.id,
      code: row.code,
      title: row.title,
      owner: row.owner,
      status: row.status,
      kind: row.kind || "team",
      branch: row.branch,
      note: row.note,
      updatedAt: new Date(row.updated_at).toISOString(),
    })),
  });
}

/** Only the admin moves a task between columns. */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });
  if (user.role !== "admin") return Response.json({ error: "forbidden" }, { status: 403 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }
  const id = String(payload.id || "");
  const status = String(payload.status || "");
  if (!id || !STATUSES.has(status)) return Response.json({ error: "bad_input" }, { status: 400 });

  await q(`UPDATE tasks SET status = $2, updated_at = now() WHERE id = $1`, [id, status]);
  return Response.json({ ok: true, id, status });
}
