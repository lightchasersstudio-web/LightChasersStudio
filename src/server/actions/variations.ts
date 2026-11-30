"use server";

import { fail, ok, type ActionResult } from "@/lib/utils/action-result";
import {
  reorderVariationsSchema,
  setVariationActiveSchema,
  variationIdSchema,
  variationSchema,
} from "@/lib/validations/variations";
import { adminAction, audit, revalidate, TAGS } from "@/server/admin-action";

// Package variations (Admin → Services → a package). Public pages read them with
// the package, so every change expires TAGS.services.

export async function createVariation(input: unknown): Promise<ActionResult<{ id: string }>> {
  return adminAction(variationSchema, input, async (row, ctx) => {
    // New variations go to the end of the package's list.
    const { data: last } = await ctx.supabase
      .from("service_variations")
      .select("sort_order")
      .eq("service_id", row.service_id)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data, error } = await ctx.supabase
      .from("service_variations")
      .insert({ ...row, sort_order: (last?.sort_order ?? -1) + 1 })
      .select("id")
      .single();
    if (error) throw error;

    await audit(ctx, "variation.create", "service", row.service_id, {
      variation: data.id,
      name: row.name,
      price: row.price_cents,
    });
    revalidate(TAGS.services, TAGS.portfolio); // portfolio photos link to variations
    return ok({ id: data.id });
  });
}

export async function updateVariation(id: string, input: unknown): Promise<ActionResult> {
  return adminAction(variationSchema, input, async (row, ctx) => {
    if (!variationIdSchema.safeParse({ id }).success) return fail("Variation not found.");
    // The package never changes: a variation belongs to the package it was made in.
    const { service_id: serviceId, ...changes } = row;
    const { data, error } = await ctx.supabase
      .from("service_variations")
      .update(changes)
      .eq("id", id)
      .eq("service_id", serviceId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return fail("Variation not found.");

    await audit(ctx, "variation.update", "service", serviceId, {
      variation: id,
      name: row.name,
      price: row.price_cents,
    });
    revalidate(TAGS.services, TAGS.portfolio); // portfolio photos link to variations
    return ok(undefined);
  });
}

export async function setVariationActive(input: unknown): Promise<ActionResult> {
  return adminAction(setVariationActiveSchema, input, async ({ id, isActive }, ctx) => {
    const { data, error } = await ctx.supabase
      .from("service_variations")
      .update({ is_active: isActive })
      .eq("id", id)
      .select("service_id, name")
      .maybeSingle();
    if (error) throw error;
    if (!data) return fail("Variation not found.");
    await audit(
      ctx,
      isActive ? "variation.activate" : "variation.deactivate",
      "service",
      data.service_id,
      { variation: id, name: data.name },
    );
    revalidate(TAGS.services, TAGS.portfolio); // portfolio photos link to variations
    return ok(undefined);
  });
}

/** Past bookings keep their own copy of the variation's name and price. */
export async function deleteVariation(input: unknown): Promise<ActionResult> {
  return adminAction(variationIdSchema, input, async ({ id }, ctx) => {
    const { data, error } = await ctx.supabase
      .from("service_variations")
      .delete()
      .eq("id", id)
      .select("service_id, name")
      .maybeSingle();
    if (error) throw error;
    if (!data) return fail("Variation not found.");

    await audit(ctx, "variation.delete", "service", data.service_id, {
      variation: id,
      name: data.name,
    });
    revalidate(TAGS.services, TAGS.portfolio); // portfolio photos link to variations
    return ok(undefined);
  });
}

export async function reorderVariations(input: unknown): Promise<ActionResult> {
  return adminAction(reorderVariationsSchema, input, async ({ serviceId, ids }, ctx) => {
    const results = await Promise.all(
      ids.map((id, index) =>
        ctx.supabase
          .from("service_variations")
          .update({ sort_order: index })
          .eq("id", id)
          .eq("service_id", serviceId),
      ),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) throw failed.error;
    revalidate(TAGS.services, TAGS.portfolio); // portfolio photos link to variations
    return ok(undefined);
  });
}
