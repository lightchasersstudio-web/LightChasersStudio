"use client";

import { Trash2Icon } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { UploadDropzone, type UploadStatus } from "@/components/admin/upload-dropzone";
import { Button } from "@/components/ui/button";
import {
  ACCEPTED_IMAGE_TYPES,
  discardUpload,
  MAX_INPUT_BYTES,
  prepareImage,
  uploadImage,
} from "@/lib/images/prepare-image";
import { batchProgress, formatFileSize } from "@/lib/images/upload-progress";
import { publicImageUrl, type PublicBucket } from "@/lib/storage";
import { cn } from "@/lib/utils";

/**
 * Single-image picker: uploads straight to Storage (admin RLS) and reports the
 * new path; the parent form saves it. Replacing an unsaved upload discards it.
 * The drop box shows the current image; drop or tap on it to replace it.
 * shortcut: an upload abandoned by leaving the page stays in the bucket; add a
 * cleanup job if that ever matters.
 */
export function ImageUploadField({
  bucket,
  folder,
  value,
  onChange,
  maxEdge,
  aspect = "aspect-[4/3]",
  label,
  invalid,
}: {
  bucket: PublicBucket;
  folder: string;
  value: string | null;
  onChange: (path: string | null) => void;
  maxEdge: number;
  aspect?: string;
  label: string;
  invalid?: boolean;
}) {
  const [status, setStatus] = useState<UploadStatus | null>(null);
  const unsaved = useRef<string | null>(null);
  const doneTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(doneTimer.current), []);

  async function onFiles([file]: File[]) {
    if (!file) return;
    try {
      setStatus({
        phase: "uploading",
        progress: batchProgress(0, 1, "preparing"),
        title: file.name,
        detail: "Resizing…",
      });
      const prepared = await prepareImage(file, maxEdge);
      const detail = `Uploading ${formatFileSize(prepared.blob.size)}…`;
      const path = await uploadImage(bucket, folder, prepared, (sent) =>
        setStatus({
          phase: "uploading",
          progress: batchProgress(0, 1, "sending", sent),
          title: file.name,
          detail,
        }),
      );
      if (unsaved.current) void discardUpload(bucket, [unsaved.current]);
      unsaved.current = path;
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

  return (
    <div className="space-y-3">
      <UploadDropzone
        title={value ? `Replace ${label.toLowerCase()}` : `Upload ${label.toLowerCase()}`}
        accept={ACCEPTED_IMAGE_TYPES}
        maxBytes={MAX_INPUT_BYTES}
        status={status}
        onFiles={onFiles}
        invalid={invalid}
        className={cn("max-w-sm", aspect)}
        preview={
          value ? (
            <Image
              src={publicImageUrl(bucket, value)}
              alt={label}
              fill
              sizes="(min-width: 640px) 384px, 100vw"
              className="object-cover"
            />
          ) : undefined
        }
      />
      {value && (
        <Button
          type="button"
          variant="ghost"
          disabled={status !== null}
          onClick={() => onChange(null)}
        >
          <Trash2Icon aria-hidden />
          Remove
        </Button>
      )}
    </div>
  );
}
