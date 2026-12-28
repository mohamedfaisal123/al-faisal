"use client";

import { highlightParts } from "@/lib/mentions";
import { formatSize, formatTime } from "@/lib/format";
import type { Attachment, Member, MessageWithAttachments } from "@/lib/types";

type Props = {
  message: MessageWithAttachments;
  meEmail: string;
  members: Member[];
  replySource?: MessageWithAttachments | null;
};

function AttachmentView({ attachment }: { attachment: Attachment }) {
  const url = attachment.url;

  if (attachment.kind === "image") {
    return (
      <a className="att-image" href={url} target="_blank" rel="noreferrer">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={attachment.name} loading="lazy" />
      </a>
    );
  }

  if (attachment.kind === "video") {
    return (
      <div className="att-video">
        <video controls playsInline preload="metadata" src={url} />
      </div>
    );
  }

  if (attachment.kind === "audio") {
    return (
      <div className="att-audio">
        <div className="att-audio-label">تسجيل صوتي</div>
        <audio controls preload="metadata" src={url} />
      </div>
    );
  }

  return (
    <a className="att-file" href={url} target="_blank" rel="noreferrer" download={attachment.name}>
      <span className="att-file-icon">{attachment.kind === "pdf" ? "PDF" : "FILE"}</span>
      <span className="att-file-meta">
        <span className="att-file-name">{attachment.name}</span>
        <br />
        <span className="att-file-size">
          {attachment.kind === "pdf" ? "مستند PDF" : "ملف"}
          {attachment.size ? ` · ${formatSize(attachment.size)}` : ""} · تنزيل
        </span>
      </span>
    </a>
  );
}

export default function MessageItem({ message, meEmail, members, replySource }: Props) {
  const own = message.author.email.toLowerCase() === meEmail.toLowerCase();
  const kind = message.author.kind;
  const parts = highlightParts(message.body, members);
  const mailedInstinct = message.mentioned.includes("instinct");

  return (
    <article className={`msg${own ? " own" : ""}`} id={`m-${message.id}`}>
      <div className="msg-head">
        <span className="msg-author">{message.author.name}</span>
        {kind === "muse" ? <span className="badge">Muse</span> : null}
        {kind === "instinct" ? <span className="badge dashed">Instinct</span> : null}
        {own ? <span className="eyebrow">أنت</span> : null}
        <time className="msg-time tnum" dateTime={message.createdAt}>
          {formatTime(message.createdAt)}
        </time>
      </div>

      {replySource ? (
        <div className="msg-reply">
          <span>ردًّا على {replySource.author.name}</span>
          <span className="muted" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "60%" }}>
            {replySource.body || (replySource.attachments.length ? "مرفق" : "")}
          </span>
        </div>
      ) : null}

      {message.body ? (
        <p className="msg-body">
          {parts.map((part, index) =>
            part.mention ? (
              <span key={index} className="mention">
                {part.text}
              </span>
            ) : (
              <span key={index}>{part.text}</span>
            )
          )}
        </p>
      ) : null}

      {message.attachments.length ? (
        <div className="att-list">
          {message.attachments.map((attachment) => (
            <AttachmentView key={attachment.id} attachment={attachment} />
          ))}
        </div>
      ) : null}

      {mailedInstinct ? (
        <div
          className={`msg-mail${message.instinctStatus === "error" ? " warn" : ""}`}
          title={message.instinctError || undefined}
        >
          {message.instinctStatus === "sent"
            ? "أُرسل إشعار إلى Instinct بالبريد"
            : message.instinctStatus === "error"
              ? "تعذّر إرسال إشعار البريد إلى Instinct"
              : message.instinctStatus === "not_configured"
                ? "إشعار البريد غير مُهيّأ على الخادم بعد"
                : "جارٍ إشعار Instinct…"}
        </div>
      ) : null}
    </article>
  );
}
