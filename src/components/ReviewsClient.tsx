"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import ThemeToggle from "./ThemeToggle";
import { initials } from "@/lib/format";

type Review = {
  id: string;
  title: string;
  target: string;
  note: string;
  requestedBy: string;
  reviewer: string;
  status: string;
  createdAt: string;
  resolvedAt: string | null;
};

const STATUS_LABEL: Record<string, string> = {
  open: "مستنية مراجعة",
  done: "اتعتمدت",
  declined: "مرفوضة",
};

function when(iso: string) {
  return new Date(iso).toLocaleString("ar-EG-u-nu-latn", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

export default function ReviewsClient({ meName, meHandle, isAdmin }: { meName: string; meHandle: string; isAdmin: boolean }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [target, setTarget] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/reviews", { cache: "no-store" });
    if (!res.ok) {
      setLoading(false);
      return;
    }
    const data = await res.json();
    setReviews(Array.isArray(data.reviews) ? data.reviews : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    if (!title.trim()) {
      setError("اكتب المطلوب مراجعته.");
      return;
    }
    setBusy(true);
    setError("");
    const res = await fetch("/api/reviews", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title, target, reviewer, note }),
    });
    setBusy(false);
    if (!res.ok) {
      setError("الطلب ما اتسجلش.");
      return;
    }
    setTitle("");
    setTarget("");
    setReviewer("");
    setNote("");
    await load();
  }

  async function resolve(id: string, status: string) {
    setBusy(true);
    await fetch("/api/reviews", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    setBusy(false);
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
            <div className="room-title">طلبات المراجعة</div>
            <div className="room-sub">
              {reviews.filter((r) => r.status === "open").length} مفتوحة من {reviews.length}
            </div>
          </div>
          <ThemeToggle compact />
          <span className="avatar">{initials(meName)}</span>
        </div>
      </header>

      <div className="page-body">
        <div className="lib-upload">
          <input className="lib-note" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="المطلوب مراجعته (فرع / ملف / PR)" />
          <input className="lib-note" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="الفرع أو الكوميت أو اسم الملف" dir="ltr" />
          <input className="lib-note" value={reviewer} onChange={(e) => setReviewer(e.target.value)} placeholder="مين يراجع (@handle)" dir="ltr" />
          <input className="lib-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة" />
          <button type="button" className="btn" onClick={() => void add()} disabled={busy}>
            {busy ? "…" : "اطلب مراجعة"}
          </button>
        </div>
        {error ? <div className="lib-error">{error}</div> : null}

        {loading ? <div className="lib-empty">بيتحمّل…</div> : null}
        {!loading && reviews.length === 0 ? <div className="lib-empty">مفيش طلبات مراجعة لسه.</div> : null}

        <div className="lib-groups">
          {reviews.map((review) => {
            const canClose = isAdmin || review.reviewer.toLowerCase() === meHandle.toLowerCase() || review.requestedBy === meName;
            return (
              <div className={`build-row build-${review.status === "open" ? "running" : review.status === "done" ? "success" : "failed"}`} key={review.id}>
                <span className="build-version">{review.title}</span>
                <span className={`build-status status-${review.status === "open" ? "running" : review.status === "done" ? "success" : "failed"}`}>
                  {STATUS_LABEL[review.status] || review.status}
                </span>
                {review.target ? <span className="build-badge" dir="ltr">{review.target}</span> : null}
                <span className="lib-meta">
                  طلبها {review.requestedBy}
                  {review.reviewer ? ` · المراجع @${review.reviewer}` : ""}
                  {" · "}
                  {when(review.createdAt)}
                  {review.note ? ` · ${review.note}` : ""}
                </span>
                {review.status === "open" && canClose ? (
                  <span className="lib-actions">
                    <button type="button" className="btn btn-quiet" onClick={() => void resolve(review.id, "done")} disabled={busy}>
                      اتعمدت
                    </button>
                    <button type="button" className="btn btn-quiet" onClick={() => void resolve(review.id, "declined")} disabled={busy}>
                      مرفوضة
                    </button>
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
