"use client";

import { getPublicEnv } from "@/lib/env";
import { formatFileSize } from "@/lib/images/upload-progress";
import type { PublicBucket } from "@/lib/storage";
import { createClient } from "@/lib/supabase/browser";

/** The public image buckets, plus the private one for staff photos (admins only). */
export type UploadBucket = PublicBucket | "employee-photos";

export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/avif"];
/**
 * Largest photo accepted before resizing (prepareImage refuses bigger ones).
 * 200 MB for full-size camera exports (owner request 2026-11-29). Only the
 * resized web copy is uploaded (see MAX_OUTPUT_BYTES), so this doesn't change
 * what's stored; it only lets bigger originals be picked.
 */
export const MAX_INPUT_BYTES = 200 * 1024 * 1024;
const MAX_OUTPUT_BYTES = 15 * 1024 * 1024; // matches the bucket limit

export type PreparedImage = {
  blob: Blob;
  ext: "webp" | "jpg";
  width: number;
  height: number;
  blurDataUrl: string;
};

/**
 * Resizes in the browser and re-encodes as WebP (JPEG where WebP encoding isn't
 * supported). Re-encoding also strips EXIF metadata such as GPS location.
 */
export async function prepareImage(file: File, maxEdge: number): Promise<PreparedImage> {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    throw new Error(`${file.name}: use a JPG, PNG, WebP or AVIF image.`);
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error(`${file.name}: the file is larger than ${formatFileSize(MAX_INPUT_BYTES)}.`);
  }

  // createImageBitmap applies the EXIF orientation, so phone photos aren't sideways.
  // A very large photo can be more than a phone's memory can open.
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(
      file.size > 40 * 1024 * 1024
        ? `${file.name}: this photo is too large for this device to open. Try a computer, or export a smaller JPG.`
        : `${file.name}: this image couldn't be read.`,
    );
  });
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = drawTo(bitmap, width, height);
  let blob = await toBlob(canvas, "image/webp", 0.86);
  let ext: PreparedImage["ext"] = "webp";
  if (blob.type !== "image/webp") {
    blob = await toBlob(canvas, "image/jpeg", 0.88);
    ext = "jpg";
  }
  if (blob.size > MAX_OUTPUT_BYTES)
    throw new Error(`${file.name}: still too large after resizing.`);

  const tinyWidth = 16;
  const tiny = drawTo(bitmap, tinyWidth, Math.max(1, Math.round((tinyWidth * height) / width)));
  const blurDataUrl = tiny.toDataURL("image/jpeg", 0.6);
  bitmap.close();

  return { blob, ext, width, height, blurDataUrl };
}

/**
 * Uploads to `<folder>/<uuid>.<ext>` (`<uuid>.<ext>` when folder is "") and
 * returns the storage path. With `onProgress`, reports the share of bytes sent
 * (0–1) as they go.
 */
export async function uploadImage(
  bucket: UploadBucket,
  folder: string,
  image: PreparedImage,
  onProgress?: (sent: number) => void,
): Promise<string> {
  const name = `${crypto.randomUUID()}.${image.ext}`;
  const path = folder ? `${folder}/${name}` : name;
  if (onProgress) {
    await sendWithProgress(bucket, path, image.blob, onProgress);
    return path;
  }
  const { error } = await createClient().storage.from(bucket).upload(path, image.blob, {
    contentType: image.blob.type,
    cacheControl: "31536000", // paths are unique per upload, so cache forever
    upsert: false,
  });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return path;
}

/**
 * The same upload as supabase-js's `storage.upload` (POST to the Storage REST
 * endpoint, signed-in user's token, so admin RLS still applies), sent with
 * XMLHttpRequest because fetch can't report upload progress.
 */
async function sendWithProgress(
  bucket: UploadBucket,
  path: string,
  blob: Blob,
  onProgress: (sent: number) => void,
): Promise<void> {
  const env = getPublicEnv();
  const { data } = await createClient().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Upload failed: you're signed out. Sign in again and retry.");
  const objectPath = path.split("/").map(encodeURIComponent).join("/");
  const url = `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/${bucket}/${objectPath}`;

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.setRequestHeader("authorization", `Bearer ${token}`);
    xhr.setRequestHeader("apikey", env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    xhr.setRequestHeader("content-type", blob.type);
    // Paths are unique per upload, so cache forever (as in uploadImage above).
    xhr.setRequestHeader("cache-control", "max-age=31536000");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(1);
        resolve();
      } else {
        reject(new Error(`Upload failed: ${storageError(xhr.responseText) ?? xhr.statusText}`));
      }
    };
    xhr.onerror = () => reject(new Error("Upload failed: check your connection and try again."));
    xhr.send(blob);
  });
}

/** Storage answers errors as JSON: `{ "message": "..." }` (older: `{ "error": "..." }`). */
function storageError(body: string): string | null {
  try {
    const json = JSON.parse(body) as { message?: unknown; error?: unknown };
    const text = json.message ?? json.error;
    return typeof text === "string" && text ? text : null;
  } catch {
    return null;
  }
}

/** Cleans up an upload whose database row couldn't be saved. */
export async function discardUpload(bucket: UploadBucket, paths: string[]) {
  if (paths.length) await createClient().storage.from(bucket).remove(paths);
}

function drawTo(bitmap: ImageBitmap, width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser can't process images.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, width, height);
  return canvas;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Couldn't encode image."))),
      type,
      quality,
    ),
  );
}
