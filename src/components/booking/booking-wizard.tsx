"use client";

import { TZDate } from "@date-fns/tz";
import { zodResolver } from "@hookform/resolvers/zod";
import { addDays, format } from "date-fns";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  Loader2Icon,
} from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Controller, useForm, useWatch, type FieldPath, type UseFormReturn } from "react-hook-form";
import { toast } from "sonner";
import type { z } from "zod";

import { SelectField, TextAreaField, TextField } from "@/components/admin/form-fields";
import { handleResult } from "@/components/admin/form-utils";
import { rememberBooking } from "@/components/booking/add-to-calendar";
import {
  clearDraft,
  forgetClientDetails,
  loadClientDetails,
  loadDraft,
  saveClientDetails,
  saveDraft,
} from "@/components/booking/booking-draft";
import { BookingSummaryPanel } from "@/components/booking/booking-summary-panel";
import { SlotPicker } from "@/components/booking/slot-picker";
import { VariationPicker } from "@/components/booking/variation-picker";
import { StudentIdUpload } from "@/components/booking/student-id-upload";
import { Turnstile } from "@/components/booking/turnstile";
import { Sparkle } from "@/components/shared/sparkle";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatSummaryWhen } from "@/lib/booking/booking-summary";
import { rescheduleFeeNotice } from "@/lib/booking/reschedule-fee";
import {
  needsStudioPolicy,
  RESCHEDULE_CUTOFF_HOURS,
  SHOOT_FLAGS,
  STUDIO_POLICY_TITLE,
} from "@/lib/booking/policy";
import { signatureMatches } from "@/lib/booking/signature";
import {
  depositRule,
  packageDurationMinutes,
  packageLabel,
  startingPriceCents,
  variationLabel,
} from "@/lib/booking/variations";
import { addOnOffered, sessionEndAt } from "@/lib/booking/package-length";
import { bookingTotals, type DepositPercents, depositPercentFor } from "@/lib/booking/pricing";
import {
  attendeesCents,
  defaultCategory,
  formatEarlyBirdUntil,
  WORKSHOP_REFUND_RULE,
  type WorkshopPrices,
} from "@/lib/booking/workshop";
import { categoryLabel } from "@/lib/catalog";
import { cn } from "@/lib/utils";
import { BUSINESS_TZ } from "@/lib/utils/business-date";
import { formatDuration } from "@/lib/utils/format";
import { formatPeso } from "@/lib/utils/money";
import {
  ATTENDEE_CATEGORIES,
  CONTACT_METHODS,
  publicBookingSchema,
  WORKSHOP_MAX_PEOPLE,
  type AttendeeCategory,
  type PublicBookingInput,
} from "@/lib/validations/booking";
import { getMonthSlots } from "@/server/actions/availability-slots";
import { submitBooking } from "@/server/actions/booking";
import type { PublicAddOn, PublicService } from "@/server/queries/public";

type Values = PublicBookingInput;
type Output = z.output<typeof publicBookingSchema>;

type Step = {
  id: "details" | "package" | "when" | "extras" | "attendees" | "review";
  title: string;
  fields: FieldPath<Values>[];
};
const PACKAGE_STEPS: Step[] = [
  {
    id: "details",
    title: "Your details",
    fields: ["fullName", "email", "phone", "preferredContact", "messenger", "consent"],
  },
  { id: "package", title: "Package", fields: ["serviceId", "variationId", "addOnIds"] },
  { id: "when", title: "Date & time", fields: ["startAt"] },
  {
    id: "extras",
    title: "Shoot details",
    fields: ["location", "participants", "specialRequests"],
  },
  { id: "review", title: "Review & pay", fields: [] },
];
/**
 * Workshops are priced per person at a time and place the admin sets: no date
 * step; who's coming (1 to 3 people) comes first, then each person's
 * certificate name and price category (students upload an ID), so the Payment
 * step's half/full amounts already cover everyone.
 */
const WORKSHOP_STEPS: Step[] = [
  PACKAGE_STEPS[0]!,
  { id: "extras", title: "Who's coming", fields: ["participants", "specialRequests"] },
  { id: "attendees", title: "Certificates", fields: ["attendees"] },
  { id: "package", title: "Payment", fields: ["payInFull", "refundRuleAccepted"] },
  PACKAGE_STEPS[4]!,
];

/** People on a workshop sign-up as typed (the price is per person); at least 1. */
function peopleCount(participants: string | undefined): number {
  const n = Number((participants ?? "").replace(/,/g, ""));
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

export type WizardService = Pick<
  PublicService,
  | "id"
  | "slug"
  | "name"
  | "category"
  | "summary"
  | "price_cents"
  | "deposit_cents"
  | "deposit_group"
  | "booking_category"
  | "duration_minutes"
  | "variations"
> & {
  /** The package's contract (null = none) and its fingerprint (see lib/booking/contract). */
  contract: string | null;
  contractHash: string | null;
  /** Added (before VAT) if the booking is moved later; 0 = free. */
  reschedule_fee_cents: number;
};

export function BookingWizard({
  services,
  addOns,
  initialServiceId,
  initialVariationId = null,
  businessName,
  depositPercents,
  vatPercent,
  holdMinutes,
  paymentMethods,
  maxAdvanceDays,
  studioPolicy = null,
  workshop = null,
}: {
  services: WizardService[];
  addOns: PublicAddOn[];
  initialServiceId: string | null;
  /** A variation picked on the package page ("Book" on its card). */
  initialVariationId?: string | null;
  businessName: string;
  /** Down payment % for studio packages and events; each package says which it uses. */
  depositPercents: DepositPercents;
  vatPercent: number;
  holdMinutes: number;
  /** How clients can pay on PayMongo's page, e.g. "GCash or Maya". */
  paymentMethods: string;
  maxAdvanceDays: number;
  /** The Studio Policy Manual studio packages must agree to, and its fingerprint (null = none). */
  studioPolicy?: { text: string; hash: string } | null;
  /**
   * Workshop flow: one fixed-price workshop (services[0]) at the time the admin
   * set, paid half or in full.
   */
  workshop?: {
    startAt: string;
    endAt: string;
    /** Each day of a multi-day workshop, in order. */
    days?: { startAt: string; endAt: string }[];
    location: string | null;
    /** Seats still free, or null for no limit. */
    seatsLeft: number | null;
    /** Per-person price by category (null = not offered). */
    prices: WorkshopPrices;
    /** Early bird: still open, places left (null = no cap) and its last day. */
    earlyBird: { open: boolean; left: number | null; until: string | null };
  } | null;
}) {
  const [step, setStep] = useState(0);
  // +1 moving forward, -1 going back: steps slide in from that side.
  const [direction, setDirection] = useState<1 | -1>(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [turnstileKey, setTurnstileKey] = useState(0);
  const [submitting, startSubmit] = useTransition();
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);

  const emptyValues = (): Values => ({
    fullName: "",
    email: "",
    phone: "",
    preferredContact: "email",
    messenger: "",
    consent: false as unknown as true,
    serviceId: initialServiceId ?? "",
    variationId: initialVariationId ?? "",
    addOnIds: [],
    startAt: workshop?.startAt ?? "",
    location: "",
    participants: "1",
    specialRequests: "",
    turnstileToken: "",
    contractAccepted: false,
    contractHash: "",
    contractSignature: "",
    policyAccepted: false,
    policyHash: "",
    sensitiveShoot: false,
    petsOrMessy: false,
    btsOptOut: false,
    website: "",
    ...(workshop && { payInFull: false, refundRuleAccepted: false }),
  });
  const form = useForm<Values, unknown, Output>({
    resolver: zodResolver(publicBookingSchema),
    defaultValues: emptyValues(),
  });

  // Bring back what they typed last time (this browser only), then keep it saved as they go.
  // "draft" = a half-finished booking came back; "client" = a returning client's details.
  const [restored, setRestored] = useState<false | "draft" | "client">(false);
  useEffect(() => {
    const draft = loadDraft();
    if (!draft) {
      // No half-finished booking: fill in a returning client's own details.
      const client = loadClientDetails();
      if (!client) return;
      form.reset({ ...form.getValues(), ...client });
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRestored("client");
      return;
    }
    form.reset({
      ...form.getValues(),
      ...draft,
      // A package picked with "Book now" wins over the one saved last time.
      serviceId:
        initialServiceId ??
        (services.some((s) => s.id === draft.serviceId) ? (draft.serviceId ?? "") : ""),
      // Same for its variation; an old one is kept only if that package still offers it.
      variationId: initialServiceId
        ? (initialVariationId ?? "")
        : services
              .find((s) => s.id === draft.serviceId)
              ?.variations.some((v) => v.id === draft.variationId)
          ? (draft.variationId ?? "")
          : "",
      addOnIds: (draft.addOnIds ?? []).filter((id) =>
        addOns.some((a) => a.id === id && addOnOffered(a, draft.serviceId ?? "")),
      ),
      // A workshop's time is set by the studio, never by an old draft.
      ...(workshop && { startAt: workshop.startAt }),
    });
    // Browser storage can only be read after hydration, so this can't be initial state.
    setRestored("draft");
    // Once, on first load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const allValues = useWatch({ control: form.control });
  useEffect(() => {
    const timer = setTimeout(() => {
      saveDraft(allValues as Partial<Values>);
    }, 400);
    return () => clearTimeout(timer);
  }, [allValues]);

  function startOver() {
    clearDraft();
    if (restored === "client") forgetClientDetails();
    form.reset(emptyValues());
    setRestored(false);
    goTo(0);
  }
  const [
    serviceId,
    variationId,
    startAt,
    preferredContact,
    addOnIds,
    location,
    payInFull,
    participants,
    attendees,
  ] = useWatch({
    control: form.control,
    name: [
      "serviceId",
      "variationId",
      "startAt",
      "preferredContact",
      "addOnIds",
      "location",
      "payInFull",
      "participants",
      "attendees",
    ],
  });
  // Agreeing to (and signing) one package's contract never carries over to another package.
  useEffect(() => {
    form.setValue("contractAccepted", false);
    form.setValue("contractSignature", "");
  }, [serviceId, form]);
  // Workshops are priced per person, by category; packages per booking.
  const people = workshop ? peopleCount(participants) : 1;
  // The category a new person starts with (the first one on offer and still open).
  const startCategory =
    (workshop && defaultCategory(workshop.prices, workshop.earlyBird.open)) || "regular";
  const people_ = Array.from(
    { length: workshop ? people : 0 },
    (_, i) =>
      attendees?.[i] ?? {
        name: "",
        phone: "",
        address: "",
        category: startCategory,
        idPath: "",
      },
  );
  const STEPS = workshop ? WORKSHOP_STEPS : PACKAGE_STEPS;
  /** Index of a step by id (-1 when this flow doesn't have it). */
  const at = (id: Step["id"]) => STEPS.findIndex((s) => s.id === id);
  const service = services.find((s) => s.id === serviceId);
  // The chosen variation (owner request 2026-11-30): its price replaces the package's.
  const variation = service?.variations.find((v) => v.id === variationId);
  const packageCents = variation?.price_cents ?? service?.price_cents ?? 0;
  const packageName = service
    ? packageLabel(service.name, variation && variationLabel(variation))
    : "";
  // Studio packages: the Studio Policy Manual on Review & pay + a few questions on Shoot details.
  const studio = needsStudioPolicy(service?.booking_category);
  const policy = studio ? studioPolicy : null;
  // Each add-on lists the packages it goes with (e.g. extensions only for the Photobooth).
  const offeredAddOns = service ? addOns.filter((a) => addOnOffered(a, service.id)) : [];
  const chosenAddOns = offeredAddOns.filter((a) => addOnIds.includes(a.id));
  // A variation's own length wins over the package's (null = start time only).
  const lengthMinutes = service ? packageDurationMinutes(service, variation) : null;
  // Only packages with a set length have an end time; add-ons can lengthen them.
  const extraMinutes =
    lengthMinutes != null ? chosenAddOns.reduce((sum, a) => sum + a.extra_minutes, 0) : 0;
  const timeAddOnIds = chosenAddOns.filter((a) => a.extra_minutes > 0).map((a) => a.id);
  const timeKey = timeAddOnIds.join(",");
  // Mirrors create_booking, which recomputes both on the server.
  const { subtotal, vat, total, deposit } = service
    ? bookingTotals({
        packageCents: workshop ? attendeesCents(people_, workshop.prices) : packageCents,
        addOnsCents: chosenAddOns.reduce((sum, a) => sum + a.price_cents, 0),
        vatPercent,
        // A variation's own down payment % wins over the package's.
        ...depositRule(
          service,
          variation,
          depositPercentFor(service.deposit_group, depositPercents),
        ),
        payInFull,
      })
    : { subtotal: 0, vat: 0, total: 0, deposit: 0 };
  const endAt = workshop
    ? workshop.endAt
    : service && startAt
      ? sessionEndAt(startAt, lengthMinutes, extraMinutes)
      : null;

  const now = TZDate.tz(BUSINESS_TZ);
  const minMonth = format(now, "yyyy-MM");
  const maxMonth = format(addDays(now, maxAdvanceDays), "yyyy-MM");
  // The picker is keyed by package + variation + time add-ons, so it never mixes slots
  // from another length.
  const loadMonth = (month: string) =>
    getMonthSlots({
      serviceId,
      month,
      addOnIds: timeAddOnIds,
      variationId: variation?.id,
    });
  const onToken = useCallback((token: string) => form.setValue("turnstileToken", token), [form]);

  // Each step forward gets its own browser-history entry, so the browser's Back
  // button (or a phone's back swipe) steps back through the wizard instead of
  // leaving the page. Moving back in the page goes through history too, keeping
  // history and step in line; popstate then shows the step.
  function goTo(to: number) {
    if (to === step) return;
    if (to < step) {
      window.history.go(to - step);
      return;
    }
    for (let s = step + 1; s <= to; s++) {
      window.history.pushState({ ...window.history.state, wizardStep: s }, "");
    }
    setDirection(1);
    setStep(to);
  }
  // After a reload the wizard restarts at step 1: make this history entry match.
  useEffect(() => {
    if (window.history.state?.wizardStep) {
      window.history.replaceState({ ...window.history.state, wizardStep: 0 }, "");
    }
  }, []);
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const to = (e.state as { wizardStep?: number } | null)?.wizardStep ?? 0;
      setDirection(to < step ? -1 : 1);
      setStep(to);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [step]);
  // Move focus to the new step's heading so screen readers announce it (not on first load).
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    heading.current?.focus();
  }, [step]);

  async function next() {
    if (!(await form.trigger(STEPS[step]!.fields))) return;
    // A package with variations is booked through one of them.
    if (stepId === "package" && service && service.variations.length > 0 && !variation) {
      form.setError("variationId", { message: "Pick one of the options." }, { shouldFocus: true });
      return;
    }
    // Say so now rather than at payment if there aren't enough seats left.
    const seatsLeft = workshop?.seatsLeft ?? null;
    if (stepId === "extras" && seatsLeft !== null && people > seatsLeft) {
      form.setError("participants", {
        message: `Only ${seatsLeft} ${seatsLeft === 1 ? "seat is" : "seats are"} left.`,
      });
      return;
    }
    if (workshop && stepId === "extras") {
      // One card per person; the first starts with the booker's name and number.
      const current = form.getValues("attendees") ?? [];
      form.setValue(
        "attendees",
        Array.from({ length: people }, (_, i) => ({
          name: i === 0 ? form.getValues("fullName").trim() : "",
          phone: i === 0 ? form.getValues("phone").trim() : "",
          address: "",
          category: startCategory,
          idPath: "",
          // Keep what was already typed (a draft from before may lack newer fields).
          ...current[i],
        })),
      );
    }
    goTo(step + 1);
  }

  /** The step that shows the first of these fields (to reveal an error). */
  function stepWith(fields: string[]) {
    const i = STEPS.findIndex((s) => s.fields.some((f) => fields.includes(f)));
    return i === -1 ? step : i;
  }

  function onSubmit() {
    if (service?.contract) {
      if (!signatureMatches(form.getValues("contractSignature"), form.getValues("fullName"))) {
        form.setError(
          "contractSignature",
          {
            message: `Type your full name exactly as on your details: ${form.getValues("fullName").trim()}.`,
          },
          { shouldFocus: true },
        );
        return;
      }
      if (!form.getValues("contractAccepted")) {
        form.setError(
          "contractAccepted",
          { message: "Please read the contract and tick to agree before booking." },
          { shouldFocus: true },
        );
        return;
      }
      form.setValue("contractHash", service.contractHash ?? "");
    } else {
      form.setValue("contractAccepted", false);
      form.setValue("contractHash", "");
    }
    if (policy) {
      if (!form.getValues("policyAccepted")) {
        form.setError(
          "policyAccepted",
          { message: "Please read the studio policy and tick to agree before booking." },
          { shouldFocus: true },
        );
        return;
      }
      form.setValue("policyHash", policy.hash);
    } else {
      form.setValue("policyAccepted", false);
      form.setValue("policyHash", "");
    }
    if (!studio) {
      for (const flag of SHOOT_FLAGS) form.setValue(flag.name, false);
    }
    startSubmit(async () => {
      // Send the raw form strings: the server re-validates with the same schema.
      const result = await submitBooking(form.getValues());
      if (result.ok) {
        clearDraft();
        // Next time, this client's own details are filled in for them.
        saveClientDetails(form.getValues());
        if (service) {
          rememberBooking({
            reference: result.data.reference,
            title: `${packageName} · ${businessName}`,
            startAt,
            endAt,
            location: (workshop ? workshop.location : location) || null,
            holdExpiresAt: result.data.holdExpiresAt,
            email: form.getValues("email"),
          });
        }
        window.location.assign(result.data.redirectUrl);
        return;
      }
      // Turnstile tokens are single-use: remount the widget so a retry gets a fresh one.
      form.setValue("turnstileToken", "");
      setTurnstileKey((k) => k + 1);
      if (result.fieldErrors?.addOnIds) router.refresh(); // fetch the add-ons still offered
      if (result.fieldErrors?.startAt) {
        // Someone else just took that time: back to the calendar with fresh slots.
        form.setValue("startAt", "");
        setReloadKey((k) => k + 1);
        if (at("when") !== -1) goTo(at("when"));
        toast.error(result.error);
        return;
      }
      if (result.fieldErrors) goTo(stepWith(Object.keys(result.fieldErrors)));
      handleResult(result, "", form);
    });
  }

  const last = step === STEPS.length - 1;
  const stepId = STEPS[step]!.id;

  return (
    <form
      onSubmit={form.handleSubmit(onSubmit, (errors) => goTo(stepWith(Object.keys(errors))))}
      noValidate
      data-booking-wizard
      className="space-y-8 sm:space-y-12"
    >
      <StepTracker steps={STEPS} step={step} onGoTo={goTo} disabled={submitting} />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-10">
        <div className="min-w-0 space-y-8">
          <div>
            <p className="text-sm font-semibold text-terracotta-ink">
              Step {step + 1} of {STEPS.length}
            </p>
            <h2 ref={heading} tabIndex={-1} className="text-3xl font-semibold outline-none">
              {STEPS[step]!.title}
            </h2>
          </div>

          {restored && step === 0 && (
            <div
              role="status"
              className="flex animate-in flex-wrap items-center justify-between gap-3 rounded-2xl border border-sage bg-secondary px-4 py-3 text-sm text-secondary-foreground duration-300 fade-in"
            >
              {restored === "client" ? (
                <span>
                  <strong>
                    Welcome back
                    {form.getValues("fullName")
                      ? `, ${form.getValues("fullName").split(" ")[0]}`
                      : ""}
                    !
                  </strong>{" "}
                  We&apos;ve filled in your details from last time.
                </span>
              ) : (
                <span>
                  <strong>Welcome back!</strong> We kept the details you entered last time.
                </span>
              )}
              <Button type="button" variant="link" className="h-auto px-0" onClick={startOver}>
                {restored === "client" ? "Not you? Clear" : "Start over"}
              </Button>
            </div>
          )}

          {/* Honeypot: hidden from people and screen readers; bots fill it in. */}
          <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label>
              Website
              <input type="text" tabIndex={-1} autoComplete="off" {...form.register("website")} />
            </label>
          </div>

          <MotionConfig reducedMotion="user">
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div
                key={step}
                custom={direction}
                variants={SLIDE}
                initial="enter"
                animate="center"
                exit="exit"
              >
                {step === 0 && (
                  <FieldGroup>
                    <TextField
                      control={form.control}
                      name="fullName"
                      label="Full name"
                      autoComplete="name"
                    />
                    <div className="grid gap-6 sm:grid-cols-2">
                      <TextField
                        control={form.control}
                        name="email"
                        label="Email"
                        type="email"
                        autoComplete="email"
                      />
                      <TextField
                        control={form.control}
                        name="phone"
                        label="Mobile number"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="0917 123 4567"
                        maxLength={32}
                      />
                    </div>
                    <SelectField
                      control={form.control}
                      name="preferredContact"
                      label="Best way to reach you"
                      options={[...CONTACT_METHODS]}
                    />
                    <TextField
                      control={form.control}
                      name="messenger"
                      label={
                        preferredContact === "messenger"
                          ? "Facebook name or Messenger link"
                          : "Facebook name or Messenger link (optional)"
                      }
                      placeholder="e.g. https://m.me/your.name"
                    />
                    <Controller
                      control={form.control}
                      name="consent"
                      render={({ field, fieldState }) => (
                        <Field data-invalid={fieldState.invalid}>
                          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border bg-card p-4">
                            <input
                              type="checkbox"
                              checked={Boolean(field.value)}
                              onChange={(e) => field.onChange(e.target.checked)}
                              onBlur={field.onBlur}
                              ref={field.ref}
                              aria-invalid={fieldState.invalid}
                              className="mt-0.5 size-5 shrink-0 accent-primary"
                            />
                            <span className="text-sm">
                              I agree to {businessName} using these details to arrange my booking
                              and contact me about it, under the Philippine Data Privacy Act of 2012
                              (see our{" "}
                              <a
                                href="/privacy"
                                target="_blank"
                                rel="noopener"
                                className="font-semibold underline underline-offset-4"
                              >
                                privacy policy
                              </a>
                              ).
                            </span>
                          </label>
                          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                        </Field>
                      )}
                    />
                  </FieldGroup>
                )}

                {stepId === "package" && workshop && service && (
                  <WorkshopPayment
                    form={form}
                    service={service}
                    people={people}
                    packageCents={attendeesCents(people_, workshop.prices)}
                    vatPercent={vatPercent}
                    depositPercent={depositPercentFor(service.deposit_group, depositPercents)}
                  />
                )}

                {stepId === "package" && !workshop && (
                  <Controller
                    control={form.control}
                    name="serviceId"
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <div
                          role="radiogroup"
                          aria-label="Packages"
                          className="grid gap-3 sm:grid-cols-2"
                        >
                          {services.map((s) => {
                            const checked = field.value === s.id;
                            return (
                              <label
                                key={s.id}
                                className={cn(
                                  "flex cursor-pointer flex-col gap-1 rounded-2xl border bg-card p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary hover:shadow-md",
                                  "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                                  checked && "border-primary bg-accent/50 ring-1 ring-primary",
                                )}
                              >
                                <input
                                  type="radio"
                                  name={field.name}
                                  value={s.id}
                                  checked={checked}
                                  onChange={() => {
                                    field.onChange(s.id);
                                    // A package with a single option has it chosen for them.
                                    form.setValue(
                                      "variationId",
                                      s.variations.length === 1 ? s.variations[0]!.id : "",
                                    );
                                    form.setValue("startAt", "");
                                    // Drop add-ons the new package doesn't offer.
                                    form.setValue(
                                      "addOnIds",
                                      addOnIds.filter((id) =>
                                        addOns.some((a) => a.id === id && addOnOffered(a, s.id)),
                                      ),
                                    );
                                  }}
                                  className="sr-only"
                                />
                                <span className="flex items-start justify-between gap-2">
                                  <span className="font-heading text-lg font-semibold">
                                    {s.name}
                                  </span>
                                  {checked && (
                                    <span className="grid size-6 shrink-0 animate-in place-items-center rounded-full bg-primary text-primary-foreground duration-300 zoom-in-50">
                                      <CheckIcon className="size-4" aria-hidden />
                                    </span>
                                  )}
                                </span>
                                <span className="text-xs font-semibold text-terracotta-ink">
                                  {categoryLabel(s.category)}
                                </span>
                                <span className="mt-1 flex items-center gap-3 text-sm text-muted-foreground">
                                  <span className="font-bold text-foreground">
                                    {s.variations.length > 0 && "from "}
                                    {formatPeso(startingPriceCents(s))}
                                  </span>
                                  {s.duration_minutes !== null && s.variations.length === 0 && (
                                    <span className="flex items-center gap-1">
                                      <ClockIcon className="size-3.5" aria-hidden />
                                      {formatDuration(s.duration_minutes)}
                                    </span>
                                  )}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                        {vatPercent > 0 && (
                          <p className="text-sm text-muted-foreground">
                            Prices are before {vatPercent}% VAT, which is added at checkout.
                          </p>
                        )}
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                )}

                {stepId === "package" && !workshop && service && service.variations.length > 0 && (
                  <VariationPicker
                    control={form.control}
                    name="variationId"
                    packageName={service.name}
                    packageMinutes={service.duration_minutes}
                    variations={service.variations}
                    // Another option can mean another length: pick the time again.
                    onPicked={(next) => {
                      const before = packageDurationMinutes(service, variation);
                      const after = packageDurationMinutes(service, next);
                      if (before !== after) form.setValue("startAt", "");
                    }}
                  />
                )}

                {stepId === "package" && offeredAddOns.length > 0 && (
                  <Controller
                    control={form.control}
                    name="addOnIds"
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid} className="mt-8">
                        <fieldset className="space-y-3">
                          <legend className="font-heading text-xl font-semibold">
                            Add-ons{" "}
                            <span className="text-base text-muted-foreground">(optional)</span>
                          </legend>
                          <p className="text-sm text-muted-foreground">
                            Extras for your shoot. They&apos;re added to your total.
                          </p>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {offeredAddOns.map((a) => {
                              const checked = field.value.includes(a.id);
                              return (
                                <label
                                  key={a.id}
                                  className={cn(
                                    "flex cursor-pointer items-start gap-3 rounded-2xl border bg-card p-4 transition-all duration-200 hover:border-primary hover:shadow-md",
                                    "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                                    checked && "border-primary bg-accent/50 ring-1 ring-primary",
                                  )}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      field.onChange(
                                        e.target.checked
                                          ? [...field.value, a.id]
                                          : field.value.filter((id) => id !== a.id),
                                      );
                                      // More (or less) time changes which start times fit.
                                      if (a.extra_minutes > 0) form.setValue("startAt", "");
                                    }}
                                    className="mt-0.5 size-5 shrink-0 accent-primary"
                                  />
                                  <span className="min-w-0">
                                    <span className="flex flex-wrap items-baseline gap-x-2">
                                      <span className="font-semibold">{a.name}</span>
                                      <span className="text-sm font-bold text-terracotta-ink">
                                        {a.price_cents > 0
                                          ? `+ ${formatPeso(a.price_cents)}`
                                          : "Free"}
                                      </span>
                                    </span>
                                    {a.description && (
                                      <span className="mt-0.5 block text-sm text-muted-foreground">
                                        {a.description}
                                      </span>
                                    )}
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </fieldset>
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                )}

                {stepId === "when" && service && (
                  <Controller
                    control={form.control}
                    name="startAt"
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <p className="text-muted-foreground">
                          {packageName}
                          {lengthMinutes !== null &&
                            ` · ${formatDuration(lengthMinutes + extraMinutes)}`}
                        </p>
                        <SlotPicker
                          key={`${service.id}:${variation?.id ?? ""}:${timeKey}`}
                          load={loadMonth}
                          minMonth={minMonth}
                          maxMonth={maxMonth}
                          value={field.value || null}
                          onChange={(iso) => field.onChange(iso ?? "")}
                          reloadKey={reloadKey}
                          skipNearlyOverMonth
                        />
                        {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
                      </Field>
                    )}
                  />
                )}

                {stepId === "extras" && (
                  <FieldGroup>
                    {/* A workshop's place is set by the studio. */}
                    {!workshop && (
                      <TextField
                        control={form.control}
                        name="location"
                        label="Location (optional)"
                        placeholder="Our studio, a venue, or an address"
                        maxLength={300}
                      />
                    )}
                    {workshop && service ? (
                      <PeoplePicker
                        form={form}
                        prices={workshop.prices}
                        seatsLeft={workshop.seatsLeft}
                      />
                    ) : (
                      <TextField
                        control={form.control}
                        name="participants"
                        label="Number of people"
                        inputMode="numeric"
                        className="max-w-40"
                      />
                    )}
                    <TextAreaField
                      control={form.control}
                      name="specialRequests"
                      label="Anything we should know? (optional)"
                      rows={4}
                      maxLength={2000}
                    />
                    {studio && <ShootFlags form={form} />}
                  </FieldGroup>
                )}

                {stepId === "attendees" && workshop && (
                  <div className="space-y-5">
                    <p className="text-muted-foreground">
                      Everyone who joins gets a certificate. Write each name exactly as it should be
                      printed, add how we can reach them, and pick their price.
                    </p>
                    {people_.map((person, i) => (
                      <AttendeeCard
                        key={i}
                        form={form}
                        index={i}
                        category={person.category}
                        prices={workshop.prices}
                        earlyBird={workshop.earlyBird}
                        // Early-bird places already picked by the others on this sign-up.
                        earlyBirdTakenHere={
                          people_.filter((p, j) => j !== i && p.category === "early_bird").length
                        }
                      />
                    ))}
                  </div>
                )}

                {last && service && startAt && (
                  <div className="space-y-6">
                    <dl className="divide-y rounded-3xl border bg-card">
                      {workshop ? (
                        <ReviewRow
                          label="Workshop"
                          value={`${service.name} · ${people} ${people === 1 ? "person" : "people"} · ${payInFull ? "paying in full" : "paying half now"}`}
                          onEdit={() => goTo(at("package"))}
                        />
                      ) : (
                        <ReviewRow
                          label="Package"
                          value={packageName}
                          onEdit={() => goTo(at("package"))}
                        />
                      )}
                      {workshop && (
                        <ReviewRow
                          label={people > 1 ? "Names for certificates" : "Name for the certificate"}
                          value={people_
                            .map((p) => `${p.name} (${categoryName(p.category)})`)
                            .join(", ")}
                          onEdit={() => goTo(at("attendees"))}
                        />
                      )}
                      {chosenAddOns.length > 0 && (
                        <ReviewRow
                          label="Add-ons"
                          value={chosenAddOns.map((a) => a.name).join(", ")}
                          onEdit={() => goTo(at("package"))}
                        />
                      )}
                      <ReviewRow
                        label="When"
                        value={formatSummaryWhen({ startAt, endAt, days: workshop?.days })}
                        onEdit={workshop ? undefined : () => goTo(at("when"))}
                      />
                      <ReviewRow
                        label="Contact"
                        value={`${form.getValues("fullName")} · ${form.getValues("email")} · ${form.getValues("phone")}`}
                        onEdit={() => goTo(0)}
                      />
                      {workshop?.location && (
                        <ReviewRow label="Location" value={workshop.location} />
                      )}
                      {!workshop && form.getValues("location") && (
                        <ReviewRow
                          label="Location"
                          value={form.getValues("location")!}
                          onEdit={() => goTo(at("extras"))}
                        />
                      )}
                    </dl>
                    <div className="rounded-3xl bg-accent p-5 text-accent-foreground">
                      {workshop ? (
                        people_.map((p, i) => (
                          <div key={i} className="mt-1 flex justify-between gap-4 first:mt-0">
                            <span>
                              {p.name || `Person ${i + 1}`} · {categoryName(p.category)}
                            </span>
                            <span className="font-bold">
                              {formatPeso(workshop.prices[p.category] ?? 0)}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div className="flex justify-between gap-4">
                          <span>Package price</span>
                          <span className="font-bold">{formatPeso(packageCents)}</span>
                        </div>
                      )}
                      {chosenAddOns.map((a) => (
                        <div key={a.id} className="mt-1 flex justify-between gap-4">
                          <span>{a.name}</span>
                          <span className="font-bold">+ {formatPeso(a.price_cents)}</span>
                        </div>
                      ))}
                      {vat > 0 && chosenAddOns.length > 0 && (
                        <div className="mt-2 flex justify-between gap-4 border-t border-accent-foreground/20 pt-2">
                          <span>Subtotal</span>
                          <span className="font-bold">{formatPeso(subtotal)}</span>
                        </div>
                      )}
                      {vat > 0 && (
                        <div className="mt-1 flex justify-between gap-4">
                          <span>VAT ({vatPercent}%)</span>
                          <span className="font-bold">+ {formatPeso(vat)}</span>
                        </div>
                      )}
                      {(vat > 0 || chosenAddOns.length > 0) && (
                        <div className="mt-2 flex justify-between gap-4 border-t border-accent-foreground/20 pt-2">
                          <span className="font-semibold">Total</span>
                          <span className="font-bold">{formatPeso(total)}</span>
                        </div>
                      )}
                      {deposit > 0 && (
                        <>
                          <div className="mt-2 flex justify-between gap-4">
                            <span>{deposit >= total ? "To pay now" : "Deposit to pay now"}</span>
                            <span className="font-heading text-2xl font-semibold">
                              {formatPeso(deposit)}
                            </span>
                          </div>
                          {total > deposit && (
                            <div className="mt-1 flex justify-between gap-4 text-sm">
                              <span>Balance, paid later</span>
                              <span>{formatPeso(total - deposit)}</span>
                            </div>
                          )}
                          {workshop && <p className="mt-3 text-sm">{WORKSHOP_REFUND_RULE}</p>}
                          {/* Said in "The short version" below when there is one. */}
                          {!service.contract &&
                            !policy &&
                            rescheduleFeeNotice(service.reschedule_fee_cents, vatPercent) && (
                              <p className="mt-3 text-sm">
                                Need to move your date later?{" "}
                                {rescheduleFeeNotice(service.reschedule_fee_cents, vatPercent)}
                              </p>
                            )}
                          <p className="mt-3 text-sm">
                            We hold{" "}
                            {workshop ? (people > 1 ? "your seats" : "your seat") : "this time"} for{" "}
                            {holdMinutes} minutes while you pay securely with PayMongo:{" "}
                            {paymentMethods}.
                          </p>
                        </>
                      )}
                    </div>
                    {(service.contract || policy) && (
                      <KeyTerms
                        depositCents={workshop ? 0 : deposit}
                        balanceCents={workshop ? 0 : total - deposit}
                        studioPolicy={Boolean(policy)}
                        rescheduleNotice={rescheduleFeeNotice(
                          service.reschedule_fee_cents,
                          vatPercent,
                        )}
                      />
                    )}
                    {service.contract && (
                      <PackageContract
                        form={form}
                        packageName={packageName}
                        contract={service.contract}
                        fullName={form.getValues("fullName")}
                      />
                    )}
                    {policy && <StudioPolicyAgreement form={form} text={policy.text} />}
                    <Turnstile key={turnstileKey} onToken={onToken} />
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </MotionConfig>
        </div>
        {/* The review step already lists everything, so phones skip the summary there. */}
        <BookingSummaryPanel
          className={cn(last && "max-lg:hidden")}
          service={service ?? null}
          variationName={variation ? variationLabel(variation) : null}
          lengthMinutes={lengthMinutes}
          addOns={chosenAddOns}
          startAt={startAt || null}
          endAt={endAt}
          days={workshop?.days}
          vat={vat}
          vatPercent={vatPercent}
          total={total}
          deposit={deposit}
          step={step}
          onGoTo={submitting ? undefined : goTo}
          packageStep={at("package")}
          whenStep={workshop ? null : at("when")}
          priceText={
            workshop
              ? `${people} ${people === 1 ? "person" : "people"} · ${formatPeso(
                  attendeesCents(people_, workshop.prices),
                )}`
              : variation
                ? formatPeso(variation.price_cents)
                : null
          }
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-6">
        {step > 0 ? (
          <Button
            type="button"
            variant="ghost"
            className="max-sm:px-2"
            onClick={() => goTo(step - 1)}
            disabled={submitting}
          >
            <ArrowLeftIcon aria-hidden />
            Back
          </Button>
        ) : (
          <span />
        )}
        {last ? (
          // Distinct keys: React must not turn the clicked "Continue" button into this
          // submit button mid-click, or the form submits and skips the Review step.
          <Button
            key="submit"
            type="submit"
            size="lg"
            className="max-sm:flex-1"
            disabled={submitting}
          >
            {submitting && <Loader2Icon className="animate-spin" aria-hidden />}
            {deposit <= 0
              ? "Request booking"
              : deposit >= total
                ? `Pay ${formatPeso(deposit)}`
                : `Pay ${formatPeso(deposit)} deposit`}
          </Button>
        ) : (
          <Button key="continue" type="button" size="lg" className="max-sm:flex-1" onClick={next}>
            Continue
            <ArrowRightIcon aria-hidden />
          </Button>
        )}
      </div>
    </form>
  );
}

const SLIDE = {
  enter: (dir: number) => ({ opacity: 0, x: dir * 32 }),
  center: { opacity: 1, x: 0, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } },
  exit: (dir: number) => ({ opacity: 0, x: dir * -32, transition: { duration: 0.15 } }),
} as const;

/** Numbered steps with a filling line; finished steps can be tapped to go back. */
function StepTracker({
  steps: STEPS,
  step,
  onGoTo,
  disabled,
}: {
  steps: Step[];
  step: number;
  onGoTo: (step: number) => void;
  disabled: boolean;
}) {
  return (
    <nav aria-label="Booking steps">
      <ol className="relative flex justify-between">
        <span aria-hidden className="absolute inset-x-5 top-5 h-0.5 rounded-full bg-muted" />
        <span
          aria-hidden
          className="absolute top-5 left-5 h-0.5 rounded-full bg-primary transition-[width] duration-500 ease-out"
          style={{ width: `calc((100% - 2.5rem) * ${step / (STEPS.length - 1)})` }}
        />
        {STEPS.map((s, i) => {
          const done = i < step;
          const current = i === step;
          return (
            <li key={s.title} className="relative flex w-10 flex-col items-center">
              <button
                type="button"
                onClick={() => onGoTo(i)}
                disabled={!done || disabled}
                aria-current={current ? "step" : undefined}
                aria-label={`${s.title}${done ? " (done, go back)" : current ? " (current step)" : ""}`}
                className={cn(
                  "grid size-10 place-items-center rounded-full border-2 bg-background font-heading text-sm font-semibold transition-all duration-300 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-default",
                  done && "border-primary bg-primary text-primary-foreground hover:scale-110",
                  current &&
                    "scale-110 border-primary text-primary shadow-[0_0_0_6px] shadow-primary/15",
                  !done && !current && "border-muted text-muted-foreground",
                )}
              >
                {done ? <CheckIcon className="size-4" aria-hidden /> : i + 1}
              </button>
              <span
                className={cn(
                  "absolute top-12 hidden w-28 text-center text-xs font-semibold sm:block",
                  // Edge labels hug the card's sides instead of hanging past them.
                  i === 0 && "left-0 text-left",
                  i === STEPS.length - 1 && "right-0 text-right",
                  current ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {s.title}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function ReviewRow({
  label,
  value,
  onEdit,
}: {
  label: string;
  value: string;
  /** Omitted for details the client can't change (a workshop's time). */
  onEdit?: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 p-4">
      <div className="min-w-0">
        <dt className="text-sm text-muted-foreground">{label}</dt>
        <dd className="font-semibold break-words">{value}</dd>
      </div>
      {onEdit && (
        <Button type="button" variant="link" className="shrink-0 px-0" onClick={onEdit}>
          Edit<span className="sr-only"> {label.toLowerCase()}</span>
        </Button>
      )}
    </div>
  );
}

/** Workshop step 2: the fixed price, pay half or in full, and the refund rule to accept. */
function WorkshopPayment({
  form,
  service,
  people,
  packageCents,
  vatPercent,
  depositPercent,
}: {
  form: UseFormReturn<Values, unknown, Output>;
  service: WizardService;
  people: number;
  /** The workshop price for everyone on this sign-up (by category), before VAT. */
  packageCents: number;
  vatPercent: number;
  depositPercent: number;
}) {
  const totals = (payInFull: boolean) =>
    bookingTotals({
      packageCents,
      addOnsCents: 0,
      vatPercent,
      fixedDepositCents: null,
      depositPercent,
      payInFull,
    });
  const options = [
    { value: false, label: "Pay half now", cents: totals(false).deposit },
    { value: true, label: "Pay in full", cents: totals(true).deposit },
  ];
  return (
    <FieldGroup>
      <div className="rounded-2xl border bg-card p-4">
        <p className="font-heading text-lg font-semibold">{service.name}</p>
        {service.summary && <p className="text-sm text-muted-foreground">{service.summary}</p>}
        <p className="mt-1 text-sm text-muted-foreground">
          {people} {people === 1 ? "person" : "people"} · {formatPeso(packageCents)} before VAT
        </p>
        <p className="font-bold">
          {formatPeso(totals(true).total)}
          {vatPercent > 0 && (
            <span className="font-normal text-muted-foreground"> incl. {vatPercent}% VAT</span>
          )}
        </p>
      </div>
      <Controller
        control={form.control}
        name="payInFull"
        render={({ field }) => (
          <div
            role="radiogroup"
            aria-label="How much to pay now"
            className="grid gap-3 sm:grid-cols-2"
          >
            {options.map((o) => {
              const checked = field.value === o.value;
              return (
                <label
                  key={o.label}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-3 rounded-2xl border bg-card p-4 transition-all duration-200 hover:border-primary",
                    "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                    checked && "border-primary bg-accent/50 ring-1 ring-primary",
                  )}
                >
                  <input
                    type="radio"
                    name={field.name}
                    checked={checked}
                    onChange={() => field.onChange(o.value)}
                    className="sr-only"
                  />
                  <span className="font-semibold">{o.label}</span>
                  <span className="font-heading text-lg font-semibold">{formatPeso(o.cents)}</span>
                </label>
              );
            })}
          </div>
        )}
      />
      <Controller
        control={form.control}
        name="refundRuleAccepted"
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border bg-card p-4">
              <input
                type="checkbox"
                checked={Boolean(field.value)}
                onChange={(e) => field.onChange(e.target.checked)}
                onBlur={field.onBlur}
                ref={field.ref}
                aria-invalid={fieldState.invalid}
                className="mt-0.5 size-5 shrink-0 accent-primary"
              />
              <span className="text-sm">
                <strong className="block">Refund rule</strong>
                {WORKSHOP_REFUND_RULE} I understand and agree.
              </span>
            </label>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />
    </FieldGroup>
  );
}

/** Workshop "Who's coming": 1 to 3 people; more than the seats left is disabled. */
function PeoplePicker({
  form,
  prices,
  seatsLeft,
}: {
  form: UseFormReturn<Values, unknown, Output>;
  prices: WorkshopPrices;
  seatsLeft: number | null;
}) {
  const priceLine = ATTENDEE_CATEGORIES.filter((c) => prices[c.value] !== null)
    .map((c) => `${c.label} ${formatPeso(prices[c.value]!)}`)
    .join(" · ");
  return (
    <Controller
      control={form.control}
      name="participants"
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <p className="font-semibold">How many people are joining?</p>
          <p className="text-sm text-muted-foreground">
            Per person: {priceLine} · up to {WORKSHOP_MAX_PEOPLE} per sign-up
            {seatsLeft !== null && ` · ${seatsLeft} ${seatsLeft === 1 ? "seat" : "seats"} left`}
          </p>
          <div
            role="radiogroup"
            aria-label="How many people are joining"
            className="grid gap-3 sm:grid-cols-3"
          >
            {Array.from({ length: WORKSHOP_MAX_PEOPLE }, (_, i) => i + 1).map((n) => {
              const checked = field.value === String(n);
              const full = seatsLeft !== null && n > seatsLeft;
              return (
                <label
                  key={n}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-3 rounded-2xl border bg-card p-4 transition-all duration-200 hover:border-primary",
                    "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                    checked && "border-primary bg-accent/50 ring-1 ring-primary",
                    full && "cursor-not-allowed opacity-50 hover:border-border",
                  )}
                >
                  <input
                    type="radio"
                    name={field.name}
                    value={n}
                    checked={checked}
                    disabled={full}
                    onChange={() => field.onChange(String(n))}
                    className="sr-only"
                  />
                  <span className="font-semibold">{n === 1 ? "Just me" : `${n} people`}</span>
                </label>
              );
            })}
          </div>
          {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
        </Field>
      )}
    />
  );
}

const categoryName = (category: AttendeeCategory) =>
  ATTENDEE_CATEGORIES.find((c) => c.value === category)!.label;

/**
 * One person on a workshop sign-up: their name for the certificate and their
 * price category. Early bird can run out (date or places); a student uploads
 * an ID that the studio checks.
 */
function AttendeeCard({
  form,
  index,
  category,
  prices,
  earlyBird,
  earlyBirdTakenHere,
}: {
  form: UseFormReturn<Values, unknown, Output>;
  index: number;
  category: AttendeeCategory;
  prices: WorkshopPrices;
  earlyBird: { open: boolean; left: number | null; until: string | null };
  earlyBirdTakenHere: number;
}) {
  const earlyBirdLeft = earlyBird.left === null ? null : earlyBird.left - earlyBirdTakenHere;
  const options = ATTENDEE_CATEGORIES.filter((c) => prices[c.value] !== null).map((c) => {
    if (c.value === "early_bird") {
      const open = earlyBird.open && (earlyBirdLeft === null || earlyBirdLeft > 0);
      const note = !open
        ? "No longer available"
        : [
            earlyBird.until && `Until ${formatEarlyBirdUntil(earlyBird.until)}`,
            earlyBirdLeft !== null && `${earlyBirdLeft} left`,
          ]
            .filter(Boolean)
            .join(" · ");
      return { ...c, disabled: !open, note };
    }
    if (c.value === "student") return { ...c, disabled: false, note: "Needs a valid student ID" };
    return { ...c, disabled: false, note: "" };
  });

  return (
    <fieldset className="space-y-4 rounded-3xl border bg-card p-4 sm:p-5">
      <legend className="px-1 font-heading text-lg font-semibold">Person {index + 1}</legend>
      <TextField
        control={form.control}
        name={`attendees.${index}.name`}
        label="Full name (for the certificate)"
        description={index === 0 ? "That's you, unless you're signing up someone else." : undefined}
        autoComplete={index === 0 ? "name" : "off"}
        maxLength={120}
      />
      {/* Their own contact details, so the studio can reach each person. */}
      <div className="grid gap-4 sm:grid-cols-[minmax(0,14rem)_1fr]">
        <TextField
          control={form.control}
          name={`attendees.${index}.phone`}
          label="Mobile number"
          type="tel"
          inputMode="tel"
          autoComplete={index === 0 ? "tel" : "off"}
          placeholder="0917 123 4567"
          maxLength={32}
        />
        <TextField
          control={form.control}
          name={`attendees.${index}.address`}
          label="Address"
          placeholder="Street, barangay, city"
          autoComplete={index === 0 ? "street-address" : "off"}
          maxLength={300}
        />
      </div>
      <Controller
        control={form.control}
        name={`attendees.${index}.category`}
        render={({ field }) => (
          <div
            role="radiogroup"
            aria-label={`Person ${index + 1}: price category`}
            className="grid gap-3 sm:grid-cols-3"
          >
            {options.map((o) => {
              const checked = field.value === o.value;
              return (
                <label
                  key={o.value}
                  className={cn(
                    "flex cursor-pointer flex-col gap-0.5 rounded-2xl border bg-background p-3 transition-all duration-200 hover:border-primary",
                    "has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                    checked && "border-primary bg-accent/50 ring-1 ring-primary",
                    o.disabled && "cursor-not-allowed opacity-50 hover:border-border",
                  )}
                >
                  <input
                    type="radio"
                    name={field.name}
                    value={o.value}
                    checked={checked}
                    disabled={o.disabled}
                    onChange={() => field.onChange(o.value)}
                    className="sr-only"
                  />
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold">{o.label}</span>
                    <span className="font-heading font-semibold">
                      {formatPeso(prices[o.value]!)}
                    </span>
                  </span>
                  {o.note && <span className="text-xs text-muted-foreground">{o.note}</span>}
                </label>
              );
            })}
          </div>
        )}
      />
      {category === "student" && (
        <Controller
          control={form.control}
          name={`attendees.${index}.idPath`}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <StudentIdUpload
                value={field.value ?? ""}
                onChange={(path) => {
                  field.onChange(path);
                  void form.trigger(`attendees.${index}.idPath`);
                }}
                invalid={fieldState.invalid}
                label={`Person ${index + 1}: student ID photo`}
              />
              {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
      )}
    </fieldset>
  );
}

/**
 * "The short version" above the contract and studio policy on Review & pay: only
 * rules the system itself applies (deposit, balance, moving the date, and for
 * studio packages the policy's refund rules 1.4 and 1.6 to 1.8), so it never
 * says more than the full text, which stays what the client agrees to.
 */
function KeyTerms({
  depositCents,
  balanceCents,
  studioPolicy,
  rescheduleNotice,
}: {
  depositCents: number;
  balanceCents: number;
  studioPolicy: boolean;
  rescheduleNotice: string | null;
}) {
  const points = [
    depositCents > 0 &&
      (balanceCents > 0
        ? `${formatPeso(depositCents)} now holds your date. The other ${formatPeso(balanceCents)} is paid later.`
        : `${formatPeso(depositCents)} now pays for your booking in full.`),
    studioPolicy
      ? `You can move your date once, up to ${RESCHEDULE_CUTOFF_HOURS} hours before it starts.${rescheduleNotice ? ` ${rescheduleNotice}` : ""}`
      : rescheduleNotice && `Need to move your date? ${rescheduleNotice}`,
    studioPolicy &&
      "Cancellations and no-shows aren't refunded. If something out of anyone's control stops the shoot (force majeure), you get back everything you paid.",
  ].filter((p): p is string => Boolean(p));
  if (points.length === 0) return null;
  return (
    <section
      aria-labelledby="key-terms-title"
      className="rounded-2xl border border-terracotta/30 bg-blush/40 p-4 sm:p-5"
    >
      <h3 id="key-terms-title" className="flex items-center gap-2 text-lg font-semibold">
        <Sparkle className="size-4 text-terracotta" />
        The short version
      </h3>
      <ul className="mt-3 space-y-2 text-sm">
        {points.map((p) => (
          <li key={p} className="flex gap-2.5">
            <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
            <span>{p}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        This is a summary. The full wording below is what you agree to.
      </p>
    </section>
  );
}

/**
 * The full wording of a contract or the studio policy, folded away until the
 * client opens it (the summary above covers the main points). Opening it shows
 * the text in a scrollable box.
 */
function FullText({
  id,
  title,
  kind,
  text,
}: {
  id: string;
  title: string;
  kind: "contract" | "policy";
  text: string;
}) {
  const minutes = Math.max(1, Math.round(text.split(/\s+/).length / 200));
  return (
    <details className="group rounded-2xl border bg-card">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-semibold focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        <span>
          Read the full {kind}
          <span className="ml-1.5 font-normal text-muted-foreground">(about {minutes} min)</span>
        </span>
        <ChevronDownIcon
          className="size-4 shrink-0 transition-transform group-open:rotate-180"
          aria-hidden
        />
      </summary>
      <div
        id={id}
        tabIndex={0}
        role="document"
        aria-label={title}
        className="max-h-80 overflow-y-auto border-t p-4 text-sm leading-relaxed whitespace-pre-line focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:p-5"
      >
        {text}
      </div>
    </details>
  );
}

/**
 * The package's contract on the Review & pay step: the full wording (folded,
 * see FullText) and a required "I agree" tick (checked again on the server).
 */
function PackageContract({
  form,
  packageName,
  contract,
  fullName,
}: {
  form: UseFormReturn<Values, unknown, Output>;
  packageName: string;
  contract: string;
  /** Their name from the Details step: the signature must match it. */
  fullName: string;
}) {
  const id = "package-contract";
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={`${id}-title`} className="text-lg font-semibold">
          {packageName} contract
        </h3>
      </div>
      <FullText id={id} title={`${packageName} contract`} kind="contract" text={contract} />
      <Controller
        control={form.control}
        name="contractSignature"
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <FieldLabel htmlFor="contract-signature">Sign by typing your full name</FieldLabel>
            <Input
              {...field}
              value={field.value ?? ""}
              id="contract-signature"
              autoComplete="name"
              maxLength={120}
              placeholder={fullName.trim() || "Your full name"}
              aria-invalid={fieldState.invalid}
              aria-describedby="contract-signature-hint"
              onChange={(e) => {
                field.onChange(e.target.value);
                if (fieldState.invalid) form.clearErrors("contractSignature");
              }}
              className="h-12 font-script text-2xl"
            />
            <p id="contract-signature-hint" className="text-xs text-muted-foreground">
              Your typed name is your signature on this contract. It must match the name on your
              details{fullName.trim() ? ` (${fullName.trim()})` : ""}.
            </p>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />
      <Controller
        control={form.control}
        name="contractAccepted"
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border bg-card p-4 has-[:checked]:border-primary has-[:checked]:bg-accent/50">
              <input
                type="checkbox"
                checked={Boolean(field.value)}
                onChange={(e) => {
                  field.onChange(e.target.checked);
                  if (e.target.checked) form.clearErrors("contractAccepted");
                }}
                onBlur={field.onBlur}
                ref={field.ref}
                aria-invalid={fieldState.invalid}
                aria-describedby={id}
                className="mt-0.5 size-5 shrink-0 accent-primary"
              />
              <span className="text-sm">
                I have read and agree to the <strong>{packageName}</strong> contract above.
              </span>
            </label>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />
    </section>
  );
}

/** Studio packages: what the studio must know ahead (policy 3.8, 3.9, 7.4). */
function ShootFlags({ form }: { form: UseFormReturn<Values, unknown, Output> }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-semibold">Let us know ahead (optional)</legend>
      {SHOOT_FLAGS.map((flag) => (
        <Controller
          key={flag.name}
          control={form.control}
          name={flag.name}
          render={({ field }) => (
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border bg-card p-4 has-[:checked]:border-primary has-[:checked]:bg-accent/50">
              <input
                type="checkbox"
                checked={Boolean(field.value)}
                onChange={(e) => field.onChange(e.target.checked)}
                onBlur={field.onBlur}
                ref={field.ref}
                aria-describedby={`${flag.name}-hint`}
                className="mt-0.5 size-5 shrink-0 accent-primary"
              />
              <span className="text-sm">
                <span className="block font-medium">{flag.label}</span>
                <span id={`${flag.name}-hint`} className="block text-muted-foreground">
                  {flag.hint}
                </span>
              </span>
            </label>
          )}
        />
      ))}
    </fieldset>
  );
}

/**
 * The Studio Policy Manual on Review & pay (studio packages): the full wording in
 * a scrollable box and a required "I agree" tick (checked again on the server).
 */
function StudioPolicyAgreement({
  form,
  text,
}: {
  form: UseFormReturn<Values, unknown, Output>;
  text: string;
}) {
  const id = "studio-policy";
  return (
    <section aria-labelledby={`${id}-title`} className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={`${id}-title`} className="text-lg font-semibold">
          {STUDIO_POLICY_TITLE}
        </h3>
      </div>
      <FullText id={id} title={STUDIO_POLICY_TITLE} kind="policy" text={text} />
      <Controller
        control={form.control}
        name="policyAccepted"
        render={({ field, fieldState }) => (
          <Field data-invalid={fieldState.invalid}>
            <label className="flex cursor-pointer items-start gap-3 rounded-2xl border bg-card p-4 has-[:checked]:border-primary has-[:checked]:bg-accent/50">
              <input
                type="checkbox"
                checked={Boolean(field.value)}
                onChange={(e) => {
                  field.onChange(e.target.checked);
                  if (e.target.checked) form.clearErrors("policyAccepted");
                }}
                onBlur={field.onBlur}
                ref={field.ref}
                aria-invalid={fieldState.invalid}
                aria-describedby={id}
                className="mt-0.5 size-5 shrink-0 accent-primary"
              />
              <span className="text-sm">
                I have read, understood and agree to the <strong>{STUDIO_POLICY_TITLE}</strong>{" "}
                above.
              </span>
            </label>
            {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
          </Field>
        )}
      />
    </section>
  );
}
