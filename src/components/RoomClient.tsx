"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Composer from "./Composer";
import MembersPanel from "./MembersPanel";
import MessageItem from "./MessageItem";
import { dayKey, formatDay } from "@/lib/format";
import { handleOf } from "@/lib/mentions";
import type { Member, MessageWithAttachments } from "@/lib/types";

type View = "loading" | "ready" | "removed" | "notfound";
type Me = { email: string; name: string; role: "owner" | "member" };

function mergeMessages(
  base: MessageWithAttachments[],
  extra: MessageWithAttachments[]
): MessageWithAttachments[] {
  const map = new Map<string, MessageWithAttachments>();
  for (const message of base) map.set(message.id, message);
  for (const message of extra) map.set(message.id, message);
  return Array.from(map.values()).sort((a, b) => a.seq - b.seq);
}

export default function RoomClient({ slug }: { slug: string }) {
  const router = useRouter();

  const [view, setView] = useState<View>("loading");
  const [title, setTitle] = useState("");
  const [members, setMembers] = useState<Member[]>([]);
  const [me, setMe] = useState<Me | null>(null);
  const [messages, setMessages] = useState<MessageWithAttachments[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const [toast, setToast] = useState("");
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [notifState, setNotifState] = useState("default");

  const lastSeq = useRef(0);
  const loadingOlderRef = useRef(false);
  const nearBottomRef = useRef(true);
  const messagesRef = useRef<MessageWithAttachments[]>([]);
  const meRef = useRef<Me | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    meRef.current = me;
  }, [me]);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    setNotifState(Notification.permission);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }, []);

  const loadRoom = useCallback(async (): Promise<boolean> => {
    const res = await fetch(`/api/rooms/${slug}`, { cache: "no-store" });
    if (res.status === 401) {
      router.replace(`/?next=${encodeURIComponent(`/room/${slug}`)}`);
      return false;
    }
    if (res.status === 403) {
      setView("removed");
      return false;
    }
    if (res.status === 404) {
      setView("notfound");
      return false;
    }
    if (!res.ok) return false;
    const data = await res.json();
    setTitle(data.room.title);
    setMembers(data.members || []);
    setMe(data.me);
    return true;
  }, [router, slug]);

  const scrollToBottom = useCallback((smooth = false) => {
    const top = document.body.scrollHeight;
    window.scrollTo({ top, behavior: smooth ? "smooth" : "auto" });
    setNewCount(0);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const ok = await loadRoom();
      if (!ok || !alive) return;
      const res = await fetch(`/api/messages?slug=${slug}&limit=30`, { cache: "no-store" });
      if (res.status === 403) {
        setView("removed");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      const list = (data.messages || []) as MessageWithAttachments[];
      if (!alive) return;
      setMessages(list);
      setHasMore(Boolean(data.hasMore));
      lastSeq.current = list.length ? list[list.length - 1].seq : 0;
      setView("ready");
      requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight }));
    })();
    return () => {
      alive = false;
    };
  }, [loadRoom, slug]);

  // New messages: short polling keeps the room live without a socket server.
  useEffect(() => {
    if (view !== "ready") return;
    let stopped = false;

    const poll = async () => {
      if (stopped) return;
      try {
        const res = await fetch(`/api/messages?slug=${slug}&after=${lastSeq.current}&limit=50`, {
          cache: "no-store",
        });
        if (res.status === 403) {
          setView("removed");
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        const incoming = (data.messages || []) as MessageWithAttachments[];
        if (!incoming.length) return;

        lastSeq.current = Math.max(lastSeq.current, incoming[incoming.length - 1].seq);
        setMessages((current) => mergeMessages(current, incoming));

        const self = meRef.current;
        for (const message of incoming) {
          const mine = self && message.author.email.toLowerCase() === self.email.toLowerCase();
          if (mine) continue;
          const mentionedMe =
            self &&
            (message.mentioned.includes(self.email.toLowerCase()) ||
              message.mentioned.includes(handleOf(self.email)));
          const fromAgent = message.author.kind !== "user";
          if ((mentionedMe || fromAgent) && document.visibilityState === "hidden") {
            notify(message, title);
          }
        }

        if (nearBottomRef.current) scrollToBottom();
        else setNewCount((count) => count + incoming.length);
      } catch {
        /* transient network error: next tick retries */
      }
    };

    const id = window.setInterval(poll, 4000);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [view, slug, title, scrollToBottom]);

  // Members can join or be removed while the room is open.
  useEffect(() => {
    if (view !== "ready") return;
    const id = window.setInterval(async () => {
      const res = await fetch(`/api/rooms/${slug}`, { cache: "no-store" }).catch(() => null);
      if (!res) return;
      if (res.status === 403) {
        setView("removed");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setMembers(data.members || []);
    }, 20000);
    return () => window.clearInterval(id);
  }, [view, slug]);

  useEffect(() => {
    const onScroll = () => {
      const distance = document.body.scrollHeight - window.scrollY - window.innerHeight;
      nearBottomRef.current = distance < 220;
      if (nearBottomRef.current) setNewCount(0);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const loadOlder = useCallback(async () => {
    if (loadingOlderRef.current || !hasMore) return;
    const first = messagesRef.current[0];
    if (!first) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    const previousHeight = document.body.scrollHeight;
    const previousY = window.scrollY;
    try {
      const res = await fetch(`/api/messages?slug=${slug}&before=${first.seq}&limit=30`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      const older = (data.messages || []) as MessageWithAttachments[];
      setMessages((current) => mergeMessages(older, current));
      setHasMore(Boolean(data.hasMore));
      requestAnimationFrame(() => {
        const delta = document.body.scrollHeight - previousHeight;
        window.scrollTo(0, previousY + delta);
      });
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [hasMore, slug]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadOlder();
      },
      { rootMargin: "200px 0px 0px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [loadOlder, view]);

  const replyMap = useMemo(() => {
    const map = new Map<string, MessageWithAttachments>();
    for (const message of messages) map.set(message.id, message);
    return map;
  }, [messages]);

  async function removeMember(id: string) {
    const target = members.find((member) => member.id === id);
    if (!target) return;
    const confirmed = window.confirm(`إزالة ${target.name} من الغرفة؟ لن يستطيع فتحها بعد ذلك.`);
    if (!confirmed) return;
    setRemovingId(id);
    try {
      const res = await fetch(`/api/rooms/${slug}/members/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        setMembers(data.members || []);
        showToast("تمت إزالة العضو");
      } else {
        showToast("تعذّرت الإزالة");
      }
    } catch {
      showToast("تعذّرت الإزالة");
    } finally {
      setRemovingId(null);
    }
  }

  async function copyLink() {
    const url = `${window.location.origin}/room/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast("تم نسخ رابط الغرفة");
    } catch {
      showToast(url);
    }
  }

  async function enableNotifications() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showToast("المتصفح لا يدعم الإشعارات");
      return;
    }
    const permission = await Notification.requestPermission();
    setNotifState(permission);
    showToast(permission === "granted" ? "تم تفعيل الإشعارات" : "لم يتم تفعيل الإشعارات");
  }

  if (view === "loading") {
    return (
      <div className="shell">
        <header className="topbar">
          <div className="topbar-inner">
            <span className="brand">AL-FAISAL</span>
            <span className="room-sub">جارٍ فتح الغرفة…</span>
          </div>
        </header>
        <div className="notice">
          <span className="spinner" />
          <p className="muted">لحظة…</p>
        </div>
      </div>
    );
  }

  if (view === "removed" || view === "notfound") {
    return (
      <div className="shell">
        <header className="topbar">
          <div className="topbar-inner">
            <span className="brand">AL-FAISAL</span>
          </div>
        </header>
        <div className="notice">
          <hr className="rule-gold" />
          <h1 className="display" style={{ fontSize: 24, margin: 0, color: "var(--paper)" }}>
            {view === "removed" ? "تمت إزالتك من هذه الغرفة" : "الغرفة غير موجودة"}
          </h1>
          <p className="auth-note" style={{ maxWidth: 380 }}>
            {view === "removed"
              ? "أزال مالك الغرفة عضويتك، ولم يعد الرابط يفتح لك المحادثة. إن كان ذلك خطأً فاطلب من المالك إعادة إضافتك."
              : "الرابط لا يطابق أي غرفة. تأكد من الرابط كاملًا كما وصلك."}
          </p>
          <a className="btn" href="/">
            العودة للرئيسية
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <span className="brand" aria-hidden>
            AL-FAISAL
          </span>
          <div className="topbar-text">
            <div className="room-title">{title}</div>
            <div className="room-sub tnum">
              {membersLabel(members.length)} · غرفة خاصة
            </div>
          </div>

          <div style={{ marginInlineStart: "auto", display: "flex", gap: 6 }}>
            <button
              type="button"
              className="icon-btn"
              onClick={enableNotifications}
              title={notifState === "granted" ? "الإشعارات مفعّلة" : "تفعيل الإشعارات"}
              aria-label="تفعيل الإشعارات"
              style={notifState === "granted" ? { color: "var(--gold-2)", borderColor: "var(--line-strong)" } : undefined}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M18 8a6 6 0 1 0-12 0c0 6-2 7-2 7h16s-2-1-2-7" />
                <path d="M10.3 20a2 2 0 0 0 3.4 0" />
              </svg>
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={copyLink}
              title="نسخ رابط الغرفة"
              aria-label="نسخ رابط الغرفة"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1" />
                <path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1" />
              </svg>
            </button>
            <button
              type="button"
              className="icon-btn members-toggle"
              onClick={() => setDrawer(true)}
              title="الأعضاء"
              aria-label="الأعضاء"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <circle cx="9" cy="8" r="3.2" />
                <path d="M3.5 20a5.5 5.5 0 0 1 11 0" />
                <path d="M16 5.5a3.2 3.2 0 0 1 0 6M17.5 20a5.5 5.5 0 0 0-2.2-4.4" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <div className="stage">
        <div className="thread-wrap">
          <div className="thread">
            <div className="thread-top">
              <span className="seal">مراسلات خاصة</span>
              <span className="thread-hint">
                اكتب <span className="ltr">@</span> لنداء عضو، أو <span className="ltr">@muse</span> و{" "}
                <span className="ltr">@instinct</span> لنداء الوكلاء
              </span>
            </div>

            <div ref={sentinelRef} aria-hidden style={{ height: 1 }} />

            {loadingOlder ? (
              <div className="load-more ornament">
                <span className="spinner" />
              </div>
            ) : hasMore ? (
              <button type="button" className="btn btn-quiet load-more" onClick={() => void loadOlder()}>
                تحميل رسائل أقدم
              </button>
            ) : messages.length ? (
              <div className="ornament" style={{ margin: "10px 0 4px" }}>
                بداية المراسلات
              </div>
            ) : null}

            {messages.length === 0 ? (
              <div className="empty-state">
                <p style={{ margin: 0 }}>لا توجد رسائل بعد.</p>
                <p style={{ margin: "6px 0 0" }}>
                  ابدأ المراسلة، أو أرفق مستندًا، أو سجّل ملاحظة صوتية.
                </p>
              </div>
            ) : null}

            {messages.map((message, index) => {
              const previous = index > 0 ? messages[index - 1] : null;
              const showDay = !previous || dayKey(previous.createdAt) !== dayKey(message.createdAt);
              return (
                <div key={message.id}>
                  {showDay ? (
                    <div className="day-divider">
                      <span>{formatDay(message.createdAt)}</span>
                    </div>
                  ) : null}
                  <MessageItem
                    message={message}
                    meEmail={me?.email || ""}
                    members={members}
                    replySource={message.replyTo ? replyMap.get(message.replyTo) || null : null}
                  />
                </div>
              );
            })}
          </div>

          {newCount > 0 ? (
            <button type="button" className="new-pill" onClick={() => scrollToBottom(true)}>
              {newMessagesLabel(newCount)} ↓
            </button>
          ) : null}

          <Composer
            slug={slug}
            members={members}
            onSent={(message) => {
              setMessages((current) => mergeMessages(current, [message]));
              lastSeq.current = Math.max(lastSeq.current, message.seq);
              requestAnimationFrame(() => scrollToBottom());
            }}
            onError={(message) => showToast(message)}
          />
        </div>

        <aside className="members">
          <MembersPanel
            members={members}
            meEmail={me?.email || ""}
            myRole={me?.role || "member"}
            onRemove={removeMember}
            busyId={removingId}
          />
        </aside>
      </div>

      {drawer ? (
        <>
          <div className="drawer-scrim" onClick={() => setDrawer(false)} />
          <div className="drawer" role="dialog" aria-label="الأعضاء">
            <div className="drawer-head">
              <span className="brand">AL-FAISAL</span>
              <button type="button" className="btn btn-quiet" onClick={() => setDrawer(false)}>
                إغلاق
              </button>
            </div>
            <hr className="rule-flat" style={{ marginBottom: 16 }} />
            <MembersPanel
              members={members}
              meEmail={me?.email || ""}
              myRole={me?.role || "member"}
              onRemove={removeMember}
              busyId={removingId}
            />
          </div>
        </>
      ) : null}

      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}

function membersLabel(count: number): string {
  if (count === 1) return "عضو واحد";
  if (count === 2) return "عضوان";
  if (count <= 10) return `${count} أعضاء`;
  return `${count} عضوًا`;
}

function newMessagesLabel(count: number): string {
  if (count === 1) return "رسالة جديدة";
  if (count === 2) return "رسالتان جديدتان";
  if (count <= 10) return `${count} رسائل جديدة`;
  return `${count} رسالة جديدة`;
}

function notify(message: MessageWithAttachments, roomTitle: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    const body = message.body || (message.attachments.length ? "مرفق" : "");
    new Notification(`${message.author.name} · ${roomTitle}`, {
      body: body.slice(0, 140),
      tag: message.id,
      dir: "rtl",
      lang: "ar",
    });
  } catch {
    /* notifications can be blocked by the browser even when granted */
  }
}
