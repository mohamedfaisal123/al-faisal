import { currentUser } from "@/lib/auth";
import { keyAgent } from "@/lib/agent-keys";
import { newId } from "@/lib/ids";
import { q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PLATFORMS = new Set(["android", "web", "windows", "linux", "mac", "other"]);
const STATUSES = new Set(["success", "failed", "running"]);

function shape(row: any) {
  return {
    id: row.id,
    version: row.version,
    platform: row.platform,
    status: row.status,
    commitSha: row.commit_sha || "",
    note: row.note || "",
    size: Number(row.size || 0),
    fileKey: row.file_key || "",
    builtBy: row.built_by || "",
    createdAt: new Date(row.created_at).toISOString(),
  };
}

/** Every build the team recorded: version, platform, whether it worked, and the file. */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const rows = await q(`SELECT * FROM builds ORDER BY created_at DESC LIMIT 200`);
  return Response.json({ builds: rows.map(shape) });
}

/** A person or an agent records a build. Nothing is invented: the fields are theirs. */
export async function POST(req: Request) {
  const user = await currentUser();
  const agent = user ? null : await keyAgent(req);
  if (!user && !agent) return Response.json({ error: "unauthorized" }, { status: 401 });

  const payload = await req.json().catch(() => ({}));
  const version = String(payload.version || "").trim().slice(0, 40);
  if (!version) return Response.json({ error: "no_version" }, { status: 400 });

  const platform = PLATFORMS.has(String(payload.platform)) ? String(payload.platform) : "other";
  const status = STATUSES.has(String(payload.status)) ? String(payload.status) : "success";
  const builtBy = user ? user.name : agent?.agent.name || "agent";

  const id = newId();
  await q(
    `INSERT INTO builds (id, version, platform, status, commit_sha, note, size, file_key, built_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [
      id,
      version,
      platform,
      status,
      String(payload.commit_sha || payload.commit || "").slice(0, 40) || null,
      String(payload.note || "").slice(0, 500) || null,
      Number(payload.size || 0) || 0,
      String(payload.file_key || payload.url || "") || null,
      builtBy,
    ]
  );
  return Response.json({ ok: true, build: { id, version, platform, status, builtBy } });
}
