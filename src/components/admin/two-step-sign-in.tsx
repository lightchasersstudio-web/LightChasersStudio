"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { CheckIcon, CopyIcon, Loader2Icon, SmartphoneIcon } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createClient } from "@/lib/supabase/browser";
import { safeAdminRedirect } from "@/lib/utils/safe-redirect";
import { mfaCodeSchema, mfaDigits, type MfaCodeInput } from "@/lib/validations/auth";
import { recordTwoStepSetup, signOut } from "@/server/actions/auth";

type Enrollment = { factorId: string; qrCode: string; secret: string; uri: string };

type GateState =
  | { step: "loading" }
  | { step: "verify"; factorId: string }
  | { step: "setup"; enrollment: Enrollment }
  | { step: "error"; message: string };

const ISSUER = "Light Chasers Studio";

/** Removes half-finished setups (a QR code shown but never confirmed). */
async function clearUnfinished(supabase: SupabaseClient) {
  const { data } = await supabase.auth.mfa.listFactors();
  for (const factor of data?.all ?? []) {
    if (factor.factor_type === "totp" && factor.status === "unverified") {
      await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
  }
}

async function startEnrollment(supabase: SupabaseClient): Promise<Enrollment | string> {
  await clearUnfinished(supabase);
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    issuer: ISSUER,
    // Names must be unique per account, and a replacement is added before the old one goes.
    friendlyName: `Authenticator app ${new Date().toISOString()}`,
  });
  if (error || !data) return "Couldn't start the setup. Refresh the page to try again.";
  return {
    factorId: data.id,
    // Supabase's SVG data URI ends with a newline, which next/image rejects.
    qrCode: data.totp.qr_code.trimEnd(),
    secret: data.totp.secret,
    uri: data.totp.uri,
  };
}

/**
 * /admin/mfa: after the password, admins type the 6-digit code from their
 * authenticator app. The first time, they set the app up here. Runs in the
 * browser like login, so Supabase's per-IP limits see the admin's real IP.
 */
export function TwoStepGate({ next }: { next: string | undefined }) {
  const router = useRouter();
  const [state, setState] = useState<GateState>({ step: "loading" });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const supabase = createClient();
    void (async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) {
        setState({ step: "error", message: "Couldn't check your sign-in. Refresh the page." });
        return;
      }
      const verified = data.totp[0];
      if (verified) {
        setState({ step: "verify", factorId: verified.id });
        return;
      }
      const enrollment = await startEnrollment(supabase);
      setState(
        typeof enrollment === "string"
          ? { step: "error", message: enrollment }
          : { step: "setup", enrollment },
      );
    })();
  }, []);

  function done() {
    router.replace(safeAdminRedirect(next));
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {state.step === "loading" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-live="polite">
          <Loader2Icon className="size-4 animate-spin" aria-hidden /> Checking your sign-in…
        </p>
      )}
      {state.step === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
      {state.step === "verify" && (
        <>
          <p className="text-sm text-muted-foreground">
            Open your authenticator app and type the 6-digit code for {ISSUER}.
          </p>
          <CodeForm factorId={state.factorId} submitLabel="Continue" onVerified={done} />
          <p className="text-xs text-muted-foreground">
            Lost your phone? Ask the owner to reset two-step sign-in for your account.
          </p>
        </>
      )}
      {state.step === "setup" && (
        <SetupSteps
          enrollment={state.enrollment}
          onVerified={async () => {
            await recordTwoStepSetup({ replaced: false });
            toast.success("Two-step sign-in is on.");
            done();
          }}
        />
      )}
      <form action={signOut}>
        <Button type="submit" variant="ghost" className="w-full">
          Sign out
        </Button>
      </form>
    </div>
  );
}

/** Account page: move two-step sign-in to a new phone or app. */
export function ReplaceAuthenticator() {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    const result = await startEnrollment(createClient());
    setBusy(false);
    if (typeof result === "string") toast.error(result);
    else setEnrollment(result);
  }

  async function finish(newFactorId: string) {
    const supabase = createClient();
    const { data } = await supabase.auth.mfa.listFactors();
    for (const factor of data?.totp ?? []) {
      if (factor.id !== newFactorId) await supabase.auth.mfa.unenroll({ factorId: factor.id });
    }
    await recordTwoStepSetup({ replaced: true });
    setEnrollment(null);
    toast.success("Done. Use the new app from now on; the old one no longer works.");
  }

  if (!enrollment) {
    return (
      <Button type="button" variant="outline" onClick={start} disabled={busy}>
        {busy ? (
          <Loader2Icon className="animate-spin" aria-hidden />
        ) : (
          <SmartphoneIcon aria-hidden />
        )}
        Move to a new phone or app
      </Button>
    );
  }
  return (
    <div className="max-w-md space-y-4">
      <SetupSteps enrollment={enrollment} onVerified={() => finish(enrollment.factorId)} />
      <Button type="button" variant="ghost" onClick={() => setEnrollment(null)}>
        Cancel
      </Button>
    </div>
  );
}

function SetupSteps({
  enrollment,
  onVerified,
}: {
  enrollment: Enrollment;
  onVerified: () => void | Promise<void>;
}) {
  const [copied, setCopied] = useState(false);
  const groupedSecret = enrollment.secret.match(/.{1,4}/g)?.join(" ") ?? enrollment.secret;

  async function copySecret() {
    await navigator.clipboard.writeText(enrollment.secret);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <ol className="space-y-5 text-sm">
      <li>
        <p className="font-semibold">1. Get an authenticator app</p>
        <p className="text-muted-foreground">
          Google Authenticator, Microsoft Authenticator or 2FAS, free from your phone&apos;s app
          store.
        </p>
      </li>
      <li className="space-y-3">
        <p className="font-semibold">2. Add this account to the app</p>
        <p className="text-muted-foreground">In the app, tap + and scan this code.</p>
        <div className="w-fit rounded-xl border bg-white p-3">
          <Image
            src={enrollment.qrCode}
            alt="QR code to add Light Chasers Studio to your authenticator app"
            width={176}
            height={176}
            unoptimized
          />
        </div>
        <a
          href={enrollment.uri}
          className="inline-flex text-sm font-medium text-primary underline underline-offset-4 sm:hidden"
        >
          On this phone? Tap to add it to your app
        </a>
        <div>
          <p className="text-muted-foreground">
            Can&apos;t scan? Type this key in the app instead:
          </p>
          <div className="mt-1 flex items-center gap-2">
            <code className="rounded-md bg-muted px-2 py-1 font-mono text-sm tracking-wider break-all">
              {groupedSecret}
            </code>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={copySecret}
              aria-label="Copy the key"
            >
              {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
            </Button>
          </div>
        </div>
      </li>
      <li className="space-y-3">
        <p className="font-semibold">3. Type the 6-digit code the app shows</p>
        <CodeForm factorId={enrollment.factorId} submitLabel="Turn on" onVerified={onVerified} />
      </li>
    </ol>
  );
}

function CodeForm({
  factorId,
  submitLabel,
  onVerified,
}: {
  factorId: string;
  submitLabel: string;
  onVerified: () => void | Promise<void>;
}) {
  const form = useForm<MfaCodeInput>({
    resolver: zodResolver(mfaCodeSchema),
    defaultValues: { code: "" },
  });

  async function onSubmit(values: MfaCodeInput) {
    const supabase = createClient();
    const { error } = await supabase.auth.mfa.challengeAndVerify({
      factorId,
      code: mfaDigits(values.code),
    });
    if (error) {
      form.setError("code", {
        message:
          error.status === 429
            ? "Too many tries. Wait a few minutes, then use a new code."
            : "That code didn't work. Codes change every 30 seconds: type the newest one.",
      });
      form.setValue("code", "");
      return;
    }
    await onVerified();
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <FieldGroup>
        <Controller
          name="code"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`code-${factorId}`}>6-digit code</FieldLabel>
              <Input
                {...field}
                id={`code-${factorId}`}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={7}
                className="max-w-40 text-center font-mono text-lg tracking-[0.3em]"
                aria-invalid={fieldState.invalid}
                autoFocus
              />
              <FieldDescription>From the authenticator app on your phone.</FieldDescription>
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Button type="submit" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting && <Loader2Icon className="animate-spin" aria-hidden />}
          {submitLabel}
        </Button>
      </FieldGroup>
    </form>
  );
}
