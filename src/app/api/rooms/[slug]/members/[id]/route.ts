import { getSession } from "@/lib/auth";
import { one } from "@/lib/db";
import { accessRoom, listMembers } from "@/lib/rooms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ slug: string; id: string }> }
) {
  const { slug, id } = await ctx.params;
  const session = await getSession();
  const access = await accessRoom(slug, session);
  if (!access.ok) {
    return Response.json({ error: access.reason }, { status: access.status });
  }
  if (access.member.role !== "owner") {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }

  const target = await one(`SELECT * FROM members WHERE id = $1 AND room_id = $2`, [
    id,
    access.room.id,
  ]);
  if (!target) return Response.json({ error: "notfound" }, { status: 404 });
  if (target.role === "owner") {
    return Response.json({ error: "cannot_remove_owner" }, { status: 400 });
  }

  await one(`UPDATE members SET removed_at = now() WHERE id = $1 RETURNING *`, [id]);

  return Response.json({ ok: true, members: await listMembers(access.room.id) });
}
