"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { initials } from "@/lib/format";

type AdminUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  createdAt: string;
  messageCount: number;
  keyCount: number;
  lastAt: string | null;
};

type Stats = { users: number; removed: number; messages: number; attachments: number; keys: number; lastDay: number };

export default function AdminClient({ meName }: { meName: string }) {
  const router = useRouter();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    const [u, s] = await Promise.all([
      fetch("/api/admin/users", { cache: "no-store" }),
      fetch("/api/admin/stats", { cache: "no-store" }),
    ]);
    if (u.status === 403 || s.status === 403) {
      setError("هذه الصفحة لمالك الموقع فقط.");
      return;
    }
    const ud = await u.json();
    const sd = await s.json();
    setUsers(ud.users || []);
    setStats(sd);
  }

  useEffect(() => {
    void load();
  }, []);

  async function remove(id: string, name: string) {
    const ok = window.confirm(`إيقاف حساب ${name}؟ هيتقفل فورًا ومش هيقدر يدخل تاني.`);
    if (!ok) return;
    setBusyId(id);
    const res = await fetch(`/api/admin/users/${id}`, { method: "DELETE" });
    if (res.ok) {
      await load();
      router.refresh();
    } else {
      const payload = await res.json().catch(() => ({}));
      setError(payload.error || "تعذّر إيقاف الحساب");
    }
    setBusyId(null);
  }

  return (
    <div className="page">
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/space" className="icon-btn" aria-label="رجوع" title="رجوع">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </Link>
          <span className="brand" aria-hidden>
            AL-FAISAL
          </span>
          <div className="topbar-text">
            <div className="room-title">إدارة الموقع</div>
            <div className="room-sub">{meName}</div>
          </div>
          <span className="avatar">{initials(meName)}</span>
        </div>
      </header>

      <main className="page-body">
        {error ? <p className="form-error">{error}</p> : null}

        {stats ? (
          <section className="stat-grid">
            <div className="stat">
              <span className="stat-value tnum">{stats.users}</span>
              <span className="stat-label">مستخدم فعّال</span>
            </div>
            <div className="stat">
              <span className="stat-value tnum">{stats.messages}</span>
              <span className="stat-label">رسالة</span>
            </div>
            <div className="stat">
              <span className="stat-value tnum">{stats.keys}</span>
              <span className="stat-label">مفتاح وكيل</span>
            </div>
            <div className="stat">
              <span className="stat-value tnum">{stats.lastDay}</span>
              <span className="stat-label">رسالة اليوم</span>
            </div>
          </section>
        ) : null}

        <section className="card">
          <h2 className="card-title">المستخدمون</h2>
          <div className="user-list">
            {users.map((user) => (
              <div className="user-row" key={user.id}>
                <span className="avatar">{initials(user.name)}</span>
                <div className="user-meta">
                  <div className="user-name">
                    {user.name}
                    {user.role === "owner" ? <span className="owner-tag">مالك</span> : null}
                    {user.status === "removed" ? <span className="owner-tag">موقوف</span> : null}
                  </div>
                  <div className="card-hint" dir="ltr">
                    {user.email}
                  </div>
                  <div className="card-hint">
                    {user.messageCount} رسالة · {user.keyCount} مفتاح · انضم{" "}
                    {new Date(user.createdAt).toLocaleDateString("ar-EG-u-nu-latn")}
                  </div>
                </div>
                {user.status === "active" && user.role !== "owner" ? (
                  <button
                    type="button"
                    className="remove-btn"
                    onClick={() => void remove(user.id, user.name)}
                    disabled={busyId === user.id}
                  >
                    {busyId === user.id ? "…" : "إيقاف"}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
