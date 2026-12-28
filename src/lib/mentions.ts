export const AGENT_MENTIONS = ["muse", "instinct", "agent"] as const;
const WORD_END = "(?![\\p{L}\\p{N}_])";

/** True when the text calls the account's agent. */
export function mentionsAgent(body: string): boolean {
  if (!body) return false;
  return AGENT_MENTIONS.some((name) => new RegExp(`@${name}${WORD_END}`, "iu").test(body));
}

export function extractMentions(body: string): string[] {
  return mentionsAgent(body) ? ["agent"] : [];
}

/** Splits text into plain and mention segments so the UI can style mentions. */
export function highlightParts(body: string): { text: string; mention: boolean }[] {
  if (!body) return [];
  const alternation = AGENT_MENTIONS.join("|");
  const re = new RegExp(`(@(?:${alternation})${WORD_END})`, "giu");
  const parts: { text: string; mention: boolean }[] = [];
  let last = 0;
  for (const match of body.matchAll(re)) {
    const index = match.index ?? 0;
    if (index > last) parts.push({ text: body.slice(last, index), mention: false });
    parts.push({ text: match[1], mention: true });
    last = index + match[1].length;
  }
  if (last < body.length) parts.push({ text: body.slice(last), mention: false });
  return parts;
}

export function kindOf(mime: string, name: string): "image" | "video" | "audio" | "pdf" | "file" {
  const m = (mime || "").toLowerCase();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (m === "application/pdf" || /\.pdf$/i.test(name || "")) return "pdf";
  return "file";
}
