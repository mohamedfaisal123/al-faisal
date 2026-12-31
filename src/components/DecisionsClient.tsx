"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import ThemeToggle from "./ThemeToggle";
import { initials } from "@/lib/format";

type Decision = {
  id: string;
  title: string;
  reason: string;
  decidedBy: string;
  decidedAt: string | null;
  messageId: string | null;
  roomId: string | null;
  roomTitle: string | null;
  messageBody: string | null;
};

function when(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  return d.toLocaleString("ar-EG-u-nu-latn", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

export default function DecisionsClient({ meName, isAdmin }: { meName: string; isAdmin: boolean }) {
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [messageId, setMessageId] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/decisions", { cache: "no-store" });
    if (!res.ok) {
      setLoading(false);
      return;
    }
    const data = await res.json();
    setDecisions(data.decisions || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const res = await fetch("/api/decisions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, reason, messageId: messageId.trim() || null }),
    });
    if (!res.ok) {
      const payload = await res.json().catch(() => ({}));
      setError(payload.error || "تعذّر تسجيل القرار");
      return;
    }
    setTitle("");
    setReason("");
    setMessageId("");
    await load();
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/space" className="icon-btn" title="رجوع" aria-label="رجوع">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </Link>
          <span className="brand" aria-hidden>
            شبشب ماما
          </span>
          <div className="topbar-text">
            <div className="room-title">سجل القرارات</div>
            <div className="room-sub">{decisions.length} قرار مسجّل</div>
          </div>
          <ThemeToggle compact />
          <span className="avatar">{initials(meName)}</span>
        </div>
      </header>

      <div className="page-body">
        {isAdmin ? (
          <section className="card">
            <h2 className="card-title">قرار جديد</h2>
            <form className="admin-form" onSubmit={add}>
              <input
                className="field"
                placeholder="القرار في سطر واحد"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <input
                className="field"
                placeholder="ليه اتاخد؟ (اختياري)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <input
                className="field ltr"
                placeholder="ID الرسالة اللي اتقال فيها (اختياري)"
                value={messageId}
                onChange={(e) => setMessageId(e.target.value)}
              />
              <button className="btn btn-solid" type="submit">
                سجّل القرار
              </button>
            </form>
            {error ? <p className="form-error">{error}</p> : null}
          </section>
        ) : null}

        {loading ? <p className="rooms-note">بتحميل…</p> : null}

        {decisions.map((decision) => (
          <article className="card decision-card" key={decision.id}>
            <div className="decision-head">
              <span className="decision-dot" />
              <h3 className="decision-title">{decision.title}</h3>
            </div>
            {decision.reason ? <p className="decision-reason">{decision.reason}</p> : null}
            <div className="decision-meta">
              <span>{decision.decidedBy}</span>
              {when(decision.decidedAt) ? (
                <>
                  <span>·</span>
                  <span>{when(decision.decidedAt)}</span>
                </>
              ) : null}
              {decision.roomTitle ? (
                <>
                  <span>·</span>
                  <span>{decision.roomTitle}</span>
                </>
              ) : null}
              {!decision.messageId ? <span className="decision-nosource">بدون مصدر</span> : null}
              {decision.messageId ? (
                <Link
                  className="decision-link"
                  href={`/space?room=${decision.roomId}#m-${decision.messageId}`}
                >
                  الرسالة الأصلية
                </Link>
              ) : null}
            </div>
            {decision.messageBody ? (
              <blockquote className="decision-quote">{decision.messageBody.slice(0, 220)}</blockquote>
            ) : null}
          </article>
        ))}

        {!loading && decisions.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: 0 }}>مفيش قرارات مسجلة لسه.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
