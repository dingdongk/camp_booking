alter table chat_messages drop column if exists extracted_filters;
alter table chat_messages add column if not exists campsite_ids uuid[];
alter table chat_sessions drop column if exists last_filters;
