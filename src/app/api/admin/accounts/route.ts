import { currentUser, isAdmin, mapUser } from "@/lib/auth";
import { ensureMigrated, one, q } from "@/lib/db";
import { newId } from "@/lib/ids";
import { hashPassword, isStrongEnough, isUsername, normalizeUsername } from "@/lib/passwords";
import { addMember, publicRoom } from "@/lib/space";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Admin only: the list of accounts. */
export async function GET() {
  const user = await currentUser();
  if (!isAdmin(user)) return Response.json({ error: "forbidden" }, { status: 403 });

  const rows = await q(
    `SELECT u.id, u.name, u.username, u.kind, u.role, u.status, u.created_at,
            (SELECT count(*)::int FROM api_keys k WHERE k.user_id = u.id AND k.revoked_at IS NULL) AS key_count,
            (SELECT max(m.created_at) FROM messages m WHERE m.author_id = u.id) AS last_at,
            (SELECT count(*)::int FROM messages m WHERE m.author_id = u.id) AS message_count
       FROM users u ORDER BY u.kind, u.created_at`
  );

  return Response.json({
    accounts: rows.map((r: any) => ({
      id: r.id,
      name: r.name,
      username: r.username || "",
      kind: r.kind === "agent" ? "agent" : "user",
      role: r.role === "admin" ? "admin" : "member",
      status: r.status,
      createdAt: new Date(r.created_at).toISOString(),
      keyCount: Number(r.key_count) || 0,
      messageCount: Number(r.message_count) || 0,
      lastAt: r.last_at ? new Date(r.last_at).toISOString() : null,
    })),
  });
}

/** Admin only: create an agent account or a user account. */
export async function POST(req: Request) {
  const admin = await currentUser();
  if (!isAdmin(admin)) return Response.json({ error: "forbidden" }, { status: 403 });
  await ensureMigrated();

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    payload = {};
  }

  const kind = payload.kind === "agent" ? "agent" : "user";
  const name = String(payload.name || "").trim().slice(0, 60);
  const username = normalizeUsername(String(payload.username || ""));
  const password = String(payload.password || "");

  if (!name) return Response.json({ error: "اكتب الاسم" }, { status: 400 });
  if (!isUsername(username)) {
    return Response.json({ error: "اليوزرنيم لازم ٣ حروف على الأقل وبحروف إنجليزية وأرقام" }, { status: 400 });
  }
  if (!isStrongEnough(password)) {
    return Response.json({ error: "الباسورد لازم ٦ حروف على الأقل" }, { status: 400 });
  }
  const clash = await one(`SELECT id FROM users WHERE lower(username) = $1`, [username]);
  if (clash) return Response.json({ error: "اليوزرنيم محجوز" }, { status: 409 });

  const id = newId();
  const row = await one(
    `INSERT INTO users (id, name, username, handle, kind, role, email, password_hash)
     VALUES ($1, $2, $3, $3, $4, 'member', NULL, $5) RETURNING *`,
    [id, name, username, kind, hashPassword(password)]
  );

  const shared = await publicRoom();
  await addMember(shared.id, "user", id);

  return Response.json({ account: mapUser(row) });
}

/** Admin only: disable or re-enable an account, or set a new password. */
export async function PATCH(req: Request) {
  const admin = await currentUser();
  if (!isAdmin(admin)) return Response.json({ error: "forbidden" }, { status: 403 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    payload = {};
  }

  const id = String(payload.id || "");
  if (!id) return Response.json({ error: "id مطلوب" }, { status: 400 });
  const target = await one(`SELECT id, role FROM users WHERE id = $1`, [id]);
  if (!target) return Response.json({ error: "notfound" }, { status: 404 });

  if (typeof payload.status === "string") {
    const status = payload.status === "removed" ? "removed" : "active";
    if (status === "removed" && target.id === admin?.id) {
      return Response.json({ error: "مش ممكن توقف حسابك" }, { status: 400 });
    }
    await one(`UPDATE users SET status = $1, removed_at = CASE WHEN $1 = 'removed' THEN now() ELSE NULL END WHERE id = $2 RETURNING id`, [
      status,
      id,
    ]);
  }

  if (typeof payload.password === "string" && payload.password) {
    if (!isStrongEnough(payload.password)) {
      return Response.json({ error: "الباسورد لازم ٦ حروف على الأقل" }, { status: 400 });
    }
    await one(`UPDATE users SET password_hash = $1 WHERE id = $2 RETURNING id`, [hashPassword(payload.password), id]);
  }

  return Response.json({ ok: true });
}
