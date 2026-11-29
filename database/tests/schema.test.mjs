import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import fs from 'node:fs';
import assert from 'node:assert';

const db = new PGlite({ extensions: { pg_trgm } });

// Minimal Supabase stand-ins, including Supabase's default EXECUTE grants on new functions.
await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as
    $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  grant usage on schema auth, storage to anon, authenticated;
  grant execute on all functions in schema auth to anon, authenticated;
  alter default privileges in schema public grant execute on functions to anon, authenticated;
`);

await db.exec(fs.readFileSync(process.argv[2], 'utf8'));
await db.exec(`grant usage on schema public to anon, authenticated;
  grant all on all tables in schema public to authenticated; grant all on all sequences in schema public to authenticated;`);

const one = async (q, p) => (await db.query(q, p)).rows[0];
const fails = async (p, re) => { await assert.rejects(p, re); };
const mkUser = async (email, meta) =>
  (await one(`insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`, [email, meta])).id;
const as = async (uid, fn) => {
  await db.exec('begin');
  await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
  await db.exec('set local role authenticated');
  try { const r = await fn(); await db.exec('commit'); return r; }
  catch (e) { await db.exec('rollback'); throw e; }
};

// Vietnam time
assert.equal((await one(`select vn_today() = (now() at time zone 'Asia/Ho_Chi_Minh')::date ok`)).ok, true);

// Sign-up creates the profile; self sign-up can never be admin
const admin = await mkUser('admin@x.vn', { full_name: 'Admin', role: 'admin' });
const owner = await mkUser('owner@x.vn', { full_name: 'Owner', role: 'owner', business_name: 'Pine Hill' });
const owner2 = await mkUser('owner2@x.vn', { full_name: 'Owner 2', role: 'owner', business_name: 'Lake' });
const c1 = await mkUser('c1@x.vn', { full_name: 'Camper 1' });
const c2 = await mkUser('c2@x.vn', { full_name: 'Camper 2' });
assert.equal((await one(`select role from profiles where id=$1`, [admin])).role, 'camper');
assert.equal((await one(`select business_name from owner_profiles where user_id=$1`, [owner])).business_name, 'Pine Hill');
await db.query(`update profiles set role='admin' where id=$1`, [admin]);

// Campsites: RLS lets only owners create their own
const site = (await one(`insert into campsites
  (owner_id, name, province, address, latitude, longitude, category, base_price_vnd, max_capacity, listing_status)
  values ($1,'Pine Hill','Lam Dong','Tuyen Lam',11.88,108.40,'forest_mountain',650000,10,'listed') returning id`, [owner])).id;
await db.query(`insert into campsite_amenities select $1, id from amenities where name in ('Toilets','Family friendly')`, [site]);
await fails(as(c1, () => db.query(`insert into campsites (owner_id,name,province,address,latitude,longitude,category,base_price_vnd,max_capacity)
  values ($1,'x','x','x',1,1,'lakeside',1,1)`, [c1])), /row-level security/);

// Capacity: day inventory + conditional update + check constraint
const reserve = (from, n, guests) => db.query(`
  insert into campsite_day_inventory (campsite_id, day, capacity)
  select $1, d::date, c.max_capacity from campsites c, generate_series($2::date, $2::date + ($3::int - 1), interval '1 day') d
   where c.id = $1 on conflict do nothing;
  `.replace(/\$2/g, `'${from}'`).replace(/\$3/g, String(n)).replace(/\$1/g, `'${site}'`))
  .then(() => db.query(`update campsite_day_inventory set booked = booked + $4
     where campsite_id = $1 and day >= $2 and day < $2::date + $3::int and not is_closed and booked + $4 <= capacity`,
     [site, from, n, guests]))
  .then((r) => r.affectedRows === n);
const day = (await one(`select (vn_today() + 10)::text d`)).d;
assert.equal(await reserve(day, 2, 6), true, '6 of 10 places');
assert.equal(await reserve(day, 2, 5), false, 'only 4 left: conditional update touches no row');
assert.equal(await reserve(day, 2, 4), true, 'exactly the last 4 places');
assert.equal(await reserve(day, 1, 1), false, 'full day');
await fails(db.query(`update campsite_day_inventory set booked = booked + 1 where campsite_id=$1 and day=$2`, [site, day]), /inventory_within_capacity/);
await fails(db.query(`update campsite_day_inventory set capacity = 5 where campsite_id=$1 and day=$2`, [site, day]), /inventory_within_capacity/);
await fails(db.query(`update campsite_day_inventory set is_closed = true where campsite_id=$1 and day=$2`, [site, day]), /inventory_closed_day_empty/);
await fails(db.query(`update campsite_day_inventory set booked = -1 where campsite_id=$1 and day=$2`, [site, day]), /check/);
let av = (await db.query(`select * from campsite_availability($1, $2::date, $2::date + 3)`, [site, day])).rows;
assert.deepEqual(av.map((r) => r.remaining), [0, 0, 10]);

// Bookings: integrity constraints (business rules live in the backend)
const book = (extra = '') => db.query(`insert into bookings
  (campsite_id, camper_id, check_in, check_out, guests, total_price_vnd, contact_name, contact_phone, contact_email ${extra ? ', ' + extra.split('=')[0] : ''})
  values ($1,$2,vn_today()+1, vn_today()+2, 2, 650000,'n','p','e' ${extra ? ', ' + extra.split('=')[1] : ''}) returning id, ref`, [site, c1]);
const b1 = (await book()).rows[0];
assert.match(b1.ref, /^VC-\d{4}-0001$/);
await fails(db.query(`insert into bookings (campsite_id,camper_id,check_in,check_out,guests,total_price_vnd,contact_name,contact_phone,contact_email)
  values ($1,$2,vn_today()+2,vn_today()+1,1,0,'n','p','e')`, [site, c1]), /check/);
await fails(db.query(`update bookings set status='rejected' where id=$1`, [b1.id]), /bookings_rejection_has_reason/);
await fails(db.query(`update bookings set status='cancelled' where id=$1`, [b1.id]), /bookings_cancel_recorded/);
await db.query(`update bookings set status='cancelled', cancelled_at=now(), cancel_reason='no_show' where id=$1`, [b1.id]);

// RLS on bookings: campers only see their own
await book();
await db.query(`insert into bookings (campsite_id,camper_id,check_in,check_out,guests,total_price_vnd,contact_name,contact_phone,contact_email)
  values ($1,$2,vn_today()+3,vn_today()+4,1,650000,'n','p','e')`, [site, c2]);
assert.equal((await as(c2, () => one(`select count(*)::int n from bookings`))).n, 1, 'c2 sees only own booking');
assert.equal((await as(owner, () => one(`select count(*)::int n from bookings`))).n, 3, 'owner sees bookings of own campsite');
assert.equal((await as(owner2, () => one(`select count(*)::int n from bookings`))).n, 0, 'other owner sees none');

// Reviews: one per booking, flag needs a reason, owner of the campsite may update (flag)
const done = (await one(`insert into bookings (campsite_id,camper_id,check_in,check_out,guests,total_price_vnd,status,contact_name,contact_phone,contact_email)
  values ($1,$2,vn_today()-3,vn_today()-1,1,1300000,'completed','n','p','e') returning id`, [site, c1])).id;
const review = () => db.query(`insert into reviews (booking_id, campsite_id, author_id, rating, cleanliness, infrastructure, body)
  values ($1,$2,$3,5,5,4,'Lovely pine forest')`, [done, site, c1]);
await review();
await fails(review(), /duplicate key/);
await fails(db.query(`update reviews set is_flagged = true`), /reviews_flag_has_reason/);
await as(owner, () => db.query(`update reviews set is_flagged = true, flag_reason = 'Not a real stay'`));
assert.equal((await as(owner2, () => db.query(`update reviews set is_flagged = false`))).affectedRows, 0, 'other owner cannot touch it');
await fails(db.query(`update reviews set rating = 6`), /check/);

// Verification: one pending request per campsite; rejection needs a reason
await db.query(`insert into verification_requests (campsite_id, submitted_by) values ($1,$2)`, [site, owner]);
await fails(db.query(`insert into verification_requests (campsite_id, submitted_by) values ($1,$2)`, [site, owner]), /duplicate key/);
await fails(db.query(`update verification_requests set status='rejected'`), /check/);
await as(owner, () => db.query(`update verification_requests set status='approved'`));
assert.equal((await one(`select status from verification_requests`)).status, 'pending', 'owner cannot approve (RLS)');
await db.query(`update verification_requests set status='approved', reviewed_by=$1, reviewed_at=now()`, [admin]);
await db.query(`update campsites set active_confirmed_at = now() where id=$1`, [site]);
const pc = await one(`select is_verified, facilities from public_campsites where id=$1`, [site]);
assert.equal(pc.is_verified, true);
assert.deepEqual(pc.facilities, ['Toilets']);

// updated_at is maintained
const before = (await one(`select updated_at from campsites where id=$1`, [site])).updated_at;
await db.query(`select pg_sleep(0.01)`);
await db.query(`update campsites set name='Pine Hill 2' where id=$1`, [site]);
assert.ok((await one(`select updated_at from campsites where id=$1`, [site])).updated_at > before);

// Chat privacy
const s1 = await as(c1, () => one(`insert into chat_sessions (user_id) values ($1) returning id`, [c1]));
await fails(db.query(`insert into chat_messages (session_id, user_id, role, content) values ($1,$2,'user','x')`, [s1.id, c2]), /foreign key/);
assert.equal((await as(admin, () => one(`select count(*)::int n from chat_sessions`))).n, 0, 'admin cannot read chats');

// AI tool role: public surface only
await db.exec('begin; set local role ai_tool_reader;');
assert.equal((await one(`select count(*)::int n from public_campsites`)).n, 1);
assert.equal((await db.query(`select * from campsite_availability($1, vn_today(), vn_today() + 2)`, [site])).rows.length, 2);
await fails(db.query(`select * from bookings`), /permission denied/);
await db.exec('rollback');

// anon gets no rights on the project's functions, despite Supabase's default grants
// (functions that belong to extensions such as pg_trgm are left alone)
const anonCalls = (await db.query(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
    and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')`)).rows;
assert.deepEqual(anonCalls, [], 'anon can execute: ' + anonCalls.map((r) => r.proname).join(', '));
for (const t of ['apply_occupancy', 'close_finished_bookings', 'bookings_before_write']) {
  assert.equal((await one(`select count(*)::int n from pg_proc where proname = $1`, [t])).n, 0, `${t} must not exist`);
}

console.log('ALL TESTS PASSED');
