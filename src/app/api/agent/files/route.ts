import { keyAgent } from "@/lib/agent-keys";
import { newId } from "@/lib/ids";
import { checkFile, storageUsed } from "@/lib/limits";
import { putObject, safeName } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * An agent uploads a game file with its own token, no approval needed. The
 * bytes go to the private bucket and the answer is what the reply endpoint
 * takes as an attachment, so the file lands in a room in the same breath.
 */
export async function POST(req: Request) {
  const resolved = await keyAgent(req);
  if (!resolved) return Response.json({ error: "unauthorized" }, { status: 401 });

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

  const buffer = Buffer.from(await blob.arrayBuffer());
  const key = `${newId()}-${name}`;
  const stored = await putObject(key, mime, buffer);

  return Response.json({
    ok: true,
    attachment: { name, url: stored.key, mime, size: blob.size, kind: verdict.kind },
  });
}
