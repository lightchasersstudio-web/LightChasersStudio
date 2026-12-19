import { z } from "zod";

export const loginSchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
  password: z.string().min(1, "Enter your password.").max(200),
});

export type LoginInput = z.infer<typeof loginSchema>;

/** A 6-digit authenticator code; "123 456" is accepted too. */
export const mfaCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{3} ?\d{3}$/, "Enter the 6-digit code from your authenticator app."),
});

export type MfaCodeInput = z.infer<typeof mfaCodeSchema>;

/** The code as the authenticator API wants it (digits only). */
export function mfaDigits(code: string): string {
  return code.replace(/\D/g, "");
}
