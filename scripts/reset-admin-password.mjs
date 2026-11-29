// Gives an existing admin a new random temporary password (for a forgotten one).
//
//   npm run admin:reset-password -- owner@example.com
//
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.
// The password is printed once: sign in with it, then change it in Admin → Account.
// Only accounts listed in admin_profiles can be reset this way.
import { randomBytes } from "node:crypto";

import { createClient } from "@supabase/supabase-js";

const [email] = process.argv.slice(2);
if (!email || !email.includes("@")) {
  console.error("Usage: npm run admin:reset-password -- <email>");
  process.exit(1);
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error(
    "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (expected in .env.local).",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function findUser(targetEmail) {
  for (let page = 1; ; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const match = data.users.find((u) => u.email?.toLowerCase() === targetEmail.toLowerCase());
    if (match) return match;
    if (data.users.length < 200) return null;
  }
}

const user = await findUser(email);
const { data: profile } = user
  ? await supabase.from("admin_profiles").select("role").eq("user_id", user.id).maybeSingle()
  : { data: null };
if (!user || !profile) {
  console.error(`No admin account for ${email}.`);
  process.exit(1);
}

const password = randomBytes(12).toString("base64url");
const { error } = await supabase.auth.admin.updateUserById(user.id, { password });
if (error) throw error;

console.log(`Password reset for ${email} (${profile.role}).`);
console.log(`Temporary password (shown once): ${password}`);
console.log("Sign in, then change it in Admin → Account.");
