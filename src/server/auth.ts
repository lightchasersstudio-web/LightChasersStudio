import "server-only";

import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { createClient } from "@/lib/supabase/server";
import { ADMIN_MFA_PATH } from "@/lib/utils/safe-redirect";

export type AdminRole = "owner" | "admin";

export type CurrentAdmin = {
  userId: string;
  email: string | null;
  role: AdminRole;
  fullName: string | null;
};

type AdminLookup =
  | { status: "signed-out" }
  | { status: "forbidden" }
  /** An admin signed in with only a password: still needs the authenticator code. */
  | { status: "needs-code" }
  | { status: "admin"; admin: CurrentAdmin };

/**
 * Verifies the session JWT (getClaims) and looks up the admin_profiles row.
 * Admins must have passed two-step sign-in (`aal2`: password + authenticator
 * code); is_admin() in the database requires the same, so a password alone
 * reaches no admin data even through the API.
 * Memoised per render pass; server actions call it fresh each time.
 */
const lookupAdmin = cache(async (): Promise<AdminLookup> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (error || !userId) return { status: "signed-out" };

  const { data: profile } = await supabase
    .from("admin_profiles")
    .select("role, full_name")
    .eq("user_id", userId)
    .maybeSingle();
  if (!profile) return { status: "forbidden" };
  if (data.claims.aal !== "aal2") return { status: "needs-code" };

  return {
    status: "admin",
    admin: {
      userId,
      email: typeof data.claims.email === "string" ? data.claims.email : null,
      role: profile.role as AdminRole,
      fullName: profile.full_name as string | null,
    },
  };
});

/** For admin pages/layouts: returns the admin or redirects. Call inside <Suspense>. */
export async function requireAdmin(): Promise<CurrentAdmin> {
  // Admin pages are per-request: stop runtime prefetch/prerender here, before the
  // Supabase client reads the clock (Next flags Date.now() during prerender).
  await connection();
  const result = await lookupAdmin();
  if (result.status === "signed-out") redirect("/admin/login");
  if (result.status === "forbidden") redirect("/admin/login?error=forbidden");
  if (result.status === "needs-code") redirect(ADMIN_MFA_PATH);
  return result.admin;
}

/** For the two-step sign-in page: how far this visitor has got. */
export async function adminSignInStage(): Promise<AdminLookup["status"]> {
  await connection();
  return (await lookupAdmin()).status;
}

/** For server actions / route handlers: returns the admin or null (never redirects). */
export async function assertAdmin(): Promise<CurrentAdmin | null> {
  const result = await lookupAdmin();
  return result.status === "admin" ? result.admin : null;
}
