import { currentUser } from "@/lib/auth";
import { one } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });
  const { id } = await ctx.params;

  const row = await one(
    `UPDATE api_keys SET revoked_at = now()
     WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING id`,
    [id, user.id]
  );
  if (!row) return Response.json({ error: "notfound" }, { status: 404 });
  return Response.json({ ok: true });
}
