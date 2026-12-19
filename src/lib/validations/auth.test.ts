import { describe, expect, it } from "vitest";

import { mfaCodeSchema, mfaDigits } from "./auth";

describe("mfaCodeSchema", () => {
  it.each(["123456", "123 456", " 123456 "])("accepts %j", (code) => {
    expect(mfaCodeSchema.safeParse({ code }).success).toBe(true);
  });

  it.each(["", "12345", "1234567", "12-3456", "abcdef", "12 34 56"])("refuses %j", (code) => {
    expect(mfaCodeSchema.safeParse({ code }).success).toBe(false);
  });

  it("sends digits only", () => {
    expect(mfaDigits("123 456")).toBe("123456");
  });
});
