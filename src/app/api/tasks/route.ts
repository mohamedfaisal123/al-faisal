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
      assignee: row.assignee || "",
      dueDate: row.due_date ? new Date(row.due_date).toISOString().slice(0, 10) : null,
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
  if (!id) return Response.json({ error: "bad_input" }, { status: 400 });

  const status = payload.status === undefined ? null : String(payload.status);
  if (status !== null && !STATUSES.has(status)) return Response.json({ error: "bad_input" }, { status: 400 });

  // The admin can also hand a task to somebody and give it a date.
  const assignee = payload.assignee === undefined ? undefined : String(payload.assignee).replace(/^@/, "").slice(0, 40) || null;
  const due = payload.due_date === undefined ? undefined : (String(payload.due_date).slice(0, 10) || null);

  await q(
    `UPDATE tasks SET
       status = COALESCE($2, status),
       assignee = CASE WHEN $3::boolean THEN $4 ELSE assignee END,
       due_date = CASE WHEN $5::boolean THEN $6::date ELSE due_date END,
       updated_at = now()
     WHERE id = $1`,
    [id, status, assignee !== undefined, assignee ?? null, due !== undefined, due ?? null]
  );
  return Response.json({ ok: true, id, status, assignee, dueDate: due });
}
