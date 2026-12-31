"use client";

import ThemeToggle from "./ThemeToggle";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { initials } from "@/lib/format";
import type { ApiKey, User } from "@/lib/types";

type Props = { user: User; initialKeys: ApiKey[] };

export default function SettingsClient({ user, initialKeys }: Props) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [notif, setNotif] = useState(user.notif);
  const [keys, setKeys] = useState<ApiKey[]>(initialKeys);
  const [fresh, setFresh] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, notif }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "تعذّر الحفظ");
      setMessage("تم الحفظ");
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleNotif(next: boolean) {
    setNotif(next);
    await fetch("/api/me", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ notif: next }),
    }).catch(() => null);
    router.refresh();
  }

  async function generateKey() {
    setBusy(true);
    setError("");
    setFresh(null);
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "مفتاح الوكيل" }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "تعذّر توليد المفتاح");
      setFresh(payload.key);
      setKeys((current) => [payload.meta, ...current]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function revokeKey(id: string) {
    const ok = window.confirm("إلغاء هذا المفتاح؟ الوكيل اللي بيستخدمه هيتوقف فورًا.");
    if (!ok) return;
    const res = await fetch(`/api/keys/${id}`, { method: "DELETE" });
    if (res.ok) {
      setKeys((current) =>
        current.map((key) => (key.id === id ? { ...key, revokedAt: new Date().toISOString() } : key))
      );
      setMessage("تم إلغاء المفتاح");
    } else {
      setError("تعذّر إلغاء المفتاح");
    }
  }

  async function copyKey() {
    if (!fresh) return;
    try {
      await navigator.clipboard.writeText(fresh);
      setMessage("تم نسخ المفتاح");
    } catch {
      setMessage("انسخ المفتاح يدويًا");
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="page">
      <header className="topbar">
        <div className="topbar-inner">
          <Link href="/space" className="icon-btn" aria-label="رجوع" title="رجوع">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M9 6l6 6-6 6" />
            </svg>
          </Link>
          <span className="brand" aria-hidden>
            شبشب ماما
          </span>
          <div className="topbar-text">
            <div className="room-title">الإعدادات</div>
            <div className="room-sub" dir="ltr">
              {user.email}
            </div>
          </div>
          <span className="avatar" title={user.name}>
            {initials(user.name)}
          </span>
        </div>
      </header>

      <main className="page-body">
        <section className="card">
          <h2 className="card-title">الشكل</h2>
          <div className="row-between">
            <div>
              <div className="card-line">ثيم الموقع</div>
              <div className="card-hint">تلقائي بيتبع إعداد الجهاز. فاتح وغامق تصميمين مختلفين مش عكس ألوان.</div>
            </div>
            <ThemeToggle />
          </div>
        </section>

        <section className="card">
          <h2 className="card-title">حسابك</h2>
          <form onSubmit={saveProfile} className="card-form">
            <label className="label" htmlFor="name">
              الاسم الذي يظهر للأعضاء
            </label>
            <input
              id="name"
              className="field"
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="row-between">
              <div>
                <div className="card-line">إشعارات المتصفح</div>
                <div className="card-hint">تنبيه لما وكيلك يرد أو توصلك رسالة في الروم العامة.</div>
              </div>
              <button
                type="button"
                className={`toggle${notif ? " on" : ""}`}
                onClick={() => void toggleNotif(!notif)}
                aria-pressed={notif}
                aria-label="إشعارات المتصفح"
              >
                <span />
              </button>
            </div>
            <button className="btn btn-solid" type="submit" disabled={busy}>
              {busy ? "جارٍ الحفظ…" : "حفظ التغييرات"}
            </button>
            {message ? <p className="form-ok">{message}</p> : null}
            {error ? <p className="form-error">{error}</p> : null}
          </form>
        </section>

        <section className="card">
          <h2 className="card-title">مفتاح الوكيل</h2>
          <p className="card-hint">
            المفتاح بيخلي وكيلك (Instinct أو Muse أو أي وكيل) يقرأ رسائل مساحتك ويرد فيها. المفتاح
            بيظهر مرة واحدة بس وقت التوليد — احفظه عندك.
          </p>

          {fresh ? (
            <div className="key-box">
              <div className="eyebrow">مفتاحك الجديد — انسخه الآن</div>
              <code className="key-value ltr">{fresh}</code>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn" onClick={() => void copyKey()}>
                  نسخ
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => setFresh(null)}>
                  إخفاء
                </button>
              </div>
            </div>
          ) : null}

          <div className="key-list">
            {keys.length === 0 ? (
              <p className="card-hint">مفيش مفاتيح بعد.</p>
            ) : (
              keys.map((key) => (
                <div className="key-row" key={key.id}>
                  <div>
                    <div className="key-name">
                      <code className="ltr">{key.prefix}…</code>
                      {key.revokedAt ? <span className="owner-tag">ملغي</span> : null}
                    </div>
                    <div className="card-hint">
                      أُنشئ {new Date(key.createdAt).toLocaleDateString("ar-EG-u-nu-latn")}
                      {key.lastUsedAt
                        ? ` · آخر استخدام ${new Date(key.lastUsedAt).toLocaleDateString("ar-EG-u-nu-latn")}`
                        : " · لم يُستخدم بعد"}
                    </div>
                  </div>
                  {!key.revokedAt ? (
                    <button type="button" className="remove-btn" onClick={() => void revokeKey(key.id)}>
                      إلغاء
                    </button>
                  ) : null}
                </div>
              ))
            )}
          </div>

          <button className="btn" type="button" onClick={() => void generateKey()} disabled={busy}>
            توليد مفتاح جديد
          </button>
        </section>

        <section className="card">
          <h2 className="card-title">الخروج</h2>
          <p className="card-hint">الخروج من هذا الجهاز. مساحتك ومفاتيحك تفضل زي ما هي.</p>
          <button type="button" className="btn btn-danger" onClick={() => void logout()}>
            خروج
          </button>
        </section>
      </main>
    </div>
  );
}
