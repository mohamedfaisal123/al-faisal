"use client";

import { highlightParts } from "@/lib/mentions";
import { formatSize, formatTime } from "@/lib/format";
import type { Attachment, MessageWithAttachments } from "@/lib/types";
import { refsIn } from "@/lib/repo";

type Props = {
  message: MessageWithAttachments;
  ownerName: string;
  replySource?: MessageWithAttachments | null;
  pinned?: boolean;
  onPin?: () => void;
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

export default function MessageItem({ message, ownerName, replySource, pinned, onPin }: Props) {
  const own = message.author.kind === "user";
  const parts = highlightParts(message.body);
  const refs = refsIn(message.body);

  return (
    <article className={`msg${own ? " own" : ""}`} id={`m-${message.id}`}>
      <div className="msg-head">
        <span className="msg-author">{message.author.name}</span>
        {!own ? <span className="badge dashed">وكيل</span> : null}
        {own && message.author.name === ownerName ? <span className="eyebrow">أنت</span> : null}
        <time className="msg-time tnum" dateTime={message.createdAt}>
          {formatTime(message.createdAt)}
        </time>
        {onPin ? (
          <button
            type="button"
            className={`pin-btn${pinned ? " on" : ""}`}
            onClick={onPin}
            title={pinned ? "شيل التثبيت" : "ثبّت الرسالة"}
            aria-label={pinned ? "شيل التثبيت" : "ثبّت الرسالة"}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill={pinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6">
              <path d="M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6z" />
              <path d="M12 15v5" />
            </svg>
          </button>
        ) : null}
      </div>

      {replySource ? (
        <div className="msg-reply">
          <span>ردًّا على {replySource.author.name}</span>
          <span
            className="muted"
            style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "60%" }}
          >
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

      {refs.length ? (
        <div className="ref-row">
          {refs.map((ref) => (
            <a
              className="ref-chip"
              key={ref.kind + ref.value}
              href={ref.url}
              target="_blank"
              rel="noreferrer"
              title={ref.kind === "commit" ? "كوميت على GitHub" : "ملف على GitHub"}
            >
              <span className="ref-kind">{ref.kind === "commit" ? "كوميت" : "ملف"}</span>
              <span className="ltr">{ref.value}</span>
            </a>
          ))}
        </div>
      ) : null}

      {message.attachments.length ? (
        <div className="att-list">
          {message.attachments.map((attachment) => (
            <AttachmentView key={attachment.id} attachment={attachment} />
          ))}
        </div>
      ) : null}
    </article>
  );
}
