// Package variations (owner request 2026-11-30): smaller/cheaper versions of a
// package, each with its own name, price, description and "what's included".
// Mirrors create_booking, which stays the final word on price.

export type Variation = {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  inclusions: string[];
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

/** "Wedding Day Coverage · Basic", or just the package name. */
export function packageLabel(serviceName: string, variationName: string | null | undefined) {
  return variationName ? `${serviceName} · ${variationName}` : serviceName;
}
