import { createHmac } from "node:crypto";

import { expect, type Page } from "@playwright/test";

/** RFC 6238 code (SHA-1, 6 digits, 30 s) for a base32 setup key, as authenticator apps make. */
export function totpCode(base32Secret: string, now = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of base32Secret.replace(/[\s=]/g, "").toUpperCase()) {
    const value = alphabet.indexOf(char);
    if (value < 0) throw new Error("The setup key isn't base32.");
    bits += value.toString(2).padStart(5, "0");
  }
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 1000 / 30)));
  const hmac = createHmac("sha1", key).update(counter).digest();
  const offset = hmac.readUInt8(hmac.length - 1) & 0xf;
  const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, "0");
}

/**
 * Password, then the authenticator code. The test admin's setup key (the
 * "Can't scan?" key shown when two-step sign-in was set up) lives in
 * E2E_ADMIN_TOTP_SECRET, or E2E_OWNER_TOTP_SECRET for the owner account.
 */
export async function signInAdmin(page: Page, email: string, password: string) {
  const secret =
    email === process.env.E2E_OWNER_EMAIL
      ? process.env.E2E_OWNER_TOTP_SECRET
      : process.env.E2E_ADMIN_TOTP_SECRET;
  if (!secret) throw new Error(`Set the TOTP setup key for ${email} (E2E_*_TOTP_SECRET).`);

  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/admin\/mfa/);
  await page.getByLabel("6-digit code").fill(totpCode(secret));
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}
