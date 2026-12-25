-- Two-step sign-in for admins (owner request 2026-12-10).
-- An admin session counts only after the authenticator code: the JWT's `aal`
-- claim is 'aal2'. A password alone ('aal1') now reaches no admin data through
-- the API (every admin RLS policy and storage policy goes through is_admin()),
-- matching requireAdmin()/assertAdmin() in src/server/auth.ts.
--
-- Deploy order: push this together with (or right after) the code that has the
-- /admin/mfa page. Before that code is live, admins couldn't reach admin data.
--
-- `create or replace` keeps the existing grants (anon, authenticated, service_role).
-- admin_profiles keeps its "a user sees their own row" policy, so the app can
-- still tell an admin who hasn't typed the code yet from a non-admin.

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), '') = 'aal2'
    and exists (
      select 1 from public.admin_profiles where user_id = (select auth.uid())
    );
$$;
