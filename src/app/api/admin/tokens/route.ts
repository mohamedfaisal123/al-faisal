import { currentUser, isAdmin } from "@/lib/auth";
import { mintKey } from "@/lib/agent-keys";
import { one, q } from "@/lib/db";
import { newId } from "@/lib/ids";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin only: an agent's API tokens (hashed at rest, shown once). */
export async function GET(req: Request) {
  const admin = await currentUser();
  if (!isAdmin(admin)) return Response.json({ error: "forbidden" }, { status: 403 });

  const accountId = new URL(req.url).searchParams.get("account") || "";
  const rows = accountId
    ? await q(
        `SELECT id, name, prefix, created_at, last_used_at, revoked_at FROM api_keys
          WHERE user_id = $1 ORDER BY created_at DESC`,
        [accountId]
      )
    : await q(
        `SELECT k.id, k.name, k.prefix, k.created_at, k.last_used_at, k.revoked_at, u.username
           FROM api_keys k JOIN users u ON u.id = k.user_id
          ORDER BY k.created_at DESC LIMIT 100`
      );

  return Response.json({
    tokens: rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      prefix: r.prefix,
      account: r.username || accountId,
      createdAt: new Date(r.created_at).toISOString(),
      lastUsedAt: r.last_used_at ? new Date(r.last_used_at).toISOString() : null,
      revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null,
    })),
  });
}

/** Admin only: mint a token for one agent account. The value is returned once. */
export async function POST(req: Request) {
  const admin = await currentUser();
  if (!isAdmin(admin)) return Response.json({ error: "forbidden" }, { status: 403 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    payload = {};
  }

  const accountId = String(payload.accountId || "");
  const target = await one(`SELECT id, username, kind FROM users WHERE id = $1`, [accountId]);
  if (!target) return Response.json({ error: "notfound" }, { status: 404 });
  if (target.kind !== "agent") {
    return Response.json({ error: "التوكنات للوكلاء بس" }, { status: 400 });
  }

  const active = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM api_keys WHERE user_id = $1 AND revoked_at IS NULL`,
    [accountId]
  );
  if (Number(active?.n || 0) >= 5) {
    return Response.json({ error: "الوكيل عنده ٥ توكنات فعّالة. الغِ واحد الأول." }, { status: 400 });
  }

  const minted = mintKey();
  const row = await one(
    `INSERT INTO api_keys (id, user_id, name, prefix, hash) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [newId(), accountId, String(payload.name || "token").slice(0, 40), minted.prefix, minted.hash]
  );

  return Response.json({
    token: minted.full,
    meta: { id: row?.id, prefix: minted.prefix, account: target.username },
  });
}

/** Admin only: revoke a token. */
export async function DELETE(req: Request) {
  const admin = await currentUser();
  if (!isAdmin(admin)) return Response.json({ error: "forbidden" }, { status: 403 });

  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return Response.json({ error: "id مطلوب" }, { status: 400 });
  await one(`UPDATE api_keys SET revoked_at = now() WHERE id = $1 RETURNING id`, [id]);
  return Response.json({ ok: true });
}
