import { currentUser } from "@/lib/auth";
import { keyOwner } from "@/lib/agent-keys";
import { objectKey, signedUploadTarget } from "@/lib/storage";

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

  const key = objectKey(String(payload.name || "file"));
  try {
    const target = await signedUploadTarget(key);
    if (target.mode === "proxy") {
      return Response.json({ mode: "proxy", key });
    }
    return Response.json({
      mode: "direct",
      key,
      uploadUrl: target.uploadUrl,
      publicUrl: target.publicUrl,
    });
  } catch (err: any) {
    return Response.json({ error: String(err?.message || err) }, { status: 502 });
  }
}
