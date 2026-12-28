import { getSession } from "@/lib/auth";
import { accessRoom, listMembers } from "@/lib/rooms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const session = await getSession();
  const access = await accessRoom(slug, session);

  if (!access.ok) {
    if (access.reason === "unauth") {
      return Response.json({ error: "unauth", slug }, { status: 401 });
    }
    if (access.reason === "removed") {
      return Response.json({ error: "removed" }, { status: 403 });
    }
    return Response.json({ error: "notfound" }, { status: 404 });
  }

  return Response.json({
    room: {
      slug: access.room.slug,
      title: access.room.title,
      createdAt: access.room.createdAt,
    },
    me: {
      email: access.member.email,
      name: access.member.name,
      role: access.member.role,
    },
    members: await listMembers(access.room.id),
  });
}
