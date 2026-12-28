import { currentUser, mapUser } from "@/lib/auth";
import { one, q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ user: null, keys: [] }, { status: 401 });
  const keys = await q(
    `SELECT id, name, prefix, created_at, last_used_at, revoked_at
     FROM api_keys WHERE user_id = $1 ORDER BY created_at DESC`,
    [user.id]
  );
  return Response.json({
    user,
    keys: keys.map((k: any) => ({
      id: k.id,
      name: k.name,
      prefix: k.prefix,
      createdAt: new Date(k.created_at).toISOString(),
      lastUsedAt: k.last_used_at ? new Date(k.last_used_at).toISOString() : null,
      revokedAt: k.revoked_at ? new Date(k.revoked_at).toISOString() : null,
    })),
  });
}

export async function PATCH(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    payload = {};
  }

  const fields: string[] = [];
  const values: unknown[] = [];
  if (typeof payload.name === "string") {
    const name = payload.name.trim().replace(/\s+/g, " ").slice(0, 60);
    if (!name) return Response.json({ error: "الاسم لا يمكن أن يكون فارغًا" }, { status: 400 });
    fields.push(`name = $${fields.length + 1}`);
    values.push(name);
  }
  if (typeof payload.notif === "boolean") {
    fields.push(`notif = $${fields.length + 1}`);
    values.push(payload.notif);
  }
  if (!fields.length) return Response.json({ error: "لا يوجد تغيير" }, { status: 400 });

  values.push(user.id);
  const row = await one(
    `UPDATE users SET ${fields.join(", ")} WHERE id = $${values.length} RETURNING *`,
    values
  );
  return Response.json({ ok: true, user: row ? mapUser(row) : null });
}
