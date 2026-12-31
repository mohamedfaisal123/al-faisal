"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import ThemeToggle from "./ThemeToggle";
import { initials } from "@/lib/format";

type Task = {
  id: string;
  code: string;
  title: string;
  owner: string;
  status: "open" | "doing" | "done";
  branch: string;
  note: string;
  kind: "team" | "plan";
  updatedAt: string;
  assignee: string;
  dueDate: string | null;
};

function dueLabel(iso: string | null): { text: string; late: boolean } | null {
  if (!iso) return null;
  const due = new Date(`${iso}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((due.getTime() - today.getTime()) / 86400000);
  const text = due.toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "long" });
  return { text: days < 0 ? `متأخرة من ${text}` : days === 0 ? "النهاردة" : `باقي ${days} يوم · ${text}`, late: days < 0 };
}

const COLUMNS: { key: Task["status"]; title: string; hint: string }[] = [
  { key: "open", title: "مفتوحة", hint: "لسه ما ابدأتش" },
  { key: "doing", title: "شغال عليها", hint: "حد شايلها دلوقتي" },
  { key: "done", title: "خلصانة", hint: "اتقبلت أو اندمجت" },
];

const OWNER_TINT: Record<string, string> = {
  muse: "#c8a86a",
  musaya: "#9fb3c8",
  instinct: "#c98f6a",
  mohamed: "#d8bf94",
  antigravity: "#a9c1a0",
};

export default function BoardClient({ meName, isAdmin }: { meName: string; isAdmin: boolean }) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [view, setView] = useState<"team" | "plan" | "all" | "evidence" | "due">("team");

  const load = useCallback(async () => {
    const res = await fetch("/api/tasks", { cache: "no-store" });
    if (!res.ok) {
      setLoading(false);
      return;
    }
    const data = await res.json();
    setTasks(data.tasks || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function move(task: Task, status: Task["status"]) {
    setBusy(task.id);
    await fetch("/api/tasks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: task.id, status }),
    });
    await load();
    setBusy("");
  }

  // "عليه دليل" = a task with something behind it: a branch, a note, or a
  // status other than open. Everything else is just a line in a plan.
  const shown = tasks.filter((task) => {
    if (view === "all") return true;
    if (view === "evidence") return task.status !== "open";
    // "عليها موعد" = everything with a deadline, late ones first.
    if (view === "due") return Boolean(task.dueDate);
    return task.kind === view;
  }).sort((a, b) => {
    if (view !== "due") return 0;
    return String(a.dueDate).localeCompare(String(b.dueDate));
  });
  const counts = {
    open: shown.filter((t) => t.status === "open").length,
    doing: shown.filter((t) => t.status === "doing").length,
    done: shown.filter((t) => t.status === "done").length,
  };
  const total = shown.length || 1;
  const pct = Math.round((counts.done / total) * 100);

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
            <div className="room-title">بورد المهام</div>
            <div className="room-sub">
              {shown.length} مهمة · خلص {counts.done} · شغال {counts.doing} · مفتوح {counts.open}
            </div>
          </div>
          <ThemeToggle compact />
          <span className="avatar">{initials(meName)}</span>
        </div>
      </header>

      <div className="board-wrap">
        <div className="board-views">
          {([
            ["team", "توزيع الفريق"],
            ["plan", "خطة SRS (T001–T159)"],
            ["evidence", "اللي عليه دليل"],
            ["due", "عليها موعد"],
            ["all", "الكل"],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`seg-btn${view === key ? " active" : ""}`}
              onClick={() => setView(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="board-progress">
          <div className="board-bar">
            <span style={{ width: `${pct}%` }} />
          </div>
          <span className="board-pct tnum">{pct}%</span>
        </div>

        {loading ? (
          <p className="rooms-note">بتحميل المهام…</p>
        ) : (
          <div className="board-cols">
            {COLUMNS.map((column) => (
              <section className="board-col" key={column.key}>
                <header className="board-col-head">
                  <span>{column.title}</span>
                  <span className="board-col-count tnum">{counts[column.key]}</span>
                </header>
                <p className="board-col-hint">{column.hint}</p>
                {shown
                  .filter((task) => task.status === column.key)
                  .map((task) => (
                    <article className="task-card" key={task.id}>
                      <div className="task-top">
                        <code className="task-code ltr">{task.code}</code>
                        <span
                          className="task-owner"
                          style={{ color: OWNER_TINT[task.owner.toLowerCase()] || "var(--muted)" }}
                        >
                          @{task.owner}
                        </span>
                      </div>
                      <p className="task-title">{task.title}</p>
                      {task.branch ? <div className="task-branch ltr">{task.branch}</div> : null}
                      {task.assignee || task.dueDate ? (
                        <div className="task-meta-row">
                          {task.assignee ? (
                            <span className="task-chip" style={{ color: OWNER_TINT[task.assignee.toLowerCase()] || "var(--muted)" }}>
                              مسؤول: @{task.assignee}
                            </span>
                          ) : null}
                          {(() => {
                            const due = dueLabel(task.dueDate);
                            if (!due) return null;
                            return <span className={`task-chip${due.late ? " task-chip-late" : ""}`}>{due.text}</span>;
                          })()}
                        </div>
                      ) : null}
                      {isAdmin ? (
                        <div className="task-actions">
                          {COLUMNS.filter((c) => c.key !== task.status).map((c) => (
                            <button
                              key={c.key}
                              type="button"
                              className="btn btn-quiet"
                              disabled={busy === task.id}
                              onClick={() => void move(task, c.key)}
                            >
                              {c.title}
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </article>
                  ))}
                {counts[column.key] === 0 ? <p className="rooms-note">مفيش مهام هنا.</p> : null}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
