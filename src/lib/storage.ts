import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const supabaseUrl = () => (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
const supabaseKey = () => (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const bucket = () => (process.env.SUPABASE_BUCKET || "al-faisal").trim();

let bucketReady = false;

/** Creates the storage bucket on first use so setup needs one less manual step. */
async function ensureBucket(): Promise<void> {
  if (bucketReady) return;
  const res = await fetch(`${supabaseUrl()}/storage/v1/bucket`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${supabaseKey()}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: bucket(), name: bucket(), public: true }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    // 400/409 means it already exists, which is fine.
    if (!/already exists|Duplicate/i.test(detail) && res.status !== 409) {
      throw new Error(`Supabase bucket check failed (${res.status}): ${detail.slice(0, 200)}`);
    }
  }
  bucketReady = true;
}

export function storageMode(): "supabase" | "local" {
  return supabaseUrl() && supabaseKey() ? "supabase" : "local";
}

export function localDir(): string {
  return path.join(process.cwd(), ".data", "uploads");
}

export function safeName(name: string): string {
  const base = (name || "file").split(/[\\/]/).pop() || "file";
  const cleaned = base
    .normalize("NFKD")
    .replace(/[^\w.\-\u0600-\u06FF]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
  return (cleaned || "file").slice(-90);
}

export function objectKey(name: string): string {
  const stamp = Date.now().toString(36);
  const rand = crypto.randomBytes(6).toString("hex");
  return `${stamp}-${rand}-${safeName(name)}`;
}

function publicUrlFor(key: string): string {
  return `${supabaseUrl()}/storage/v1/object/public/${bucket()}/${encodeURIComponent(key)}`;
}

/** Uploads bytes and returns the URL the browser will use. */
export async function putObject(
  key: string,
  mime: string,
  data: Buffer
): Promise<{ url: string; key: string }> {
  if (storageMode() === "supabase") {
    await ensureBucket();
    const res = await fetch(
      `${supabaseUrl()}/storage/v1/object/${bucket()}/${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${supabaseKey()}`,
          "content-type": mime || "application/octet-stream",
          "cache-control": "public, max-age=31536000",
          "x-upsert": "true",
        },
        body: new Uint8Array(data),
      }
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Supabase storage upload failed (${res.status}): ${detail.slice(0, 300)}`);
    }
    return { url: publicUrlFor(key), key };
  }

  const dir = localDir();
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, key), data);
  return { url: `/api/files/${encodeURIComponent(key)}`, key };
}

/**
 * In Supabase mode the browser uploads straight to storage with a signed URL,
 * which keeps phone videos (often 10-80 MB) clear of Vercel's 4.5 MB body limit.
 * In local mode the browser posts the file to /api/upload instead.
 */
export async function signedUploadTarget(
  key: string
): Promise<{ mode: "direct"; uploadUrl: string; publicUrl: string } | { mode: "proxy" }> {
  if (storageMode() !== "supabase") return { mode: "proxy" };
  await ensureBucket();
  const res = await fetch(
    `${supabaseUrl()}/storage/v1/object/upload/sign/${bucket()}/${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${supabaseKey()}`,
        "content-type": "application/json",
      },
      body: "{}",
    }
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Supabase signed upload failed (${res.status}): ${detail.slice(0, 300)}`);
  }
  const json: any = await res.json();
  const relative: string = json.url || json.signedURL || "";
  const uploadUrl = relative.startsWith("http")
    ? relative
    : `${supabaseUrl()}/storage/v1${relative.startsWith("/") ? "" : "/"}${relative}`;
  return { mode: "direct", uploadUrl, publicUrl: publicUrlFor(key) };
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  m4a: "audio/mp4",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  pdf: "application/pdf",
  txt: "text/plain",
};

export function mimeFromName(name: string): string {
  const ext = (name.split(".").pop() || "").toLowerCase();
  return MIME_BY_EXT[ext] || "application/octet-stream";
}
