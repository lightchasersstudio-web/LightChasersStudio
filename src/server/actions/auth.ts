"use server";

import { redirect } from "next/navigation";
import { z } from "zod";

import { createClient } from "@/lib/supabase/server";
import { ok } from "@/lib/utils/action-result";
import { adminAction, audit } from "@/server/admin-action";

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}

/**
 * Notes in the activity log that this admin set up two-step sign-in (the
 * authenticator itself is enrolled in the browser, straight with Supabase Auth).
 */
export async function recordTwoStepSetup(input: unknown) {
  return adminAction(z.object({ replaced: z.boolean() }), input, async ({ replaced }, ctx) => {
    await audit(
      ctx,
      replaced ? "account.two_step_changed" : "account.two_step_on",
      "account",
      ctx.admin.userId,
    );
    return ok(undefined);
  });
}
