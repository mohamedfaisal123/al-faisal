import { currentUser } from "@/lib/auth";
import { one, q } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const STAGES = [
  { key: "models", title: "النماذج", next: "نثبّت نماذج الشخصيات والمباني النهائية" },
  { key: "map", title: "الخريطة", next: "نقفل شارع المعز والحارات التلاتة" },
  { key: "perf", title: "الأداء", next: "نعدّي ٦٠ فريم على موبايل متوسط" },
  { key: "store", title: "المتجر", next: "نجهّز صفحة المتجر والبناء النهائي" },
  { key: "launch", title: "الإطلاق", next: "ننشر أول نسخة للناس" },
];

export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });
  const row = await one(`SELECT stage FROM project_state WHERE id = 'main'`);
  const stage = Math.min(Math.max(Number(row?.stage || 1), 1), STAGES.length);
  return Response.json({ stage, stages: STAGES });
}

/** Only the admin moves the project forward. */
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "unauth" }, { status: 401 });
  if (user.role !== "admin") return Response.json({ error: "forbidden" }, { status: 403 });

  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "bad_json" }, { status: 400 });
  }
  const stage = Math.min(Math.max(Number(payload.stage || 1), 1), STAGES.length);
  await q(`INSERT INTO project_state (id, stage) VALUES ('main', $1)
           ON CONFLICT (id) DO UPDATE SET stage = $1, updated_at = now()`, [stage]);
  return Response.json({ ok: true, stage, stages: STAGES });
}
