import { currentUser } from "@/lib/auth";
import { keyOwner } from "@/lib/agent-keys";
import { objectKey, putObject } from "@/lib/storage";
import { checkFile, storageUsed } from "@/lib/limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: Request) {
  const user = (await currentUser()) || (await keyOwner(req));
  if (!user) {
    return Response.json({ error: "unauth" }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "expected multipart/form-data" }, { status: 400 });
  }

  const file = form.get("file");
  if (!file || typeof file === "string") {
    return Response.json({ error: "missing file field" }, { status: 400 });
  }

  const blob = file as File;
  const verdict = checkFile(blob.name || "file", blob.type || "application/octet-stream", blob.size, await storageUsed());
  if (verdict.error) {
    return Response.json({ error: "file_too_large", kind: verdict.kind, message: verdict.error }, { status: 413 });
  }

  const buffer = Buffer.from(await blob.arrayBuffer());
  const key = objectKey(blob.name || (form.get("name") as string) || "file");
  const mime = blob.type || (form.get("mime") as string) || "application/octet-stream";

  try {
    const stored = await putObject(key, mime, buffer);
    return Response.json({ url: stored.url, name: blob.name || key, mime, size: blob.size });
  } catch (err: any) {
    return Response.json({ error: String(err?.message || err) }, { status: 502 });
  }
}
