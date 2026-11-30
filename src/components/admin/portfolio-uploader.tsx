"use client";

import { ImagePlusIcon, Loader2Icon, XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import { UploadDropzone, type UploadStatus } from "@/components/admin/upload-dropzone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { SERVICE_CATEGORIES, type ServiceCategory } from "@/lib/catalog";
import {
  ACCEPTED_IMAGE_TYPES,
  discardUpload,
  MAX_INPUT_BYTES,
  prepareImage,
  uploadImage,
} from "@/lib/images/prepare-image";
import { batchProgress, formatFileSize } from "@/lib/images/upload-progress";
import { addPortfolioImages } from "@/server/actions/portfolio";

type Staged = { key: string; file: File; preview: string; alt: string };

const MAX_BATCH = 20;

export function PortfolioUploader() {
  const inputId = useId();
  const [staged, setStaged] = useState<Staged[]>([]);
  const [category, setCategory] = useState<ServiceCategory>("wedding");
  const [status, setStatus] = useState<UploadStatus | null>(null);
  const busy = status !== null;
  const doneTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(doneTimer.current), []);

  // Free preview object URLs when the staged list changes or on unmount.
  const stagedRef = useRef(staged);
  useEffect(() => {
    stagedRef.current = staged;
  }, [staged]);
  useEffect(() => () => stagedRef.current.forEach((s) => URL.revokeObjectURL(s.preview)), []);

  /** Wrong types and oversized files were already left out (and named) by the drop box. */
  function addFiles(files: File[]) {
    const room = MAX_BATCH - staged.length;
    if (files.length > room) toast.error(`Up to ${MAX_BATCH} photos per upload.`);
    setStaged((s) => [
      ...s,
      ...files.slice(0, room).map((file) => ({
        key: crypto.randomUUID(),
        file,
        preview: URL.createObjectURL(file),
        alt: "",
      })),
    ]);
  }

  function unstage(key: string) {
    setStaged((s) => {
      const gone = s.find((x) => x.key === key);
      if (gone) URL.revokeObjectURL(gone.preview);
      return s.filter((x) => x.key !== key);
    });
  }

  async function upload() {
    const missing = staged.find((s) => s.alt.trim().length < 3);
    if (missing) {
      toast.error("Add a short description to every photo (at least 3 characters).");
      document.getElementById(`alt-${missing.key}`)?.focus();
      return;
    }

    const uploaded: string[] = [];
    const count = staged.length;
    const title = (i: number) =>
      count === 1 ? staged[0]!.file.name : `Photo ${i + 1} of ${count}`;
    try {
      const images = [];
      for (const [i, s] of staged.entries()) {
        setStatus({
          phase: "uploading",
          progress: batchProgress(i, count, "preparing"),
          title: title(i),
          detail: "Resizing and removing location data…",
        });
        const prepared = await prepareImage(s.file, 2400);
        const detail = `Uploading ${formatFileSize(prepared.blob.size)}…`;
        const path = await uploadImage("portfolio", category, prepared, (sent) =>
          setStatus({
            phase: "uploading",
            progress: batchProgress(i, count, "sending", sent),
            title: title(i),
            detail,
          }),
        );
        uploaded.push(path);
        images.push({
          storagePath: path,
          category,
          altText: s.alt.trim(),
          width: prepared.width,
          height: prepared.height,
          blurDataUrl: prepared.blurDataUrl,
        });
      }
      setStatus({ phase: "uploading", progress: 1, title: title(count - 1), detail: "Saving…" });
      const result = await addPortfolioImages({ images });
      if (!result.ok) throw new Error(result.error);
      const added = result.data.added;
      staged.forEach((s) => URL.revokeObjectURL(s.preview));
      setStaged([]);
      setStatus({
        phase: "complete",
        progress: 1,
        title: `Added ${added} photo${added === 1 ? "" : "s"}`,
        detail: "Uploaded successfully!",
      });
      doneTimer.current = window.setTimeout(() => setStatus(null), 1600);
    } catch (error) {
      setStatus(null);
      await discardUpload("portfolio", uploaded);
      toast.error(error instanceof Error ? error.message : "Upload failed.");
    }
  }

  return (
    <div className="space-y-4 rounded-3xl border bg-card p-4 sm:p-6">
      <UploadDropzone
        title="Add photos"
        hint={`Up to ${MAX_BATCH} at a time, ${formatFileSize(MAX_INPUT_BYTES)} each. Large photos are resized and location data is removed.`}
        accept={ACCEPTED_IMAGE_TYPES}
        maxBytes={MAX_INPUT_BYTES}
        multiple
        disabled={staged.length >= MAX_BATCH}
        status={status}
        onFiles={addFiles}
      />

      {staged.length > 0 && (
        <>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="space-y-2 sm:w-64">
              <Label htmlFor={`${inputId}-category`}>Category for these photos</Label>
              <NativeSelect
                id={`${inputId}-category`}
                value={category}
                onChange={(e) => setCategory(e.target.value as ServiceCategory)}
                className="w-full"
                disabled={busy}
              >
                {SERVICE_CATEGORIES.map((c) => (
                  <NativeSelectOption key={c.value} value={c.value}>
                    {c.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <Button size="lg" onClick={upload} disabled={busy} className="sm:ml-auto">
              {busy ? (
                <Loader2Icon className="animate-spin" aria-hidden />
              ) : (
                <ImagePlusIcon aria-hidden />
              )}
              {busy
                ? "Uploading…"
                : `Upload ${staged.length} photo${staged.length === 1 ? "" : "s"}`}
            </Button>
          </div>

          <ul className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
            {staged.map((s) => (
              <li key={s.key} className="overflow-hidden rounded-2xl border bg-background">
                <div className="relative aspect-[4/3] bg-muted">
                  {/* Local blob preview; next/image can't optimise object URLs. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={s.preview} alt="" className="size-full object-cover" />
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="secondary"
                    aria-label={`Remove ${s.file.name}`}
                    className="absolute top-2 right-2"
                    onClick={() => unstage(s.key)}
                    disabled={busy}
                  >
                    <XIcon aria-hidden />
                  </Button>
                </div>
                <div className="space-y-1.5 p-3">
                  <Label htmlFor={`alt-${s.key}`}>Describe this photo</Label>
                  <Input
                    id={`alt-${s.key}`}
                    value={s.alt}
                    maxLength={300}
                    placeholder="e.g. Couple laughing at Pasonanca Park"
                    disabled={busy}
                    onChange={(e) =>
                      setStaged((list) =>
                        list.map((x) => (x.key === s.key ? { ...x, alt: e.target.value } : x)),
                      )
                    }
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
