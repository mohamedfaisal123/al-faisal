"use client";

import { initials } from "@/lib/format";
import type { Member } from "@/lib/types";

type Props = {
  members: Member[];
  meEmail: string;
  myRole: "owner" | "member";
  onRemove: (id: string) => void;
  busyId?: string | null;
};

export default function MembersPanel({ members, meEmail, myRole, onRemove, busyId }: Props) {
  return (
    <div>
      <div className="members-head">
        <span className="eyebrow">الأعضاء</span>
        <span className="eyebrow tnum">{members.length}</span>
      </div>

      {members.map((member) => (
        <div className="member-row" key={member.id}>
          <span className="avatar">{initials(member.name)}</span>
          <span className="member-meta">
            <span className="member-name">
              {member.name}
              {member.role === "owner" ? <span className="owner-tag">مالك</span> : null}
              {member.email.toLowerCase() === meEmail.toLowerCase() ? (
                <span className="eyebrow">أنت</span>
              ) : null}
            </span>
            <span className="member-mail" dir="ltr">
              {member.email}
            </span>
          </span>
          {myRole === "owner" && member.role !== "owner" ? (
            <button
              type="button"
              className="remove-btn"
              onClick={() => onRemove(member.id)}
              disabled={busyId === member.id}
            >
              {busyId === member.id ? "…" : "إزالة"}
            </button>
          ) : null}
        </div>
      ))}

      <div className="members-head" style={{ marginTop: 26 }}>
        <span className="eyebrow">الوكلاء</span>
        <span className="eyebrow">نداء</span>
      </div>

      <div className="member-row">
        <span className="avatar agent">M</span>
        <span className="member-meta">
          <span className="member-name">Muse</span>
          <span className="member-mail">
            يُستدعى بكتابة <span className="ltr">@muse</span>
          </span>
        </span>
      </div>

      <div className="member-row">
        <span className="avatar agent">I</span>
        <span className="member-meta">
          <span className="member-name">Instinct</span>
          <span className="member-mail">
            يُستدعى بكتابة <span className="ltr">@instinct</span>
          </span>
        </span>
      </div>

      <p className="thread-hint" style={{ marginTop: 18 }}>
        نداء الوكيل يفتح له مهمة، وردّه يظهر في الغرفة بين الرسائل.
      </p>
    </div>
  );
}
