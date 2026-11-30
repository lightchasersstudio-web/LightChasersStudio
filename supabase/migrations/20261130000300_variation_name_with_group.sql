-- Variations, part 3 (owner 2026-11-30): a booking's saved option name includes
-- its group, so "Sports Coverage · On-the-day Edit" says which one:
-- "Video only · On-the-day Edit". Set whenever a booking gets (or changes) its
-- variation, whichever function wrote it; an unchanged variation keeps its saved
-- name (even after the variation is renamed or deleted).

-- Group (60) + " · " + name (80) can pass the old 80-character limit.
alter table public.bookings drop constraint bookings_variation_name_check;
alter table public.bookings add constraint bookings_variation_name_check
  check (variation_name is null or char_length(variation_name) <= 150);

create function public.bookings_set_variation_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.variation_id is not null
     and (tg_op = 'INSERT' or new.variation_id is distinct from old.variation_id) then
    select concat_ws(' · ', nullif(trim(v.group_name), ''), v.name)
    into new.variation_name
    from public.service_variations v
    where v.id = new.variation_id;
  end if;
  return new;
end;
$$;

revoke execute on function public.bookings_set_variation_name() from public, anon, authenticated;

create trigger bookings_set_variation_name
before insert or update of variation_id on public.bookings
for each row execute function public.bookings_set_variation_name();
