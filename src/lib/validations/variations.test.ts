import { describe, expect, it } from "vitest";

import { variationSchema } from "./variations";

const id = "11111111-1111-4111-8111-111111111111";

const input = {
  serviceId: id,
  name: "  Basic ",
  description: "",
  price: "30,000",
  regularPrice: "",
  lengthHours: "",
  depositPercent: "",
  groupName: "",
  inclusions: " 1 photographer \n\n 200+ edited photos ",
  isActive: true,
};

describe("variationSchema", () => {
  it("turns the form into a row: centavos, one inclusion per line, empty = package's", () => {
    expect(variationSchema.parse(input)).toEqual({
      service_id: id,
      name: "Basic",
      description: null,
      price_cents: 3_000_000,
      regular_price_cents: null,
      duration_minutes: null,
      deposit_percent: null,
      group_name: null,
      inclusions: ["1 photographer", "200+ edited photos"],
      is_active: true,
    });
  });

  it("reads its own length, deposit %, sale price and group", () => {
    expect(
      variationSchema.parse({
        ...input,
        regularPrice: "35000",
        lengthHours: "1.5",
        depositPercent: "20%",
        groupName: " Photo only ",
      }),
    ).toMatchObject({
      regular_price_cents: 3_500_000,
      duration_minutes: 90,
      deposit_percent: 20,
      group_name: "Photo only",
    });
  });

  it("refuses a missing name, a bad price, odd hours and a % over 100", () => {
    const result = variationSchema.safeParse({
      ...input,
      name: " ",
      price: "abc",
      lengthHours: "0.1",
      depositPercent: "150",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0]).sort()).toEqual([
      "depositPercent",
      "lengthHours",
      "name",
      "price",
    ]);
  });
});
