"use client";

import { useEffect, useRef, useState } from "react";
import { uploadFile, type UploadedFile } from "@/lib/upload";
import { formatDuration } from "@/lib/format";
import type { DirectoryAgent, DirectoryUser, MessageWithAttachments } from "@/lib/types";

type Props = {
  roomId: string;
  onSent: (message: MessageWithAttachments) => void;
  onError?: (message: string) => void;
  directory?: { people: DirectoryUser[]; agents: DirectoryAgent[] };
};

type Candidate = { handle: string; label: string; kind: "user" | "agent" };

type PendingUpload = { id: string; name: string; percent: number };

export default function Composer({ roomId, onSent, onError, directory }: Props) {
  const [text, setText] = useState("");
  const [pending, setPending] = useState<UploadedFile[]>([]);
  const [uploads, setUploads] = useState<PendingUpload[]>([]);
  const [dragging, setDragging] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [mention, setMention] = useState<{ start: number; query: string } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [recording, setRecording] = useState(false);
  const [recordMs, setRecordMs] = useState(0);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const candidates: Candidate[] = [
    ...(directory?.agents || []).map((agent) => ({
      handle: agent.handle,
      label: `${agent.name} · وكيل ${agent.ownerName}`,
      kind: "agent" as const,
    })),
    ...(directory?.people || [])
      .filter((person) => !person.isSelf)
      .map((person) => ({ handle: person.handle, label: `${person.name} · شخص`, kind: "user" as const })),
  ].filter((candidate) => Boolean(candidate.handle));

  const filtered = mention
    ? candidates.filter(
        (candidate) =>
          !mention.query ||
          candidate.handle.toLowerCase().includes(mention.query.toLowerCase()) ||
          candidate.label.toLowerCase().includes(mention.query.toLowerCase())
      )
    : [];

  useEffect(() => {
    setActiveIndex(0);
  }, [mention?.query]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      recorderRef.current?.stream.getTracks().forEach((track) => track.stop());
    };
  }, []);

  function grow() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }

  function syncMention(value: string, caret: number) {
    const upto = value.slice(0, caret);
    const match = /(?:^|\s)@([^\s@]*)$/.exec(upto);
    if (!match) {
      setMention(null);
      return;
    }
    setMention({ start: upto.lastIndexOf("@"), query: match[1] });
  }

  function onChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    const value = event.target.value;
    setText(value);
    syncMention(value, event.target.selectionStart ?? value.length);
    requestAnimationFrame(grow);
  }

  function insertMention(candidate: Candidate) {
    if (!mention) return;
    const before = text.slice(0, mention.start);
    const after = text.slice(mention.start + 1 + mention.query.length);
    const next = `${before}@${candidate.handle} ${after}`;
    setText(next);
    setMention(null);
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      const caret = before.length + candidate.handle.length + 2;
      el.setSelectionRange(caret, caret);
      grow();
    });
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (mention && filtered.length) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % filtered.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((index) => (index - 1 + filtered.length) % filtered.length);
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        insertMention(filtered[activeIndex] || filtered[0]);
        return;
      }
      if (event.key === "Escape") {
        setMention(null);
        return;
      }
    }

    const desktop = typeof window !== "undefined" && window.innerWidth >= 900;
    if (event.key === "Enter" && !event.shiftKey && desktop) {
      event.preventDefault();
      void send();
    }
  }

  async function handleFiles(list: FileList | null) {
    if (!list || !list.length) return;
    await handleFileArray(Array.from(list));
    if (fileRef.current) fileRef.current.value = "";
  }

  /**
   * One upload path for the picker, a paste and a drop: a pasted screenshot is
   * just another file, and it hits the same size and type limits.
   */
  async function handleFileArray(incoming: File[]) {
    if (!incoming.length) return;
    const files = incoming.slice(0, 10);
    for (const file of files) {
      const id = `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setUploads((current) => [...current, { id, name: file.name, percent: 0 }]);
      try {
        const uploaded = await uploadFile(file, file.name, (percent) => {
          setUploads((current) =>
            current.map((item) => (item.id === id ? { ...item, percent } : item))
          );
        });
        setPending((current) => [...current, uploaded]);
      } catch (err) {
        setError(`تعذّر رفع «${file.name}»: ${(err as Error).message}`);
        onError?.(`تعذّر رفع «${file.name}»`);
      } finally {
        setUploads((current) => current.filter((item) => item.id !== id));
      }
    }
  }

  function onPaste(event: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = event.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind !== "file") continue;
      const file = item.getAsFile();
      if (!file) continue;
      const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg");
      files.push(new File([file], `paste-${Date.now()}.${ext}`, { type: file.type }));
    }
    if (files.length) {
      event.preventDefault();
      void handleFileArray(files);
    }
  }

  function onDrop(event: React.DragEvent<HTMLDivElement>) {
    const dropped = Array.from(event.dataTransfer?.files || []);
    setDragging(false);
    if (!dropped.length) return;
    event.preventDefault();
    void handleFileArray(dropped);
  }

  async function send(overrides?: { body?: string; attachments?: UploadedFile[] }) {
    const body = overrides?.body ?? text;
    const attachments = overrides?.attachments ?? pending;
    if (sending) return;
    if (!body.trim() && attachments.length === 0) return;

    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/messages", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ roomId, body, attachments }),
      });
      const payload = await res.json();
      if (!res.ok) throw new Error(payload.error || "تعذّر الإرسال");
      onSent(payload.message as MessageWithAttachments);
      if (!overrides) {
        setText("");
        setPending([]);
        setMention(null);
        requestAnimationFrame(grow);
      }
    } catch (err) {
      setError((err as Error).message || "تعذّر الإرسال");
    } finally {
      setSending(false);
    }
  }

  async function startRecording() {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const supported = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find(
        (type) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)
      );
      const recorder = new MediaRecorder(stream, supported ? { mimeType: supported } : undefined);
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (timerRef.current) clearInterval(timerRef.current);
        setRecording(false);
        setRecordMs(0);
        const type = recorder.mimeType || supported || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        if (blob.size < 900) {
          setError("التسجيل قصير جدًا");
          return;
        }
        const ext = type.includes("mp4") ? "m4a" : "webm";
        const id = "voice";
        setUploads((current) => [...current, { id, name: "تسجيل صوتي", percent: 0 }]);
        try {
          const uploaded = await uploadFile(blob, `voice-${Date.now()}.${ext}`, (percent) => {
            setUploads((current) =>
              current.map((item) => (item.id === id ? { ...item, percent } : item))
            );
          });
          await send({ body: "", attachments: [uploaded] });
        } catch (err) {
          setError(`تعذّر رفع التسجيل: ${(err as Error).message}`);
        } finally {
          setUploads((current) => current.filter((item) => item.id !== id));
        }
      };
      recorder.start(200);
      recorderRef.current = recorder;
      setRecording(true);
      setRecordMs(0);
      const started = Date.now();
      timerRef.current = setInterval(() => setRecordMs(Date.now() - started), 200);
    } catch {
      setError("تعذّر الوصول إلى الميكروفون. اسمح للموقع باستخدامه أولًا.");
    }
  }

  function stopRecording() {
    recorderRef.current?.stop();
    recorderRef.current = null;
  }

  function cancelRecording() {
    if (recorderRef.current) {
      const recorder = recorderRef.current;
      recorder.ondataavailable = null;
      recorder.onstop = () => {
        recorder.stream.getTracks().forEach((track) => track.stop());
      };
      recorder.stop();
      recorderRef.current = null;
    }
    if (timerRef.current) clearInterval(timerRef.current);
    setRecording(false);
    setRecordMs(0);
  }

  const busy = sending || uploads.length > 0;

  return (
    <div
      className={`composer${dragging ? " composer-dragging" : ""}`}
      onDragOver={(event) => {
        if (event.dataTransfer?.types?.includes("Files")) {
          event.preventDefault();
          setDragging(true);
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      {dragging ? <div className="composer-drop">سيّب الملف هنا وهيترفع كمرفق</div> : null}
      <div className="composer-inner">
        {mention && filtered.length ? (
          <div className="mention-pop" role="listbox" aria-label="نداء الوكيل">
            {filtered.map((candidate, index) => {
              const previous = index > 0 ? filtered[index - 1] : null;
              const showGroup = !previous || previous.kind !== candidate.kind;
              return (
                <div key={candidate.handle}>
                  {showGroup ? (
                    <div className="mention-group">{candidate.kind === "agent" ? "الوكلاء" : "الناس"}</div>
                  ) : null}
                  <button
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    data-active={index === activeIndex}
                    className="mention-item"
                    onMouseDown={(event) => {
                      event.preventDefault();
                      insertMention(candidate);
                    }}
                  >
                    <span className="handle">@{candidate.handle}</span>
                    <span className="who">{candidate.label}</span>
                  </button>
                </div>
              );
            })}
          </div>
        ) : null}

        {recording ? (
          <div className="recording">
            <span className="dot" />
            <span>جارٍ التسجيل</span>
            <span className="tnum">{formatDuration(recordMs)}</span>
            <span style={{ marginInlineStart: "auto", display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-quiet" onClick={cancelRecording}>
                إلغاء
              </button>
              <button type="button" className="btn" onClick={stopRecording}>
                إرسال التسجيل
              </button>
            </span>
          </div>
        ) : (
          <>
            {pending.length || uploads.length ? (
              <div className="pending-list">
                {pending.map((file) => (
                  <span className="pending" key={`${file.url}-${file.name}`}>
                    <span className="name">{file.name}</span>
                    <button
                      type="button"
                      aria-label={`إزالة ${file.name}`}
                      onClick={() =>
                        setPending((current) => current.filter((item) => item.url !== file.url))
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
                {uploads.map((upload) => (
                  <span className="pending" key={upload.id}>
                    <span className="spinner" />
                    <span className="name">{upload.name}</span>
                    <span className="tnum">{upload.percent}%</span>
                  </span>
                ))}
              </div>
            ) : null}

            <div className="composer-row">
              <button
                type="button"
                className="icon-btn"
                onClick={() => fileRef.current?.click()}
                aria-label="إرفاق ملف"
                title="إرفاق ملف"
                disabled={busy}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M21.4 11.6l-8.9 8.9a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5" />
                </svg>
              </button>

              <textarea
                ref={textareaRef}
                onPaste={onPaste}
                className="composer-input"
                placeholder="اكتب رسالة…"
                rows={1}
                value={text}
                onChange={onChange}
                onKeyDown={onKeyDown}
                onBlur={() => setTimeout(() => setMention(null), 120)}
                aria-label="نص الرسالة"
              />

              <button
                type="button"
                className="icon-btn"
                onClick={startRecording}
                aria-label="تسجيل صوتي"
                title="تسجيل صوتي"
                disabled={busy}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <rect x="9" y="3" width="6" height="11" rx="3" />
                  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                </svg>
              </button>

              <button
                type="button"
                className="send-btn"
                onClick={() => void send()}
                disabled={busy || (!text.trim() && pending.length === 0)}
                aria-label="إرسال"
                title="إرسال"
              >
                {sending ? (
                  <span className="spinner" />
                ) : (
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
                    <path d="M20 4L3 11l7 2.5L12.5 21 20 4z" />
                  </svg>
                )}
              </button>
            </div>

            <div className="composer-meta">
              <span>@ لنداء وكيلك</span>
              <span className="desktop-only">·</span>
              <span className="desktop-only">Enter إرسال على الحاسوب</span>
              {error ? <span style={{ color: "#d99a86" }}>· {error}</span> : null}
            </div>
          </>
        )}

        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          accept="image/*,video/*,audio/*,application/pdf,.pdf,.glb,.gltf,.tscn,.tres,.gd,.gdshader,.json,.zip,.txt,.md"
          onChange={(event) => void handleFiles(event.target.files)}
        />
      </div>
    </div>
  );
}
