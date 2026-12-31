import { cookies } from "next/headers";
import { SESSION_COOKIE, mapUser, serializeSession } from "@/lib/auth";
import { ensureMigrated, one } from "@/lib/db";
import { normalizeUsername, verifyPassword } from "@/lib/passwords";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Username + password. No self sign-up: accounts are created by the admin. */
export async function POST(req: Request) {
  await ensureMigrated();

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "صيغة الطلب غير صحيحة" }, { status: 400 });
  }

  const username = normalizeUsername(String(payload.username || ""));
  const password = String(payload.password || "");
  if (!username || !password) {
    return Response.json({ error: "اكتب اليوزرنيم والباسورد" }, { status: 400 });
  }

  const row = await one(`SELECT * FROM users WHERE lower(username) = $1 OR lower(handle) = $1`, [username]);
  if (!row || !verifyPassword(password, row.password_hash)) {
    return Response.json({ error: "اليوزرنيم أو الباسورد غلط" }, { status: 401 });
  }
  if (row.status === "removed") {
    return Response.json({ error: "الحساب موقوف. كلّم الأدمن." }, { status: 403 });
  }

  const user = mapUser(row);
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
