"use client";

import { kindOf } from "./mentions";

export type UploadedFile = {
  name: string;
  url: string;
  mime: string;
  size: number;
  kind: "image" | "video" | "audio" | "pdf" | "model" | "code" | "file";
};

type SignResponse =
  | { mode: "proxy"; key: string }
  | { mode: "direct"; key: string; uploadUrl: string };

function xhrRequest(
  url: string,
  method: "POST" | "PUT",
  body: XMLHttpRequestBodyInit,
  headers: Record<string, string>,
  onProgress?: (percent: number) => void
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);
    for (const [key, value] of Object.entries(headers)) xhr.setRequestHeader(key, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText || "" });
    xhr.onerror = () => reject(new Error("network error during upload"));
    xhr.ontimeout = () => reject(new Error("upload timed out"));
    xhr.send(body);
  });
}

/**
 * Uploads one file. In Supabase mode the bytes go straight to storage with a
 * signed URL, so big phone videos are not limited by the serverless body limit.
 */
export async function uploadFile(
  file: File | Blob,
  filename: string,
  onProgress?: (percent: number) => void
): Promise<UploadedFile> {
  const name = filename || (file as File).name || "file";
  const mime = file.type || "application/octet-stream";

  const signRes = await fetch("/api/upload/sign", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name, mime, size: file.size }),
  });
  if (!signRes.ok) throw new Error("تعذّر تجهيز الرفع");
  const sign = (await signRes.json()) as SignResponse;

  if (sign.mode === "direct") {
    const result = await xhrRequest(
      sign.uploadUrl,
      "PUT",
      file,
      { "content-type": mime, "x-upsert": "true" },
      onProgress
    );
    if (result.status < 200 || result.status >= 300) {
      throw new Error(`فشل رفع الملف (${result.status})`);
    }
    // The object key is what we store; the server signs a short-lived read URL
    // for it once it has checked the reader is a member of the room.
    return { name, url: sign.key, mime, size: file.size, kind: kindOf(mime, name) };
  }

  const form = new FormData();
  form.append("file", file, name);
  const result = await xhrRequest("/api/upload", "POST", form, {}, onProgress);
  if (result.status < 200 || result.status >= 300) {
    throw new Error(`فشل رفع الملف (${result.status})`);
  }
  const payload = JSON.parse(result.text || "{}");
  if (!payload.url) throw new Error("لم يرجع الخادم رابط الملف");
  return {
    name,
    url: payload.url,
    mime: payload.mime || mime,
    size: payload.size ?? file.size,
    kind: kindOf(payload.mime || mime, name),
  };
}
