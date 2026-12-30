import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import fs from 'node:fs';
import assert from 'node:assert';

const db = new PGlite({ extensions: { pg_trgm } });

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

await db.exec(fs.readFileSync('supabase/migrations/20261123000000_initial_schema.sql', 'utf8'));
await db.exec(fs.readFileSync('supabase/migrations/20261202090000_campsite_search_chunks.sql', 'utf8'));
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
const hash = (n) => n.toString(16).padStart(64, '0');

const owner = await mkUser('owner@x.vn', { full_name: 'Owner', role: 'owner', business_name: 'Pine Hill' });
const camper = await mkUser('c1@x.vn', { full_name: 'Camper' });
const site = (await one(`insert into campsites
  (owner_id, name, province, address, latitude, longitude, category, base_price_vnd, max_capacity, listing_status)
  values ($1,'Pine Hill','Lam Dong','Tuyen Lam',11.88,108.40,'forest_mountain',650000,10,'listed') returning id`, [owner])).id;

const chunk1 = (await one(`insert into campsite_search_chunks
  (campsite_id, section_key, chunk_index, content, embedding_text, embedding_input_hash)
  values ($1,'overview',0,'Pine Hill, forest_mountain','Pine Hill forest_mountain',$2) returning id`,
  [site, hash(1)])).id;
await db.query(`insert into campsite_search_chunks
  (campsite_id, section_key, chunk_index, content, embedding_text, embedding_input_hash)
  values ($1,'description',0,'A quiet forest camp.','A quiet forest camp.',$2)`, [site, hash(2)]);
assert.equal((await one(`select count(*)::int n from campsite_search_chunks where campsite_id=$1`, [site])).n, 2);

await fails(db.query(`insert into campsite_search_chunks
  (campsite_id, section_key, chunk_index, content, embedding_text, embedding_input_hash)
  values ($1,'overview',0,'dup','dup',$2)`, [site, hash(3)]), /duplicate key/);

await fails(db.query(`insert into campsite_search_chunks
  (campsite_id, section_key, chunk_index, content, embedding_text, embedding_input_hash)
  values ($1,'  ',1,'c','c',$2)`, [site, hash(4)]), /check/);
await fails(db.query(`insert into campsite_search_chunks
  (campsite_id, section_key, chunk_index, content, embedding_text, embedding_input_hash)
  values ($1,'facilities',1,'  ','c',$2)`, [site, hash(5)]), /check/);
await fails(db.query(`insert into campsite_search_chunks
  (campsite_id, section_key, chunk_index, content, embedding_text, embedding_input_hash)
  values ($1,'facilities',1,'c','  ',$2)`, [site, hash(6)]), /check/);
await fails(db.query(`insert into campsite_search_chunks
  (campsite_id, section_key, chunk_index, content, embedding_text, embedding_input_hash)
  values ($1,'facilities',-1,'c','c',$2)`, [site, hash(7)]), /check/);
await fails(db.query(`insert into campsite_search_chunks
  (campsite_id, section_key, chunk_index, content, embedding_text, embedding_input_hash)
  values ($1,'facilities',1,'c','c','not-a-hash')`, [site]), /check/);

await db.query(`insert into campsite_search_chunks
  (campsite_id, section_key, chunk_index, content, embedding_text, embedding_input_hash, segment_type)
  values ($1,'facilities',0,'Toilets','Toilets',$2,'whatever label')`, [site, hash(8)]);

assert.equal((await one(`select indexed_at, indexed_hash from campsite_search_chunks where id=$1`, [chunk1])).indexed_at, null);
await db.query(`update campsite_search_chunks set indexed_hash = embedding_input_hash, indexed_at = now() where id=$1`, [chunk1]);
assert.notEqual((await one(`select indexed_at from campsite_search_chunks where id=$1`, [chunk1])).indexed_at, null);

const before = (await one(`select updated_at from campsite_search_chunks where id=$1`, [chunk1])).updated_at;
await db.query(`select pg_sleep(0.01)`);
await db.query(`update campsite_search_chunks set content = 'Pine Hill, forest_mountain camp' where id=$1`, [chunk1]);
assert.ok((await one(`select updated_at from campsite_search_chunks where id=$1`, [chunk1])).updated_at > before);

await db.query(`delete from campsites where id=$1`, [site]);
assert.equal((await one(`select count(*)::int n from campsite_search_chunks where campsite_id=$1`, [site])).n, 0);

const site2 = (await one(`insert into campsites
  (owner_id, name, province, address, latitude, longitude, category, base_price_vnd, max_capacity, listing_status)
  values ($1,'Lake Camp','Vung Tau','Ho Tram',10.3,107.3,'lakeside',500000,20,'listed') returning id`, [owner])).id;
await db.query(`insert into campsite_search_chunks
  (campsite_id, section_key, chunk_index, content, embedding_text, embedding_input_hash)
  values ($1,'overview',0,'Lake Camp','Lake Camp',$2)`, [site2, hash(9)]);
assert.equal((await as(owner, () => one(`select count(*)::int n from campsite_search_chunks`))).n, 0, 'owner cannot read raw chunks via RLS');
await fails(as(camper, () => db.query(`insert into campsite_search_chunks
  (campsite_id, section_key, chunk_index, content, embedding_text, embedding_input_hash)
  values ($1,'overview',1,'x','x',$2)`, [site2, hash(10)])), /row-level security|permission denied/);

console.log('ALL TESTS PASSED');
