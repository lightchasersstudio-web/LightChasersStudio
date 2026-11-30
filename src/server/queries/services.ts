import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { Tables } from "@/types/database.types";

export type AdminVariation = Tables<"service_variations">;
/** A package with every variation (on and off), in the admin's order. */
export type Service = Tables<"services"> & { variations: AdminVariation[] };

const SELECT = "*, variations:service_variations(*)";

function sortVariations<T extends { variations: AdminVariation[] }>(service: T): T {
  return {
    ...service,
    variations: [...service.variations].sort(
      (a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at),
    ),
  };
}

/** Admin list: every service (RLS lets admins see inactive ones too). */
export async function listServicesForAdmin(): Promise<Service[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("services")
    .select(SELECT)
    .order("sort_order")
    .order("created_at");
  if (error) throw error;
  return data.map(sortVariations);
}

export async function getServiceForAdmin(id: string): Promise<Service | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("services").select(SELECT).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? sortVariations(data) : null;
}
