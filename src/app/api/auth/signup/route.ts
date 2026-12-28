import { cookies } from "next/headers";
import { SESSION_COOKIE, displayName, isEmail, mapUser, normalizeEmail, serializeSession } from "@/lib/auth";
import { ensureAgent, uniqueHandle } from "@/lib/agents";
import { ensureMigrated, one } from "@/lib/db";
import { newId } from "@/lib/ids";
import { ensurePublicMembership, spaceRoom } from "@/lib/space";

export const runtime = "nodejs";

export async function POST(req: Request) {
  await ensureMigrated();
  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "صيغة الطلب غير صحيحة" }, { status: 400 });
  }

  const email = normalizeEmail(String(payload.email || ""));
  if (!isEmail(email)) {
    return Response.json({ error: "اكتب بريدًا إلكترونيًا صحيحًا" }, { status: 400 });
  }
  const name = displayName(String(payload.name || ""), email);

  const existing = await one(`SELECT * FROM users WHERE email = $1`, [email]);
  let row = existing;

  if (existing) {
    if (existing.status === "removed") {
      return Response.json({ error: "هذا الحساب موقوف من إدارة الموقع." }, { status: 403 });
    }
    if (String(payload.name || "").trim()) {
      row = await one(`UPDATE users SET name = $1 WHERE id = $2 RETURNING *`, [name, existing.id]);
    }
  } else {
    const owners = await one<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE role = 'owner'`);
    const envOwner = (process.env.OWNER_EMAIL || "").trim().toLowerCase();
    // With OWNER_EMAIL set, only that address is the owner. Without it, the
    // first account created becomes the owner.
    const isOwner = envOwner ? envOwner === email : Number(owners?.n || 0) === 0;
    row = await one(
      `INSERT INTO users (id, email, name, role) VALUES ($1, $2, $3, $4) RETURNING *`,
      [newId(), email, name, isOwner ? "owner" : "member"]
    );
  }

  const user = mapUser(row);

  // Every account gets a handle, its agent, the shared room and its own space
  // on first sign-in, so the directory and the mention picker are live at once.
  if (!user.handle) {
    const handle = await uniqueHandle(email, "user", user.id);
    await one(`UPDATE users SET handle = $1 WHERE id = $2 RETURNING id`, [handle, user.id]);
    user.handle = handle;
  }
  await ensureAgent(user);
  await ensurePublicMembership(user);
  await spaceRoom(user);

  const store = await cookies();
  store.set(SESSION_COOKIE, serializeSession({ uid: user.id }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  return Response.json({ ok: true, user });
}
