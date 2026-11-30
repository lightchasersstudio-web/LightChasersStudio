import "server-only";

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import nodemailer, { type Transporter } from "nodemailer";

import { getServerEnv } from "@/lib/env.server";
import { paymentsMockEnabled } from "@/lib/payments/mock";

/** Trial mode saves emails here instead of sending them (see /admin/trial-emails). */
export const MOCK_EMAIL_DIR = path.join(process.cwd(), ".mock-emails");

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Files to attach, e.g. a receipt PDF. */
  attachments?: { filename: string; content: Buffer; contentType: string }[];
};

let gmail: Transporter | undefined;

/** True when emails go out through the studio Gmail, which happens even in trial mode. */
export function gmailConfigured(): boolean {
  const { GMAIL_USER, GMAIL_APP_PASSWORD } = getServerEnv();
  return Boolean(GMAIL_USER && GMAIL_APP_PASSWORD);
}

/**
 * Sends through the studio Gmail (app password) when set, else Resend. Gmail
 * also sends in trial mode, so pretend payments email real inboxes. Never
 * throws: an email failure must not undo a booking, so problems are logged.
 */
export async function sendEmail(email: Email): Promise<void> {
  const { RESEND_API_KEY, EMAIL_FROM, GMAIL_USER, GMAIL_APP_PASSWORD } = getServerEnv();
  if (GMAIL_USER && GMAIL_APP_PASSWORD) {
    try {
      gmail ??= nodemailer.createTransport({
        service: "gmail",
        auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD },
      });
      await gmail.sendMail({ from: `"Light Chasers Studio" <${GMAIL_USER}>`, ...email });
    } catch (error) {
      console.error("[email] gmail", error);
    }
    return;
  }
  if (paymentsMockEnabled() && !RESEND_API_KEY) {
    try {
      await mkdir(MOCK_EMAIL_DIR, { recursive: true });
      const at = new Date().toISOString();
      await writeFile(
        path.join(
          MOCK_EMAIL_DIR,
          `${at.replace(/[:.]/g, "-")}-${crypto.randomUUID().slice(0, 8)}.json`,
        ),
        // Attachments are listed by name only (the preview page shows the email).
        JSON.stringify({
          at,
          ...email,
          attachments: email.attachments?.map((a) => a.filename),
        }),
      );
    } catch (error) {
      console.error("[email] trial preview not saved", error);
    }
    return;
  }
  if (!RESEND_API_KEY || !EMAIL_FROM) {
    console.warn(`[email] not configured; skipped "${email.subject}"`);
    return;
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: EMAIL_FROM,
        ...email,
        attachments: email.attachments?.map((a) => ({
          filename: a.filename,
          content: a.content.toString("base64"),
        })),
      }),
    });
    if (!res.ok) console.error("[email]", res.status, await res.text());
  } catch (error) {
    console.error("[email]", error);
  }
}
