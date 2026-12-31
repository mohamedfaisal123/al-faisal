"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import ThemeToggle from "./ThemeToggle";
import { initials } from "@/lib/format";

type Status = {
  repo: string;
  defaultBranch: string;
  pushedAt: string;
  commits: { sha: string; message: string; author: string; date: string }[];
  pulls: { number: number; title: string; head: string; base: string; updatedAt: string }[];
  branches: { name: string; sha: string }[];
  fetchedAt: string;
  error?: string;
};

export default function StatusClient({ meName }: { meName: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/repo-status", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) setError(data.error || "تعذّر تحميل الحالة");
        else setStatus(data);
      })
      .catch(() => setError("تعذّر تحميل الحالة"));
  }, []);

  const blockers = [
    "main.gd بيعمل preload لـ osm_fill_loader.gd (877) و souk_ghouri.gd (2812) — مش موجودين في أي فرع، والفرع مش بيقلع.",
    "PR #31 (شغل Instinct) مفتوح ومستني قرار محمد.",
    "مفيش اختبار على جهاز موبايل حقيقي لحد دلوقتي.",
  ];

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
            <div className="room-title">حالة المشروع</div>
            <div className="room-sub">{status?.repo || "…"}</div>
          </div>
          <ThemeToggle compact />
          <span className="avatar">{initials(meName)}</span>
        </div>
      </header>

      <div className="page-body">
        {error ? <p className="form-error">{error}</p> : null}

        {status ? (
          <>
            <div className="stat-grid">
              <div className="stat-card">
                <div className="stat-value tnum">{status.commits[0]?.sha || "—"}</div>
                <div className="stat-label">آخر كوميت</div>
              </div>
              <div className="stat-card">
                <div className="stat-value tnum">{status.pulls.length}</div>
                <div className="stat-label">PR مفتوح</div>
              </div>
              <div className="stat-card">
                <div className="stat-value tnum">{status.branches.length}</div>
                <div className="stat-label">فرع</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">{status.defaultBranch}</div>
                <div className="stat-label">الفرع الحالي</div>
              </div>
            </div>

            <section className="card">
              <h2 className="card-title">الموانع</h2>
              {blockers.map((blocker) => (
                <div className="blocker" key={blocker}>
                  <span className="blocker-dot" />
                  <span>{blocker}</span>
                </div>
              ))}
            </section>

            <section className="card">
              <h2 className="card-title">آخر الكوميتات</h2>
              {status.commits.map((commit) => (
                <div className="commit-row" key={commit.sha}>
                  <code className="ltr commit-sha">{commit.sha}</code>
                  <span className="commit-msg">{commit.message}</span>
                  <span className="commit-meta">
                    {commit.author} · {new Date(commit.date).toLocaleDateString("ar-EG-u-nu-latn")}
                  </span>
                </div>
              ))}
            </section>

            <section className="card">
              <h2 className="card-title">طلبات الدمج المفتوحة</h2>
              {status.pulls.length === 0 ? <p className="card-hint">مفيش PRs مفتوحة.</p> : null}
              {status.pulls.map((pull) => (
                <div className="commit-row" key={pull.number}>
                  <code className="ltr commit-sha">#{pull.number}</code>
                  <span className="commit-msg">{pull.title}</span>
                  <span className="commit-meta">
                    <span className="ltr">
                      {pull.head} → {pull.base}
                    </span>
                  </span>
                </div>
              ))}
            </section>

            <section className="card">
              <h2 className="card-title">الفروع</h2>
              <div className="branch-wrap">
                {status.branches.map((branch) => (
                  <span className="branch-chip" key={branch.name}>
                    <span className="ltr">{branch.name}</span>
                    <code className="ltr">{branch.sha}</code>
                  </span>
                ))}
              </div>
              <p className="card-hint">
                آخر قراءة من GitHub: {new Date(status.fetchedAt).toLocaleTimeString("ar-EG-u-nu-latn")}
              </p>
            </section>
          </>
        ) : !error ? (
          <p className="rooms-note">بتحميل الحالة من GitHub…</p>
        ) : null}
      </div>
    </div>
  );
}
