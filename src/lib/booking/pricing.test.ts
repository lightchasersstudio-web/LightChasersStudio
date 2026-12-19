import { describe, expect, it } from "vitest";

import { bookingTotals, depositPercentFor, depositPercents } from "./pricing";

describe("bookingTotals", () => {
  it("adds 12% VAT on package + add-ons and takes the deposit from the total", () => {
    expect(
      bookingTotals({
        packageCents: 1_200_000,
        addOnsCents: 250_000,
        vatPercent: 12,
        fixedDepositCents: null,
        depositPercent: 30,
      }),
    ).toEqual({ subtotal: 1_450_000, vat: 174_000, total: 1_624_000, deposit: 487_200 });
  });

  it("keeps a package's fixed deposit and skips VAT at 0%", () => {
    expect(
      bookingTotals({
        packageCents: 350_000,
        addOnsCents: 0,
        vatPercent: 0,
        fixedDepositCents: 100_000,
        depositPercent: 30,
      }),
    ).toEqual({ subtotal: 350_000, vat: 0, total: 350_000, deposit: 100_000 });
  });

  it("never asks a fixed deposit above a cheaper variation's total", () => {
    expect(
      bookingTotals({
        packageCents: 50_000,
        addOnsCents: 0,
        vatPercent: 0,
        fixedDepositCents: 100_000,
        depositPercent: 30,
      }).deposit,
    ).toBe(50_000);
  });

  it("rounds VAT to the nearest centavo like Postgres round()", () => {
    // 12% of ₱333.33 = ₱39.9996 → ₱40.00
    expect(
      bookingTotals({
        packageCents: 33_333,
        addOnsCents: 0,
        vatPercent: 12,
        fixedDepositCents: null,
        depositPercent: 0,
      }).vat,
    ).toBe(4_000);
  });

  it("workshops pay half or the full total, ignoring the deposit rules", () => {
    const base = {
      packageCents: 100_001,
      addOnsCents: 0,
      vatPercent: 0,
      fixedDepositCents: 50,
      depositPercent: 30,
    };
    expect(bookingTotals({ ...base, payInFull: false }).deposit).toBe(50_001);
    expect(bookingTotals({ ...base, payInFull: true }).deposit).toBe(100_001);
  });
});

describe("depositPercentFor", () => {
  const percents = depositPercents({ default_deposit_percent: 30, events_deposit_percent: 50 });

  it("uses the events % for event packages and the studio % for the rest", () => {
    expect(depositPercentFor("events", percents)).toBe(50);
    expect(depositPercentFor("studio", percents)).toBe(30);
    expect(depositPercentFor(null, percents)).toBe(30);
  });
});
