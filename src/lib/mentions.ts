export type MentionMember = { email: string; name: string };

const RESERVED = ["instinct", "muse"] as const;
const WORD_END = "(?![\\p{L}\\p{N}_])";

export function handleOf(email: string): string {
  return (email.split("@")[0] || "").toLowerCase().replace(/[^a-z0-9_.-]/g, "");
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Returns the mention tokens found in a message: "muse", "instinct", or a member email. */
export function extractMentions(body: string, members: MentionMember[]): string[] {
  const found = new Set<string>();
  if (!body) return [];
  const lower = body.toLowerCase();
  for (const reserved of RESERVED) {
    if (new RegExp(`@${reserved}${WORD_END}`, "iu").test(lower)) found.add(reserved);
  }
  for (const member of members) {
    const handle = handleOf(member.email);
    if (handle && new RegExp(`@${escapeRegex(handle)}${WORD_END}`, "iu").test(body)) {
      found.add(member.email.toLowerCase());
    }
    const name = member.name.trim();
    if (name && lower.includes("@" + name.toLowerCase())) {
      found.add(member.email.toLowerCase());
    }
  }
  return Array.from(found);
}

/** Splits text into plain and mention segments so the UI can style mentions. */
export function highlightParts(
  body: string,
  members: MentionMember[]
): { text: string; mention: boolean }[] {
  if (!body) return [];
  const tokens = new Set<string>(RESERVED as unknown as string[]);
  for (const member of members) {
    const handle = handleOf(member.email);
    if (handle) tokens.add(handle);
    if (member.name.trim()) tokens.add(member.name.trim());
  }
  const alternation = Array.from(tokens)
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegex)
    .join("|");
  if (!alternation) return [{ text: body, mention: false }];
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
