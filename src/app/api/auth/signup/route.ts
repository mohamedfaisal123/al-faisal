import { ensureMigrated } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Self sign-up is closed: accounts are created by the admin from the dashboard.
 * Kept as an explicit 410 so an old client gets a clear answer instead of a 404.
 */
export async function POST() {
  await ensureMigrated();
  return Response.json(
    { error: "التسجيل مقفول. الحسابات بتتعمل من الأدمن." },
    { status: 410 }
  );
}
