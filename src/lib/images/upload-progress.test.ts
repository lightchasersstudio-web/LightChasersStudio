import { describe, expect, it } from "vitest";

import { batchProgress, checkFiles, formatFileSize, ringPath, typesLabel } from "./upload-progress";

describe("formatFileSize", () => {
  it("shows KB below a megabyte and MB above", () => {
    expect(formatFileSize(200)).toBe("1 KB");
    expect(formatFileSize(820 * 1024)).toBe("820 KB");
    expect(formatFileSize(2.44 * 1024 * 1024)).toBe("2.4 MB");
    expect(formatFileSize(12.6 * 1024 * 1024)).toBe("13 MB");
  });
});

describe("ringPath", () => {
  it("starts at the top centre and closes", () => {
    const d = ringPath(200, 100, 1, 16);
    expect(d.startsWith("M 100 1")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
  });

  it("never uses a corner bigger than the box allows", () => {
    expect(ringPath(40, 20, 1, 50)).toContain("A 9 9");
  });
});

describe("batchProgress", () => {
  it("counts resizing as a small first part of each file", () => {
    expect(batchProgress(0, 2, "preparing")).toBe(0);
    expect(batchProgress(0, 2, "sending", 0)).toBeCloseTo(0.075);
    expect(batchProgress(0, 2, "sending", 1)).toBeCloseTo(0.5);
    expect(batchProgress(1, 2, "sending", 1)).toBe(1);
  });

  it("stays between 0 and 1", () => {
    expect(batchProgress(3, 2, "sending", 5)).toBe(1);
    expect(batchProgress(0, 0, "sending", 1)).toBe(0);
  });
});

describe("typesLabel", () => {
  it("names image types the way people know them", () => {
    expect(typesLabel(["image/jpeg", "image/png", "image/webp", "image/avif"])).toBe(
      "JPG, PNG, WebP or AVIF",
    );
    expect(typesLabel(["image/png"])).toBe("PNG");
  });
});

describe("checkFiles", () => {
  const opts = { accept: ["image/jpeg", "image/png"], maxBytes: 1000, multiple: true };
  const jpg = { type: "image/jpeg", size: 10 };
  const big = { type: "image/png", size: 5000 };
  const txt = { type: "text/plain", size: 10 };

  it("keeps good files and names what was left out", () => {
    expect(checkFiles([jpg, txt, big], opts)).toEqual({
      ok: [jpg],
      skipped: 2,
      note: "Only JPG or PNG photos",
    });
    expect(checkFiles([big], opts).note).toBe("Too large: up to 1 KB each");
    expect(checkFiles([jpg], opts)).toEqual({ ok: [jpg], skipped: 0, note: null });
  });

  it("only looks at the first file when one is expected", () => {
    expect(checkFiles([txt, jpg], { ...opts, multiple: false })).toEqual({
      ok: [],
      skipped: 1,
      note: "Only JPG or PNG photos",
    });
  });
});
