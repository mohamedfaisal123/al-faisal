"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import ThemeToggle from "./ThemeToggle";
import { formatSize, initials } from "@/lib/format";

type Build = {
  id: string;
  version: string;
  platform: string;
  status: string;
  commitSha: string;
  note: string;
  size: number;
  fileKey: string;
  builtBy: string;
  createdAt: string;
};

const PLATFORM_LABEL: Record<string, string> = {
  android: "أندرويد",
  web: "ويب",
  windows: "ويندوز",
  linux: "لينكس",
  mac: "ماك",
  other: "تاني",
};

const STATUS_LABEL: Record<string, string> = {
  success: "نجح",
  failed: "فشل",
  running: "بيتبني",
};

function when(iso: string) {
  return new Date(iso).toLocaleString("ar-EG-u-nu-latn", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function BuildsClient({ meName }: { meName: string }) {
  const [builds, setBuilds] = useState<Build[]>([]);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState("");
  const [platform, setPlatform] = useState("android");
  const [status, setStatus] = useState("success");
  const [commit, setCommit] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/builds", { cache: "no-store" });
    if (!res.ok) {
      setLoading(false);
      return;
    }
    const data = await res.json();
    setBuilds(Array.isArray(data.builds) ? data.builds : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    if (!version.trim()) {
      setError("اكتب رقم النسخة الأول.");
      return;
    }
    setSaving(true);
    setError("");
    const res = await fetch("/api/builds", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ version, platform, status, commit, note }),
    });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error === "no_version" ? "رقم النسخة مطلوب." : "البناء ما اتسجلش.");
      return;
    }
    setVersion("");
    setCommit("");
    setNote("");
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
            <div className="room-title">سجل البناء</div>
            <div className="room-sub">{builds.length} بناء مسجّل</div>
          </div>
          <ThemeToggle compact />
          <span className="avatar">{initials(meName)}</span>
        </div>
      </header>

      <div className="page-body">
        <div className="build-note">تسجيل يدوي — مفيش CI على ريبو اللعبة</div>
        <div className="lib-upload">
          <input className="lib-note" value={version} onChange={(e) => setVersion(e.target.value)} placeholder="رقم النسخة (v3)" />
          <select className="lib-note" value={platform} onChange={(e) => setPlatform(e.target.value)}>
            {Object.entries(PLATFORM_LABEL).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <select className="lib-note" value={status} onChange={(e) => setStatus(e.target.value)}>
            {Object.entries(STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <input className="lib-note" value={commit} onChange={(e) => setCommit(e.target.value)} placeholder="كوميت (اختياري)" dir="ltr" />
          <input className="lib-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="ملاحظة" />
          <button type="button" className="btn" onClick={() => void add()} disabled={saving}>
            {saving ? "بيسجل…" : "سجّل بناء"}
          </button>
        </div>
        {error ? <div className="lib-error">{error}</div> : null}

        {loading ? <div className="lib-empty">بيتحمّل…</div> : null}
        {!loading && builds.length === 0 ? <div className="lib-empty">مفيش بناء مسجّل لسه.</div> : null}

        <div className="lib-groups">
          {builds.map((build) => (
            <div className={`build-row build-${build.status}`} key={build.id}>
              <span className="build-version">{build.version}</span>
              <span className="build-badge">{PLATFORM_LABEL[build.platform] || build.platform}</span>
              <span className={`build-status status-${build.status}`}>{STATUS_LABEL[build.status] || build.status}</span>
              <span className="lib-meta">
                {build.builtBy} · {when(build.createdAt)}
                {build.size ? ` · ${formatSize(build.size)}` : ""}
                {build.commitSha ? ` · ${build.commitSha.slice(0, 7)}` : ""}
                {build.note ? ` · ${build.note}` : ""}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
