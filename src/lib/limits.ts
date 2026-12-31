import { one } from "./db";

/** Everything a team file can be, for limits and for the badge in the chat. */
export type FileKind = "image" | "video" | "audio" | "pdf" | "model" | "code" | "archive" | "file";

/**
 * The bucket itself has no per-file limit, so the site enforces its own. The
 * project quota is the Supabase plan's storage: 1 GiB.
 */
export const QUOTA_BYTES = 1024 * 1024 * 1024;

/** The plan's own cap on one upload is 50 MB, so nothing may pass that. */
export const MAX_UPLOAD = 50 * 1024 * 1024;

export const LIMITS: Record<FileKind, number> = {
  image: 25 * 1024 * 1024,
  video: MAX_UPLOAD,
  audio: 25 * 1024 * 1024,
  pdf: 25 * 1024 * 1024,
  model: MAX_UPLOAD,
  code: 2 * 1024 * 1024,
  archive: MAX_UPLOAD,
  file: MAX_UPLOAD,
};

export const KIND_LABEL: Record<FileKind, string> = {
  image: "صورة",
  video: "فيديو",
  audio: "صوت",
  pdf: "مستند PDF",
  model: "موديل 3D",
  code: "كود أو نص",
  archive: "أرشيف مضغوط",
  file: "ملف",
};

const CODE = /\.(gd|tscn|tres|gdshader|gdshaderinc|json|md|txt|csv|ya?ml|cfg|ini|import|shader|glsl)$/i;

export function kindForFile(mime: string, name: string): FileKind {
  const m = (mime || "").toLowerCase();
  const n = (name || "").toLowerCase();
  if (m.startsWith("image/") || /\.(png|jpe?g|webp|gif|heic|avif|bmp)$/.test(n)) return "image";
  if (m.startsWith("video/") || /\.(mp4|mov|webm|mkv|avi)$/.test(n)) return "video";
  if (m.startsWith("audio/") || /\.(mp3|wav|ogg|m4a|flac)$/.test(n)) return "audio";
  if (m === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  if (/\.(glb|gltf)$/.test(n)) return "model";
  if (/\.(zip|rar|7z|tar|gz)$/.test(n)) return "archive";
  if (CODE.test(n)) return "code";
  return "file";
}

export function formatMb(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10} ميجا`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} كيلو`;
}

/** Bytes already stored, summed from the attachment rows. */
export async function storageUsed(): Promise<number> {
  const row = await one(`SELECT COALESCE(SUM(size), 0) AS used FROM attachments`);
  return Number(row?.used || 0);
}

/**
 * One message that says what the limit is, what the file weighs and how much
 * room is left, so nobody has to guess why an upload was refused.
 */
export function refusal(kind: FileKind, size: number, used: number): string {
  const limit = LIMITS[kind];
  const left = Math.max(0, QUOTA_BYTES - used);
  const parts = [
    `الملف ${formatMb(size)} وحد ${KIND_LABEL[kind]} ${formatMb(limit)}.`,
    `المساحة الفاضلة على الموقع ${formatMb(left)} من ${formatMb(QUOTA_BYTES)}.`,
  ];
  if (size > limit) parts.push("قلّل حجم الملف أو ارفعه مضغوط، ومحصلش رفع ناقص.");
  else parts.push("المساحة خلصت، لازم يتفضّى مكان قبل الرفع.");
  return parts.join(" ");
}

export function checkFile(name: string, mime: string, size: number, used: number): { kind: FileKind; error?: string } {
  const kind = kindForFile(mime, name);
  if (size > LIMITS[kind]) return { kind, error: refusal(kind, size, used) };
  if (used + size > QUOTA_BYTES) return { kind, error: refusal(kind, size, used) };
  return { kind };
}
