import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const supabaseUrl = () => (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
const supabaseKey = () => (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const bucket = () => (process.env.SUPABASE_BUCKET || "al-faisal").trim();

let bucketReady = false;

/**
 * The bucket is private. Every read goes through a short-lived signed URL that
 * the server mints only after it has checked that the caller is a member of the
 * room the file belongs to.
 */
async function ensureBucket(): Promise<void> {
  if (bucketReady) return;
  const res = await fetch(`${supabaseUrl()}/storage/v1/bucket`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${supabaseKey()}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ id: bucket(), name: bucket(), public: false }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    // 400/409 means it already exists, which is fine.
    if (!/already exists|Duplicate/i.test(detail) && res.status !== 409) {
      throw new Error(`Supabase bucket check failed (${res.status}): ${detail.slice(0, 200)}`);
    }
  }
  // An older deployment may have created it public; make it private again.
  await fetch(`${supabaseUrl()}/storage/v1/bucket/${bucket()}`, {
    method: "PUT",
    headers: {
      authorization: `Bearer ${supabaseKey()}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ public: false }),
  }).catch(() => undefined);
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

/** Pulls the object key out of anything we may have stored: a bare key, an old
 * public URL, or a signed URL. */
export function objectKeyFromUrl(value: string): string | null {
  const raw = (value || "").trim();
  if (!raw) return null;
  if (!/^https?:\/\//i.test(raw) && !raw.startsWith("/")) return raw;
  const match = raw.match(/\/object\/(?:public|sign|authenticated)\/([^/]+)\/([^?#]+)/);
  if (match) return decodeURIComponent(match[2]);
  return null;
}

const signedCache = new Map<string, { url: string; expiresAt: number }>();

/** A short-lived read URL for one object. Cached in memory for most of its life. */
export async function signedUrlFor(key: string, expiresIn = 3600): Promise<string> {
  if (storageMode() === "local") return `/api/files/${encodeURIComponent(key)}`;
  const cached = signedCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.url;

  await ensureBucket();
  const res = await fetch(
    `${supabaseUrl()}/storage/v1/object/sign/${bucket()}/${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${supabaseKey()}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ expiresIn }),
    }
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Supabase sign failed (${res.status}): ${detail.slice(0, 200)}`);
  }
  const json: any = await res.json();
  const relative: string = json.signedURL || json.signedUrl || "";
  const url = relative.startsWith("http")
    ? relative
    : `${supabaseUrl()}/storage/v1${relative.startsWith("/") ? "" : "/"}${relative}`;
  // Refresh a little before the real expiry so a page never gets a dead link.
  signedCache.set(key, { url, expiresAt: Date.now() + Math.max(60, expiresIn - 300) * 1000 });
  return url;
}

/** Rewrites every attachment URL in a batch of messages to a signed URL. */
export async function signAttachments<T extends { attachments: { url: string }[] }>(
  messages: T[]
): Promise<T[]> {
  if (storageMode() === "local") return messages;
  await Promise.all(
    messages.map(async (message) => {
      for (const attachment of message.attachments || []) {
        const key = objectKeyFromUrl(attachment.url);
        if (!key) continue;
        try {
          attachment.url = await signedUrlFor(key);
        } catch {
          // Leave the stored value; the UI shows a broken link rather than crashing.
        }
      }
    })
  );
  return messages;
}

/** Uploads bytes and returns the object key (reads are signed on the way out). */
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
          "cache-control": "private, max-age=0, no-store",
          "x-upsert": "true",
        },
        body: new Uint8Array(data),
      }
    );
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Supabase storage upload failed (${res.status}): ${detail.slice(0, 300)}`);
    }
    return { url: key, key };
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
): Promise<{ mode: "direct"; uploadUrl: string; key: string } | { mode: "proxy" }> {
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
  return { mode: "direct", uploadUrl, key };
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

/** Reads a stored text file (code, json, md) for an inline preview. */
export async function getObjectText(key: string, maxChars: number): Promise<string | null> {
  if (storageMode() === "supabase") {
    const res = await fetch(`${supabaseUrl()}/storage/v1/object/${bucket()}/${encodeURIComponent(key)}`, {
      headers: { authorization: `Bearer ${supabaseKey()}` },
    });
    if (!res.ok) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    return buffer.subarray(0, maxChars).toString("utf8");
  }
  try {
    const data = await fs.readFile(path.join(localDir(), path.basename(key)));
    return data.subarray(0, maxChars).toString("utf8");
  } catch {
    return null;
  }
}

/**
 * A signed upload URL for the private bucket. Anything over Vercel's 4.5 MB
 * request-body limit has to go straight from the client to storage, so the
 * server only mints the URL after it has checked the file against the limits.
 */
export async function createSignedUpload(key: string): Promise<{ uploadUrl: string }> {
  if (storageMode() !== "supabase") throw new Error("signed uploads need supabase storage");
  await ensureBucket();
  const res = await fetch(
    `${supabaseUrl()}/storage/v1/object/upload/sign/${bucket()}/${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${supabaseKey()}`, "content-type": "application/json" },
      body: JSON.stringify({ upsert: true }),
    }
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Supabase upload sign failed (${res.status}): ${detail.slice(0, 160)}`);
  }
  const json: any = await res.json();
  const relative: string = json.url || json.signedURL || json.signedUrl || "";
  const uploadUrl = relative.startsWith("http")
    ? relative
    : `${supabaseUrl()}/storage/v1${relative.startsWith("/") ? "" : "/"}${relative}`;
  return { uploadUrl };
}
