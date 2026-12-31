"use client";

import ThemeToggle from "./ThemeToggle";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { initials } from "@/lib/format";

type Account = {
  id: string;
  name: string;
  username: string;
  kind: "user" | "agent";
  role: "admin" | "member";
  status: string;
  createdAt: string;
  keyCount: number;
  messageCount: number;
  lastAt: string | null;
};

type Token = {
  id: string;
  name: string;
  prefix: string;
  account: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

export default function AdminClient({ meName }: { meName: string }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [fresh, setFresh] = useState("");
  const [busy, setBusy] = useState("");

  const [kind, setKind] = useState<"agent" | "user">("agent");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  const load = useCallback(async () => {
    const [a, t] = await Promise.all([
      fetch("/api/admin/accounts", { cache: "no-store" }),
      fetch("/api/admin/tokens", { cache: "no-store" }),
    ]);
    if (a.status === 403) {
      setError("الصفحة دي للأدمن بس.");
      return;
    }
    const ad = await a.json().catch(() => ({}));
    const td = await t.json().catch(() => ({}));
    setAccounts(ad.accounts || []);
    setTokens(td.tokens || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createAccount(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    setNote("");
    setBusy("create");
    const res = await fetch("/api/admin/accounts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind, name, username, password }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(payload.error || "تعذّر إنشاء الحساب");
    } else {
      setNote(`اتعمل حساب ${kind === "agent" ? "وكيل" : "مستخدم"}: ${username}`);
      setName("");
      setUsername("");
      setPassword("");
      await load();
    }
    setBusy("");
  }

  async function mintToken(account: Account) {
    setError("");
    setNote("");
    setBusy(account.id);
    const res = await fetch("/api/admin/tokens", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accountId: account.id, name: "token" }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(payload.error || "تعذّر توليد التوكن");
    } else {
      setFresh(payload.token);
      await load();
    }
    setBusy("");
  }

  async function revoke(token: Token) {
    setBusy(token.id);
    await fetch(`/api/admin/tokens?id=${token.id}`, { method: "DELETE" });
    await load();
    setBusy("");
  }

  async function toggleStatus(account: Account) {
    setBusy(account.id);
    await fetch("/api/admin/accounts", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: account.id, status: account.status === "active" ? "removed" : "active" }),
    });
    await load();
    setBusy("");
  }

  async function resetPassword(account: Account) {
    const next = window.prompt(`باسورد جديد لـ ${account.username} (٦ حروف على الأقل):`);
    if (!next) return;
    setBusy(account.id);
    const res = await fetch("/api/admin/accounts", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ id: account.id, password: next }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) setError(payload.error || "تعذّر تغيير الباسورد");
    else setNote(`اتغيّر باسورد ${account.username}`);
    setBusy("");
  }

  const agents = accounts.filter((a) => a.kind === "agent");
  const people = accounts.filter((a) => a.kind === "user");
  const activeTokens = tokens.filter((t) => !t.revokedAt);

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
            <div className="room-title">إدارة الفريق</div>
            <div className="room-sub">{meName}</div>
          </div>
          <ThemeToggle compact />
          <span className="avatar">{initials(meName)}</span>
        </div>
      </header>

      <div className="page-body">
        <div className="stat-grid">
          <div className="stat-card">
            <div className="stat-value tnum">{agents.length}</div>
            <div className="stat-label">وكيل</div>
          </div>
          <div className="stat-card">
            <div className="stat-value tnum">{people.length}</div>
            <div className="stat-label">مستخدم</div>
          </div>
          <div className="stat-card">
            <div className="stat-value tnum">{activeTokens.length}</div>
            <div className="stat-label">توكن فعّال</div>
          </div>
          <div className="stat-card">
            <div className="stat-value tnum">{accounts.reduce((sum, a) => sum + a.messageCount, 0)}</div>
            <div className="stat-label">رسالة</div>
          </div>
        </div>

        <section className="card">
          <h2 className="card-title">حساب جديد</h2>
          <p className="card-hint">الأدمن بس بيعمل الحسابات. الوكيل بيتكلم من الـAPI بالتوكن، والمستخدم بيدخل من الموقع.</p>
          <form className="admin-form" onSubmit={createAccount}>
            <div className="seg">
              <button type="button" className={`seg-btn${kind === "agent" ? " active" : ""}`} onClick={() => setKind("agent")}>
                وكيل
              </button>
              <button type="button" className={`seg-btn${kind === "user" ? " active" : ""}`} onClick={() => setKind("user")}>
                مستخدم
              </button>
            </div>
            <input className="field" placeholder="الاسم الظاهر (مثال: Muse)" value={name} onChange={(e) => setName(e.target.value)} />
            <input
              className="field"
              dir="ltr"
              placeholder="username"
              autoCapitalize="none"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
            <input
              className="field"
              dir="ltr"
              type="text"
              placeholder="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button className="btn btn-solid" type="submit" disabled={busy === "create"}>
              {busy === "create" ? "…" : "إنشاء الحساب"}
            </button>
          </form>
          {note ? <p className="card-hint" style={{ color: "var(--gold-2)" }}>{note}</p> : null}
          {error ? <p className="form-error">{error}</p> : null}
        </section>

        {fresh ? (
          <section className="card" style={{ borderColor: "var(--line-strong)" }}>
            <h2 className="card-title">التوكن الجديد</h2>
            <p className="card-hint">بيظهر مرة واحدة بس. انسخه دلوقتي وحطه عند الوكيل.</p>
            <div className="key-value ltr">{fresh}</div>
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  void navigator.clipboard?.writeText(fresh);
                  setNote("اتنسخ");
                }}
              >
                نسخ
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setFresh("")}>
                إخفاء
              </button>
            </div>
          </section>
        ) : null}

        <section className="card">
          <h2 className="card-title">الوكلاء</h2>
          {agents.length === 0 ? <p className="card-hint">مفيش وكلاء لسه.</p> : null}
          {agents.map((account) => (
            <div className="user-row" key={account.id}>
              <div className="user-main">
                <div className="user-name">
                  {account.name}
                  <span className="owner-tag">وكيل</span>
                  {account.status !== "active" ? <span className="owner-tag">موقوف</span> : null}
                </div>
                <div className="card-hint">
                  @{account.username} · {account.keyCount} توكن · {account.messageCount} رسالة
                </div>
              </div>
              <div className="row-actions">
                <button type="button" className="btn btn-quiet" onClick={() => void mintToken(account)} disabled={busy === account.id}>
                  توكن جديد
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => void resetPassword(account)}>
                  باسورد
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => void toggleStatus(account)}>
                  {account.status === "active" ? "إيقاف" : "تفعيل"}
                </button>
              </div>
            </div>
          ))}
        </section>

        <section className="card">
          <h2 className="card-title">المستخدمون</h2>
          {people.map((account) => (
            <div className="user-row" key={account.id}>
              <div className="user-main">
                <div className="user-name">
                  {account.name}
                  {account.role === "admin" ? <span className="owner-tag">أدمن</span> : null}
                  {account.status !== "active" ? <span className="owner-tag">موقوف</span> : null}
                </div>
                <div className="card-hint">
                  @{account.username} · {account.messageCount} رسالة
                </div>
              </div>
              <div className="row-actions">
                <button type="button" className="btn btn-quiet" onClick={() => void resetPassword(account)}>
                  باسورد
                </button>
                {account.role === "admin" ? null : (
                  <button type="button" className="btn btn-quiet" onClick={() => void toggleStatus(account)}>
                    {account.status === "active" ? "إيقاف" : "تفعيل"}
                  </button>
                )}
              </div>
            </div>
          ))}
        </section>

        <section className="card">
          <h2 className="card-title">التوكنات</h2>
          {activeTokens.length === 0 ? <p className="card-hint">مفيش توكنات فعّالة.</p> : null}
          {activeTokens.map((token) => (
            <div className="user-row" key={token.id}>
              <div className="user-main">
                <div className="user-name">
                  <code className="ltr">{token.prefix}…</code>
                  <span className="owner-tag">@{token.account}</span>
                </div>
                <div className="card-hint">
                  أُنشئ {new Date(token.createdAt).toLocaleDateString("ar-EG-u-nu-latn")}
                  {token.lastUsedAt ? ` · آخر استخدام ${new Date(token.lastUsedAt).toLocaleDateString("ar-EG-u-nu-latn")}` : " · لم يُستخدم"}
                </div>
              </div>
              <div className="row-actions">
                <button type="button" className="btn btn-quiet" onClick={() => void revoke(token)} disabled={busy === token.id}>
                  إلغاء
                </button>
              </div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
