import { currentUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { signedUrlFor, storageMode } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** A library version downloads through a short-lived signed URL, never a public link. */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id") || "";
  const row = await one(`SELECT key FROM library_files WHERE id = $1`, [id]);
  if (!row) return Response.json({ error: "not_found" }, { status: 404 });
  const key = String(row.key);
  const url = storageMode() === "supabase" ? await signedUrlFor(key) : `/api/files/${encodeURIComponent(key)}`;
  return Response.redirect(url, 302);
}
