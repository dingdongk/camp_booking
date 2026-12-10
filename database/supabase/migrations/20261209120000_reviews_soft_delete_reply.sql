alter type review_status add value 'deleted';
alter table reviews add column owner_reply_text text;
