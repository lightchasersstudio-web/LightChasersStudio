import { BUSINESS_TZ } from "@/lib/utils/business-date";

/** Owner's refund rule for workshops (2026-10-27); refunds are sent by hand. */
export const WORKSHOP_REFUND_RULE =
  "Paid half: no refund if you can't attend. Paid in full: half of the price is refunded if you can't attend.";

/** What to send back to a workshop client who can't attend: half the total if they paid it all, else nothing. */
export function workshopRefundCents(totalCents: number, paidCents: number): number {
  return paidCents >= totalCents && totalCents > 0 ? Math.round(totalCents / 2) : 0;
}

/** Whether people can sign up now: the admin has set a date, it hasn't started, and seats are left. */
export type WorkshopOpening =
  | { open: true; seatsLeft: number | null }
  | { open: false; reason: "no_date" | "started" | "full" | "paused" };

export function workshopOpening(
  workshop: { workshop_starts_at: string | null; workshop_seats: number | null } & PriceFields,
  seatsTaken: number,
  now: Date = new Date(),
): WorkshopOpening {
  if (!workshop.workshop_starts_at) return { open: false, reason: "no_date" };
  // Every price category switched off: sign-up is paused.
  if (Object.values(workshopPrices(workshop)).every((c) => c === null)) {
    return { open: false, reason: "paused" };
  }
  if (Date.parse(workshop.workshop_starts_at) <= now.getTime()) {
    return { open: false, reason: "started" };
  }
  if (workshop.workshop_seats === null) return { open: true, seatsLeft: null };
  const seatsLeft = Math.max(workshop.workshop_seats - seatsTaken, 0);
  return seatsLeft > 0 ? { open: true, seatsLeft } : { open: false, reason: "full" };
}

/**
 * "Saturday, 14 November 2026" and "1:00 PM – 5:30 PM", in Manila time. Uses
 * Intl rather than TZDate, which reads the clock and so can't run while the
 * home page is prerendered.
 */
export function formatWorkshopWhen(startsAt: string, endsAt: string) {
  const part = (iso: string, options: Intl.DateTimeFormatOptions) =>
    Object.fromEntries(
      new Intl.DateTimeFormat("en-US", { timeZone: BUSINESS_TZ, ...options })
        .formatToParts(new Date(iso))
        .map((p) => [p.type, p.value]),
    );
  const d = part(startsAt, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const time = (iso: string) => {
    const t = part(iso, { hour: "numeric", minute: "2-digit", hour12: true });
    return `${t.hour}:${t.minute} ${t.dayPeriod}`;
  };
  return {
    date: `${d.weekday}, ${d.day} ${d.month} ${d.year}`,
    time: `${time(startsAt)} – ${time(endsAt)}`,
  };
}

/**
 * Per-person prices by category; null = not offered (switched off, or no price
 * set). Mirrors create_booking.
 */
export type WorkshopPrices = {
  regular: number | null;
  early_bird: number | null;
  student: number | null;
};

type PriceFields = {
  price_cents: number;
  workshop_regular_enabled: boolean;
  workshop_early_bird_enabled: boolean;
  workshop_early_bird_price_cents: number | null;
  workshop_student_enabled: boolean;
  workshop_student_price_cents: number | null;
};

export function workshopPrices(workshop: PriceFields): WorkshopPrices {
  return {
    regular: workshop.workshop_regular_enabled ? workshop.price_cents : null,
    early_bird: workshop.workshop_early_bird_enabled
      ? workshop.workshop_early_bird_price_cents
      : null,
    student: workshop.workshop_student_enabled ? workshop.workshop_student_price_cents : null,
  };
}

/**
 * The first category on offer, for a new attendee card (null when none are).
 * Early bird is skipped once it has closed (see earlyBirdOpening).
 */
export function defaultCategory(
  prices: WorkshopPrices,
  earlyBirdOpen = true,
): keyof WorkshopPrices | null {
  return (
    (["regular", "early_bird", "student"] as const).find(
      (c) => prices[c] !== null && (c !== "early_bird" || earlyBirdOpen),
    ) ?? null
  );
}

/** The workshop price (before VAT) for these people. */
export function attendeesCents(
  attendees: { category: keyof WorkshopPrices }[],
  prices: WorkshopPrices,
): number {
  return attendees.reduce((sum, a) => sum + (prices[a.category] ?? 0), 0);
}

/**
 * Whether Early bird can still be picked: it has a price, today (Manila) is on
 * or before the last day, and early-bird places are left. `left` is null when
 * there's no cap.
 */
export function earlyBirdOpening(
  workshop: {
    workshop_early_bird_enabled: boolean;
    workshop_early_bird_price_cents: number | null;
    workshop_early_bird_until: string | null;
    workshop_early_bird_seats: number | null;
  },
  taken: number,
  now: Date = new Date(),
): { open: boolean; left: number | null } {
  const left =
    workshop.workshop_early_bird_seats === null
      ? null
      : Math.max(workshop.workshop_early_bird_seats - taken, 0);
  // "YYYY-MM-DD" in Manila, comparable with the stored date.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: BUSINESS_TZ }).format(now);
  const open =
    workshop.workshop_early_bird_enabled &&
    workshop.workshop_early_bird_price_cents !== null &&
    (workshop.workshop_early_bird_until === null || today <= workshop.workshop_early_bird_until) &&
    (left === null || left > 0);
  return { open, left };
}

/**
 * The price line on the home-page workshop banner. `regular` is the workshop's
 * main price, shown even while Regular is switched off (owner's choice
 * 2026-10-30). `from` is the cheapest price someone can pick today when it's
 * lower (early bird while open, student), with the names of those categories,
 * so the banner says "From ₱4,000 (early bird)" instead of a price nobody pays.
 * Early-bird places left aren't known here (the banner is cached), only the
 * date. Null when every category is off (sign-up paused).
 */
export function bannerPrice(
  workshop: PriceFields & {
    workshop_early_bird_until: string | null;
    workshop_early_bird_seats: number | null;
  },
  now: Date = new Date(),
): { regular: number; from: number | null; labels: string[] } | null {
  const prices = workshopPrices(workshop);
  if (Object.values(prices).every((c) => c === null)) return null;
  const regular = workshop.price_cents;
  const options: { label: string; cents: number }[] = [];
  if (prices.early_bird !== null && earlyBirdOpening(workshop, 0, now).open) {
    options.push({ label: "early bird", cents: prices.early_bird });
  }
  if (prices.student !== null) options.push({ label: "student", cents: prices.student });
  const cheaper = options.filter((o) => o.cents < regular);
  if (cheaper.length === 0) return { regular, from: null, labels: [] };
  const from = Math.min(...cheaper.map((o) => o.cents));
  return { regular, from, labels: cheaper.filter((o) => o.cents === from).map((o) => o.label) };
}

/** "31 January 2027" for an early-bird last day ("2027-01-31"). */
export function formatEarlyBirdUntil(date: string): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const month = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
  return `${d} ${month} ${y}`;
}

/** Most days a workshop can run on (owner decision 2026-11-05). */
export const WORKSHOP_MAX_DAYS = 3;

export type WorkshopDay = { startsAt: string; endsAt: string };

/**
 * services.workshop_days → the workshop's days in order. Falls back to the one
 * day from workshop_starts_at/ends_at (older rows), or [] when not scheduled.
 */
export function workshopDays(workshop: {
  workshop_days?: unknown;
  workshop_starts_at: string | null;
  workshop_ends_at: string | null;
}): WorkshopDay[] {
  const raw = Array.isArray(workshop.workshop_days) ? workshop.workshop_days : [];
  const days = raw
    .map((d) => d as { starts_at?: unknown; ends_at?: unknown })
    .filter((d) => typeof d.starts_at === "string" && typeof d.ends_at === "string")
    .map((d) => ({ startsAt: d.starts_at as string, endsAt: d.ends_at as string }))
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
    .slice(0, WORKSHOP_MAX_DAYS);
  if (days.length > 0) return days;
  return workshop.workshop_starts_at && workshop.workshop_ends_at
    ? [{ startsAt: workshop.workshop_starts_at, endsAt: workshop.workshop_ends_at }]
    : [];
}

/** Each day as "Saturday, 14 November 2026" + "1:00 PM – 5:30 PM" (Manila time). */
export const formatWorkshopDays = (days: WorkshopDay[]) =>
  days.map((d) => formatWorkshopWhen(d.startsAt, d.endsAt));
