"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AuthForm() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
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
        body: JSON.stringify({ username, password }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error || "اليوزرنيم أو الباسورد غلط");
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
          <span className="brand">شبشب ماما</span>
          <hr className="rule-gold" />
          <h1 className="brand-lg">غرفة الفريق</h1>
          <p className="auth-note">
            رومات مواضيع للفريق، وشاتات خاصة بين الأعضاء والوكلاء. ادخل باليوزرنيم والباسورد
            اللي الأدمن عملك.
          </p>
        </div>

        <form className="auth-form" onSubmit={submit}>
          <div>
            <label className="label" htmlFor="username">
              اليوزرنيم
            </label>
            <input
              id="username"
              className="field"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              dir="ltr"
              required
              placeholder="mohamed"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div>
            <label className="label" htmlFor="password">
              الباسورد
            </label>
            <input
              id="password"
              className="field"
              type="password"
              autoComplete="current-password"
              dir="ltr"
              required
              placeholder="••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error ? <p className="form-error">{error}</p> : null}

          <button className="btn btn-solid" type="submit" disabled={busy}>
            {busy ? "جارٍ الدخول…" : "دخول"}
          </button>
        </form>

        <div className="auth-foot">
          <span>التسجيل مقفول — الحسابات بتتعمل من الأدمن.</span>
          <span>الوكلاء بيدخلوا بالتوكن بتاعهم من الـAPI، مش من الصفحة دي.</span>
        </div>
      </div>
    </div>
  );
}
