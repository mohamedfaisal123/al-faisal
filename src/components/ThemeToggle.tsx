"use client";

import { useEffect, useState } from "react";

type Mode = "auto" | "light" | "dark";

const ORDER: Mode[] = ["auto", "light", "dark"];
const LABEL: Record<Mode, string> = { auto: "تلقائي", light: "فاتح", dark: "غامق" };

function apply(mode: Mode) {
  const root = document.documentElement;
  if (mode === "auto") {
    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme = dark ? "dark" : "light";
  } else {
    root.dataset.theme = mode;
  }
}

/** Cycles the theme: auto (follow the device) → light → dark. */
export default function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [mode, setMode] = useState<Mode>("auto");

  useEffect(() => {
    const stored = (window.localStorage.getItem("sb_theme") as Mode | null) || "auto";
    setMode(stored);
    apply(stored);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if ((window.localStorage.getItem("sb_theme") as Mode | null) === "auto") apply("auto");
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  function cycle() {
    const next = ORDER[(ORDER.indexOf(mode) + 1) % ORDER.length];
    setMode(next);
    window.localStorage.setItem("sb_theme", next);
    apply(next);
  }

  return (
    <button
      type="button"
      className={compact ? "icon-btn" : "btn btn-quiet"}
      onClick={cycle}
      title={`الثيم: ${LABEL[mode]} — اضغط للتغيير`}
      aria-label={`الثيم: ${LABEL[mode]}`}
    >
      {compact ? (
        mode === "dark" ? (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M20 14.5A8 8 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
          </svg>
        ) : mode === "light" ? (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19" />
          </svg>
        ) : (
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="12" cy="12" r="7" />
            <path d="M12 5a7 7 0 0 0 0 14z" fill="currentColor" stroke="none" />
          </svg>
        )
      ) : (
        <span>الثيم: {LABEL[mode]}</span>
      )}
    </button>
  );
}
