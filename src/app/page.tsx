import Link from "next/link";
import { Suspense } from "react";
import { getSession } from "@/lib/auth";
import { q } from "@/lib/db";
import LoginForm from "@/components/LoginForm";
import LogoutButton from "@/components/LogoutButton";

export const dynamic = "force-dynamic";

type RoomRow = {
  slug: string;
  title: string;
  role: string;
  message_count: string | number;
  last_at: string | null;
};

export default async function Home() {
  const session = await getSession();

  if (!session) {
    return (
      <Suspense fallback={null}>
        <LoginForm />
      </Suspense>
    );
  }

  const rooms = await q<RoomRow>(
    `SELECT r.slug, r.title, m.role,
            (SELECT count(*) FROM messages WHERE room_id = r.id) AS message_count,
            (SELECT max(created_at) FROM messages WHERE room_id = r.id) AS last_at
     FROM rooms r
     JOIN members m ON m.room_id = r.id
     WHERE m.email = $1 AND m.removed_at IS NULL
     ORDER BY COALESCE((SELECT max(created_at) FROM messages WHERE room_id = r.id), r.created_at) DESC`,
    [session.email]
  );

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-head">
          <span className="brand">AL-FAISAL</span>
          <hr className="rule-gold" />
          <h1 className="brand-lg">غرفة المراسلات</h1>
          <p className="auth-note">
            مسجّل الدخول باسم <strong style={{ color: "var(--gold-2)" }}>{session.name}</strong>
            <br />
            <span dir="ltr" className="muted" style={{ fontSize: 12.5 }}>
              {session.email}
            </span>
          </p>
        </div>

        {rooms.length > 0 ? (
          <div className="rooms-list">
            {rooms.map((room) => (
              <Link key={room.slug} href={`/room/${room.slug}`} className="room-row">
                <div>
                  <div className="room-row-title display">{room.title}</div>
                  <div className="eyebrow" style={{ marginTop: 4 }}>
                    {Number(room.message_count)} رسالة
                    {room.role === "owner" ? " · أنت المالك" : ""}
                  </div>
                </div>
                <span className="room-row-meta">فتح ←</span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="auth-note" style={{ marginTop: 18 }}>
            لا توجد غرفة بعد. أنشئ غرفة وستحصل على رابط طويل غير قابل للتخمين لمشاركته مع من تثق بهم.
          </p>
        )}

        <div style={{ display: "flex", gap: 10, marginTop: 26, flexWrap: "wrap" }}>
          <Link href="/new" className="btn btn-solid" style={{ flex: 1, minWidth: 160 }}>
            غرفة جديدة
          </Link>
          <LogoutButton />
        </div>

        <div className="auth-foot">
          <span>الغرفة خاصة: تُفتح بالرابط فقط، ويمكن للمالك إزالة أي عضو.</span>
        </div>
      </div>
    </div>
  );
}
