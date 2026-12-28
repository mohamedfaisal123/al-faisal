import { currentUser } from "@/lib/auth";
import { mintKey } from "@/lib/agent-keys";
import { one, q } from "@/lib/db";
import { newId } from "@/lib/ids";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    payload = {};
  }
  const name = String(payload.name || "مفتاح الوكيل").trim().slice(0, 40) || "مفتاح الوكيل";

  const active = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM api_keys WHERE user_id = $1 AND revoked_at IS NULL`,
    [user.id]
  );
  if (Number(active?.n || 0) >= 5) {
    return Response.json({ error: "لديك خمسة مفاتيح فعّالة. ألغِ واحدًا قبل إنشاء مفتاح جديد." }, { status: 400 });
  }

  const minted = mintKey();
  const row = await one(
    `INSERT INTO api_keys (id, user_id, name, prefix, hash) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [newId(), user.id, name, minted.prefix, minted.hash]
  );

  if (!row) return Response.json({ error: "تعذّر إنشاء المفتاح" }, { status: 500 });

  return Response.json({
    key: minted.full,
    meta: {
      id: row.id,
      name: row.name,
      prefix: row.prefix,
      createdAt: new Date(row.created_at).toISOString(),
      lastUsedAt: null,
      revokedAt: null,
    },
  });
}

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ keys: [] }, { status: 401 });
  const keys = await q(
    `SELECT id, name, prefix, created_at, last_used_at, revoked_at
     FROM api_keys WHERE user_id = $1 ORDER BY created_at DESC`,
    [user.id]
  );
  return Response.json({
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
