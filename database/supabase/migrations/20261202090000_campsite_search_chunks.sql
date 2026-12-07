
create table campsite_search_chunks (
  id uuid primary key default gen_random_uuid(), -- also the Vector Search dataObject id
  campsite_id uuid not null references campsites (id) on delete cascade,
  segment_type text check (segment_type is null or length(trim(segment_type)) > 0),
  section_key text not null check (length(trim(section_key)) > 0),
  chunk_index integer not null check (chunk_index >= 0),
  content text not null check (length(trim(content)) > 0),
  embedding_text text not null check (length(trim(embedding_text)) > 0),
  embedding_input_hash text not null check (embedding_input_hash ~ '^[a-f0-9]{64}$'), -- sha256 of embedding_text
  indexed_hash text check (indexed_hash is null or indexed_hash ~ '^[a-f0-9]{64}$'), -- input hash last indexed successfully
  indexed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campsite_id, section_key, chunk_index)
);
create index campsite_search_chunks_campsite_idx on campsite_search_chunks (campsite_id);

create trigger campsite_search_chunks_updated_at before update on campsite_search_chunks
  for each row execute function set_updated_at();


alter table campsite_search_chunks enable row level security;
