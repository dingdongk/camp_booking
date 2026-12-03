create table campsite_search_chunks (
  id uuid primary key default gen_random_uuid(), -- also the Vector Search dataObject id
  campsite_id uuid not null references campsites (id) on delete cascade,
  segment_type text check (segment_type is null or length(trim(segment_type)) > 0),
  section_key text not null check (length(trim(section_key)) > 0),