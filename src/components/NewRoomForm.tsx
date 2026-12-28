"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function NewRoomForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || "تعذّر إنشاء الغرفة");
        setBusy(false);
        return;
      }
      router.replace(`/room/${payload.room.slug}`);
      router.refresh();
    } catch {
      setError("تعذّر الاتصال بالخادم");
      setBusy(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      <div>
        <label className="label" htmlFor="title">
          اسم الغرفة
        </label>
        <input
          id="title"
          className="field"
          type="text"
          required
          maxLength={80}
          placeholder="مثال: قضايا الشركة — ٢٠٢٦"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>

      {error ? <p className="form-error">{error}</p> : null}

      <button className="btn btn-solid" type="submit" disabled={busy || !title.trim()}>
        {busy ? "جارٍ الإنشاء…" : "إنشاء الغرفة"}
      </button>
    </form>
  );
}
