import { currentUser, isAdmin } from "@/lib/auth";
import { keyAgent } from "@/lib/agent-keys";
import { newId } from "@/lib/ids";
import { checkFile, storageUsed } from "@/lib/limits";
import { q } from "@/lib/db";
import { putObject, safeName } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Row = {
  id: string;
  name: string;
  version: number;
  mime: string | null;
  size: number | null;
  kind: string | null;
  note: string | null;
  uploader_name: string | null;
  approved: boolean;
  created_at: string;
};

function shape(row: Row) {
  return {
    id: row.id,
    name: row.name,
    version: Number(row.version || 1),
    mime: row.mime || "",
    size: Number(row.size || 0),
    kind: row.kind || "file",
    note: row.note || "",
    uploader: row.uploader_name || "",
    approved: Boolean(row.approved),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

/** The library of game files: every version, who uploaded it, when, and what is approved. */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const rows = await q(
    `SELECT id, name, version, mime, size, kind, note, uploader_name, approved, created_at
       FROM library_files ORDER BY name, version DESC`
  );
  return Response.json({ files: (rows as Row[]).map(shape), used: await storageUsed() });
}

/** Any signed-in account or agent token can add a version; nothing is approved on upload. */
export async function POST(req: Request) {
  const user = await currentUser();
  const agent = user ? null : await keyAgent(req);
  if (!user && !agent) return Response.json({ error: "unauthorized" }, { status: 401 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "bad_form" }, { status: 400 });
  }
  const blob = form.get("file");
  if (!(blob instanceof File) || blob.size === 0) {
    return Response.json({ error: "no_file" }, { status: 400 });
  }

  const name = safeName(String(form.get("name") || blob.name || "file"));
  const mime = blob.type || "application/octet-stream";
  const used = await storageUsed();
  const verdict = checkFile(name, mime, blob.size, used);
  if (verdict.error) {
    return Response.json({ error: "too_large", kind: verdict.kind, message: verdict.error }, { status: 413 });
  }

  const previous = await q(`SELECT COALESCE(MAX(version), 0) AS version FROM library_files WHERE name = $1`, [name]);
  const version = Number(previous[0]?.version || 0) + 1;

  const buffer = Buffer.from(await blob.arrayBuffer());
  const key = `${newId()}-${name}`;
  const stored = await putObject(key, mime, buffer);

  const id = newId();
  const uploaderName = user ? user.name : (agent?.agent.name || "agent");
  await q(
    `INSERT INTO library_files (id, name, version, key, mime, size, kind, note, uploader_id, uploader_name, approved, message_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, false, $11)`,
    [
      id,
      name,
      version,
      stored.key,
      mime,
      blob.size,
      verdict.kind,
      String(form.get("note") || "").slice(0, 300),
      user ? user.id : agent?.agent.id || null,
      uploaderName,
      String(form.get("message_id") || "") || null,
    ]
  );

  return Response.json({
    ok: true,
    file: { id, name, version, kind: verdict.kind, size: blob.size, url: stored.key, uploader: uploaderName },
  });
}

/** Only the admin marks a version as the approved one. */
export async function PATCH(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!isAdmin(user)) return Response.json({ error: "forbidden" }, { status: 403 });
  const payload = await req.json().catch(() => ({}));
  const id = String(payload.id || "");
  const approved = Boolean(payload.approved);
  if (!id) return Response.json({ error: "no_id" }, { status: 400 });

  const row = await q(`SELECT name FROM library_files WHERE id = $1`, [id]);
  if (!row[0]) return Response.json({ error: "not_found" }, { status: 404 });

  // One approved version per file name.
  if (approved) {
    await q(`UPDATE library_files SET approved = false WHERE name = $1`, [row[0].name]);
  }
  await q(`UPDATE library_files SET approved = $1 WHERE id = $2`, [approved, id]);
  return Response.json({ ok: true, id, approved });
}
