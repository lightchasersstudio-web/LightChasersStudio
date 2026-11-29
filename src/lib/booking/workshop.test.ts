import { describe, expect, it } from "vitest";

import {
  attendeesCents,
  bannerPrice,
  defaultCategory,
  earlyBirdOpening,
  formatEarlyBirdUntil,
  formatWorkshopWhen,
  workshopOpening,
  workshopPrices,
  workshopRefundCents,
  workshopDays,
} from "./workshop";

describe("workshopRefundCents", () => {
  it("refunds half the price when paid in full (or more)", () => {
    expect(workshopRefundCents(100_000, 100_000)).toBe(50_000);
    expect(workshopRefundCents(100_000, 120_000)).toBe(50_000);
  });

  it("refunds nothing when only half (or less) was paid", () => {
    expect(workshopRefundCents(100_000, 50_000)).toBe(0);
    expect(workshopRefundCents(100_000, 0)).toBe(0);
  });

  it("refunds nothing on a free workshop", () => {
    expect(workshopRefundCents(0, 0)).toBe(0);
  });
});

/** A workshop with every price category on. */
const ON = {
  price_cents: 500_000,
  workshop_regular_enabled: true,
  workshop_early_bird_enabled: true,
  workshop_early_bird_price_cents: 400_000,
  workshop_student_enabled: true,
  workshop_student_price_cents: 400_000,
};

describe("workshop category switches", () => {
  it("offers only the categories that are on (and priced)", () => {
    expect(workshopPrices({ ...ON, workshop_regular_enabled: false })).toEqual({
      regular: null,
      early_bird: 400_000,
      student: 400_000,
    });
    expect(workshopPrices({ ...ON, workshop_student_price_cents: null }).student).toBeNull();
    expect(defaultCategory(workshopPrices({ ...ON, workshop_regular_enabled: false }))).toBe(
      "early_bird",
    );
    // A closed early bird isn't the starting category.
    expect(defaultCategory(workshopPrices({ ...ON, workshop_regular_enabled: false }), false)).toBe(
      "student",
    );
    expect(
      defaultCategory(
        workshopPrices({ ...ON, workshop_regular_enabled: false, workshop_student_enabled: false }),
        false,
      ),
    ).toBeNull();
  });

  it("pauses sign-up when every category is off", () => {
    const off = {
      ...ON,
      workshop_regular_enabled: false,
      workshop_early_bird_enabled: false,
      workshop_student_enabled: false,
      workshop_starts_at: "2026-11-14T05:00:00Z",
      workshop_seats: null,
    };
    expect(workshopOpening(off, 0, new Date("2026-11-01T00:00:00Z"))).toEqual({
      open: false,
      reason: "paused",
    });
  });
});

describe("workshopOpening", () => {
  const now = new Date("2026-11-01T00:00:00Z");
  const at = "2026-11-14T05:00:00Z";

  it("is closed with no date, or once it has started", () => {
    expect(
      workshopOpening({ ...ON, workshop_starts_at: null, workshop_seats: null }, 0, now),
    ).toEqual({
      open: false,
      reason: "no_date",
    });
    expect(
      workshopOpening(
        { ...ON, workshop_starts_at: "2026-10-31T00:00:00Z", workshop_seats: null },
        0,
        now,
      ),
    ).toEqual({ open: false, reason: "started" });
  });

  it("counts the seats left, if there's a limit", () => {
    expect(
      workshopOpening({ ...ON, workshop_starts_at: at, workshop_seats: null }, 40, now),
    ).toEqual({
      open: true,
      seatsLeft: null,
    });
    expect(workshopOpening({ ...ON, workshop_starts_at: at, workshop_seats: 15 }, 12, now)).toEqual(
      {
        open: true,
        seatsLeft: 3,
      },
    );
    expect(workshopOpening({ ...ON, workshop_starts_at: at, workshop_seats: 15 }, 15, now)).toEqual(
      {
        open: false,
        reason: "full",
      },
    );
  });
});

describe("formatWorkshopWhen", () => {
  it("shows the Manila date and times", () => {
    expect(formatWorkshopWhen("2026-10-29T00:00:00Z", "2026-10-29T04:00:00Z")).toEqual({
      date: "Thursday, 29 October 2026",
      time: "8:00 AM – 12:00 PM",
    });
    expect(formatWorkshopWhen("2026-11-14T05:00:00Z", "2026-11-14T09:30:00Z").time).toBe(
      "1:00 PM – 5:30 PM",
    );
  });
});

describe("workshop categories", () => {
  const prices = { regular: 500_000, early_bird: 400_000, student: 400_000 };

  it("adds up each person's category price", () => {
    expect(
      attendeesCents(
        [{ category: "regular" }, { category: "student" }, { category: "early_bird" }],
        prices,
      ),
    ).toBe(1_300_000);
  });

  it("opens early bird until its last day (Manila) and while places are left", () => {
    const w = {
      workshop_early_bird_enabled: true,
      workshop_early_bird_price_cents: 400_000,
      workshop_early_bird_until: "2027-01-31",
      workshop_early_bird_seats: 25,
    };
    // 31 Jan 2027, 11 PM in Manila: still open.
    expect(earlyBirdOpening(w, 24, new Date("2027-01-31T15:00:00Z"))).toEqual({
      open: true,
      left: 1,
    });
    // 1 Feb in Manila (still 31 Jan in UTC): closed.
    expect(earlyBirdOpening(w, 0, new Date("2027-01-31T17:00:00Z")).open).toBe(false);
    expect(earlyBirdOpening(w, 25, new Date("2026-11-01T00:00:00Z"))).toEqual({
      open: false,
      left: 0,
    });
    expect(earlyBirdOpening({ ...w, workshop_early_bird_price_cents: null }, 0).open).toBe(false);
    expect(earlyBirdOpening({ ...w, workshop_early_bird_enabled: false }, 0).open).toBe(false);
  });

  it("formats the last day", () => {
    expect(formatEarlyBirdUntil("2027-01-31")).toBe("31 January 2027");
  });
});

describe("workshopDays", () => {
  it("reads the stored days in order, or falls back to the single start and end", () => {
    expect(
      workshopDays({
        workshop_days: [
          { starts_at: "2026-11-15T01:00:00.000Z", ends_at: "2026-11-15T04:00:00.000Z" },
          { starts_at: "2026-11-14T05:00:00.000Z", ends_at: "2026-11-14T09:30:00.000Z" },
        ],
        workshop_starts_at: "2026-11-14T05:00:00.000Z",
        workshop_ends_at: "2026-11-15T04:00:00.000Z",
      }).map((d) => d.startsAt),
    ).toEqual(["2026-11-14T05:00:00.000Z", "2026-11-15T01:00:00.000Z"]);
    expect(
      workshopDays({
        workshop_days: [],
        workshop_starts_at: "2026-11-14T05:00:00.000Z",
        workshop_ends_at: "2026-11-14T09:30:00.000Z",
      }),
    ).toEqual([{ startsAt: "2026-11-14T05:00:00.000Z", endsAt: "2026-11-14T09:30:00.000Z" }]);
    expect(workshopDays({ workshop_starts_at: null, workshop_ends_at: null })).toEqual([]);
  });
});

describe("bannerPrice", () => {
  const w = {
    price_cents: 500_000,
    workshop_regular_enabled: true,
    workshop_early_bird_enabled: true,
    workshop_early_bird_price_cents: 400_000,
    workshop_early_bird_until: "2026-12-31",
    workshop_early_bird_seats: null,
    workshop_student_enabled: true,
    workshop_student_price_cents: 400_000,
  };
  const dec = new Date("2026-12-01T04:00:00Z");
  const feb = new Date("2027-02-01T04:00:00Z");

  it("leads with the cheapest price on offer today, naming who gets it", () => {
    expect(bannerPrice(w, dec)).toEqual({
      regular: 500_000,
      from: 400_000,
      labels: ["early bird", "student"],
    });
  });

  it("drops early bird after its last day", () => {
    expect(bannerPrice({ ...w, workshop_student_enabled: false }, feb)).toEqual({
      regular: 500_000,
      from: null,
      labels: [],
    });
    expect(bannerPrice(w, feb)?.labels).toEqual(["student"]);
  });

  it("keeps the Regular price as the reference even while Regular is off", () => {
    expect(bannerPrice({ ...w, workshop_regular_enabled: false }, dec)?.regular).toBe(500_000);
  });

  it("is null while sign-up is paused (every category off)", () => {
    expect(
      bannerPrice(
        {
          ...w,
          workshop_regular_enabled: false,
          workshop_early_bird_enabled: false,
          workshop_student_enabled: false,
        },
        dec,
      ),
    ).toBeNull();
  });
});
