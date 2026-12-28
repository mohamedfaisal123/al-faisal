import { currentUser } from "@/lib/auth";
import { one } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const admin = await currentUser();
  if (!admin || admin.role !== "owner") {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  const { id } = await ctx.params;
  if (id === admin.id) {
    return Response.json({ error: "لا يمكنك إيقاف حسابك أنت." }, { status: 400 });
  }

  const row = await one(
    `UPDATE users SET status = 'removed', removed_at = now()
     WHERE id = $1 AND status = 'active' RETURNING id`,
    [id]
  );
  if (!row) return Response.json({ error: "notfound" }, { status: 404 });

  await one(
    `UPDATE api_keys SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL RETURNING id`,
    [id]
  );
  return Response.json({ ok: true });
}
