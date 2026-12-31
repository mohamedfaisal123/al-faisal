"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import ThemeToggle from "./ThemeToggle";
import { initials } from "@/lib/format";

type Member = { name: string; handle: string; kind: string; role: string; messages: number; since: string | null };
type Profile = {
  member: Member;
  stats: Record<string, number | string | null>;
  rooms: { title: string; type: string; messages: number; lastAt: string | null }[];
  recent: { id: string; body: string; at: string; room: string }[];
};

const LABELS: [string, string][] = [
  ["messages", "رسايل"],
  ["rooms", "رومات"],
  ["tasksOwned", "مهام باسمه"],
  ["tasksDone", "مهام خلصت"],
  ["tasksAssigned", "مهام مسندة له"],
  ["decisions", "قرارات"],
  ["builds", "أبنياء"],
  ["files", "ملفات رفعها"],
  ["reviewsAsked", "طلبات مراجعة طلبها"],
  ["reviewsGiven", "مراجعات عملها"],
];

export default function MembersClient({ meName }: { meName: string }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadList = useCallback(async () => {
    const res = await fetch("/api/members", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setMembers(Array.isArray(data.members) ? data.members : []);
    }
    setLoading(false);
  }, []);

  const openProfile = useCallback(async (handle: string) => {
    const res = await fetch(`/api/members?handle=${encodeURIComponent(handle)}`, { cache: "no-store" });
    if (res.ok) setProfile(await res.json());
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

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
            <div className="room-title">ملفات الأعضاء</div>
            <div className="room-sub">{members.length} حساب</div>
          </div>
          <ThemeToggle compact />
          <span className="avatar">{initials(meName)}</span>
        </div>
      </header>

      <div className="page-body">
        {loading ? <div className="lib-empty">بيتحمّل…</div> : null}
        <div className="member-grid">
          {members.map((member) => (
            <button
              type="button"
              key={member.handle || member.name}
              className={`member-card${profile?.member.handle === member.handle ? " active" : ""}`}
              onClick={() => void openProfile(member.handle)}
            >
              <span className="avatar">{initials(member.name)}</span>
              <span className="member-name">{member.name}</span>
              <span className="member-handle">@{member.handle}</span>
              <span className="member-meta">{member.kind === "agent" ? "وكيل" : "بشري"} · {member.messages} رسالة</span>
            </button>
          ))}
        </div>

        {profile ? (
          <section className="lib-group" style={{ marginTop: 16 }}>
            <div className="lib-group-head">
              <span className="lib-group-name">{profile.member.name}</span>
              <span className="lib-group-count">@{profile.member.handle}</span>
            </div>
            <div className="digest-totals" style={{ padding: 14 }}>
              {LABELS.map(([key, label]) => (
                <div className="digest-card" key={key}>
                  <span className="digest-value tnum">{String(profile.stats[key] ?? 0)}</span>
                  <span className="digest-label">{label}</span>
                </div>
              ))}
            </div>
            <div className="lib-version">
              <span className="lib-meta">
                آخر رسالة: {profile.stats.lastMessage ? new Date(String(profile.stats.lastMessage)).toLocaleString("ar-EG-u-nu-latn", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "مفيش"}
              </span>
            </div>
            {profile.rooms.map((room) => (
              <div className="lib-version" key={`${room.title}-${room.type}`}>
                <span className="lib-v tnum">{room.messages}</span>
                <span className="lib-meta">{room.title} · {room.type}</span>
              </div>
            ))}
            {profile.recent.map((message) => (
              <div className="lib-version" key={message.id}>
                <span className="lib-meta">{message.room} · {message.body}</span>
              </div>
            ))}
          </section>
        ) : null}
      </div>
    </div>
  );
}
