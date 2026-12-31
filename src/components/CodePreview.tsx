"use client";

import { useEffect, useState } from "react";

/** A code file shows its first lines inside the message instead of a download card. */
export default function CodePreview({ url, name }: { url: string; name: string }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    let live = true;
    fetch(`/api/files/text?key=${encodeURIComponent(url)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data) => {
        if (live) setText(String(data.text || ""));
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [url]);

  return (
    <div className="att-code">
      <div className="att-code-head">
        <span className="att-file-icon">CODE</span>
        <span className="att-file-name">{name}</span>
        <span className="att-code-actions">
          <button type="button" className="btn btn-quiet" onClick={() => setOpen((value) => !value)}>
            {open ? "إخفاء" : "اعرض الكود"}
          </button>
          <a className="btn btn-quiet" href={url} target="_blank" rel="noreferrer" download={name}>
            تنزيل
          </a>
        </span>
      </div>
      {open ? (
        <pre className="att-code-body" dir="ltr">
          {error ? "تعذّر قراءة الملف كنص. نزّله وافتحه." : text === null ? "بيتحمّل…" : text || "(ملف فاضي)"}
        </pre>
      ) : null}
    </div>
  );
}
