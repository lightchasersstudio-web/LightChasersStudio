import { describe, expect, it } from "vitest";

import {
  cheapestVariation,
  depositRule,
  liveVariations,
  onSale,
  packageDurationMinutes,
  packageLabel,
  packagePriceCents,
  sharedDurationMinutes,
  startingPriceCents,
  variationGroups,
  variationLabel,
} from "./variations";

const EXTRAS = {
  duration_minutes: null,
  deposit_percent: null,
  regular_price_cents: null,
  group_name: null,
};

const raw = (id: string, price: number, sort: number, extra: object = {}) => ({
  id,
  name: id,
  description: null,
  price_cents: price,
  inclusions: ["1 photographer"] as unknown,
  sort_order: sort,
  ...EXTRAS,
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
        ...EXTRAS,
      },
      {
        id: "full",
        name: "full",
        description: null,
        price_cents: 6_000_000,
        inclusions: ["1 photographer"],
        ...EXTRAS,
      },
    ]);
  });

  it("treats a blank group as none", () => {
    expect(liveVariations([raw("a", 1, 0, { group_name: "  " })])[0]!.group_name).toBeNull();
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

describe("length, deposit, groups and sales", () => {
  it("uses the variation's own length, else the package's", () => {
    expect(packageDurationMinutes({ duration_minutes: 120 }, { duration_minutes: 180 })).toBe(180);
    expect(packageDurationMinutes({ duration_minutes: 120 }, { duration_minutes: null })).toBe(120);
    expect(packageDurationMinutes({ duration_minutes: null }, null)).toBeNull();
  });

  it("lets a variation's own % win over the package's fixed deposit", () => {
    expect(depositRule({ deposit_cents: 200_000 }, { deposit_percent: 20 }, 50)).toEqual({
      fixedDepositCents: null,
      depositPercent: 20,
    });
    expect(depositRule({ deposit_cents: 200_000 }, { deposit_percent: null }, 50)).toEqual({
      fixedDepositCents: 200_000,
      depositPercent: 50,
    });
  });

  it("lists groups once, in order, ignoring ungrouped ones", () => {
    expect(
      variationGroups([
        { group_name: "Photo only" },
        { group_name: null },
        { group_name: "Video only" },
        { group_name: "Photo only" },
      ]),
    ).toEqual(["Photo only", "Video only"]);
  });

  it("shows a sale only when the regular price is higher", () => {
    expect(onSale({ price_cents: 200_000, regular_price_cents: 250_000 })).toBe(true);
    expect(onSale({ price_cents: 200_000, regular_price_cents: 200_000 })).toBe(false);
    expect(onSale({ price_cents: 200_000, regular_price_cents: null })).toBe(false);
  });

  it("finds the cheapest variation", () => {
    expect(cheapestVariation([{ price_cents: 5 }, { price_cents: 2 }])).toEqual({
      price_cents: 2,
    });
    expect(cheapestVariation([])).toBeNull();
  });
});

describe("packageLabel", () => {
  it("adds the variation after the package", () => {
    expect(packageLabel("Wedding Day Coverage", "Basic")).toBe("Wedding Day Coverage · Basic");
    expect(packageLabel("Photobooth", null)).toBe("Photobooth");
  });
});

describe("sharedDurationMinutes", () => {
  it("is the length all options share, else null", () => {
    expect(sharedDurationMinutes({ duration_minutes: 240, variations: [] })).toBe(240);
    expect(
      sharedDurationMinutes({
        duration_minutes: 240,
        variations: [{ duration_minutes: null }, { duration_minutes: 240 }],
      }),
    ).toBe(240);
    expect(
      sharedDurationMinutes({
        duration_minutes: null,
        variations: [{ duration_minutes: 60 }, { duration_minutes: 120 }],
      }),
    ).toBeNull();
  });
});

describe("variationLabel", () => {
  it("puts the group before the option's name", () => {
    expect(variationLabel({ name: "On-the-day Edit", group_name: "Video only" })).toBe(
      "Video only · On-the-day Edit",
    );
    expect(variationLabel({ name: "Deluxe", group_name: null })).toBe("Deluxe");
  });
});
