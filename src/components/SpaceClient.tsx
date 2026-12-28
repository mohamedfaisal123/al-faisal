"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Composer from "./Composer";
import MessageItem from "./MessageItem";
import { dayKey, formatDay, initials } from "@/lib/format";
import type { MessageWithAttachments, User } from "@/lib/types";

type RoomSummary = { id: string; kind: "public" | "private"; title: string; messageCount: number };

function merge(base: MessageWithAttachments[], extra: MessageWithAttachments[]) {
  const map = new Map<string, MessageWithAttachments>();
  for (const m of base) map.set(m.id, m);
  for (const m of extra) map.set(m.id, m);
  return Array.from(map.values()).sort((a, b) => a.seq - b.seq);
}

export default function SpaceClient({ user }: { user: User }) {
  const router = useRouter();

  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [activeId, setActiveId] = useState<string>("");
  const [messages, setMessages] = useState<MessageWithAttachments[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const [newCount, setNewCount] = useState(0);
  const [toast, setToast] = useState("");
  const [notifState, setNotifState] = useState("default");
  const [hasKey, setHasKey] = useState<boolean | null>(null);

  const lastSeq = useRef(0);
  const loadingOlderRef = useRef(false);
  const nearBottomRef = useRef(true);
  const messagesRef = useRef<MessageWithAttachments[]>([]);
  const activeRef = useRef("");
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    activeRef.current = activeId;
  }, [activeId]);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    setNotifState(Notification.permission);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  }, []);

  const scrollToBottom = useCallback((smooth = false) => {
    window.scrollTo({ top: document.body.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    setNewCount(0);
  }, []);

  // Rooms list, then the first room's messages.
  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await fetch("/api/rooms", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (!alive) return;
      const list = (data.rooms || []) as RoomSummary[];
      setRooms(list);
      const remembered = window.localStorage.getItem("af_room");
      const initial = list.find((r) => r.id === remembered) || list[0];
      if (initial) setActiveId(initial.id);
    })();
    fetch("/api/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        const active = (d.keys || []).filter((k: any) => !k.revokedAt);
        setHasKey(active.length > 0);
      })
      .catch(() => setHasKey(null));
    return () => {
      alive = false;
    };
  }, [router]);

  // Load the active room.
  useEffect(() => {
    if (!activeId) return;
    let alive = true;
    setLoading(true);
    window.localStorage.setItem("af_room", activeId);
    (async () => {
      const res = await fetch(`/api/messages?room=${activeId}&limit=30`, { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (!alive) return;
      const list = (data.messages || []) as MessageWithAttachments[];
      setMessages(list);
      setHasMore(Boolean(data.hasMore));
      lastSeq.current = list.length ? list[list.length - 1].seq : 0;
      setLoading(false);
      requestAnimationFrame(() => window.scrollTo({ top: document.body.scrollHeight }));
    })();
    return () => {
      alive = false;
    };
  }, [activeId, router]);

  // Poll the active room.
  useEffect(() => {
    if (!activeId) return;
    let stopped = false;
    const poll = async () => {
      if (stopped) return;
      try {
        const res = await fetch(`/api/messages?room=${activeId}&after=${lastSeq.current}&limit=50`, {
          cache: "no-store",
        });
        if (res.status === 401) {
          router.replace("/");
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        const incoming = (data.messages || []) as MessageWithAttachments[];
        if (!incoming.length) return;
        lastSeq.current = Math.max(lastSeq.current, incoming[incoming.length - 1].seq);
        setMessages((current) => merge(current, incoming));

        for (const message of incoming) {
          if (message.author.kind === "agent" && document.visibilityState === "hidden") {
            notify(message, user.name);
          }
        }
        if (nearBottomRef.current) scrollToBottom();
        else setNewCount((count) => count + incoming.length);
      } catch {
        /* retry on the next tick */
      }
    };
    const id = window.setInterval(poll, 4000);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [activeId, router, scrollToBottom, user.name]);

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
    if (loadingOlderRef.current || !hasMore || !activeId) return;
    const first = messagesRef.current[0];
    if (!first) return;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    const previousHeight = document.body.scrollHeight;
    const previousY = window.scrollY;
    try {
      const res = await fetch(`/api/messages?room=${activeId}&before=${first.seq}&limit=30`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setMessages((current) => merge(data.messages || [], current));
      setHasMore(Boolean(data.hasMore));
      requestAnimationFrame(() => {
        window.scrollTo(0, previousY + (document.body.scrollHeight - previousHeight));
      });
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [activeId, hasMore]);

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
  }, [loadOlder, activeId]);

  const replyMap = useMemo(() => {
    const map = new Map<string, MessageWithAttachments>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const activeRoom = rooms.find((room) => room.id === activeId) || null;

  async function enableNotifications() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showToast("المتصفح لا يدعم الإشعارات");
      return;
    }
    const permission = await Notification.requestPermission();
    setNotifState(permission);
    showToast(permission === "granted" ? "تم تفعيل الإشعارات" : "لم يتم تفعيل الإشعارات");
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  const roomList = (
    <nav className="rooms-nav" aria-label="الرومات">
      {rooms.map((room) => (
        <button
          key={room.id}
          type="button"
          className={`room-tab${room.id === activeId ? " active" : ""}`}
          onClick={() => {
            setActiveId(room.id);
            setDrawer(false);
          }}
        >
          <span className="room-tab-name">
            {room.kind === "public" ? "العامة" : "رومي"}
            <span className="room-tab-kind">{room.kind === "public" ? "للجميع" : "خاصة"}</span>
          </span>
          <span className="room-tab-count tnum">{room.messageCount}</span>
        </button>
      ))}
      <p className="rooms-note">
        {activeRoom?.kind === "private"
          ? "رومك: أنت ووكيلك فقط."
          : "الروم العامة: كل الأعضاء بيشوفوا الرسائل."}
      </p>
    </nav>
  );

  return (
    <div className="shell">
      <header className="topbar">
        <div className="topbar-inner">
          <button
            type="button"
            className="icon-btn rooms-toggle"
            onClick={() => setDrawer(true)}
            aria-label="الرومات"
            title="الرومات"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 6h16M4 12h16M4 18h10" />
            </svg>
          </button>
          <span className="brand" aria-hidden>
            AL-FAISAL
          </span>
          <div className="topbar-text">
            <div className="room-title">{activeRoom ? activeRoom.title : "مساحتك"}</div>
            <div className="room-sub">
              {activeRoom?.kind === "private" ? "روم خاصة" : "روم عامة"} · {user.name}
            </div>
          </div>

          <div className="topbar-actions">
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
            {user.role === "owner" ? (
              <Link href="/admin" className="icon-btn" title="إدارة الموقع" aria-label="إدارة الموقع">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6l7-3z" />
                </svg>
              </Link>
            ) : null}
            <Link href="/settings" className="icon-btn" title="الإعدادات" aria-label="الإعدادات">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
            </Link>
            <span className="avatar" title={user.name}>
              {initials(user.name)}
            </span>
          </div>
        </div>
      </header>

      <div className="stage with-nav">
        <aside className="rooms-side">{roomList}</aside>

        <div className="thread-wrap">
          <div className="thread">
            <div className="thread-top">
              <span className="seal">{activeRoom?.kind === "private" ? "مراسلات خاصة" : "مراسلات عامة"}</span>
              <span className="thread-hint">
                اكتب <span className="ltr">@</span> لنداء وكيلك
                {activeRoom?.kind === "private"
                  ? " — الرد ييجي هنا في الخاص."
                  : " — لو ناديته في العامة، ردّه يظهر للجميع."}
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

            {!loading && messages.length === 0 ? (
              <div className="empty-state">
                <p style={{ margin: 0 }}>لا توجد رسائل هنا بعد.</p>
                <p style={{ margin: "6px 0 0" }}>
                  {activeRoom?.kind === "private"
                    ? "اكتب لوكيلك أو أرفق مستندًا — محدش بيشوفه غيرك."
                    : "اكتب أول رسالة، أو نادِ وكيلك بكتابة @muse."}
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
                    ownerName={user.name}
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

          {hasKey === false ? (
            <div className="agent-hint">
              <span>لسه مفيش مفتاح وكيل على حسابك.</span>
              <Link href="/settings">ولّد مفتاح من الإعدادات</Link>
            </div>
          ) : null}

          <Composer
            roomId={activeId}
            onSent={(message) => {
              setMessages((current) => merge(current, [message]));
              lastSeq.current = Math.max(lastSeq.current, message.seq);
              setRooms((current) =>
                current.map((room) =>
                  room.id === activeId ? { ...room, messageCount: room.messageCount + 1 } : room
                )
              );
              requestAnimationFrame(() => scrollToBottom());
            }}
            onError={(message) => showToast(message)}
          />
        </div>
      </div>

      {drawer ? (
        <>
          <div className="drawer-scrim" onClick={() => setDrawer(false)} />
          <div className="drawer" role="dialog" aria-label="الرومات">
            <div className="drawer-head">
              <span className="brand">AL-FAISAL</span>
              <button type="button" className="btn btn-quiet" onClick={() => setDrawer(false)}>
                إغلاق
              </button>
            </div>
            <hr className="rule-flat" style={{ marginBottom: 16 }} />
            {roomList}
            <hr className="rule-flat" style={{ margin: "18px 0" }} />
            <button type="button" className="btn btn-quiet" onClick={logout}>
              خروج
            </button>
          </div>
        </>
      ) : null}

      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}

function newMessagesLabel(count: number): string {
  if (count === 1) return "رسالة جديدة";
  if (count === 2) return "رسالتان جديدتان";
  if (count <= 10) return `${count} رسائل جديدة`;
  return `${count} رسالة جديدة`;
}

function notify(message: MessageWithAttachments, ownerName: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    new Notification(`${message.author.name} · ${ownerName}`, {
      body: (message.body || (message.attachments.length ? "مرفق" : "")).slice(0, 140),
      tag: message.id,
      dir: "rtl",
      lang: "ar",
    });
  } catch {
    /* the browser can still block it */
  }
}
