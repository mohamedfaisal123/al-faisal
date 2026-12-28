import { getSession } from "@/lib/auth";
import { bridgeIdentity } from "@/lib/keys";
import { objectKey, putObject } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 100 * 1024 * 1024;

export async function POST(req: Request) {
  const session = await getSession();
  const bridge = bridgeIdentity(req);
  if (!session && !bridge) {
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
  if (blob.size > MAX_BYTES) {
    return Response.json({ error: "file_too_large", maxBytes: MAX_BYTES }, { status: 413 });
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
