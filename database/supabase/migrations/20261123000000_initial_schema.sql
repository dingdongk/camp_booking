-- =============================================================================
-- VietCamp — Camping Discovery & Booking Platform
-- Database schema for Supabase Postgres (matches planning/detailed-architecture.html)
--
-- Run once in the Supabase SQL editor (or as the first migration).
-- Relies on Supabase-provided schemas: auth (auth.users, auth.uid()) and storage.
--
-- Access model
--   * SPA never talks to the database: React -> Express REST API -> Postgres.
--     The Supabase Data API (/rest/v1, /graphql/v1) is switched off.
--   * Business rules (booking status changes, who may do what, 24h rule, price,
--     capacity checks) live in the backend services. The database keeps data
--     integrity with constraints; capacity is guarded by
--     campsite_day_inventory: check (booked <= capacity).
--   * Triggers only maintain updated_at and create the profile of a new auth user.
--   * RLS below is a second line of defence for requests made with a user JWT.
--   * Built-in Tool Catalog (AI grounding) runs `SET LOCAL ROLE ai_tool_reader`,
--     which can only read public_campsites + campsite_availability().
--   * Chat sessions are owned by the backend Chat Session Service, keyed by user_id.
-- =============================================================================

create extension if not exists pg_trgm;

-- -----------------------------------------------------------------------------
-- 1. Enumerated types (values mirror the prototype UI)
-- -----------------------------------------------------------------------------
create type user_role             as enum ('camper', 'owner', 'admin');
create type account_status        as enum ('active', 'suspended');
create type campsite_category     as enum ('forest_mountain', 'beachfront', 'lakeside', 'glamping', 'family_friendly');
create type listing_status        as enum ('draft', 'listed', 'hidden');
create type amenity_kind          as enum ('facility', 'accessibility');
create type booking_status        as enum ('pending', 'confirmed', 'rejected', 'cancelled', 'arrived', 'checked_in', 'completed');
create type review_status         as enum ('visible', 'hidden');
create type report_category       as enum ('inactive', 'overcrowding', 'inaccurate_info', 'other');
create type report_status         as enum ('pending', 'info_requested', 'resolved', 'rejected');
create type document_status       as enum ('pending', 'approved', 'rejected');
create type announcement_audience as enum ('all', 'campers', 'owners');
create type publish_status        as enum ('draft', 'published');
create type chat_role             as enum ('user', 'assistant', 'tool');

-- -----------------------------------------------------------------------------
-- 2. Shared helpers
-- -----------------------------------------------------------------------------
create function set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- All business dates use Vietnam time. The server clock is usually UTC, where
-- "today" is still yesterday between 00:00 and 07:00 in Vietnam.
create function vn_today() returns date
language sql stable as $$
  select (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;

-- New sessions (backend, Studio, seed) also show times in Vietnam time.
-- On hosted Supabase the migration user may not own the database; business
-- rules do not depend on this setting because they use vn_today().
do $$ begin
  execute format('alter database %I set timezone to %L', current_database(), 'Asia/Ho_Chi_Minh');
exception when insufficient_privilege then
  raise notice 'Could not set the database timezone (needs database owner); vn_today() still applies.';
end $$;

-- -----------------------------------------------------------------------------
-- 3. Users & profiles  (Auth pages, Profile & Settings, Admin > User management)
-- -----------------------------------------------------------------------------
create table profiles (
  id                 uuid primary key references auth.users (id) on delete cascade,
  role               user_role      not null default 'camper',
  status             account_status not null default 'active',
  full_name          text           not null,
  email              text           not null unique,
  phone              text,
  date_of_birth      date,
  city               text,
  bio                text,
  notification_prefs text[]         not null default '{}',  -- e.g. 'Booking status changes'
  last_seen_at       timestamptz,
  created_at         timestamptz    not null default now(),
  updated_at         timestamptz    not null default now()
);
create index profiles_role_status_idx on profiles (role, status);

-- Owner Profile > Business information
create table owner_profiles (
  user_id          uuid primary key references profiles (id) on delete cascade,
  business_name    text not null,
  business_address text,
  tax_code         text,
  about            text,
  updated_at       timestamptz not null default now()
);

create function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin' and status = 'active');
$$;

create trigger profiles_updated_at before update on profiles
  for each row execute function set_updated_at();
create trigger owner_profiles_updated_at before update on owner_profiles
  for each row execute function set_updated_at();

-- Sign-up creates the profile. Self-registration can only pick camper or owner.
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_role user_role := case when new.raw_user_meta_data ->> 'role' = 'owner' then 'owner' else 'camper' end;
begin
  insert into profiles (id, email, full_name, phone, role)
  values (new.id, new.email,
          coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1)),
          new.raw_user_meta_data ->> 'phone',
          v_role);
  if v_role = 'owner' then
    insert into owner_profiles (user_id, business_name)
    values (new.id, coalesce(new.raw_user_meta_data ->> 'business_name', ''));
  end if;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- -----------------------------------------------------------------------------
-- 4. Campsites & listing data  (Owner > Create/Edit campsite, Campsite Details)
-- -----------------------------------------------------------------------------
create table campsites (
  id                  uuid primary key default gen_random_uuid(),
  owner_id            uuid              not null references profiles (id) on delete restrict,
  name                text              not null,
  province            text              not null,             -- 'Lam Dong (Da Lat)', 'Ninh Binh', ...
  district            text,
  address             text              not null,
  latitude            numeric(9, 6)     not null check (latitude between -90 and 90),
  longitude           numeric(9, 6)     not null check (longitude between -180 and 180),
  category            campsite_category not null,
  description         text              not null default '',
  area_ha             numeric(6, 2)     check (area_ha > 0),
  base_price_vnd      integer           not null check (base_price_vnd >= 0),  -- per night
  max_capacity        integer           not null check (max_capacity > 0),     -- guests per day
  services            text[]            not null default '{}',  -- 'Firewood delivery', 'Kayak hire', ...
  listing_status      listing_status    not null default 'draft',
  is_active           boolean           not null default true,
  active_confirmed_at timestamptz,                               -- 3-month activity confirmation
  created_at          timestamptz       not null default now(),
  updated_at          timestamptz       not null default now()
);
create index campsites_owner_idx    on campsites (owner_id);
create index campsites_search_idx   on campsites (listing_status, province, category);
create index campsites_name_trgm    on campsites using gin (name gin_trgm_ops);

create function owns_campsite(p_campsite_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from campsites where id = p_campsite_id and owner_id = auth.uid());
$$;

create trigger campsites_updated_at before update on campsites
  for each row execute function set_updated_at();

-- Facilities and accessibility options used by search filters
create table amenities (
  id   smallint generated always as identity primary key,
  name text         not null unique,
  kind amenity_kind not null
);

create table campsite_amenities (
  campsite_id uuid     not null references campsites (id) on delete cascade,
  amenity_id  smallint not null references amenities (id) on delete restrict,
  primary key (campsite_id, amenity_id)
);
create index campsite_amenities_amenity_idx on campsite_amenities (amenity_id);

-- Photos live in Storage bucket 'campsite-photos'; only the object path is stored here.
create table campsite_photos (
  id           uuid primary key default gen_random_uuid(),
  campsite_id  uuid     not null references campsites (id) on delete cascade,
  storage_path text     not null,
  sort_order   smallint not null default 0,
  is_cover     boolean  not null default false,
  created_at   timestamptz not null default now()
);
create index campsite_photos_campsite_idx on campsite_photos (campsite_id, sort_order);
create unique index campsite_photos_one_cover on campsite_photos (campsite_id) where is_cover;

-- "Camping options" on Campsite Details (own tent pitch, rental tent, group pitch ...)
create table stay_options (
  id          uuid primary key default gen_random_uuid(),
  campsite_id uuid    not null references campsites (id) on delete cascade,
  name        text    not null,
  description text,
  price_vnd   integer not null check (price_vnd >= 0),
  sort_order  smallint not null default 0
);
create index stay_options_campsite_idx on stay_options (campsite_id);

-- "Nearby" landmarks on Campsite Details / map popup
create table nearby_places (
  id             uuid primary key default gen_random_uuid(),
  campsite_id    uuid not null references campsites (id) on delete cascade,
  name           text not null,
  distance_label text not null   -- '1.2 km', 'on site', '0.9 km by boat'
);
create index nearby_places_campsite_idx on nearby_places (campsite_id);

-- Unregistered / community-reported spots shown on the Interactive Map (not bookable)
create table unregistered_spots (
  id         uuid primary key default gen_random_uuid(),
  name       text          not null,
  province   text          not null,
  address    text,
  latitude   numeric(9, 6) not null check (latitude between -90 and 90),
  longitude  numeric(9, 6) not null check (longitude between -180 and 180),
  info       text,
  created_at timestamptz   not null default now()
);

-- -----------------------------------------------------------------------------
-- 5. Availability & capacity  (Owner > Availability & capacity, Booking page)
-- -----------------------------------------------------------------------------
-- One row per campsite and day that has bookings or an owner setting.
-- A missing row means: capacity = campsites.max_capacity, nothing booked, open.
--
-- The backend Booking Service reserves places inside a transaction:
--   insert ... on conflict do nothing            (create missing days)
--   update ... set booked = booked + n
--    where ... and not is_closed and booked + n <= capacity
-- Fewer updated rows than nights = not enough places -> rollback.
-- The UPDATE locks each day row, so two people booking the last place are
-- serialised, and the check constraints below are the final guard.
create table campsite_day_inventory (
  campsite_id  uuid    not null references campsites (id) on delete cascade,
  day          date    not null,
  capacity     integer not null check (capacity >= 0),
  is_override  boolean not null default false,  -- owner set this day's capacity; otherwise it follows max_capacity
  is_closed    boolean not null default false,
  booked       integer not null default 0 check (booked >= 0),
  primary key (campsite_id, day),
  constraint inventory_within_capacity check (booked <= capacity),
  constraint inventory_closed_day_empty check (not is_closed or booked = 0)
);

-- Read-only availability calendar (public search and the AI tool catalog).
create function campsite_availability(p_campsite_id uuid, p_from date, p_to date)
returns table (day date, capacity integer, booked integer, remaining integer, is_closed boolean)
language sql stable security definer set search_path = public as $$
  select d::date,
         coalesce(i.capacity, c.max_capacity),
         coalesce(i.booked, 0),
         case when coalesce(i.is_closed, false) then 0
              else greatest(coalesce(i.capacity, c.max_capacity) - coalesce(i.booked, 0), 0) end,
         coalesce(i.is_closed, false)
    from campsites c
   cross join generate_series(p_from, p_to - 1, interval '1 day') d
    left join campsite_day_inventory i on i.campsite_id = c.id and i.day = d::date
   where c.id = p_campsite_id
     and c.listing_status = 'listed'
     and p_to > p_from and p_to - p_from <= 366
   order by 1;
$$;

-- -----------------------------------------------------------------------------
-- 6. Bookings  (Booking, Confirmation, My bookings, Owner > Booking management,
--               Check-in / check-out)
-- -----------------------------------------------------------------------------
create sequence booking_ref_seq;

create table bookings (
  id              uuid primary key default gen_random_uuid(),
  ref             text unique not null
                  default 'VC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('booking_ref_seq')::text, 4, '0'),
  campsite_id     uuid           not null references campsites (id) on delete restrict,
  camper_id       uuid           not null references profiles (id) on delete restrict,
  stay_option_id  uuid           references stay_options (id) on delete set null,
  check_in        date           not null,
  check_out       date           not null,
  guests          integer        not null check (guests > 0),
  total_price_vnd integer        not null check (total_price_vnd >= 0),  -- fixed by the backend at booking time: nightly price x nights
  status          booking_status not null default 'pending',
  contact_name    text           not null,
  contact_phone   text           not null,
  contact_email   text           not null,
  arrival_window  text,          -- 'Before 14:00', '14:00 - 17:00', ...
  gear            text,          -- 'I bring my own tent', 'I need to rent a tent', 'Campervan / car'
  note            text,
  rejection_reason text,
  cancelled_by    uuid           references profiles (id),
  cancel_reason   text,
  decided_at      timestamptz,   -- owner accepted / rejected
  cancelled_at    timestamptz,
  arrived_at      timestamptz,   -- camper confirmed arrival
  checked_in_at   timestamptz,   -- owner confirmed check-in
  checked_out_at  timestamptz,   -- camper confirmed check-out => completed
  created_at      timestamptz    not null default now(),
  updated_at      timestamptz    not null default now(),
  check (check_out > check_in),
  constraint bookings_rejection_has_reason check (status <> 'rejected' or coalesce(btrim(rejection_reason), '') <> ''),
  constraint bookings_cancel_recorded check (status <> 'cancelled' or (cancelled_at is not null and (cancelled_by is not null or coalesce(btrim(cancel_reason), '') <> '')))
);
create index bookings_camper_idx   on bookings (camper_id, check_in desc);
create index bookings_campsite_idx on bookings (campsite_id, status, check_in);
create trigger bookings_updated_at before update on bookings
  for each row execute function set_updated_at();


-- -----------------------------------------------------------------------------
-- 7. Reviews & favorites  (My reviews, Favorites, Admin > Review moderation)
-- -----------------------------------------------------------------------------
create table reviews (
  id              uuid primary key default gen_random_uuid(),
  booking_id      uuid          not null unique references bookings (id) on delete restrict,  -- one verified review per booking
  campsite_id     uuid          not null references campsites (id) on delete cascade,
  author_id       uuid          not null references profiles (id) on delete cascade,
  rating          smallint      not null check (rating between 1 and 5),
  cleanliness     smallint      not null check (cleanliness between 1 and 5),
  infrastructure  smallint      not null check (infrastructure between 1 and 5),
  body            text          not null check (char_length(body) between 10 and 4000),
  status          review_status not null default 'visible',
  is_flagged      boolean       not null default false,   -- reported by owner / users
  flag_reason     text,
  moderated_by    uuid          references profiles (id),
  moderation_note text,
  created_at      timestamptz   not null default now(),
  updated_at      timestamptz   not null default now(),
  constraint reviews_flag_has_reason check (not is_flagged or coalesce(btrim(flag_reason), '') <> '')
);
create index reviews_campsite_idx on reviews (campsite_id, status, created_at desc);
create index reviews_author_idx   on reviews (author_id);
create index reviews_flagged_idx  on reviews (is_flagged) where is_flagged;

create trigger reviews_updated_at before update on reviews
  for each row execute function set_updated_at();

create table favorites (
  user_id     uuid not null references profiles (id) on delete cascade,
  campsite_id uuid not null references campsites (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, campsite_id)
);

-- -----------------------------------------------------------------------------
-- 8. Reports  (Campsite Details > Report, My reports, Admin > Reports & complaints)
-- -----------------------------------------------------------------------------
create sequence report_ref_seq;

create table reports (
  id            uuid primary key default gen_random_uuid(),
  ref           text unique not null
                default 'RP-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('report_ref_seq')::text, 3, '0'),
  campsite_id   uuid            not null references campsites (id) on delete cascade,
  reporter_id   uuid            not null references profiles (id) on delete cascade,
  category      report_category not null,
  body          text            not null check (char_length(body) between 10 and 4000),
  evidence_path text,           -- Storage bucket 'report-evidence'
  status        report_status   not null default 'pending',
  admin_reply   text,
  handled_by    uuid            references profiles (id),
  created_at    timestamptz     not null default now(),
  updated_at    timestamptz     not null default now()
);
create index reports_status_idx   on reports (status, created_at desc);
create index reports_reporter_idx on reports (reporter_id);
create index reports_campsite_idx on reports (campsite_id);
create trigger reports_updated_at before update on reports
  for each row execute function set_updated_at();

-- -----------------------------------------------------------------------------
-- 9. Verification  (Owner > Verification documents, Admin > Campsite verification)
-- -----------------------------------------------------------------------------
create table verification_requests (
  id               uuid primary key default gen_random_uuid(),
  campsite_id      uuid            not null references campsites (id) on delete cascade,
  submitted_by     uuid            not null references profiles (id),
  status           document_status not null default 'pending',
  rejection_reason text,
  reviewed_by      uuid            references profiles (id),
  reviewed_at      timestamptz,
  created_at       timestamptz     not null default now(),
  check (status <> 'rejected' or rejection_reason is not null)
);
create index verification_requests_campsite_idx on verification_requests (campsite_id, created_at desc);
create unique index verification_one_pending on verification_requests (campsite_id) where status = 'pending';

-- Files live in private Storage bucket 'verification-docs'.
create table verification_documents (
  id           uuid primary key default gen_random_uuid(),
  request_id   uuid            not null references verification_requests (id) on delete cascade,
  doc_type     text            not null,  -- 'Business registration', 'Fire safety certificate', 'Land use document', ...
  reference_no text,
  file_name    text            not null,
  storage_path text            not null,
  mime_type    text,
  size_bytes   bigint          check (size_bytes >= 0),
  status       document_status not null default 'pending',
  created_at   timestamptz     not null default now()
);
create index verification_documents_request_idx on verification_documents (request_id);

-- -----------------------------------------------------------------------------
-- 10. Announcements & notifications
-- -----------------------------------------------------------------------------
create table announcements (
  id           uuid primary key default gen_random_uuid(),
  title        text                  not null,
  body         text                  not null,
  audience     announcement_audience not null default 'all',
  status       publish_status        not null default 'draft',
  author_id    uuid                  not null references profiles (id),
  published_at timestamptz,
  created_at   timestamptz           not null default now(),
  updated_at   timestamptz           not null default now()
);
create index announcements_feed_idx on announcements (status, audience, published_at desc);
create trigger announcements_updated_at before update on announcements
  for each row execute function set_updated_at();

-- In-app notifications (booking decisions, verification results, review reminders ...)
create table notifications (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references profiles (id) on delete cascade,
  type       text not null,          -- 'booking_status', 'verification_decision', 'review_reminder', ...
  title      text not null,
  body       text,
  link       text,                   -- SPA route, e.g. '/bookings/<id>'
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on notifications (user_id, created_at desc);
create index notifications_unread_idx on notifications (user_id) where read_at is null;

-- -----------------------------------------------------------------------------
-- 11. AI chat sessions  (owned by backend Chat Session Service, private per user)
-- -----------------------------------------------------------------------------
create table chat_sessions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid  not null references profiles (id) on delete cascade,
  title        text,
  last_filters jsonb not null default '{}',   -- latest filters extracted by the agent
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, user_id)
);
create index chat_sessions_user_idx on chat_sessions (user_id, updated_at desc);
create trigger chat_sessions_updated_at before update on chat_sessions
  for each row execute function set_updated_at();

create table chat_messages (
  id                bigint generated always as identity primary key,
  session_id        uuid      not null,
  user_id           uuid      not null,
  role              chat_role not null,
  content           text      not null,
  extracted_filters jsonb,              -- e.g. {"province":"Ninh Binh","guests":4,"max_price":700000}
  campsite_ids      uuid[],             -- grounded results shown with this message
  created_at        timestamptz not null default now(),
  -- composite FK: a message can never point at another user's session
  foreign key (session_id, user_id) references chat_sessions (id, user_id) on delete cascade
);
create index chat_messages_session_idx on chat_messages (session_id, id);

-- -----------------------------------------------------------------------------
-- 12. Read models
-- -----------------------------------------------------------------------------
create view campsite_rating_stats as
select campsite_id,
       count(*)                          as review_count,
       round(avg(rating), 1)             as avg_rating,
       round(avg(cleanliness), 1)        as avg_cleanliness,
       round(avg(infrastructure), 1)     as avg_infrastructure
  from reviews
 where status = 'visible'
 group by campsite_id;

-- Public search / map / detail surface and the only table-like object the AI can read.
-- Verification status = latest request; the "verified" badge also needs an
-- activity confirmation in the last 3 months.
create view public_campsites as
select c.id, c.name, c.province, c.district, c.address, c.latitude, c.longitude,
       c.category, c.description, c.area_ha, c.base_price_vnd, c.max_capacity, c.services,
       c.is_active,
       op.business_name                                          as owner_business_name,
       coalesce(v.status::text, 'none')                          as verification_status,
       coalesce(v.status = 'approved'
                and c.active_confirmed_at > now() - interval '3 months', false) as is_verified,
       coalesce(r.review_count, 0)                               as review_count,
       r.avg_rating, r.avg_cleanliness, r.avg_infrastructure,
       array(select a.name from campsite_amenities ca join amenities a on a.id = ca.amenity_id
              where ca.campsite_id = c.id and a.kind = 'facility' order by a.name)      as facilities,
       array(select a.name from campsite_amenities ca join amenities a on a.id = ca.amenity_id
              where ca.campsite_id = c.id and a.kind = 'accessibility' order by a.name) as accessibility,
       (select p.storage_path from campsite_photos p
         where p.campsite_id = c.id order by p.is_cover desc, p.sort_order limit 1)     as cover_photo_path
  from campsites c
  left join owner_profiles op on op.user_id = c.owner_id
  left join lateral (select vr.status from verification_requests vr
                      where vr.campsite_id = c.id order by vr.created_at desc limit 1) v on true
  left join campsite_rating_stats r on r.campsite_id = c.id
 where c.listing_status = 'listed';

-- Owners that must re-confirm activity (dashboard reminder / scheduled job)
create view campsites_due_activity_confirmation as
select id as campsite_id, owner_id, name, active_confirmed_at
  from campsites
 where listing_status = 'listed'
   and (active_confirmed_at is null or active_confirmed_at < now() - interval '3 months');

-- -----------------------------------------------------------------------------
-- 13. Row Level Security (defence in depth for requests carrying a user JWT)
-- -----------------------------------------------------------------------------
alter table profiles               enable row level security;
alter table owner_profiles         enable row level security;
alter table campsites              enable row level security;
alter table amenities              enable row level security;
alter table campsite_amenities     enable row level security;
alter table campsite_photos        enable row level security;
alter table stay_options           enable row level security;
alter table nearby_places          enable row level security;
alter table unregistered_spots     enable row level security;
alter table campsite_day_inventory enable row level security;
alter table bookings               enable row level security;
alter table reviews                enable row level security;
alter table favorites              enable row level security;
alter table reports                enable row level security;
alter table verification_requests  enable row level security;
alter table verification_documents enable row level security;
alter table announcements          enable row level security;
alter table notifications          enable row level security;
alter table chat_sessions          enable row level security;
alter table chat_messages          enable row level security;

-- profiles
create policy profiles_select on profiles for select
  using (id = auth.uid() or is_admin()
         or exists (select 1 from bookings b join campsites c on c.id = b.campsite_id
                     where b.camper_id = profiles.id and c.owner_id = auth.uid()));  -- owner sees their guests
create policy profiles_update on profiles for update
  using (id = auth.uid() or is_admin()) with check (id = auth.uid() or is_admin());

-- owner_profiles
create policy owner_profiles_rw on owner_profiles for all
  using (user_id = auth.uid() or is_admin()) with check (user_id = auth.uid() or is_admin());

-- campsites
create policy campsites_select on campsites for select
  using (listing_status = 'listed' or owner_id = auth.uid() or is_admin());
create policy campsites_insert on campsites for insert
  with check (owner_id = auth.uid()
              and exists (select 1 from profiles where id = auth.uid() and role = 'owner' and status = 'active'));
create policy campsites_update on campsites for update
  using (owner_id = auth.uid() or is_admin()) with check (owner_id = auth.uid() or is_admin());
create policy campsites_delete on campsites for delete using (is_admin());

-- listing child tables: public read, owner/admin write
create policy amenities_read  on amenities for select using (true);
create policy amenities_admin on amenities for all using (is_admin()) with check (is_admin());

create policy campsite_amenities_read  on campsite_amenities for select using (true);
create policy campsite_amenities_write on campsite_amenities for all
  using (owns_campsite(campsite_id) or is_admin()) with check (owns_campsite(campsite_id) or is_admin());

create policy campsite_photos_read  on campsite_photos for select using (true);
create policy campsite_photos_write on campsite_photos for all
  using (owns_campsite(campsite_id) or is_admin()) with check (owns_campsite(campsite_id) or is_admin());

create policy stay_options_read  on stay_options for select using (true);
create policy stay_options_write on stay_options for all
  using (owns_campsite(campsite_id) or is_admin()) with check (owns_campsite(campsite_id) or is_admin());

create policy nearby_places_read  on nearby_places for select using (true);
create policy nearby_places_write on nearby_places for all
  using (owns_campsite(campsite_id) or is_admin()) with check (owns_campsite(campsite_id) or is_admin());

create policy unregistered_spots_read  on unregistered_spots for select using (true);
create policy unregistered_spots_admin on unregistered_spots for all using (is_admin()) with check (is_admin());

create policy day_inventory_read  on campsite_day_inventory for select using (true);
create policy day_inventory_write on campsite_day_inventory for all
  using (owns_campsite(campsite_id) or is_admin()) with check (owns_campsite(campsite_id) or is_admin());

-- bookings (status rules are enforced by the backend Booking Service)
create policy bookings_select on bookings for select
  using (camper_id = auth.uid() or owns_campsite(campsite_id) or is_admin());
create policy bookings_insert on bookings for insert
  with check (camper_id = auth.uid()
              and exists (select 1 from profiles where id = auth.uid() and role = 'camper' and status = 'active'));
create policy bookings_update on bookings for update
  using (camper_id = auth.uid() or owns_campsite(campsite_id) or is_admin());

-- reviews
create policy reviews_select on reviews for select
  using (status = 'visible' or author_id = auth.uid() or owns_campsite(campsite_id) or is_admin());
create policy reviews_insert on reviews for insert with check (author_id = auth.uid());
create policy reviews_update on reviews for update
  using (author_id = auth.uid() or is_admin()) with check (author_id = auth.uid() or is_admin());
-- Owners may flag reviews of their own campsites (the backend limits them to the flag columns).
create policy reviews_flag_by_owner on reviews for update
  using (owns_campsite(campsite_id)) with check (owns_campsite(campsite_id));
create policy reviews_delete on reviews for delete using (is_admin());

-- favorites
create policy favorites_own on favorites for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- reports
create policy reports_select on reports for select using (reporter_id = auth.uid() or is_admin());
create policy reports_insert on reports for insert with check (reporter_id = auth.uid());
create policy reports_admin  on reports for update using (is_admin()) with check (is_admin());

-- verification
create policy verification_requests_select on verification_requests for select
  using (owns_campsite(campsite_id) or is_admin());
create policy verification_requests_insert on verification_requests for insert
  with check (submitted_by = auth.uid() and owns_campsite(campsite_id) and status = 'pending');
create policy verification_requests_admin on verification_requests for update
  using (is_admin()) with check (is_admin());

create policy verification_documents_select on verification_documents for select
  using (exists (select 1 from verification_requests r
                  where r.id = request_id and (owns_campsite(r.campsite_id) or is_admin())));
create policy verification_documents_insert on verification_documents for insert
  with check (exists (select 1 from verification_requests r
                       where r.id = request_id and r.status = 'pending' and owns_campsite(r.campsite_id)));
create policy verification_documents_admin on verification_documents for update
  using (is_admin()) with check (is_admin());

-- announcements
create policy announcements_read on announcements for select
  using (is_admin()
         or (status = 'published'
             and (audience = 'all'
                  or exists (select 1 from profiles p where p.id = auth.uid()
                              and ((audience = 'campers' and p.role = 'camper')
                                or (audience = 'owners'  and p.role = 'owner'))))));
create policy announcements_admin on announcements for all using (is_admin()) with check (is_admin());

-- notifications (created by backend with the service role)
create policy notifications_select on notifications for select using (user_id = auth.uid());
create policy notifications_mark_read on notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- chat: strictly private per user, admins included
create policy chat_sessions_own on chat_sessions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy chat_messages_own on chat_messages for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- -----------------------------------------------------------------------------
-- 14. Grants: AI tool catalog role; nothing for anon
-- -----------------------------------------------------------------------------
-- The Data API is off and the app never connects as `anon`. Postgres grants
-- EXECUTE to PUBLIC and Supabase also grants it to anon/authenticated by
-- default, so take it back from our functions and give `authenticated` only
-- what the RLS policies above need. New functions must be added here too.
revoke execute on function
  vn_today(), is_admin(), owns_campsite(uuid), campsite_availability(uuid, date, date),
  set_updated_at(), handle_new_user()
  from public, anon, authenticated;
grant execute on function vn_today(), is_admin(), owns_campsite(uuid), campsite_availability(uuid, date, date)
  to authenticated;
grant select on public_campsites, campsite_rating_stats to authenticated;

-- Backend Built-in Tool Catalog runs: BEGIN; SET LOCAL ROLE ai_tool_reader; <tool query>; COMMIT;
-- It can read only the public campsite surface — no bookings, profiles or chat history.
create role ai_tool_reader nologin;
grant usage on schema public to ai_tool_reader;
grant select on public_campsites to ai_tool_reader;
grant execute on function campsite_availability(uuid, date, date), vn_today() to ai_tool_reader;

-- -----------------------------------------------------------------------------
-- 15. Storage buckets & policies (object path convention: '<auth.uid()>/<file>')
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public) values
  ('campsite-photos',   'campsite-photos',   true),
  ('verification-docs', 'verification-docs', false),
  ('report-evidence',   'report-evidence',   false)
on conflict (id) do nothing;

create policy storage_upload_own on storage.objects for insert to authenticated
  with check (bucket_id in ('campsite-photos', 'verification-docs', 'report-evidence')
              and (storage.foldername(name))[1] = auth.uid()::text);
create policy storage_manage_own on storage.objects for delete to authenticated
  using (bucket_id in ('campsite-photos', 'verification-docs', 'report-evidence')
         and (storage.foldername(name))[1] = auth.uid()::text);
create policy storage_read_private on storage.objects for select to authenticated
  using (bucket_id in ('verification-docs', 'report-evidence')
         and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- -----------------------------------------------------------------------------
-- 16. Reference data (from the prototype filters)
-- -----------------------------------------------------------------------------
insert into amenities (name, kind) values
  ('Hot showers', 'facility'), ('Toilets', 'facility'), ('Electricity', 'facility'),
  ('Drinking water', 'facility'), ('BBQ area', 'facility'), ('Tent rental', 'facility'),
  ('Wi-Fi', 'facility'), ('Parking', 'facility'), ('Campfire area', 'facility'),
  ('On-site shop', 'facility'), ('Lifeguard on duty', 'facility'),
  ('Vehicle access to pitch', 'accessibility'), ('Step-free washrooms', 'accessibility'),
  ('Family friendly', 'accessibility'), ('Wheelchair accessible path', 'accessibility');
