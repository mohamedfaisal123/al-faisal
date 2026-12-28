import { cookies } from "next/headers";
import { SESSION_COOKIE, displayName, isEmail, normalizeEmail, serializeSession } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(req: Request) {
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
  const session = { email, name };

  const store = await cookies();
  store.set(SESSION_COOKIE, serializeSession(session), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  return Response.json({ ok: true, session });
}
