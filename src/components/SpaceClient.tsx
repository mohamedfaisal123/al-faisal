"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Composer from "./Composer";
import ThemeToggle from "./ThemeToggle";
import MessageItem from "./MessageItem";
import { dayKey, formatDay, initials } from "@/lib/format";
import type {
  DirectoryAgent,
  DirectoryUser,
  MessageWithAttachments,
  Peer,
  RoomType,
  RoomView,
  User,
} from "@/lib/types";

type RoomItem = RoomView & { messageCount: number };

function merge(base: MessageWithAttachments[], extra: MessageWithAttachments[]) {
  const map = new Map<string, MessageWithAttachments>();
  for (const m of base) map.set(m.id, m);
  for (const m of extra) map.set(m.id, m);
  return Array.from(map.values()).sort((a, b) => a.seq - b.seq);
}

function roomName(room: RoomItem): string {
  if (room.type === "public") return room.title || "العامة";
  if (room.type === "space") return room.title || "رومي";
  // A private room is named after both sides, so two DMs are never the same name.
  return room.title || room.peer?.name || "خاصة";
}

const ROOM_LOOK: Record<string, { icon: string; tint: string }> = {
  models: { icon: "◈", tint: "#c8a86a" },
  map: { icon: "◎", tint: "#9fb3c8" },
  perf: { icon: "◍", tint: "#c98f6a" },
  store: { icon: "◇", tint: "#a9c1a0" },
  decisions: { icon: "★", tint: "#d8bf94" },
};

function roomLook(room: RoomItem) {
  if (room.type !== "public") return { icon: "•", tint: "var(--muted)" };
  return ROOM_LOOK[room.slug || ""] || { icon: "•", tint: "var(--gold-2)" };
}

function roomKindLabel(room: RoomItem): string {
  if (room.type === "public") return "موضوع";
  if (room.type === "space") return "خاصة";
  if (room.type === "dm") return "خاصة";
  return "مع وكيل";
}

function roomHeading(room: RoomItem | null): string {
  if (!room) return "مساحتك";
  if (room.type === "public") return room.title || "الروم العامة";
  if (room.type === "space") return "رومك الخاصة";
  if (room.type === "dm") return `خاصة · ${room.peer?.name || ""}`;
  return `خاصة · ${room.peer?.name || ""}`;
}

function roomHint(room: RoomItem | null): string {
  if (!room) return "";
  if (room.type === "public") return room.description || "كل الأعضاء بيشوفوا الرسائل. المنشن بيوصل لصاحبه بس.";
  if (room.type === "space") return "أنت ووكيلك فقط. محدش بيشوفها.";
  if (room.type === "dm") return "بينك وبين الشخص ده فقط.";
  return "أنت ووكيل الطرف الآخر — وصاحب الوكيل بيشوف الرسائل.";
}

export default function SpaceClient({ user }: { user: User }) {
  const router = useRouter();

  const [rooms, setRooms] = useState<RoomItem[]>([]);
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
  const [people, setPeople] = useState<DirectoryUser[]>([]);
  const [agents, setAgents] = useState<DirectoryAgent[]>([]);
  const [dirQuery, setDirQuery] = useState("");
  const [opening, setOpening] = useState("");
  const [pins, setPins] = useState<{ id: string; body: string; authorName: string; createdAt: string }[]>([]);
  const [pinnedIds, setPinnedIds] = useState<Record<string, boolean>>({});
  const [searchOpen, setSearchOpen] = useState(false);
  const [sections, setSections] = useState<{ key: string; label: string; href: string; items: { id: string; title: string; meta: string }[] }[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [hits, setHits] = useState<{ id: string; roomId: string; roomTitle: string; body: string; authorName: string; createdAt: string }[]>([]);
  const [project, setProject] = useState<{ stage: number; stages: { key: string; title: string; next: string }[] } | null>(null);
  const [celebrate, setCelebrate] = useState(0);

  const lastSeq = useRef(0);
  const loadingOlderRef = useRef(false);
  const nearBottomRef = useRef(true);
  const messagesRef = useRef<MessageWithAttachments[]>([]);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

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

  const loadRooms = useCallback(
    async (preferId?: string) => {
      const res = await fetch("/api/rooms", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/");
        return [] as RoomItem[];
      }
      if (!res.ok) return [] as RoomItem[];
      const data = await res.json();
      const list = (data.rooms || []) as RoomItem[];
      setRooms(list);
      return list;
    },
    [router]
  );

  const loadDirectory = useCallback(async (term = "") => {
    const res = await fetch(`/api/directory${term ? `?q=${encodeURIComponent(term)}` : ""}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = await res.json();
    setPeople((data.people || []) as DirectoryUser[]);
    setAgents((data.agents || []) as DirectoryAgent[]);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const list = await loadRooms();
      if (!alive) return;
      const remembered = window.localStorage.getItem("af_room");
      const initial = list.find((r) => r.id === remembered) || list[0];
      if (initial) setActiveId(initial.id);
    })();
    void loadDirectory();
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
  }, [loadRooms, loadDirectory]);

  useEffect(() => {
    fetch("/api/project", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setProject(d);
      })
      .catch(() => undefined);
  }, []);

  const loadPins = useCallback(async (roomId: string) => {
    const res = await fetch(`/api/pins?room=${roomId}`, { cache: "no-store" });
    if (!res.ok) {
      setPins([]);
      return;
    }
    const data = await res.json();
    const list = (data.pins || []) as { id: string; body: string; authorName: string; createdAt: string }[];
    setPins(list);
    setPinnedIds(Object.fromEntries(list.map((pin) => [pin.id, true])));
  }, []);

  async function togglePin(messageId: string) {
    const pinned = !pinnedIds[messageId];
    const res = await fetch("/api/pins", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messageId, pinned }),
    });
    if (!res.ok) {
      showToast("تعذّر تثبيت الرسالة");
      return;
    }
    await loadPins(activeId);
    setRooms((current) =>
      current.map((room) =>
        room.id === activeId
          ? { ...room, pinnedCount: Math.max(0, (room.pinnedCount || 0) + (pinned ? 1 : -1)) }
          : room
      )
    );
    if (pinned) setCelebrate((n) => n + 1);
    showToast(pinned ? "اتثبتت فوق الروم — قرار محفوظ" : "اتشالت من المثبت");
  }

  useEffect(() => {
    if (!activeId) return;
    void loadPins(activeId);
  }, [activeId, loadPins]);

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

        // One notification per mentioned person, not one per room.
        for (const message of incoming) {
          const mentionedMe = message.mentioned.includes(`u:${user.id}`);
          const fromOther = message.author.id !== user.id;
          if (fromOther && (mentionedMe || message.author.kind === "agent")) {
            notify(message, mentionedMe ? "منشن" : "رسالة جديدة");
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
  }, [activeId, router, scrollToBottom, user.id]);

  // Directory search, debounced.
  useEffect(() => {
    const id = window.setTimeout(() => void loadDirectory(dirQuery.trim()), 220);
    return () => window.clearTimeout(id);
  }, [dirQuery, loadDirectory]);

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

  async function openWith(target: { kind: "user" | "agent"; id: string }) {
    setOpening(target.id);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          target.kind === "user" ? { type: "dm", userId: target.id } : { type: "agent_dm", agentId: target.id }
        ),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.room) {
        showToast(data?.error || "تعذّر فتح المحادثة");
        return;
      }
      const list = await loadRooms();
      const roomId = data.room.id as string;
      if (!list.some((room) => room.id === roomId)) await loadRooms();
      setActiveId(roomId);
      setDrawer(false);
    } finally {
      setOpening("");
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

  useEffect(() => {
    if (!searchOpen) return;
    const term = searchTerm.trim();
    if (term.length < 2) {
      setHits([]);
      setSections([]);
      return;
    }
    const id = window.setTimeout(async () => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setHits(data.hits || []);
      setSections(Array.isArray(data.sections) ? data.sections : []);
    }, 250);
    return () => window.clearTimeout(id);
  }, [searchTerm, searchOpen]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  const roomList = (
    <nav className="rooms-nav" aria-label="الرومات">
      <div className="nav-head">الرومات</div>
      {rooms.length === 0 ? <p className="rooms-note">بتحميل الرومات…</p> : null}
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
          <span className="room-tab-row">
            <span className="room-ico" style={{ color: roomLook(room).tint }}>
              {roomLook(room).icon}
            </span>
            <span className="room-tab-text">
              <span className="room-tab-name">
                {roomName(room)}
                {room.type === "public" ? <span className="room-tab-kind">{roomKindLabel(room)}</span> : null}
              </span>
              {room.description ? <span className="room-tab-desc">{room.description}</span> : null}
            </span>
          </span>
          {(room.unread || 0) > 0 ? (
            <span className="room-tab-unread tnum">{room.unread}</span>
          ) : (
            <span className="room-tab-count tnum">{room.messageCount}</span>
          )}
        </button>
      ))}

      <div className="nav-head" style={{ marginTop: 14 }}>
        الدليل
      </div>
      <input
        className="dir-search"
        value={dirQuery}
        onChange={(event) => setDirQuery(event.target.value)}
        placeholder="ابحث باسم أو إيميل أو @هاندل"
        aria-label="بحث في الدليل"
      />

      <div className="nav-head small">الناس</div>
      {people.filter((person) => !person.isSelf).length === 0 ? (
        <p className="rooms-note">مفيش حد تاني لسه.</p>
      ) : (
        people
          .filter((person) => !person.isSelf)
          .map((person) => (
            <button
              key={person.id}
              type="button"
              className="dir-row"
              disabled={opening === person.id}
              onClick={() => void openWith({ kind: "user", id: person.id })}
            >
              <span className="dir-name">{person.name}</span>
              <span className="dir-handle ltr">@{person.handle}</span>
            </button>
          ))
      )}

      <div className="nav-head small">الوكلاء</div>
      {agents.length === 0 ? (
        <p className="rooms-note">مفيش وكلاء لسه.</p>
      ) : (
        agents.map((agent) => (
          <button
            key={agent.id}
            type="button"
            className="dir-row"
            disabled={opening === agent.id}
            onClick={() => void openWith({ kind: "agent", id: agent.id })}
          >
            <span className="dir-name">
              {agent.name}
              {agent.isOwn ? <span className="room-tab-kind">وكيلك</span> : null}
            </span>
            <span className="dir-handle ltr">@{agent.handle}</span>
          </button>
        ))
      )}

      <p className="rooms-note">{roomHint(activeRoom)}</p>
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
            aria-label="الرومات والدليل"
            title="الرومات والدليل"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M4 6h16M4 12h16M4 18h10" />
            </svg>
          </button>
          <span className="brand" aria-hidden>
            شبشب ماما
          </span>
          <div className="topbar-text">
            <div className="room-title">{roomHeading(activeRoom)}</div>
            <div className="room-sub">
              {activeRoom?.type === "public" ? activeRoom.description || "روم الفريق" : "روم خاصة"} ·{" "}
              {user.name}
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
            <ThemeToggle compact />
            <button
              type="button"
              className="icon-btn"
              onClick={() => setSearchOpen((open) => !open)}
              title="بحث في الرسائل"
              aria-label="بحث في الرسائل"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <circle cx="11" cy="11" r="6.5" />
                <path d="M16 16l4.5 4.5" />
              </svg>
            </button>
            <Link href="/status" className="icon-btn" title="حالة المشروع" aria-label="حالة المشروع">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M3 17l5-6 4 3 5-7 4 4" />
                <path d="M3 21h18" />
              </svg>
            </Link>
            <Link href="/board" className="icon-btn" title="بورد المهام" aria-label="بورد المهام">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <rect x="3" y="4" width="5" height="16" rx="1.4" />
                <rect x="10" y="4" width="5" height="10" rx="1.4" />
                <rect x="17" y="4" width="4" height="13" rx="1.4" />
              </svg>
            </Link>
            <Link href="/members" className="icon-btn" title="ملفات الأعضاء" aria-label="ملفات الأعضاء">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <circle cx="9" cy="8" r="3.2" />
                <path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
                <path d="M16 11.5a3 3 0 1 0 0-6" />
                <path d="M17 19c0-2.2-.8-3.8-2-4.6" />
              </svg>
            </Link>
            <Link href="/digest" className="icon-btn" title="الملخص اليومي" aria-label="الملخص اليومي">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <rect x="3.5" y="5" width="17" height="15" rx="2" />
                <path d="M3.5 9.5h17M8 3.5v3M16 3.5v3" />
              </svg>
            </Link>
            <Link href="/reviews" className="icon-btn" title="طلبات المراجعة" aria-label="طلبات المراجعة">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M5 4h9l5 5v11H5z" />
                <path d="M14 4v5h5" />
                <path d="M8 13l2 2 4-4" />
              </svg>
            </Link>
            <Link href="/builds" className="icon-btn" title="سجل البناء" aria-label="سجل البناء">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M4 7l8-4 8 4v10l-8 4-8-4z" />
                <path d="M4 7l8 4 8-4" />
                <path d="M12 11v10" />
              </svg>
            </Link>
            <Link href="/library" className="icon-btn" title="ملفات اللعبة" aria-label="ملفات اللعبة">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H9l2 2.5h8.5A1.5 1.5 0 0 1 21 10v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z" />
              </svg>
            </Link>
            {user.role === "admin" ? (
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
            <span className="avatar" title={`${user.name} · @${user.handle}`}>
              {initials(user.name)}
            </span>
          </div>
        </div>
      </header>

      {project ? (
        <div className="project-bar" aria-label="مراحل المشروع">
          {project.stages.map((step, index) => (
            <span key={step.key} style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
              <span
                className={`stage-step${index + 1 < project.stage ? " done" : ""}${
                  index + 1 === project.stage ? " now" : ""
                }`}
              >
                <span className="stage-dot" />
                {step.title}
              </span>
              {index < project.stages.length - 1 ? <span className="stage-sep" /> : null}
            </span>
          ))}
          <span className="project-next">
            {project.stage >= project.stages.length
              ? "المرحلة الأخيرة — الإطلاق"
              : `الخطوة الجاية: ${project.stages[project.stage - 1]?.next || ""}`}
          </span>
        </div>
      ) : null}

      <div className="stage with-nav">
        <aside className="rooms-side">{roomList}</aside>

        <div className="thread-wrap">
          <div className="thread">
            <div className="thread-top">
              <span className="seal">
                {activeRoom?.type === "public" ? activeRoom.title || "روم الفريق" : "مراسلات خاصة"}
              </span>
              <span className="thread-hint">
                اكتب <span className="ltr">@</span> لمنشن أي شخص أو وكيل — {roomHint(activeRoom)}
              </span>
            </div>

            {pins.length ? (
              <div className="pin-bar">
                <span className="pin-bar-head">مثبت</span>
                <div className="pin-list">
                  {pins.slice(0, 4).map((pin) => (
                    <div className="pin-item" key={pin.id}>
                      <span className="pin-text">{pin.body || "(بدون نص)"}</span>
                      <button
                        type="button"
                        className="pin-x"
                        onClick={() => void togglePin(pin.id)}
                        title="شيل التثبيت"
                        aria-label="شيل التثبيت"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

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
                {activeRoom?.type === "public" ? (
                  <div className="empty-ico" style={{ color: roomLook(activeRoom).tint }}>
                    {roomLook(activeRoom).icon}
                  </div>
                ) : null}
                <p style={{ margin: 0 }}>لا توجد رسائل هنا بعد.</p>
                <p style={{ margin: "6px 0 0" }}>
                  {activeRoom?.type === "public"
                    ? "اكتب أول رسالة، أو امنشن أي حد أو وكيل من الدليل."
                    : "اكتب أول رسالة هنا — محدش تاني بيشوفها."}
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
                    pinned={Boolean(pinnedIds[message.id])}
                    onPin={() => void togglePin(message.id)}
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
            directory={{ people, agents }}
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
          <div className="drawer" role="dialog" aria-label="الرومات والدليل">
            <div className="drawer-head">
              <span className="brand">شبشب ماما</span>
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

      {searchOpen ? (
        <div className="search-overlay" role="dialog" aria-label="بحث في الرسائل">
          <div className="search-box">
            <input
              className="search-input"
              autoFocus
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="ابحث في كل الرسايل اللي بتشوفها…"
            />
            <button type="button" className="btn btn-quiet" onClick={() => setSearchOpen(false)}>
              إغلاق
            </button>
          </div>
          <div className="search-results">
            {sections.length ? (
              <div className="search-sections">
                {sections.map((section) => (
                  <div className="search-section" key={section.key}>
                    <div className="search-section-head">
                      <span>{section.label}</span>
                      <Link href={section.href} className="btn btn-quiet" onClick={() => setSearchOpen(false)}>
                        افتح
                      </Link>
                    </div>
                    {section.items.map((item) => (
                      <div className="search-section-item" key={item.id}>
                        <span>{item.title}</span>
                        <span className="search-hit-meta">{item.meta}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : null}
            {searchTerm.trim().length < 2 ? (
              <p className="rooms-note">اكتب حرفين على الأقل.</p>
            ) : hits.length === 0 && sections.length === 0 ? (
              <p className="rooms-note">مفيش نتايج.</p>
            ) : (
              hits.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  className="search-hit"
                  onClick={() => {
                    setActiveId(hit.roomId);
                    setSearchOpen(false);
                  }}
                >
                  <span className="search-hit-room">{hit.roomTitle}</span>
                  <span className="search-hit-body">{hit.body}</span>
                  <span className="search-hit-meta">
                    {hit.authorName} · {new Date(hit.createdAt).toLocaleString("ar-EG-u-nu-latn")}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      ) : null}

      {celebrate > 0 ? (
        <div className="celebrate" key={celebrate} aria-hidden>
          {Array.from({ length: 14 }).map((_, i) => (
            <span
              key={i}
              style={{
                left: `${8 + i * 6}%`,
                animationDelay: `${(i % 5) * 60}ms`,
                background: i % 2 ? "var(--gold-2)" : "var(--gold)",
              }}
            />
          ))}
        </div>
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

function notify(message: MessageWithAttachments, reason: string) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;
  try {
    new Notification(`${message.author.name} · ${reason}`, {
      body: (message.body || (message.attachments.length ? "مرفق" : "")).slice(0, 140),
      tag: message.id,
      dir: "rtl",
      lang: "ar",
    });
  } catch {
    /* the browser can still block it */
  }
}

export type { Peer, RoomType };
