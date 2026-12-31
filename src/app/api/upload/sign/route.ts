import { currentUser } from "@/lib/auth";
import { keyOwner } from "@/lib/agent-keys";
import { objectKey, signedUploadTarget } from "@/lib/storage";
import { checkFile, storageUsed } from "@/lib/limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = (await currentUser()) || (await keyOwner(req));
  if (!user) {
    return Response.json({ error: "unauth" }, { status: 401 });
  }

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    payload = {};
  }

  const name = String(payload.name || "file");
  const size = Number(payload.size || 0);
  // The browser sends the size before it uploads, so a file over the limit is
  // refused here with the number, not after a partial upload.
  if (size > 0) {
    const verdict = checkFile(name, String(payload.mime || "application/octet-stream"), size, await storageUsed());
    if (verdict.error) {
      return Response.json({ error: "file_too_large", kind: verdict.kind, message: verdict.error }, { status: 413 });
    }
  }

  const key = objectKey(name);
  try {
    const target = await signedUploadTarget(key);
    if (target.mode === "proxy") {
      return Response.json({ mode: "proxy", key });
    }
    return Response.json({
      mode: "direct",
      key,
      uploadUrl: target.uploadUrl,
    });
  } catch (err: any) {
    return Response.json({ error: String(err?.message || err) }, { status: 502 });
  }
}
