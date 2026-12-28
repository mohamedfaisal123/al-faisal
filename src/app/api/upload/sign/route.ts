import { getSession } from "@/lib/auth";
import { bridgeIdentity } from "@/lib/keys";
import { objectKey, signedUploadTarget } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The browser asks here before uploading. In Supabase mode it gets a signed URL
 * and uploads straight to storage (no Vercel body-size limit). In local mode it
 * is told to post the file to /api/upload instead.
 */
export async function POST(req: Request) {
  const session = await getSession();
  const bridge = bridgeIdentity(req);
  if (!session && !bridge) {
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
