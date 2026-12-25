"use client";

import { CheckIcon, FileImageIcon, UploadCloudIcon } from "lucide-react";
import { AnimatePresence, MotionConfig, motion, type Variants } from "motion/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { toast } from "sonner";

import { checkFiles, formatFileSize, ringPath, typesLabel } from "@/lib/images/upload-progress";
import { cn } from "@/lib/utils";

/** What the drop box shows while the parent uploads (it does the real work). */
export type UploadStatus = {
  phase: "uploading" | "complete";
  /** 0–1 across the whole upload (see batchProgress). */
  progress: number;
  /** e.g. the file name, or "Photo 2 of 5". */
  title: string;
  /** e.g. "Uploading 2.4 MB…", "Saving…", "Uploaded!". */
  detail: string;
};

const REJECTION_MS = 2600;

const lines: Variants = {
  hidden: {},
  shown: { transition: { staggerChildren: 0.05, delayChildren: 0.04 } },
  exit: { transition: { staggerChildren: 0 } },
};
const line: Variants = {
  hidden: { opacity: 0, y: 12, filter: "blur(3px)" },
  shown: {
    opacity: 1,
    y: 0,
    filter: "blur(0px)",
    transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] },
  },
  exit: { opacity: 0, transition: { duration: 0.2 } },
};

/**
 * Drag-and-drop or tap-to-choose box for admin uploads. While the parent
 * uploads (`status`), the dashed border gives way to a progress line that runs
 * around the edge from the top centre, a % badge rides the top edge, and the
 * text swaps to the file and how far along it is, then "Uploaded!". Wrong file
 * types or sizes are named inside the box for a moment instead of a toast.
 * With `preview` (an image already chosen), the box shows it and the prompt
 * only appears on hover, focus or drag.
 */
export function UploadDropzone({
  title,
  hint,
  accept,
  maxBytes,
  multiple = false,
  disabled = false,
  status,
  onFiles,
  preview,
  invalid,
  className,
}: {
  title: string;
  hint?: string;
  /** MIME types, e.g. ACCEPTED_IMAGE_TYPES. */
  accept: readonly string[];
  maxBytes: number;
  multiple?: boolean;
  disabled?: boolean;
  status: UploadStatus | null;
  /** The accepted files (wrong types and oversized files are left out and named in the box). */
  onFiles: (files: File[]) => void;
  preview?: ReactNode;
  invalid?: boolean;
  className?: string;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLLabelElement>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [rejection, setRejection] = useState<string | null>(null);
  const busy = status !== null;
  const locked = busy || disabled;

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setBoxWidth(entry?.contentRect.width ?? 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!rejection) return;
    const id = window.setTimeout(() => setRejection(null), REJECTION_MS);
    return () => window.clearTimeout(id);
  }, [rejection]);

  function take(list: FileList | null) {
    if (!list?.length || locked) return;
    const { ok, skipped, note } = checkFiles([...list], { accept, maxBytes, multiple });
    // Name what was left out: in the box when nothing was taken, else as a toast
    // (the box is about to show the upload of the rest).
    if (note && ok.length) toast.error(`${skipped} skipped. ${note}.`);
    else if (note) setRejection(note);
    if (ok.length) onFiles(ok);
    if (inputRef.current) inputRef.current.value = "";
  }

  // Files picked before hydration (slow phones) sit in the input with no change
  // event; pick them up once React is attached.
  useEffect(() => {
    const files = inputRef.current?.files;
    if (files?.length) take(files);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, []);

  const showPrompt = !busy && (!preview || dragging || Boolean(rejection));
  // Small boxes (e.g. the square logo) leave out the file-type line so the text fits.
  const compact = boxWidth > 0 && boxWidth < 260;

  return (
    <MotionConfig reducedMotion="user">
      <label
        ref={boxRef}
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          if (!locked) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          take(e.dataTransfer.files);
        }}
        className={cn(
          "group relative grid min-h-44 w-full overflow-visible rounded-2xl transition-colors duration-300 ease-out has-focus-visible:ring-3 has-focus-visible:ring-ring/50 motion-reduce:transition-none",
          busy ? "bg-card" : "bg-muted/40",
          !locked && "cursor-pointer hover:bg-blush/40",
          dragging && "bg-blush/50",
          disabled && !busy && "cursor-not-allowed opacity-60",
          className,
        )}
      >
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          multiple={multiple}
          accept={accept.join(",")}
          className="sr-only"
          disabled={locked}
          onChange={(e) => take(e.target.files)}
        />

        {preview && (
          <span
            className={cn(
              "absolute inset-0 overflow-hidden rounded-[inherit] transition-opacity duration-300",
              (busy || showPrompt) && "opacity-25",
              !busy && !locked && "group-hover:opacity-25 group-has-focus-visible:opacity-25",
            )}
          >
            {preview}
          </span>
        )}

        {/* Dashed border while waiting for a file; fades out when the progress line takes over. */}
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-0 rounded-[inherit] border-2 border-dashed transition-[opacity,border-color] duration-300",
            invalid ? "border-destructive" : "border-border",
            !locked && "group-hover:border-terracotta",
            dragging && "border-terracotta",
            busy ? "opacity-0" : "opacity-100",
          )}
        />

        <UploadProgressRing status={status} />

        <AnimatePresence mode="popLayout" initial={false}>
          {busy && status ? (
            <motion.span
              key="busy"
              variants={lines}
              initial="hidden"
              animate="shown"
              exit="exit"
              className="relative flex flex-col items-center justify-center gap-1 px-5 py-6 text-center [grid-area:1/1]"
            >
              <motion.span
                variants={line}
                className={cn(
                  "mb-2.5 grid size-10 place-items-center rounded-full border transition-colors duration-300",
                  status.phase === "complete"
                    ? "border-transparent bg-sage/40 text-foreground"
                    : "bg-background text-muted-foreground",
                )}
              >
                {status.phase === "complete" ? (
                  <CheckIcon className="size-5" aria-hidden />
                ) : (
                  <FileImageIcon className="size-5" aria-hidden />
                )}
              </motion.span>
              <motion.span variants={line} className="max-w-[90%] truncate font-medium">
                {status.title}
              </motion.span>
              <motion.span variants={line} className="relative h-5 w-full">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={status.phase === "complete" ? "done" : status.detail}
                    initial={{ opacity: 0, y: 8, filter: "blur(2px)" }}
                    animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                    exit={{ opacity: 0, transition: { duration: 0.15 } }}
                    transition={{ duration: 0.25 }}
                    className="absolute inset-x-0 text-sm text-muted-foreground"
                  >
                    {status.detail}
                  </motion.span>
                </AnimatePresence>
              </motion.span>
            </motion.span>
          ) : (
            <motion.span
              key="idle"
              variants={lines}
              initial="hidden"
              animate="shown"
              exit="exit"
              className={cn(
                "relative flex flex-col items-center justify-center gap-1.5 px-5 py-6 text-center transition-opacity duration-300 [grid-area:1/1]",
                !showPrompt &&
                  "opacity-0 group-hover:opacity-100 group-has-focus-visible:opacity-100",
              )}
            >
              <motion.span
                variants={line}
                className={cn(
                  "grid place-items-center rounded-full bg-blush text-terracotta-ink",
                  compact ? "mb-0.5 size-9" : "mb-1.5 size-11",
                )}
              >
                <UploadCloudIcon
                  className="size-5 transition-transform duration-200 group-hover:-translate-y-0.5"
                  aria-hidden
                />
              </motion.span>
              <motion.span
                variants={line}
                className={cn(
                  "font-heading leading-tight font-semibold",
                  compact ? "text-base" : "text-lg",
                )}
              >
                {title}
              </motion.span>
              <motion.span
                variants={line}
                aria-live="polite"
                className={cn("text-sm", rejection ? "font-semibold text-destructive" : "")}
              >
                {rejection ?? (
                  <>
                    Drop {multiple ? "photos" : "a photo"} here or{" "}
                    <span className="font-semibold text-terracotta-ink underline-offset-4 group-hover:underline">
                      tap to choose
                    </span>
                  </>
                )}
              </motion.span>
              {!compact && (
                <motion.span variants={line} className="text-xs text-muted-foreground">
                  {hint ?? `${typesLabel(accept)}, up to ${formatFileSize(maxBytes)}`}
                </motion.span>
              )}
            </motion.span>
          )}
        </AnimatePresence>

        <UploadAnnouncer status={status} />
      </label>
    </MotionConfig>
  );
}

/**
 * The progress line around the edge of its parent (from the top centre,
 * clockwise) and the % badge on the top edge, shown while `status` is set.
 * Place it inside a `relative` element; it follows that element's size and
 * corner radius, so it works for rounded boxes and round avatars alike.
 */
export function UploadProgressRing({ status }: { status: UploadStatus | null }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shape, setShape] = useState({ width: 0, height: 0, radius: 0 });
  const busy = status !== null;
  const percent = Math.round((status?.progress ?? 0) * 100);
  const dash = status ? (status.progress >= 1 ? 102 : status.progress * 100) : 0;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      // rounded-[inherit]: the parent's corner radius ("9999px" for rounded-full).
      const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
      if (width > 0) setShape({ width, height, radius });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const d = shape.width > 0 ? ringPath(shape.width, shape.height, 1, shape.radius - 1) : undefined;

  return (
    <span ref={ref} aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit]">
      {d && (
        <svg
          viewBox={`0 0 ${shape.width} ${shape.height}`}
          preserveAspectRatio="none"
          className={cn(
            "absolute inset-0 size-full overflow-visible transition-opacity duration-300",
            busy ? "opacity-100" : "opacity-0",
          )}
        >
          <path d={d} fill="none" stroke="var(--border)" strokeWidth={2} />
          <path
            d={d}
            fill="none"
            stroke={status?.phase === "complete" ? "var(--primary)" : "var(--terracotta)"}
            strokeWidth={2.5}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${dash} 200`}
            className="transition-[stroke-dasharray,stroke] duration-200 ease-linear motion-reduce:transition-none"
          />
        </svg>
      )}
      <span
        className={cn(
          "absolute -top-2.5 left-1/2 z-10 -translate-x-1/2 rounded-md bg-primary px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-primary-foreground tabular-nums transition-[opacity,filter,translate] duration-300 motion-reduce:transition-none",
          busy ? "blur-0 translate-y-0 opacity-100" : "-translate-y-2.5 opacity-0 blur-[2px]",
        )}
      >
        {status?.phase === "complete" ? "Done" : `${percent}%`}
      </span>
    </span>
  );
}

/** For screen readers: progress as a number while uploading, and when it's done. */
export function UploadAnnouncer({ status }: { status: UploadStatus | null }) {
  if (!status) return null;
  return (
    <>
      <span
        role="progressbar"
        aria-label="Upload progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(status.progress * 100)}
        className="sr-only"
      />
      <span aria-live="polite" className="sr-only">
        {status.phase === "complete" ? `${status.title}. ${status.detail}` : ""}
      </span>
    </>
  );
}
