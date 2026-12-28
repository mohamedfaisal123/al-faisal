import { currentUser } from "@/lib/auth";
import { q } from "@/lib/db";
import { agentByOwner } from "@/lib/agents";
import type { DirectoryAgent, DirectoryUser } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Everyone on the site, live: people and their agents. The mention picker and
 * the directory read from here, so a new signup shows up for everyone at once.
 */
export async function GET(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  const term = (new URL(req.url).searchParams.get("q") || "").trim().toLowerCase();

  const peopleRows = await q(
    `SELECT id, name, email, handle FROM users WHERE status = 'active' ORDER BY name`
  );
  const agentRows = await q(
    `SELECT a.id, a.name, a.handle, a.owner_id, u.name AS owner_name
       FROM agents a JOIN users u ON u.id = a.owner_id
      WHERE u.status = 'active'
      ORDER BY u.name`
  );

  const matches = (fields: (string | null | undefined)[]) =>
    !term || fields.some((f) => (f || "").toLowerCase().includes(term));

  const people: DirectoryUser[] = peopleRows
    .filter((row: any) => matches([row.name, row.email, row.handle]))
    .map((row: any) => ({
      kind: "user",
      id: row.id,
      name: row.name,
      email: row.email,
      handle: row.handle || "",
      isSelf: row.id === user.id,
    }));

  const agents: DirectoryAgent[] = agentRows
    .filter((row: any) => matches([row.name, row.handle, row.owner_name]))
    .map((row: any) => ({
      kind: "agent",
      id: row.id,
      name: row.name,
      handle: row.handle,
      ownerId: row.owner_id,
      ownerName: row.owner_name,
      isOwn: row.owner_id === user.id,
    }));

  const own = await agentByOwner(user.id);

  return Response.json({
    people,
    agents,
    me: { id: user.id, name: user.name, handle: user.handle, agent: own },
  });
}
