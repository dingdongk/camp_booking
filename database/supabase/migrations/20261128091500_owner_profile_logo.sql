-- WP14: owner business logo, stored in the existing public 'campsite-photos' bucket at
-- '<owner user id>/logo.<ext>', which the storage_upload_own policy already permits.
alter table owner_profiles add column logo_path text;
