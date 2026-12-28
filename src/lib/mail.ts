import type { Room, MessageWithAttachments } from "./types";

const RESEND_ENDPOINT = () => (process.env.RESEND_API_URL || "https://api.resend.com/emails").trim();
const apiKey = () => (process.env.RESEND_API_KEY || "").trim();
const inbox = () => (process.env.INSTINCT_EMAIL || "").trim();
const from = () => (process.env.MAIL_FROM || "AL-Faisal <onboarding@resend.dev>").trim();
const appUrl = () => (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");

export function mailConfigured(): boolean {
  return Boolean(apiKey() && inbox());
}

export type MailResult = { status: "sent" | "not_configured" | "error"; error?: string };

/**
 * Emails the Instinct inbox when someone writes @instinct in a room.
 * Resend free tier can only deliver to the address the account was created
 * with until a domain is verified, so INSTINCT_EMAIL must be that address.
 */
export async function notifyInstinct(
  room: Room,
  message: MessageWithAttachments
): Promise<MailResult> {
  if (!mailConfigured()) {
    return { status: "not_configured", error: "RESEND_API_KEY / INSTINCT_EMAIL not set" };
  }

  const roomLink = `${appUrl()}/room/${room.slug}`;
  const lines: string[] = [];
  lines.push(`${message.author.name} <${message.author.email}> كتب في غرفة «${room.title}»:`);
  lines.push("");
  lines.push(message.body || "(بدون نص)");
  lines.push("");

  if (message.attachments.length) {
    lines.push("المرفقات:");
    for (const att of message.attachments) {
      const url = att.url.startsWith("http") ? att.url : `${appUrl()}${att.url}`;
      lines.push(`- ${att.name} (${att.kind}) ${url}`);
    }
    lines.push("");
  }

  lines.push(`الغرفة: ${roomLink}`);
  lines.push(`معرّف الرسالة: ${message.id}`);
  lines.push("");
  lines.push("للرد داخل الغرفة:");
  lines.push(`POST ${appUrl()}/api/reply`);
  lines.push("Header: X-Instinct-Key: <INSTINCT_KEY>");
  lines.push(
    `Body: {"reply_to":"${message.id}","text":"...","attachments":[{"name":"file.pdf","url":"https://..."}]}`
  );

  const subject = `[AL-Faisal] @instinct · ${room.title} · ${message.author.name}`;
  const text = lines.join("\n");
  const html = `<div dir="rtl" style="font-family:Georgia,'Times New Roman',serif;line-height:1.7;color:#1a1a1a">
  <p style="font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:#8a6d3b;margin:0 0 4px">AL-Faisal</p>
  <p style="margin:0 0 18px;color:#555;font-size:13px">غرفة «${escapeHtml(room.title)}» — ${escapeHtml(
    message.author.name
  )} &lt;${escapeHtml(message.author.email)}&gt;</p>
  <div style="border-right:2px solid #b9955f;padding-right:14px;white-space:pre-wrap;font-size:16px">${escapeHtml(
    message.body || "(بدون نص)"
  )}</div>
  ${
    message.attachments.length
      ? `<ul style="margin-top:18px">${message.attachments
          .map((att) => {
            const url = att.url.startsWith("http") ? att.url : `${appUrl()}${att.url}`;
            return `<li><a href="${url}">${escapeHtml(att.name)}</a> <span style="color:#888">(${att.kind})</span></li>`;
          })
          .join("")}</ul>`
      : ""
  }
  <p style="margin-top:22px"><a href="${roomLink}" style="color:#8a6d3b">افتح الغرفة</a></p>
  <p style="color:#888;font-size:12px">reply_to: ${message.id}</p>
</div>`;

  try {
    const res = await fetch(RESEND_ENDPOINT(), {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey()}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        from: from(),
        to: [inbox()],
        subject,
        text,
        html,
        reply_to: message.author.email,
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      return { status: "error", error: `Resend ${res.status}: ${detail.slice(0, 300)}` };
    }
    return { status: "sent" };
  } catch (err: any) {
    return { status: "error", error: String(err?.message || err).slice(0, 300) };
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
