# Package variations (owner request 2026-11-30)

Every package can have **variations**: smaller/cheaper versions of it (e.g. Wedding Day
Coverage → Basic / Standard / Full). The admin adds, edits, removes and orders them.
They replace the "Compare … packages" section on the package page.

## Owner decisions

- A variation has its own **name, price (before VAT), what's included, short description**.
- Everything else stays on the package and is shared by its variations: **length**,
  booking type, down payment %/fixed deposit, add-ons, contract, studio policy,
  rescheduling fee, cover photo.
- A package with variations shows **"Starts at ₱X"** = its cheapest live variation.
  Clients must pick a variation. A package with **no** variations books at its own
  price, exactly as today.
- "Book now" on package cards (home, services list, portfolio "Book this package")
  opens the **package page at its variations**; each variation has its own "Book"
  button that opens the wizard with that package + variation already chosen.
- Workshops are not affected (they keep their own price categories).

## Data (migration `20261130000100_service_variations.sql`)

- `service_variations`: `id`, `service_id` (→ services, on delete cascade), `name`,
  `description`, `price_cents`, `inclusions jsonb` (string list, like
  `services.inclusions`), `is_active`, `sort_order`, timestamps. RLS: anon reads active
  rows of active services; admins read/write all.
- `bookings.variation_id` (→ service_variations, on delete set null) and
  `bookings.variation_name` (copied at booking time, so renames/deletes never change
  past bookings, emails or receipts).
- `create_booking(... p_variation_id uuid default null)`: if the package has live
  variations, one is required (`variation_required`) and must belong to the package and
  be on (`variation_unavailable`); its price replaces `services.price_cents`. A fixed
  package deposit is capped at the booking total.
- `admin_create_booking` / `admin_update_booking`: optional `p_variation_id`, stored
  with its name; staff still set the price (the variation's price is the pre-filled value).
- Mirrors: `src/lib/booking/variations.ts` (`startingPriceCents`, `variationPrice`),
  error codes in `booking-errors.ts`.

## Public site

- Package page: hero price box → "Starts at ₱X"; deposit line → "from ₱X";
  `PackageCompare` replaced by a **Variations** section (`#variations`), styled like the
  old comparison cards: a card per variation with name, price, description, included
  list and "Book". With variations, the package's separate "What's included" box is
  not shown (owner: the cards already show it); without variations it stays. Each card:
  (`bookHref(slug, variationId)` → `/book?service=…&variation=…`).
- Service cards (home "Sessions clients love", `/services`): "Starts at ₱X", "Book now"
  → `/services/<slug>#variations` (packages without variations keep going to `/book`).
- Wizard Package step: after the package, radio cards for its variations; summary
  panel, Review & pay and the draft save carry the variation. Choosing another package
  clears the variation.
- The variation name shows everywhere the package name does after booking: booking
  pass, `/booking`, emails, receipts (`BookingSummary.variation`).

## Admin

- Admin → Services → a package: new **Variations** card (list, add/edit dialog, on/off,
  move up/down, delete). When a package has variations its own price field is replaced
  by a note "Clients pay the variation's price". Services list shows "from ₱X".
- Staff booking (`/admin/bookings/new`) and edit: a "Variation" select after the
  package; picking one fills the price (still editable).
- Booking page, print sheet, calendar, CSV, sales report: package name + variation.

## Tests

- Unit: variation pricing/starting price, schemas, `bookHref`.
- DB (`test:db`): variation required/foreign/off, price used, name copied.
- E2E: book a package through a variation; admin adds/edits/removes a variation.

## Part 2 (owner's rate sheets, `Packages/`, same day)

The rate sheets showed tiers that differ in more than price, so each variation may
also have (empty = the package's):

- **Length** (newborn 2 h / 3 h, studio sessions 1/2/3 h): sets the end time and
  which start times are free.
- **Down payment %** (wedding Lite/Standard 20%, Deluxe/Premium 50%).
- **Regular price**, shown crossed out when higher (photobooth sale prices).
- **Group** (Sports: Photo only / Video only / Photo & Video): clients choose the
  group, then the tier; the package page shows a heading per group.

Migration `20261130000200`; staff RPCs take the variation directly.
