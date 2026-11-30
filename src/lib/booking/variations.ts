// Package variations (owner request 2026-11-30): smaller/cheaper versions of a
// package, each with its own name, price, description and "what's included",
// and optionally its own length, down payment %, regular (crossed-out) price
// and group (e.g. Sports: Photo / Video / Photo & Video). Mirrors create_booking,
// which stays the final word on price, length and deposit.

export type Variation = {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  inclusions: string[];
  /** Own length in minutes; null = the package's. */
  duration_minutes: number | null;
  /** Own down payment %; null = the package's. */
  deposit_percent: number | null;
  /** Price before a sale, shown crossed out when higher than the price. */
  regular_price_cents: number | null;
  /** Clients pick a group (e.g. "Photo only") before the tier; null = no group. */
  group_name: string | null;
};

type RawVariation = Omit<Variation, "inclusions"> & {
  inclusions: unknown;
  is_active?: boolean;
  sort_order: number;
};

/** Live variations in the admin's order, with `inclusions` as a string list. */
export function liveVariations(rows: readonly RawVariation[] | null | undefined): Variation[] {
  return [...(rows ?? [])]
    .filter((v) => v.is_active !== false)
    .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
    .map((v) => ({
      id: v.id,
      name: v.name,
      description: v.description,
      price_cents: v.price_cents,
      inclusions: Array.isArray(v.inclusions)
        ? v.inclusions.filter((i): i is string => typeof i === "string")
        : [],
      duration_minutes: v.duration_minutes,
      deposit_percent: v.deposit_percent,
      regular_price_cents: v.regular_price_cents,
      group_name: v.group_name?.trim() || null,
    }));
}

/** "Starts at" price: the cheapest variation, or the package's own price when it has none. */
export function startingPriceCents(service: {
  price_cents: number;
  variations: readonly Pick<Variation, "price_cents">[];
}): number {
  return service.variations.length > 0
    ? Math.min(...service.variations.map((v) => v.price_cents))
    : service.price_cents;
}

/** The cheapest variation (first on a tie), or null without any. */
export function cheapestVariation<V extends Pick<Variation, "price_cents">>(
  variations: readonly V[],
): V | null {
  return variations.reduce<V | null>(
    (best, v) => (best === null || v.price_cents < best.price_cents ? v : best),
    null,
  );
}

/**
 * The price a booking pays for its package: the chosen variation's, or the package's own
 * when it has no variations. null = a variation is needed but missing or not this package's.
 */
export function packagePriceCents(
  service: { price_cents: number; variations: readonly Pick<Variation, "id" | "price_cents">[] },
  variationId: string | null | undefined,
): number | null {
  if (service.variations.length === 0) return variationId ? null : service.price_cents;
  return service.variations.find((v) => v.id === variationId)?.price_cents ?? null;
}

/** The booking's length before add-ons: the variation's own, else the package's (null = none). */
export function packageDurationMinutes(
  service: { duration_minutes: number | null },
  variation: Pick<Variation, "duration_minutes"> | null | undefined,
): number | null {
  return variation?.duration_minutes ?? service.duration_minutes;
}

/**
 * Deposit inputs for bookingTotals(): a variation's own % wins over the package's
 * fixed deposit and its group %.
 */
export function depositRule(
  service: { deposit_cents: number | null },
  variation: Pick<Variation, "deposit_percent"> | null | undefined,
  packagePercent: number,
): { fixedDepositCents: number | null; depositPercent: number } {
  return variation?.deposit_percent != null
    ? { fixedDepositCents: null, depositPercent: variation.deposit_percent }
    : { fixedDepositCents: service.deposit_cents, depositPercent: packagePercent };
}

/** Variation groups in the admin's order (empty when none has a group). */
export function variationGroups(variations: readonly Pick<Variation, "group_name">[]): string[] {
  const groups: string[] = [];
  for (const v of variations) {
    if (v.group_name && !groups.includes(v.group_name)) groups.push(v.group_name);
  }
  return groups;
}

/** True when the crossed-out regular price should show (it's higher than the price). */
export function onSale(v: Pick<Variation, "price_cents" | "regular_price_cents">): boolean {
  return v.regular_price_cents != null && v.regular_price_cents > v.price_cents;
}

/** "Wedding Day Coverage · Basic", or just the package name. */
export function packageLabel(serviceName: string, variationName: string | null | undefined) {
  return variationName ? `${serviceName} · ${variationName}` : serviceName;
}

/**
 * The one length every way of booking the package shares (its variations' own
 * or the package's), or null when they differ or there's none.
 */
export function sharedDurationMinutes(service: {
  duration_minutes: number | null;
  variations: readonly Pick<Variation, "duration_minutes">[];
}): number | null {
  if (service.variations.length === 0) return service.duration_minutes;
  const lengths = new Set(
    service.variations.map((v) => v.duration_minutes ?? service.duration_minutes),
  );
  return lengths.size === 1 ? ([...lengths][0] ?? null) : null;
}

/** An option's name as saved on bookings: "Video only · On-the-day Edit" (mirrors the DB trigger). */
export function variationLabel(v: Pick<Variation, "name" | "group_name">): string {
  return v.group_name ? `${v.group_name} · ${v.name}` : v.name;
}
