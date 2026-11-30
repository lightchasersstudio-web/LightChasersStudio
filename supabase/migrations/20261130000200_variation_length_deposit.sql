-- Variations, part 2 (owner's rate sheets, 2026-11-30): each variation can have
-- its own length (e.g. newborn 2 h vs 3 h, studio sessions 1/2/3 h), its own
-- down payment % (e.g. wedding tiers 20% vs 50%), a regular price shown crossed
-- out when on sale, and a group (e.g. Sports: Photo / Video / Photo & Video)
-- that clients choose before the tier. Empty = the package's own setting.

alter table public.service_variations
  add column duration_minutes integer
    check (duration_minutes is null or duration_minutes between 15 and 1440),
  add column deposit_percent integer
    check (deposit_percent is null or deposit_percent between 0 and 100),
  add column regular_price_cents integer
    check (regular_price_cents is null or regular_price_cents >= 0),
  add column group_name text
    check (group_name is null or char_length(group_name) between 1 and 60);

-- create_booking: as in 20261130000100, with the variation's length and %.
CREATE OR REPLACE FUNCTION public.create_booking(p_full_name text, p_email text, p_phone text, p_preferred_contact contact_method, p_consent_version text, p_service_id uuid, p_start_at timestamp with time zone, p_location text DEFAULT NULL::text, p_participants integer DEFAULT 1, p_special_requests text DEFAULT NULL::text, p_messenger text DEFAULT NULL::text, p_add_on_ids uuid[] DEFAULT NULL::uuid[], p_pay_in_full boolean DEFAULT NULL::boolean, p_attendees jsonb DEFAULT NULL::jsonb, p_variation_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(booking_id uuid, reference_code text, status booking_status, deposit_cents integer, hold_expires_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  v_settings public.business_settings%rowtype;
  v_service public.services%rowtype;
  v_variation public.service_variations%rowtype;
  v_duration integer;
  v_workshop boolean;
  v_start_at timestamptz;
  v_participants integer := coalesce(p_participants, 1);
  v_attendee record;
  v_name text;
  v_category text;
  v_price integer;
  v_people_cents integer := 0;
  v_early integer := 0;
  v_add_on_ids uuid[];
  v_add_ons_cents integer;
  v_extra_minutes integer;
  v_offered integer;
  v_subtotal integer;
  v_vat integer;
  v_total integer;
  v_end_at timestamptz;
  v_blocked_until timestamptz;
  v_local_start timestamp;
  v_local_end timestamp;
  v_deposit integer;
  v_status public.booking_status;
  v_hold timestamptz;
  v_client_id uuid;
  v_reference text;
  v_booking_id uuid;
  v_attempt integer := 0;
begin
  perform public.expire_stale_holds();

  -- Public bookings always need an email (confirmation + booking lookup).
  if nullif(trim(p_email), '') is null then
    raise exception 'email_required';
  end if;

  select * into strict v_settings from public.business_settings where id;

  select * into v_service from public.services where id = p_service_id and is_active;
  if not found then
    raise exception 'service_unavailable';
  end if;
  v_workshop := v_service.category = 'workshop';

  -- Variations (owner request 2026-11-30): a package with live variations is
  -- booked through one of them, at its price. Workshops have none.
  if not v_workshop and exists (
    select 1 from public.service_variations v where v.service_id = v_service.id and v.is_active
  ) then
    if p_variation_id is null then
      raise exception 'variation_required';
    end if;
    select * into v_variation from public.service_variations v
    where v.id = p_variation_id and v.service_id = v_service.id and v.is_active;
    if not found then
      raise exception 'variation_unavailable';
    end if;
  elsif p_variation_id is not null then
    raise exception 'variation_unavailable';
  end if;
  -- A variation's own length wins over the package's (null = the package's).
  v_duration := coalesce(v_variation.duration_minutes, v_service.duration_minutes);

  -- Each add-on at most once; every one must still be offered with this package.
  select coalesce(array_agg(distinct x), '{}') into v_add_on_ids
  from unnest(coalesce(p_add_on_ids, '{}')) x;
  select count(*), coalesce(sum(a.price_cents), 0), coalesce(sum(a.extra_minutes), 0)
  into v_offered, v_add_ons_cents, v_extra_minutes
  from public.add_ons a
  where a.id = any (v_add_on_ids)
    and a.is_active
    and (cardinality(a.service_ids) = 0 or v_service.id = any (a.service_ids));
  if v_offered <> cardinality(v_add_on_ids) then
    raise exception 'add_on_unavailable';
  end if;
  if v_workshop then
    -- 1 to 3 people, each named for their certificate and priced by category
    -- (owner decisions 2026-10-28). Under the booking lock, so early-bird and
    -- seat counts can't race.
    perform pg_advisory_xact_lock(4242001);
    if jsonb_typeof(p_attendees) is distinct from 'array'
       or jsonb_array_length(p_attendees) not between 1 and 3 then
      raise exception 'invalid_participants';
    end if;
    v_participants := jsonb_array_length(p_attendees);

    for v_attendee in select e.value as a from jsonb_array_elements(p_attendees) e loop
      v_name := trim(v_attendee.a ->> 'name');
      v_category := v_attendee.a ->> 'category';
      if v_name is null or char_length(v_name) not between 2 and 120 then
        raise exception 'invalid_attendees';
      end if;
      -- Their own mobile number (7+ digits) and address, to reach them.
      if char_length(regexp_replace(coalesce(v_attendee.a ->> 'phone', ''), '\D', '', 'g')) < 7
         or char_length(trim(coalesce(v_attendee.a ->> 'phone', ''))) > 32
         or char_length(trim(coalesce(v_attendee.a ->> 'address', ''))) not between 5 and 300 then
        raise exception 'attendee_contact_required';
      end if;
      v_price := case v_category
        when 'regular' then
          case when v_service.workshop_regular_enabled then v_service.price_cents end
        when 'early_bird' then
          case when v_service.workshop_early_bird_enabled
            then v_service.workshop_early_bird_price_cents end
        when 'student' then
          case when v_service.workshop_student_enabled
            then v_service.workshop_student_price_cents end
      end;
      if v_price is null then
        raise exception 'category_unavailable';
      end if;
      -- A student must have uploaded their ID (checked by the admin later).
      if v_category = 'student' and not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'student-ids' and o.name = v_attendee.a ->> 'id_path'
      ) then
        raise exception 'student_id_required';
      end if;
      if v_category = 'early_bird' then
        v_early := v_early + 1;
      end if;
      v_people_cents := v_people_cents + v_price;
    end loop;

    if v_early > 0 then
      if v_service.workshop_early_bird_until is not null
         and (now() at time zone v_settings.timezone)::date > v_service.workshop_early_bird_until then
        raise exception 'early_bird_closed';
      end if;
      if v_service.workshop_early_bird_seats is not null
         and public.workshop_early_birds_taken(v_service.id) + v_early
             > v_service.workshop_early_bird_seats then
        raise exception 'early_bird_full';
      end if;
    end if;
  end if;
  v_subtotal := (case when v_workshop then v_people_cents
                   else coalesce(v_variation.price_cents, v_service.price_cents) end)
                + v_add_ons_cents;
  v_vat := round(v_subtotal * v_settings.vat_percent / 100.0)::integer;
  v_total := v_subtotal + v_vat;

  if v_workshop then
    -- The admin sets the workshop's time; sign-ups close when it starts.
    if v_service.workshop_starts_at is null then
      raise exception 'workshop_not_scheduled';
    end if;
    if v_service.workshop_starts_at <= now() then
      raise exception 'workshop_closed';
    end if;
    v_start_at := v_service.workshop_starts_at;
    v_end_at := v_service.workshop_ends_at;
    v_blocked_until := v_end_at;
    v_local_start := v_start_at at time zone v_settings.timezone;

    -- Seats: one per person, counted under the booking lock so two sign-ups
    -- can't both take the last seat.
    perform pg_advisory_xact_lock(4242001);
    if v_service.workshop_seats is not null
       and public.workshop_seats_taken(v_service.id) + v_participants > v_service.workshop_seats then
      raise exception 'workshop_full';
    end if;
  else
    v_start_at := p_start_at;
    v_end_at := v_start_at + make_interval(mins => public.booking_length_minutes(
      v_duration, v_extra_minutes, v_settings.slot_interval_minutes));
    v_blocked_until := v_end_at + make_interval(mins => v_settings.buffer_minutes);
    v_local_start := v_start_at at time zone v_settings.timezone;
    v_local_end := v_end_at at time zone v_settings.timezone;

    if extract(second from v_local_start) <> 0
       or (extract(hour from v_local_start)::int * 60 + extract(minute from v_local_start)::int)
          % v_settings.slot_interval_minutes <> 0 then
      raise exception 'invalid_start_time';
    end if;

    if v_start_at < now() + make_interval(hours => v_settings.min_notice_hours) then
      raise exception 'too_soon';
    end if;

    if v_start_at > now() + make_interval(days => v_settings.max_advance_days) then
      raise exception 'too_far';
    end if;

    if exists (select 1 from public.blackout_dates where date = v_local_start::date) then
      raise exception 'blackout_date';
    end if;

    if v_local_end::date <> v_local_start::date or not exists (
      select 1 from public.availability_rules r
      where r.day_of_week = extract(dow from v_local_start)::int
        and r.start_time <= v_local_start::time
        and r.end_time >= v_local_end::time
    ) then
      raise exception 'outside_business_hours';
    end if;

    -- Overlaps, the workshop and outside-event days: bookings_check_schedule.
  end if;

  if v_workshop then
    -- Workshops: the client pays half or the full price (owner decision 2026-10-27).
    if p_pay_in_full is null then
      raise exception 'payment_option_required';
    end if;
    v_deposit := case when p_pay_in_full then v_total else round(v_total / 2.0)::integer end;
  else
    -- A fixed package deposit never asks for more than a (cheaper) variation costs.
    v_deposit := least(
        case
          -- A variation's own down payment % wins (e.g. 20% vs 50% wedding tiers).
          when v_variation.deposit_percent is not null
            then round(v_total * v_variation.deposit_percent / 100.0)::integer
          else coalesce(
            v_service.deposit_cents,
            round(v_total * public.deposit_percent_for(v_service.deposit_group) / 100.0)::integer
          )
        end,
      v_total
    );
  end if;

  if v_deposit > 0 then
    v_status := 'pending_payment';
    v_hold := now() + make_interval(mins => v_settings.hold_minutes);
  else
    v_status := 'pending';
    v_hold := null;
  end if;

  -- One client row per email; public submissions never overwrite name/phone.
  insert into public.clients as c (full_name, email, phone, preferred_contact, consent_given_at, consent_version)
  values (trim(p_full_name), lower(trim(p_email)), trim(p_phone), p_preferred_contact, now(), p_consent_version)
  on conflict ((lower(email))) do update
    set consent_given_at = excluded.consent_given_at,
        consent_version = excluded.consent_version
  returning c.id into v_client_id;

  loop
    v_attempt := v_attempt + 1;
    v_reference := 'BK-' || to_char(v_local_start, 'YYYY') || '-'
                   || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    begin
      insert into public.bookings (
        reference_code, client_id, service_id, status, start_at, end_at, blocked_until,
        has_end_time, contact_name, contact_phone, preferred_contact, messenger, location,
        participants, special_requests, price_cents, vat_cents, deposit_cents, hold_expires_at,
        variation_id, variation_name
      ) values (
        v_reference, v_client_id, v_service.id, v_status, v_start_at, v_end_at, v_blocked_until,
        v_workshop or v_duration is not null, trim(p_full_name), trim(p_phone),
        p_preferred_contact, nullif(trim(p_messenger), ''), nullif(trim(p_location), ''),
        v_participants, nullif(trim(p_special_requests), ''), v_total, v_vat,
        v_deposit, v_hold, v_variation.id, v_variation.name
      )
      returning id into v_booking_id;
      exit;
    exception
      when unique_violation then
        -- reference code collision (1 in 16.7M per year); retry a few times
        if v_attempt >= 5 then
          raise;
        end if;
    end;
  end loop;

  insert into public.booking_add_ons (booking_id, add_on_id, name, price_cents)
  select v_booking_id, a.id, a.name, a.price_cents
  from public.add_ons a where a.id = any (v_add_on_ids)
  order by a.sort_order;

  if v_workshop then
    insert into public.booking_attendees (
      booking_id, position, full_name, phone, address, category, price_cents,
      student_id_path, id_status
    )
    select
      v_booking_id,
      e.ordinality,
      trim(e.value ->> 'name'),
      trim(e.value ->> 'phone'),
      trim(e.value ->> 'address'),
      (e.value ->> 'category')::public.attendee_category,
      case e.value ->> 'category'
        when 'regular' then v_service.price_cents
        when 'early_bird' then v_service.workshop_early_bird_price_cents
        else v_service.workshop_student_price_cents
      end,
      case when e.value ->> 'category' = 'student' then e.value ->> 'id_path' end,
      case when e.value ->> 'category' = 'student' then 'pending'::public.id_review_status end
    from jsonb_array_elements(p_attendees) with ordinality e;
  end if;

  return query select v_booking_id, v_reference, v_status, v_deposit, v_hold;
end;
$function$;

-- admin_create_booking: as in 20261112000100, plus p_variation_id (default
-- null, so the deployed site keeps working) with its length, % and name.
drop function public.admin_create_booking(
  text, text, text, public.contact_method, text, uuid, timestamptz, integer, boolean, text,
  integer, text, text, integer, text, uuid, jsonb
);

create function public.admin_create_booking(
  p_full_name text,
  p_email text,
  p_phone text,
  p_preferred_contact public.contact_method,
  p_messenger text,
  p_service_id uuid,
  p_start_at timestamptz,
  p_price_cents integer,
  p_allow_outside_hours boolean,
  p_location text,
  p_participants integer,
  p_special_requests text,
  p_payment_provider text,
  p_payment_amount_cents integer,
  p_payment_reference text,
  p_admin_id uuid,
  p_add_ons jsonb default null,
  p_variation_id uuid default null
)
returns table (booking_id uuid, reference_code text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_settings public.business_settings%rowtype;
  v_service public.services%rowtype;
  v_variation public.service_variations%rowtype;
  v_duration integer;
  v_email text := lower(nullif(trim(p_email), ''));
  v_end_at timestamptz;
  v_blocked_until timestamptz;
  v_local_start timestamp;
  v_local_end timestamp;
  v_deposit integer;
  v_client_id uuid;
  v_reference text;
  v_booking_id uuid;
  v_attempt integer := 0;
begin
  perform public.expire_stale_holds();

  select * into strict v_settings from public.business_settings where id;

  -- Hidden packages are allowed: staff may book a retired or private package.
  select * into v_service from public.services where id = p_service_id;
  if not found then
    raise exception 'service_unavailable';
  end if;

  if p_price_cents is null or p_price_cents < 0 then
    raise exception 'invalid_price';
  end if;

  -- Staff may pick any of the package's variations, hidden ones too.
  if p_variation_id is not null then
    select * into v_variation from public.service_variations v
    where v.id = p_variation_id and v.service_id = v_service.id;
    if not found then
      raise exception 'variation_unavailable';
    end if;
  end if;
  v_duration := coalesce(v_variation.duration_minutes, v_service.duration_minutes);

  v_end_at := p_start_at + make_interval(mins => public.booking_length_minutes(
    v_duration, public.staff_add_on_minutes(p_add_ons),
    v_settings.slot_interval_minutes));
  v_blocked_until := v_end_at + make_interval(mins => v_settings.buffer_minutes);
  v_local_start := p_start_at at time zone v_settings.timezone;
  v_local_end := v_end_at at time zone v_settings.timezone;

  if extract(second from v_local_start) <> 0
     or (extract(hour from v_local_start)::int * 60 + extract(minute from v_local_start)::int)
        % v_settings.slot_interval_minutes <> 0 then
    raise exception 'invalid_start_time';
  end if;

  if not coalesce(p_allow_outside_hours, false) then
    if exists (select 1 from public.blackout_dates where date = v_local_start::date) then
      raise exception 'blackout_date';
    end if;

    if v_local_end::date <> v_local_start::date or not exists (
      select 1 from public.availability_rules r
      where r.day_of_week = extract(dow from v_local_start)::int
        and r.start_time <= v_local_start::time
        and r.end_time >= v_local_end::time
    ) then
      raise exception 'outside_business_hours';
    end if;
  end if;

  perform public.assert_capacity(p_start_at, v_blocked_until);

  v_deposit := least(
    case
      when v_variation.deposit_percent is not null
        then round(p_price_cents * v_variation.deposit_percent / 100.0)::integer
      else coalesce(
        v_service.deposit_cents,
        round(p_price_cents * public.deposit_percent_for(v_service.deposit_group) / 100.0)::integer
      )
    end,
    p_price_cents
  );

  if v_email is null then
    insert into public.clients (full_name, email, phone, preferred_contact, consent_given_at, consent_version)
    values (trim(p_full_name), null, trim(p_phone), p_preferred_contact, now(), 'admin-2026-10')
    returning id into v_client_id;
  else
    insert into public.clients as c (full_name, email, phone, preferred_contact, consent_given_at, consent_version)
    values (trim(p_full_name), v_email, trim(p_phone), p_preferred_contact, now(), 'admin-2026-10')
    on conflict ((lower(email))) do update
      set consent_given_at = excluded.consent_given_at,
          consent_version = excluded.consent_version
    returning c.id into v_client_id;
  end if;

  loop
    v_attempt := v_attempt + 1;
    v_reference := 'BK-' || to_char(v_local_start, 'YYYY') || '-'
                   || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    begin
      insert into public.bookings (
        reference_code, client_id, service_id, status, source, start_at, end_at, blocked_until,
        has_end_time, contact_name, contact_phone, preferred_contact, messenger, location,
        participants, special_requests, price_cents, deposit_cents, hold_expires_at,
        variation_id, variation_name
      ) values (
        v_reference, v_client_id, v_service.id, 'confirmed', 'admin', p_start_at, v_end_at,
        v_blocked_until, v_duration is not null, trim(p_full_name),
        trim(p_phone), p_preferred_contact, nullif(trim(p_messenger), ''),
        nullif(trim(p_location), ''), coalesce(p_participants, 1),
        nullif(trim(p_special_requests), ''), p_price_cents, v_deposit, null,
        v_variation.id, v_variation.name
      )
      returning id into v_booking_id;
      exit;
    exception
      when unique_violation then
        if v_attempt >= 5 then
          raise;
        end if;
    end;
  end loop;

  -- Add-ons chosen by staff: stored on the booking and added to the total.
  perform public.apply_booking_pricing(v_booking_id, p_price_cents, p_add_ons, false);

  if p_payment_provider is not null and coalesce(p_payment_amount_cents, 0) > 0 then
    if p_payment_provider not in ('gcash', 'cash') then
      raise exception 'invalid_payment';
    end if;
    insert into public.payments (booking_id, provider, amount_cents, status, paid_at, reference, recorded_by)
    values (
      v_booking_id, p_payment_provider, p_payment_amount_cents, 'paid', now(),
      nullif(trim(p_payment_reference), ''), p_admin_id
    );
  end if;

  return query select v_booking_id, v_reference;
end;
$$;

revoke execute on function public.admin_create_booking(
  text, text, text, public.contact_method, text, uuid, timestamptz, integer, boolean, text,
  integer, text, text, integer, text, uuid, jsonb, uuid
) from public, anon, authenticated;
grant execute on function public.admin_create_booking(
  text, text, text, public.contact_method, text, uuid, timestamptz, integer, boolean, text,
  integer, text, text, integer, text, uuid, jsonb, uuid
) to service_role;

-- admin_update_booking: as in 20261019000100, plus the variation (kept unless
-- staff set it) and its length.
drop function public.admin_update_booking(
  uuid, uuid, timestamptz, integer, jsonb, boolean, boolean, text, integer, text, text, text,
  public.contact_method, text
);

create function public.admin_update_booking(
  p_booking_id uuid,
  p_service_id uuid,
  p_start_at timestamptz,
  p_package_cents integer,
  p_add_ons jsonb,
  p_charge_vat boolean,
  p_allow_outside_hours boolean,
  p_location text,
  p_participants integer,
  p_special_requests text,
  p_contact_name text,
  p_contact_phone text,
  p_preferred_contact public.contact_method,
  p_messenger text,
  p_set_variation boolean default false,
  p_variation_id uuid default null
)
returns table (booking_id uuid, reference_code text)
language plpgsql
volatile
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_booking public.bookings%rowtype;
  v_settings public.business_settings%rowtype;
  v_service public.services%rowtype;
  v_variation_id uuid;
  v_variation_name text;
  v_duration integer;
  v_end_at timestamptz;
  v_blocked_until timestamptz;
  v_local_start timestamp;
  v_local_end timestamp;
begin
  perform public.expire_stale_holds();

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'booking_not_found';
  end if;
  if v_booking.status not in ('pending', 'confirmed') then
    raise exception 'booking_not_editable';
  end if;

  select * into strict v_settings from public.business_settings where id;
  select * into v_service from public.services where id = p_service_id;
  if not found then
    raise exception 'service_unavailable';
  end if;

  -- The variation: set by staff (p_set_variation), else kept while the package
  -- stays the same (its saved name too, even if the variation was deleted).
  if coalesce(p_set_variation, false) then
    if p_variation_id is not null then
      select v.id, v.name into v_variation_id, v_variation_name
      from public.service_variations v
      where v.id = p_variation_id and v.service_id = v_service.id;
      if not found then
        raise exception 'variation_unavailable';
      end if;
    end if;
  elsif p_service_id = v_booking.service_id then
    v_variation_id := v_booking.variation_id;
    v_variation_name := v_booking.variation_name;
  end if;
  v_duration := coalesce(
    (select v.duration_minutes from public.service_variations v where v.id = v_variation_id),
    v_service.duration_minutes
  );

  v_end_at := p_start_at + make_interval(mins => public.booking_length_minutes(
    v_duration, public.staff_add_on_minutes(p_add_ons),
    v_settings.slot_interval_minutes));
  v_blocked_until := v_end_at + make_interval(mins => v_settings.buffer_minutes);

  if p_start_at <> v_booking.start_at
     or p_service_id <> v_booking.service_id
     or v_blocked_until > v_booking.blocked_until then
    v_local_start := p_start_at at time zone v_settings.timezone;
    v_local_end := v_end_at at time zone v_settings.timezone;

    if extract(second from v_local_start) <> 0
       or (extract(hour from v_local_start)::int * 60 + extract(minute from v_local_start)::int)
          % v_settings.slot_interval_minutes <> 0 then
      raise exception 'invalid_start_time';
    end if;

    if not coalesce(p_allow_outside_hours, false) then
      if exists (select 1 from public.blackout_dates where date = v_local_start::date) then
        raise exception 'blackout_date';
      end if;
      if v_local_end::date <> v_local_start::date or not exists (
        select 1 from public.availability_rules r
        where r.day_of_week = extract(dow from v_local_start)::int
          and r.start_time <= v_local_start::time
          and r.end_time >= v_local_end::time
      ) then
        raise exception 'outside_business_hours';
      end if;
    end if;

    perform public.assert_capacity(p_start_at, v_blocked_until, p_booking_id);
  end if;

  update public.bookings
  set service_id = v_service.id,
      start_at = p_start_at,
      end_at = v_end_at,
      blocked_until = v_blocked_until,
      has_end_time = v_duration is not null,
      variation_id = v_variation_id,
      variation_name = v_variation_name,
      contact_name = trim(p_contact_name),
      contact_phone = trim(p_contact_phone),
      preferred_contact = p_preferred_contact,
      messenger = nullif(trim(p_messenger), ''),
      location = nullif(trim(p_location), ''),
      participants = coalesce(p_participants, 1),
      special_requests = nullif(trim(p_special_requests), '')
  where id = p_booking_id;

  perform public.apply_booking_pricing(p_booking_id, p_package_cents, p_add_ons, p_charge_vat);

  return query select v_booking.id, v_booking.reference_code;
end;
$$;

revoke execute on function public.admin_update_booking(
  uuid, uuid, timestamptz, integer, jsonb, boolean, boolean, text, integer, text, text, text,
  public.contact_method, text, boolean, uuid
) from public, anon, authenticated;
grant execute on function public.admin_update_booking(
  uuid, uuid, timestamptz, integer, jsonb, boolean, boolean, text, integer, text, text, text,
  public.contact_method, text, boolean, uuid
) to service_role;
