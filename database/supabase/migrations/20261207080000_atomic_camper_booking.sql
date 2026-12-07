
-- Atomically reserve campsite capacity and create a camper booking.
-- SECURITY DEFINER allows this narrowly scoped operation to write inventory
-- without granting campers direct permission to modify inventory rows.

create or replace function public.create_camper_booking(
  p_campsite_id uuid,
  p_check_in date,
  p_check_out date,
  p_guests integer,
  p_contact_name text,
  p_contact_phone text,
  p_contact_email text,
  p_arrival_window text,
  p_gear text,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_camper_id uuid;
  v_price integer;
  v_max_capacity integer;
  v_nights integer;
  v_reserved integer;
  v_booking_id uuid;
begin
  v_camper_id := auth.uid();

  if v_camper_id is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.profiles
    where id = v_camper_id
      and role = 'camper'::public.user_role
      and status = 'active'::public.account_status
  ) then
    raise exception 'Active camper account required'
      using errcode = '42501';
  end if;

  if p_check_in is null
     or p_check_out is null
     or p_check_in < public.vn_today()
     or p_check_out <= p_check_in
     or p_check_out - p_check_in > 366
     or p_guests is null
     or p_guests < 1 then
    raise exception 'Invalid booking dates or guest count'
      using errcode = '22023';
  end if;

  if coalesce(btrim(p_contact_name), '') = ''
     or coalesce(btrim(p_contact_phone), '') = ''
     or coalesce(btrim(p_contact_email), '') = '' then
    raise exception 'Contact details are required'
      using errcode = '22023';
  end if;

  select base_price_vnd, max_capacity
    into v_price, v_max_capacity
    from public.campsites
   where id = p_campsite_id
     and listing_status = 'listed'
     and is_active = true
   for share;

  if not found then
    raise exception 'Campsite unavailable'
      using errcode = 'P0002';
  end if;

  if p_guests > v_max_capacity then
    raise exception 'Guest count exceeds campsite capacity'
      using errcode = '22023';
  end if;

  v_nights := p_check_out - p_check_in;

  insert into public.campsite_day_inventory (
    campsite_id, day, capacity
  )
  select p_campsite_id, d::date, v_max_capacity
    from generate_series(
      p_check_in,
      p_check_out - 1,
      interval '1 day'
    ) d
  on conflict (campsite_id, day) do nothing;

  perform 1
    from public.campsite_day_inventory
   where campsite_id = p_campsite_id
     and day >= p_check_in
     and day < p_check_out
   order by day
   for update;

  update public.campsite_day_inventory
     set booked = booked + p_guests
   where campsite_id = p_campsite_id
     and day >= p_check_in
     and day < p_check_out
     and not is_closed
     and booked + p_guests <= capacity;

  get diagnostics v_reserved = row_count;

  if v_reserved <> v_nights then
    raise exception 'Not enough places left for the dates you picked.'
      using errcode = 'P0001';
  end if;

  insert into public.bookings (
    campsite_id,
    camper_id,
    check_in,
    check_out,
    guests,
    total_price_vnd,
    contact_name,
    contact_phone,
    contact_email,
    arrival_window,
    gear,
    note
  )
  values (
    p_campsite_id,
    v_camper_id,
    p_check_in,
    p_check_out,
    p_guests,
    v_price * v_nights,
    btrim(p_contact_name),
    btrim(p_contact_phone),
    btrim(p_contact_email),
    p_arrival_window,
    p_gear,
    nullif(btrim(p_note), '')
  )
  returning id into v_booking_id;

  return v_booking_id;
end;
$$;

revoke all on function public.create_camper_booking(
  uuid, date, date, integer, text, text, text, text, text, text
) from public, anon;

grant execute on function public.create_camper_booking(
  uuid, date, date, integer, text, text, text, text, text, text
) to authenticated;
