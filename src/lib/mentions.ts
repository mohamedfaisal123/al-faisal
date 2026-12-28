export const MENTION_RE = /@([a-zA-Z0-9._-]{2,40})/g;

/** Splits text into plain and mention segments so the UI can style mentions. */
export function highlightParts(body: string): { text: string; mention: boolean }[] {
  if (!body) return [];
  const re = new RegExp(MENTION_RE.source, "g");
  const parts: { text: string; mention: boolean }[] = [];
  let last = 0;
  for (const match of body.matchAll(re)) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ text: body.slice(last, index), mention: false });
    parts.push({ text: match[0], mention: true });
    last = index + match[0].length;
  }
  if (last < body.length) parts.push({ text: body.slice(last), mention: false });
  return parts;
}

/** The handles mentioned in a body, lowercased, without the @. */
export function mentionedHandles(body: string): string[] {
  const found = new Set<string>();
  for (const match of (body || "").matchAll(new RegExp(MENTION_RE.source, "g"))) {
    found.add(match[1].toLowerCase());
  }
  return Array.from(found);
}

export function kindOf(mime: string, name: string): "image" | "video" | "audio" | "pdf" | "file" {
  const m = (mime || "").toLowerCase();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (m === "application/pdf" || /\.pdf$/i.test(name || "")) return "pdf";
  return "file";
}
