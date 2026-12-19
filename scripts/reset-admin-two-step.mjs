// Turns off two-step sign-in for an admin who lost their phone. Their next
// sign-in sets up a new authenticator app.
//
//   npm run admin:reset-two-step -- owner@example.com
//
// Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local.
// Until they set it up again, their password alone opens the setup page, so
// run this only when they're ready to sign in, and check it was really them
// who asked (call them, don't trust an email).
import { createClient } from "@supabase/supabase-js";

const [email] = process.argv.slice(2);
if (!email || !email.includes("@")) {
  console.error("Usage: npm run admin:reset-two-step -- <email>");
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

const { data: factors, error: listError } = await supabase.auth.admin.mfa.listFactors({
  userId: user.id,
});
if (listError) throw listError;
for (const factor of factors.factors) {
  const { error } = await supabase.auth.admin.mfa.deleteFactor({ id: factor.id, userId: user.id });
  if (error) throw error;
}

console.log(
  `Two-step sign-in reset for ${email} (${profile.role}): ${factors.factors.length} removed.`,
);
console.log("Next sign-in: password, then set up the new phone.");
