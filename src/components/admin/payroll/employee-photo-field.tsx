"use client";

import { ImagePlusIcon, Trash2Icon, UserRoundIcon } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import {
  UploadAnnouncer,
  UploadProgressRing,
  type UploadStatus,
} from "@/components/admin/upload-dropzone";
import { Button } from "@/components/ui/button";
import {
  ACCEPTED_IMAGE_TYPES,
  discardUpload,
  MAX_INPUT_BYTES,
  prepareImage,
  uploadImage,
} from "@/lib/images/prepare-image";
import { batchProgress, checkFiles, formatFileSize } from "@/lib/images/upload-progress";
import { cn } from "@/lib/utils";

const REJECTION_MS = 2600;

/**
 * Staff photo: uploads to the private employee-photos bucket (admin RLS) and
 * reports the new path; the form saves it. The preview of a new upload comes
 * from the file itself, an existing photo from a signed link. The round photo
 * is the drop target and shows the same progress line and % badge as the other
 * admin uploads (UploadDropzone), with the words beside it.
 */
export function EmployeePhotoField({
  value,
  initialUrl,
  onChange,
}: {
  value: string | null;
  initialUrl: string | null;
  onChange: (path: string | null) => void;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const unsaved = useRef<string | null>(null);
  const doneTimer = useRef<number | undefined>(undefined);
  const [status, setStatus] = useState<UploadStatus | null>(null);
  const [preview, setPreview] = useState<string | null>(initialUrl);
  const [dragging, setDragging] = useState(false);
  const [rejection, setRejection] = useState<string | null>(null);
  const busy = status !== null;

  useEffect(
    () => () => {
      if (preview?.startsWith("blob:")) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  useEffect(() => () => window.clearTimeout(doneTimer.current), []);
  useEffect(() => {
    if (!rejection) return;
    const id = window.setTimeout(() => setRejection(null), REJECTION_MS);
    return () => window.clearTimeout(id);
  }, [rejection]);

  async function take(list: FileList | null) {
    // Copy first: the input's FileList is live, and clearing the input empties it.
    const picked = list ? [...list] : [];
    if (inputRef.current) inputRef.current.value = "";
    if (!picked.length || busy) return;
    const {
      ok: [file],
      note,
    } = checkFiles(picked, {
      accept: ACCEPTED_IMAGE_TYPES,
      maxBytes: MAX_INPUT_BYTES,
      multiple: false,
    });
    if (!file) {
      setRejection(note);
      return;
    }
    setRejection(null);
    try {
      setStatus({
        phase: "uploading",
        progress: batchProgress(0, 1, "preparing"),
        title: file.name,
        detail: "Resizing…",
      });
      const image = await prepareImage(file, 800);
      const detail = `Uploading ${formatFileSize(image.blob.size)}…`;
      const path = await uploadImage("employee-photos", "", image, (sent) =>
        setStatus({
          phase: "uploading",
          progress: batchProgress(0, 1, "sending", sent),
          title: file.name,
          detail,
        }),
      );
      if (unsaved.current) void discardUpload("employee-photos", [unsaved.current]);
      unsaved.current = path;
      setPreview(URL.createObjectURL(image.blob));
      onChange(path);
      setStatus({
        phase: "complete",
        progress: 1,
        title: file.name,
        detail: "Uploaded! Save to keep it.",
      });
      doneTimer.current = window.setTimeout(() => setStatus(null), 1600);
    } catch (error) {
      setStatus(null);
      toast.error(error instanceof Error ? error.message : "Upload failed.");
    }
  }

  const shown = value ? preview : null;
  // What the words beside the photo say: the upload, a rejected file, or the prompt.
  const words = status
    ? { key: status.phase, title: status.title, detail: status.detail }
    : rejection
      ? { key: "rejected", title: "Couldn't use that file", detail: rejection }
      : {
          key: "idle",
          title: shown ? "Replace photo" : "Add a photo",
          detail: "Drop a photo on the circle or tap it to choose",
        };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex items-center gap-4">
        <label
          htmlFor={inputId}
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void take(e.dataTransfer.files);
          }}
          className={cn(
            "group relative grid size-24 shrink-0 place-items-center rounded-full bg-muted/50 transition-colors duration-300 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 motion-reduce:transition-none",
            !busy && "cursor-pointer hover:bg-blush/40",
            dragging && "bg-blush/50",
          )}
        >
          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES.join(",")}
            className="sr-only"
            onChange={(e) => void take(e.target.files)}
            disabled={busy}
            aria-label={value ? "Replace photo" : "Upload photo"}
          />
          <span className="absolute inset-0 grid place-items-center overflow-hidden rounded-full">
            {shown ? (
              // Signed or blob URL of a private photo: not something next/image can optimise.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={shown}
                alt="Employee photo"
                className={cn(
                  "size-full object-cover transition-opacity duration-300",
                  (busy || dragging) && "opacity-40",
                  !busy && "group-hover:opacity-40 group-has-focus-visible:opacity-40",
                )}
              />
            ) : (
              <UserRoundIcon
                className="size-9 text-muted-foreground transition-opacity group-hover:opacity-0"
                aria-hidden
              />
            )}
            {!busy && (
              <ImagePlusIcon
                aria-hidden
                className={cn(
                  "absolute size-6 text-terracotta-ink opacity-0 transition-opacity group-hover:opacity-100 group-has-focus-visible:opacity-100",
                  dragging && "opacity-100",
                )}
              />
            )}
          </span>
          {/* Dashed ring while waiting; the progress line takes over while uploading. */}
          <span
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-0 rounded-full border-2 border-dashed border-border transition-[opacity,border-color] duration-300",
              !busy && "group-hover:border-terracotta",
              dragging && "border-terracotta",
              busy ? "opacity-0" : "opacity-100",
            )}
          />
          <UploadProgressRing status={status} />
        </label>

        <div className="min-w-0 flex-1 space-y-2">
          <div className="relative min-h-11">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={words.key === "uploading" ? "uploading" : `${words.key}:${words.detail}`}
                initial={{ opacity: 0, y: 8, filter: "blur(2px)" }}
                animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                transition={{ duration: 0.25 }}
              >
                <p className="truncate font-medium">{words.title}</p>
                <p
                  aria-live="polite"
                  className={cn(
                    "text-sm",
                    words.key === "rejected"
                      ? "font-semibold text-destructive"
                      : "text-muted-foreground",
                  )}
                >
                  {words.detail}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>
          {value && !busy && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
              <Trash2Icon aria-hidden />
              Remove
            </Button>
          )}
        </div>
        <UploadAnnouncer status={status} />
      </div>
    </MotionConfig>
  );
}
