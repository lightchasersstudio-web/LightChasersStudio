/** "820 KB", "2.4 MB", "12 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    const mb = bytes / (1024 * 1024);
    return `${mb >= 10 ? Math.round(mb) : Math.round(mb * 10) / 10} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * SVG path for a rounded rectangle that starts at the top centre and runs
 * clockwise, so a stroke drawn along it fills like a progress bar around the
 * edge of the drop box. `inset` keeps the stroke inside the box.
 */
export function ringPath(width: number, height: number, inset: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, (width - 2 * inset) / 2, (height - 2 * inset) / 2));
  const [x0, y0, x1, y1] = [inset, inset, width - inset, height - inset];
  const arc = (x: number, y: number) => `A ${r} ${r} 0 0 1 ${x} ${y}`;
  return [
    `M ${width / 2} ${y0}`,
    `H ${x1 - r}`,
    arc(x1, y0 + r),
    `V ${y1 - r}`,
    arc(x1 - r, y1),
    `H ${x0 + r}`,
    arc(x0, y1 - r),
    `V ${y0 + r}`,
    arc(x0 + r, y0),
    "Z",
  ].join(" ");
}

/** Share of each file's progress spent resizing in the browser, before the bytes go up. */
export const PREPARE_SHARE = 0.15;

/**
 * Overall progress (0–1) while file `index` of `count` is being resized
 * ("preparing") or sent (`sent` = its share of bytes sent, 0–1). Resizing
 * counts for PREPARE_SHARE of each file, sending for the rest.
 */
export function batchProgress(
  index: number,
  count: number,
  stage: "preparing" | "sending",
  sent = 0,
): number {
  if (count <= 0) return 0;
  const own = stage === "preparing" ? 0 : PREPARE_SHARE + (1 - PREPARE_SHARE) * clamp01(sent);
  return clamp01((index + own) / count);
}

/** "JPG, PNG, WebP or AVIF" from image MIME types. */
export function typesLabel(mimeTypes: readonly string[]): string {
  const names = mimeTypes.map((t) => {
    const sub = t.split("/")[1] ?? t;
    return sub === "jpeg" ? "JPG" : sub === "webp" ? "WebP" : sub.toUpperCase();
  });
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names.join("");
}

/**
 * Splits picked files into the ones to upload and a note naming what was left
 * out (wrong type, or over `maxBytes`). Without `multiple`, only the first
 * file is considered.
 */
export function checkFiles<T extends { type: string; size: number }>(
  files: readonly T[],
  { accept, maxBytes, multiple }: { accept: readonly string[]; maxBytes: number; multiple: boolean },
): { ok: T[]; skipped: number; note: string | null } {
  const all = multiple ? [...files] : files.slice(0, 1);
  const wrongType = all.filter((f) => !accept.includes(f.type));
  const tooBig = all.filter((f) => accept.includes(f.type) && f.size > maxBytes);
  const ok = all.filter((f) => accept.includes(f.type) && f.size <= maxBytes);
  const note = wrongType.length
    ? `Only ${typesLabel(accept)} photos`
    : tooBig.length
      ? `Too large: up to ${formatFileSize(maxBytes)} each`
      : null;
  return { ok, skipped: wrongType.length + tooBig.length, note };
}

function clamp01(n: number) {
  return Math.min(1, Math.max(0, n));
}
