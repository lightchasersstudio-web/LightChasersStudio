import { describe, expect, it } from "vitest";

import { liveVariations, packageLabel, packagePriceCents, startingPriceCents } from "./variations";

const raw = (id: string, price: number, sort: number, extra: object = {}) => ({
  id,
  name: id,
  description: null,
  price_cents: price,
  inclusions: ["1 photographer"],
  sort_order: sort,
  ...extra,
});

describe("liveVariations", () => {
  it("drops hidden ones, keeps the admin's order and cleans the included list", () => {
    expect(
      liveVariations([
        raw("full", 6_000_000, 2),
        raw("basic", 3_000_000, 0, { inclusions: ["Online gallery", 7, null] }),
        raw("old", 1_000_000, 1, { is_active: false }),
      ]),
    ).toEqual([
      {
        id: "basic",
        name: "basic",
        description: null,
        price_cents: 3_000_000,
        inclusions: ["Online gallery"],
      },
      {
        id: "full",
        name: "full",
        description: null,
        price_cents: 6_000_000,
        inclusions: ["1 photographer"],
      },
    ]);
  });

  it("handles a package without any", () => {
    expect(liveVariations(null)).toEqual([]);
  });
});

describe("startingPriceCents", () => {
  it("is the cheapest variation, whatever the order", () => {
    expect(
      startingPriceCents({
        price_cents: 6_000_000,
        variations: [{ price_cents: 4_500_000 }, { price_cents: 3_000_000 }],
      }),
    ).toBe(3_000_000);
  });

  it("is the package's own price without variations", () => {
    expect(startingPriceCents({ price_cents: 1_200_000, variations: [] })).toBe(1_200_000);
  });
});

describe("packagePriceCents", () => {
  const service = {
    price_cents: 6_000_000,
    variations: [
      { id: "a", price_cents: 3_000_000 },
      { id: "b", price_cents: 4_500_000 },
    ],
  };

  it("uses the chosen variation's price", () => {
    expect(packagePriceCents(service, "b")).toBe(4_500_000);
  });

  it("needs a variation of this package when it has any", () => {
    expect(packagePriceCents(service, null)).toBeNull();
    expect(packagePriceCents(service, "other")).toBeNull();
  });

  it("uses the package price without variations, and refuses a stray one", () => {
    expect(packagePriceCents({ price_cents: 900_000, variations: [] }, null)).toBe(900_000);
    expect(packagePriceCents({ price_cents: 900_000, variations: [] }, "a")).toBeNull();
  });
});

describe("packageLabel", () => {
  it("adds the variation after the package", () => {
    expect(packageLabel("Wedding Day Coverage", "Basic")).toBe("Wedding Day Coverage · Basic");
    expect(packageLabel("Photobooth", null)).toBe("Photobooth");
  });
});
