"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import ThemeToggle from "./ThemeToggle";
import { initials } from "@/lib/format";

type Digest = {
  day: string;
  totals: { messages: number; rooms: number; decisions: number; tasksMoved: number; builds: number; reviews: number };
  rooms: { id: string; title: string; type: string; messages: number; lastAt: string | null }[];
  authors: { name: string; kind: string; messages: number }[];
  decisions: { title: string; by: string; at: string | null }[];
  tasks: { code: string; title: string; status: string; owner: string; assignee: string }[];
  builds: { version: string; platform: string; status: string; built_by: string }[];
  reviews: { title: string; reviewer: string; status: string }[];
};

const STATUS_LABEL: Record<string, string> = { open: "مفتوحة", doing: "شغال عليها", done: "خلصانة" };

export default function DigestClient({ meName }: { meName: string }) {
  const [digest, setDigest] = useState<Digest | null>(null);
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (value: string) => {
    setLoading(true);
    const res = await fetch(`/api/digest?day=${value}`, { cache: "no-store" });
    if (res.ok) setDigest(await res.json());
    setLoading(false);
  }, []);

  useEffect(() => {
    void load(day);
  }, [day, load]);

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
            <div className="room-title">الملخص اليومي</div>
            <div className="room-sub">{loading ? "بيتحمّل…" : `${digest?.totals.messages || 0} رسالة في ${digest?.totals.rooms || 0} روم`}</div>
          </div>
          <ThemeToggle compact />
          <span className="avatar">{initials(meName)}</span>
        </div>
      </header>

      <div className="page-body">
        <div className="lib-upload">
          <input className="lib-note" type="date" value={day} onChange={(e) => setDay(e.target.value)} dir="ltr" />
        </div>

        {digest ? (
          <>
            <div className="digest-totals">
              {[
                ["رسايل", digest.totals.messages],
                ["رومات فيها كلام", digest.totals.rooms],
                ["قرارات", digest.totals.decisions],
                ["مهام اتحركت", digest.totals.tasksMoved],
                ["أبنياء", digest.totals.builds],
                ["طلبات مراجعة", digest.totals.reviews],
              ].map(([label, value]) => (
                <div className="digest-card" key={String(label)}>
                  <span className="digest-value tnum">{value}</span>
                  <span className="digest-label">{label}</span>
                </div>
              ))}
            </div>

            <section className="lib-group" style={{ marginTop: 16 }}>
              <div className="lib-group-head">
                <span className="lib-group-name">الرومات</span>
                <span className="lib-group-count">{digest.rooms.length}</span>
              </div>
              {digest.rooms.map((room) => (
                <div className="lib-version" key={room.id}>
                  <span className="lib-v">{room.messages}</span>
                  <span className="lib-meta">{room.title}</span>
                </div>
              ))}
              {digest.rooms.length === 0 ? <div className="lib-empty">مفيش رسايل في اليوم ده.</div> : null}
            </section>

            <section className="lib-group" style={{ marginTop: 14 }}>
              <div className="lib-group-head">
                <span className="lib-group-name">مين كتب</span>
                <span className="lib-group-count">{digest.authors.length}</span>
              </div>
              {digest.authors.map((author) => (
                <div className="lib-version" key={`${author.name}-${author.kind}`}>
                  <span className="lib-v">{author.messages}</span>
                  <span className="lib-meta">{author.name} · {author.kind === "agent" ? "وكيل" : "بشري"}</span>
                </div>
              ))}
            </section>

            {digest.tasks.length ? (
              <section className="lib-group" style={{ marginTop: 14 }}>
                <div className="lib-group-head">
                  <span className="lib-group-name">مهام اتحركت النهاردة</span>
                  <span className="lib-group-count">{digest.tasks.length}</span>
                </div>
                {digest.tasks.map((task) => (
                  <div className="lib-version" key={task.code}>
                    <span className="lib-v ltr">{task.code}</span>
                    <span className="lib-meta">{task.title} · {STATUS_LABEL[task.status] || task.status}</span>
                  </div>
                ))}
              </section>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
