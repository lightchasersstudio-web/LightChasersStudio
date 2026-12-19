import { z } from "zod";

import { pesosToCents } from "@/lib/utils/money";
import { optionalText, pesoString } from "@/lib/validations/shared";

/** "" → null, else whole hours or quarters (0.25 to 24) → minutes. */
const optionalHours = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const hours = Number(v);
    if (!/^\d+(\.\d+)?$/.test(v) || hours < 0.25 || hours > 24 || !Number.isInteger(hours * 4)) {
      ctx.addIssue({ code: "custom", message: "Enter hours like 1, 2 or 1.5 (up to 24)." });
      return z.NEVER;
    }
    return Math.round(hours * 60);
  });

/** "" → null, else a whole % from 0 to 100. */
const optionalPercent = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const n = Number(v.replace(/%$/, ""));
    if (!Number.isInteger(n) || n < 0 || n > 100) {
      ctx.addIssue({ code: "custom", message: "Enter a whole % from 0 to 100." });
      return z.NEVER;
    }
    return n;
  });

/** "" → null, else pesos → centavos. */
const optionalPeso = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const cents = pesosToCents(v);
    if (cents === null) {
      ctx.addIssue({ code: "custom", message: "Enter an amount like 2500, or leave it empty." });
      return z.NEVER;
    }
    return cents;
  });

/** One package variation, as edited in Admin → Services (inputs stay strings). */
export const variationSchema = z
  .object({
    serviceId: z.uuid(),
    name: z.string().trim().min(1, "Give the variation a name.").max(80),
    description: optionalText(300),
    price: pesoString,
    // Shown crossed out when higher than the price (a sale).
    regularPrice: optionalPeso,
    // Its own length (hours) and down payment %; empty = the package's.
    lengthHours: optionalHours,
    depositPercent: optionalPercent,
    // Clients choose a group (e.g. "Photo only") before the tier; empty = none.
    groupName: optionalText(60),
    inclusions: z
      .string()
      .max(4000)
      .transform((v) =>
        v
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      )
      .pipe(
        z
          .array(z.string().max(200, "Keep each line under 200 characters."))
          .max(30, "Up to 30 lines."),
      ),
    isActive: z.boolean(),
  })
  .transform((v) => ({
    service_id: v.serviceId,
    name: v.name,
    description: v.description,
    price_cents: v.price,
    regular_price_cents: v.regularPrice,
    duration_minutes: v.lengthHours,
    deposit_percent: v.depositPercent,
    group_name: v.groupName,
    inclusions: v.inclusions,
    is_active: v.isActive,
  }));

export type VariationFormInput = z.input<typeof variationSchema>;

export const variationIdSchema = z.object({ id: z.uuid() });
export const setVariationActiveSchema = z.object({ id: z.uuid(), isActive: z.boolean() });
export const reorderVariationsSchema = z.object({
  serviceId: z.uuid(),
  ids: z.array(z.uuid()).min(1).max(100),
});
