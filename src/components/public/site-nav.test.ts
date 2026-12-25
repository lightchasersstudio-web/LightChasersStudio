import { describe, expect, it } from "vitest";

import { bookHref, packageBookHref } from "@/components/public/site-nav";

describe("bookHref", () => {
  it("opens the wizard with the chosen package", () => {
    expect(bookHref("prenup-session")).toBe("/book?service=prenup-session");
  });

  it("opens the wizard with the chosen package and variation", () => {
    expect(bookHref("prenup-session", "abc")).toBe("/book?service=prenup-session&variation=abc");
  });

  it("opens the wizard without a package", () => {
    expect(bookHref()).toBe("/book");
  });
});

describe("packageBookHref", () => {
  it("sends packages with variations to their options first", () => {
    expect(packageBookHref({ slug: "wedding-day-coverage", variations: [{}] })).toBe(
      "/services/wedding-day-coverage#variations",
    );
  });

  it("opens the wizard for a package without variations", () => {
    expect(packageBookHref({ slug: "photobooth", variations: [] })).toBe(
      "/book?service=photobooth",
    );
  });
});
