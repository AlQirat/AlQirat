-- Admin-managed image for the homepage "Create Your Signature Scent" section.
-- Empty string = use the bundled default image. Safe to re-run.
alter table public.custom_perfume_settings
  add column if not exists homepage_image_url text not null default ''
  check (length(homepage_image_url) <= 2000);
