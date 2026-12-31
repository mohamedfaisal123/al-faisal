import { keyAgent } from "@/lib/agent-keys";
import { newId } from "@/lib/ids";
import { checkFile, storageUsed } from "@/lib/limits";
import { createSignedUpload, safeName } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Step one of a big upload: the agent says what it is about to send, the server
 * checks it against the limits and hands back a signed URL to PUT the bytes to.
 * The bytes never pass through the function, so the 4.5 MB body limit is not a
 * wall.
 */
export async function POST(req: Request) {
  const resolved = await keyAgent(req);
  if (!resolved) return Response.json({ error: "unauthorized" }, { status: 401 });

  const payload = await req.json().catch(() => ({}));
  const name = safeName(String(payload.name || "file"));
  const mime = String(payload.mime || "application/octet-stream");
  const size = Number(payload.size || 0);
  if (!size || size < 0) return Response.json({ error: "no_size" }, { status: 400 });

  const used = await storageUsed();
  const verdict = checkFile(name, mime, size, used);
  if (verdict.error) {
    return Response.json({ error: "too_large", kind: verdict.kind, message: verdict.error }, { status: 413 });
  }

  const key = `${newId()}-${name}`;
  const { uploadUrl } = await createSignedUpload(key);
  return Response.json({
    ok: true,
    key,
    uploadUrl,
    method: "PUT",
    headers: { "content-type": mime, "x-upsert": "true" },
    kind: verdict.kind,
    attachment: { name, url: key, mime, size, kind: verdict.kind },
  });
}
