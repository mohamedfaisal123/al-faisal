"use client";

import { highlightParts } from "@/lib/mentions";
import { formatSize, formatTime } from "@/lib/format";
import type { Attachment, MessageWithAttachments } from "@/lib/types";
import { refsIn } from "@/lib/repo";
import { useState } from "react";
import ModelViewer from "@/components/ModelViewer";
import CodePreview from "@/components/CodePreview";

type Props = {
  message: MessageWithAttachments;
  ownerName: string;
  replySource?: MessageWithAttachments | null;
  pinned?: boolean;
  onPin?: () => void;
};

/**
 * Project files are not all the same thing. A .glb, a Godot scene and a zip
 * each get their own badge so a message list reads at a glance.
 */
const FILE_KINDS: { test: RegExp; badge: string; label: string }[] = [
  { test: /\.(glb|gltf)$/i, badge: "3D", label: "موديل ثلاثي الأبعاد" },
  { test: /\.(tscn|tres|gd|gdshader|import)$/i, badge: "GODOT", label: "ملف Godot" },
  { test: /\.(zip|rar|7z|tar|gz)$/i, badge: "ZIP", label: "أرشيف" },
  { test: /\.(json|csv|md|txt|ya?ml)$/i, badge: "DATA", label: "ملف بيانات" },
  { test: /\.(blend|obj|fbx|dae)$/i, badge: "3D", label: "ملف موديل" },
  { test: /\.(psd|ai|svg)$/i, badge: "ART", label: "ملف تصميم" },
  { test: /\.(ogg|wav|mp3)$/i, badge: "AUDIO", label: "صوت" },
];

function fileKind(name: string) {
  return FILE_KINDS.find((entry) => entry.test.test(name || ""));
}

function PdfCard({ attachment }: { attachment: Attachment }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="att-pdf">
      <div className="att-pdf-head">
        <span className="att-file-icon">PDF</span>
        <span className="att-file-meta">
          <span className="att-file-name">{attachment.name}</span>
          <br />
          <span className="att-file-size">
            مستند PDF{attachment.size ? ` · ${formatSize(attachment.size)}` : ""}
          </span>
        </span>
        <span className="att-pdf-actions">
          <button type="button" className="btn btn-quiet" onClick={() => setOpen((value) => !value)}>
            {open ? "إغلاق المعاينة" : "معاينة"}
          </button>
          <a className="btn btn-quiet" href={attachment.url} target="_blank" rel="noreferrer" download={attachment.name}>
            تنزيل
          </a>
        </span>
      </div>
      {open ? (
        <iframe className="att-pdf-frame" src={attachment.url} title={attachment.name} />
      ) : null}
    </div>
  );
}

function ModelCard({ attachment }: { attachment: Attachment }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="att-pdf">
      <div className="att-pdf-head">
        <span className="att-file-icon">3D</span>
        <span className="att-file-meta">
          <span className="att-file-name">{attachment.name}</span>
          <br />
          <span className="att-file-size">
            موديل ثلاثي الأبعاد{attachment.size ? ` · ${formatSize(attachment.size)}` : ""}
          </span>
        </span>
        <span className="att-pdf-actions">
          <button type="button" className="btn btn-quiet" onClick={() => setOpen((value) => !value)}>
            {open ? "إغلاق العرض" : "اعرض 3D"}
          </button>
          <a className="btn btn-quiet" href={attachment.url} target="_blank" rel="noreferrer" download={attachment.name}>
            تنزيل
          </a>
        </span>
      </div>
      {open ? <ModelViewer url={attachment.url} /> : null}
    </div>
  );
}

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
  if (attachment.kind === "pdf") {
    return <PdfCard attachment={attachment} />;
  }
  if (attachment.kind === "model") {
    return <ModelCard attachment={attachment} />;
  }
  if (attachment.kind === "code") {
    return <CodePreview url={url} name={attachment.name} />;
  }
  const kind = fileKind(attachment.name);
  return (
    <a className="att-file" href={url} target="_blank" rel="noreferrer" download={attachment.name}>
      <span className="att-file-icon">{kind ? kind.badge : "FILE"}</span>
      <span className="att-file-meta">
        <span className="att-file-name">{attachment.name}</span>
        <br />
        <span className="att-file-size">
          {kind ? kind.label : "ملف"}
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
