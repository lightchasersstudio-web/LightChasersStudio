import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { liveVariations, type Variation } from "@/lib/booking/variations";
import { TAGS } from "@/lib/cache-tags";
import { createPublicClient } from "@/lib/supabase/public";
import type { Tables } from "@/types/database.types";

// Public catalogue reads. Cached and tagged; admin actions expire the tags via
// updateTag(), so edits show up on the next request. cacheLife("days") is only
// a safety net in case an invalidation is ever missed.

/** A package with its live variations (empty = booked at its own price). */
export type PublicService = Tables<"services"> & { variations: Variation[] };

// RLS shows anon only live variations of live packages.
const SERVICE_SELECT =
  "*, variations:service_variations(id, name, description, price_cents, inclusions, is_active, sort_order, duration_minutes, deposit_percent, regular_price_cents, group_name)";

function withVariations<T extends { variations: Parameters<typeof liveVariations>[0] }>(
  row: T,
): Omit<T, "variations"> & { variations: Variation[] } {
  return { ...row, variations: liveVariations(row.variations) };
}
/** A portfolio photo, with the package it shows when linked (null if unlinked or hidden). */
export type PublicPhoto = Tables<"portfolio_images"> & {
  service:
    | (Pick<Tables<"services">, "slug" | "name"> & {
        /** Ids of its live variations, so "Book this package" can open them first. */
        variations: { id: string }[];
      })
    | null;
};
export type PublicSettings = Pick<
  Tables<"business_settings">,
  | "business_name"
  | "tagline"
  | "about"
  | "logo_path"
  | "email"
  | "phone"
  | "address"
  | "city"
  | "maps_url"
  | "facebook_url"
  | "instagram_url"
  | "tiktok_url"
  | "default_deposit_percent"
  | "events_deposit_percent"
  | "vat_percent"
  | "hold_minutes"
  | "max_advance_days"
  | "personal_data_days"
>;

export async function getPublicSettings(): Promise<PublicSettings> {
  "use cache";
  cacheTag(TAGS.settings);
  cacheLife("days");
  const { data, error } = await createPublicClient()
    .from("business_settings")
    .select(
      "business_name, tagline, about, logo_path, email, phone, address, city, maps_url, facebook_url, instagram_url, tiktok_url, default_deposit_percent, events_deposit_percent, vat_percent, hold_minutes, max_advance_days, personal_data_days",
    )
    .single();
  if (error) throw error;
  return data;
}

/** The Studio Policy Manual wording (Admin → Settings), or "" when none is set. */
export async function getStudioPolicy(): Promise<string> {
  "use cache";
  cacheTag(TAGS.settings);
  cacheLife("days");
  const { data, error } = await createPublicClient()
    .from("business_settings")
    .select("studio_policy")
    .single();
  if (error) throw error;
  return data.studio_policy;
}

/** Active packages. The workshop is booked from its own button, so it's left out here. */
export async function listActiveServices(): Promise<PublicService[]> {
  "use cache";
  cacheTag(TAGS.services);
  cacheLife("days");
  const { data, error } = await createPublicClient()
    .from("services")
    .select(SERVICE_SELECT)
    .eq("is_active", true)
    .neq("category", "workshop")
    .order("sort_order")
    .order("created_at");
  if (error) throw error;
  return data.map(withVariations);
}

export async function getActiveServiceBySlug(slug: string): Promise<PublicService | null> {
  "use cache";
  cacheTag(TAGS.services);
  cacheLife("days");
  const { data, error } = await createPublicClient()
    .from("services")
    .select(SERVICE_SELECT)
    .eq("slug", slug)
    .eq("is_active", true)
    .neq("category", "workshop")
    .maybeSingle();
  if (error) throw error;
  return data ? withVariations(data) : null;
}

/** The workshop clients can book from the floating button (first active one), or null. */
export async function getActiveWorkshop(): Promise<PublicService | null> {
  "use cache";
  cacheTag(TAGS.services);
  cacheLife("days");
  const { data, error } = await createPublicClient()
    .from("services")
    .select(SERVICE_SELECT)
    .eq("is_active", true)
    .eq("category", "workshop")
    .order("sort_order")
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? withVariations(data) : null;
}

/** People signed up (or holding a seat while paying) for a workshop. Not cached: it changes with every sign-up. */
export async function getWorkshopSeatsTaken(serviceId: string): Promise<number> {
  const { data, error } = await createPublicClient().rpc("workshop_seats_taken", {
    p_service_id: serviceId,
  });
  if (error) throw error;
  return data;
}

/** Early-bird places taken on a workshop. Not cached, like the seats. */
export async function getWorkshopEarlyBirdsTaken(serviceId: string): Promise<number> {
  const { data, error } = await createPublicClient().rpc("workshop_early_birds_taken", {
    p_service_id: serviceId,
  });
  if (error) throw error;
  return data;
}

export async function listPortfolio(): Promise<PublicPhoto[]> {
  "use cache";
  cacheTag(TAGS.portfolio);
  cacheLife("days");
  const { data, error } = await createPublicClient()
    .from("portfolio_images")
    // RLS only exposes active services to anon, so a hidden package joins as null.
    .select("*, service:services(slug, name, variations:service_variations(id))")
    .order("sort_order")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export async function listFeaturedPhotos(limit: number): Promise<PublicPhoto[]> {
  "use cache";
  cacheTag(TAGS.portfolio);
  cacheLife("days");
  const { data, error } = await createPublicClient()
    .from("portfolio_images")
    // RLS only exposes active services to anon, so a hidden package joins as null.
    .select("*, service:services(slug, name, variations:service_variations(id))")
    .eq("is_featured", true)
    .order("sort_order")
    .limit(limit);
  if (error) throw error;
  return data;
}

/**
 * Highlights for a package page: photos linked to the package first (Admin →
 * Portfolio → "Book this package"), then others of the same kind, up to `limit`.
 */
export async function listPackagePhotos(
  service: Pick<PublicService, "id" | "category">,
  limit = 6,
): Promise<PublicPhoto[]> {
  "use cache";
  cacheTag(TAGS.portfolio);
  cacheLife("days");
  const { data, error } = await createPublicClient()
    .from("portfolio_images")
    // RLS only exposes active services to anon, so a hidden package joins as null.
    .select("*, service:services(slug, name, variations:service_variations(id))")
    .or(`service_id.eq.${service.id},category.eq.${service.category}`)
    .order("sort_order")
    .order("created_at", { ascending: false })
    .limit(48);
  if (error) throw error;
  const linked = data.filter((p) => p.service_id === service.id);
  const sameKind = data.filter((p) => p.service_id !== service.id);
  return [...linked, ...sameKind].slice(0, limit);
}

export type PublicReview = Pick<
  Tables<"reviews">,
  "id" | "name" | "category" | "shoot" | "quote" | "rating"
>;

/** Published client reviews, in the order the admin set. */
export async function listPublishedReviews(): Promise<PublicReview[]> {
  "use cache";
  cacheTag(TAGS.reviews);
  cacheLife("days");
  const { data, error } = await createPublicClient()
    .from("reviews")
    .select("id, name, category, shoot, quote, rating")
    .eq("is_published", true)
    .order("sort_order")
    .order("created_at");
  if (error) throw error;
  return data;
}

export type PublicFaq = Pick<
  Tables<"faqs">,
  "id" | "topic" | "question" | "answer" | "link_href" | "link_label" | "sort_order"
>;

/** Published questions for /faq, in the admin's order (Admin → FAQ). */
export async function listPublishedFaqs(): Promise<PublicFaq[]> {
  "use cache";
  cacheTag(TAGS.faq);
  cacheLife("days");
  const { data, error } = await createPublicClient()
    .from("faqs")
    .select("id, topic, question, answer, link_href, link_label, sort_order")
    .eq("is_published", true)
    .order("sort_order")
    .order("created_at");
  if (error) throw error;
  return data;
}

export type PublicAddOn = Pick<
  Tables<"add_ons">,
  "id" | "name" | "description" | "price_cents" | "extra_minutes" | "service_ids"
>;

/** Extras clients can add when booking, in the order the admin set (each lists its packages). */
export async function listActiveAddOns(): Promise<PublicAddOn[]> {
  "use cache";
  cacheTag(TAGS.addOns);
  cacheLife("days");
  const { data, error } = await createPublicClient()
    .from("add_ons")
    .select("id, name, description, price_cents, extra_minutes, service_ids")
    .eq("is_active", true)
    .order("sort_order")
    .order("created_at");
  if (error) throw error;
  return data;
}

export type OpeningHours = { day: number; windows: { start: string; end: string }[] }[];

export async function getOpeningHours(): Promise<OpeningHours> {
  "use cache";
  cacheTag(TAGS.availability);
  cacheLife("days");
  const { data, error } = await createPublicClient()
    .from("availability_rules")
    .select("day_of_week, start_time, end_time")
    .order("day_of_week")
    .order("start_time");
  if (error) throw error;
  return [1, 2, 3, 4, 5, 6, 0].map((day) => ({
    day,
    windows: data
      .filter((r) => r.day_of_week === day)
      .map((r) => ({ start: r.start_time.slice(0, 5), end: r.end_time.slice(0, 5) })),
  }));
}

/** For the footer's © line; cached so pages stay prerenderable. */
export async function currentYear(): Promise<number> {
  "use cache";
  cacheLife("days");
  return new Date().getFullYear();
}
