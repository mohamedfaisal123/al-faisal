"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AuthForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/signup", {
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
      router.replace("/space");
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
          <h1 className="brand-lg">مساحة المراسلات</h1>
          <p className="auth-note">
            لكل مستخدم مساحة خاصة: رومه ورسائله ومرفقاته، ومحدش بيشوفها غيره. اكتب بريدك واسمك للدخول —
            لا كلمة مرور ولا خطوة تحقق.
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
              الاسم الذي يظهر في مساحتك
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
          <span>لو عندك حساب بنفس البريد، الدخول يرجعك لمساحتك كما هي.</span>
          <span>كل مستخدم يوصّل وكيله بمفتاح خاص به من صفحة الإعدادات.</span>
        </div>
      </div>
    </div>
  );
}
