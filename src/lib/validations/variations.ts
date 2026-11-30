import { z } from "zod";

import { optionalText, pesoString } from "@/lib/validations/shared";

/** One package variation, as edited in Admin → Services (inputs stay strings). */
export const variationSchema = z
  .object({
    serviceId: z.uuid(),
    name: z.string().trim().min(1, "Give the variation a name.").max(80),
    description: optionalText(300),
    price: pesoString,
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
