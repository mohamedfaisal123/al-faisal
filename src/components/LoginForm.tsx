"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export default function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, name }),
      });
      const payload = await res.json();
      if (!res.ok) {
        setError(payload.error || "تعذّر الدخول");
        setBusy(false);
        return;
      }
      const target = next && next.startsWith("/") ? next : "/";
      router.replace(target);
      router.refresh();
    } catch {
      setError("تعذّر الاتصال بالخادم");
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-head">
          <span className="brand">AL-FAISAL</span>
          <hr className="rule-gold" />
          <h1 className="brand-lg">غرفة المراسلات</h1>
          <p className="auth-note">
            مراسلات المكتب في مكان واحد. اكتب بريدك للدخول — لا كلمة مرور، ولا خطوة تحقق.
          </p>
        </div>

        <form className="auth-form" onSubmit={submit}>
          <div>
            <label className="label" htmlFor="email">
              البريد الإلكتروني
            </label>
            <input
              id="email"
              className="field"
              type="email"
              inputMode="email"
              autoComplete="email"
              dir="ltr"
              required
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div>
            <label className="label" htmlFor="name">
              الاسم الذي يظهر للأعضاء (اختياري)
            </label>
            <input
              id="name"
              className="field"
              type="text"
              autoComplete="name"
              placeholder="مثال: محمد فيصل"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          {error ? <p className="form-error">{error}</p> : null}

          <button className="btn btn-solid" type="submit" disabled={busy}>
            {busy ? "جارٍ الدخول…" : "دخول"}
          </button>
        </form>

        <div className="auth-foot">
          <span>لا نرسل رسالة تحقق ولا نحتفظ بكلمة مرور: الدخول بالبريد وحده.</span>
          <span>كل غرفة لها رابط طويل عشوائي، ولا تُذكر في أي دليل عام.</span>
        </div>
      </div>
    </div>
  );
}
