import { describe, expect, it } from "vitest";

import { variationSchema } from "./variations";

const id = "11111111-1111-4111-8111-111111111111";

describe("variationSchema", () => {
  it("turns the form into a row: centavos and one inclusion per line", () => {
    expect(
      variationSchema.parse({
        serviceId: id,
        name: "  Basic ",
        description: "",
        price: "30,000",
        inclusions: " 1 photographer \n\n 200+ edited photos ",
        isActive: true,
      }),
    ).toEqual({
      service_id: id,
      name: "Basic",
      description: null,
      price_cents: 3_000_000,
      inclusions: ["1 photographer", "200+ edited photos"],
      is_active: true,
    });
  });

  it("needs a name and a valid price", () => {
    const result = variationSchema.safeParse({
      serviceId: id,
      name: " ",
      description: "",
      price: "abc",
      inclusions: "",
      isActive: true,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((i) => i.path[0]).sort()).toEqual(["name", "price"]);
  });
});
