"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import ThemeToggle from "./ThemeToggle";
import { formatSize, initials } from "@/lib/format";

type LibraryFile = {
  id: string;
  name: string;
  version: number;
  mime: string;
  size: number;
  kind: string;
  note: string;
  uploader: string;
  approved: boolean;
  createdAt: string;
};

const KIND_BADGE: Record<string, string> = {
  image: "IMG",
  video: "VIDEO",
  audio: "AUDIO",
  pdf: "PDF",
  model: "3D",
  code: "CODE",
  archive: "ZIP",
  file: "FILE",
};

function when(iso: string) {
  return new Date(iso).toLocaleString("ar-EG-u-nu-latn", {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function LibraryClient({ meName, isAdmin }: { meName: string; isAdmin: boolean }) {
  const [files, setFiles] = useState<LibraryFile[]>([]);
  const [used, setUsed] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const picker = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/library", { cache: "no-store" });
    if (!res.ok) {
      setLoading(false);
      return;
    }
    const data = await res.json();
    setFiles(Array.isArray(data.files) ? data.files : []);
    setUsed(Number(data.used || 0));
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => {
    const map = new Map<string, LibraryFile[]>();
    for (const file of files) {
      const list = map.get(file.name) || [];
      list.push(file);
      map.set(file.name, list);
    }
    return [...map.entries()];
  }, [files]);

  async function upload(list: FileList | null) {
    const file = list?.[0];
    if (!file) return;
    setBusy(file.name);
    setError("");
    const form = new FormData();
    form.append("file", file, file.name);
    form.append("note", note);
    const res = await fetch("/api/library", { method: "POST", body: form });
    const data = await res.json().catch(() => ({}));
    setBusy("");
    if (!res.ok) {
      setError(data.message || "الرفع ما تمّش.");
      return;
    }
    setNote("");
    if (picker.current) picker.current.value = "";
    await load();
  }

  async function approve(file: LibraryFile) {
    setBusy(file.id);
    const res = await fetch("/api/library", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: file.id, approved: !file.approved }),
    });
    setBusy("");
    if (res.ok) await load();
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
            <div className="room-title">ملفات اللعبة</div>
            <div className="room-sub">
              {files.length} نسخ · {formatSize(used)} مستخدمة من 1 جيجا
            </div>
          </div>
          <ThemeToggle compact />
          <span className="avatar">{initials(meName)}</span>
        </div>
      </header>

      <div className="page-body">
        <div className="lib-upload">
          <input
            ref={picker}
            type="file"
            onChange={(event) => void upload(event.target.files)}
            className="lib-picker"
            aria-label="اختار ملف"
          />
          <input
            className="lib-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="ملاحظة على النسخة (اختياري)"
          />
          <button type="button" className="btn" onClick={() => picker.current?.click()} disabled={Boolean(busy)}>
            {busy ? "بيرفع…" : "ارفع نسخة"}
          </button>
        </div>
        {error ? <div className="lib-error">{error}</div> : null}

        {loading ? <div className="lib-empty">بيتحمّل…</div> : null}
        {!loading && groups.length === 0 ? <div className="lib-empty">مفيش ملفات لسه. أول نسخة ترفعها تظهر هنا.</div> : null}

        <div className="lib-groups">
          {groups.map(([name, versions]) => (
            <section className="lib-group" key={name}>
              <div className="lib-group-head">
                <span className="att-file-icon">{KIND_BADGE[versions[0].kind] || "FILE"}</span>
                <span className="lib-group-name">{name}</span>
                <span className="lib-group-count">{versions.length} نسخة</span>
              </div>
              <div className="lib-versions">
                {versions.map((file) => (
                  <div className={`lib-version${file.approved ? " lib-approved" : ""}`} key={file.id}>
                    <span className="lib-v">v{file.version}</span>
                    <span className="lib-meta">
                      {file.uploader} · {when(file.createdAt)} · {formatSize(file.size)}
                      {file.note ? ` · ${file.note}` : ""}
                    </span>
                    {file.approved ? <span className="lib-tag">معتمدة</span> : null}
                    <span className="lib-actions">
                      <a className="btn btn-quiet" href={`/api/library/download?id=${file.id}`}>
                        تنزيل
                      </a>
                      {isAdmin ? (
                        <button type="button" className="btn btn-quiet" onClick={() => void approve(file)} disabled={busy === file.id}>
                          {file.approved ? "شيل الاعتماد" : "اعتمدها"}
                        </button>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
