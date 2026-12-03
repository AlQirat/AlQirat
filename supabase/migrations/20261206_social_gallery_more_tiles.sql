-- Homepage gallery: up to 24 photos (was 6), each with an optional Instagram post link. Safe to re-run.
alter table public.social_gallery_tiles drop constraint if exists social_gallery_tiles_position_check;
alter table public.social_gallery_tiles add constraint social_gallery_tiles_position_check check (position between 1 and 24);

-- Empty image_url = a default photo (slots 1-6) that only has a link saved.
alter table public.social_gallery_tiles alter column image_url set default '';
alter table public.social_gallery_tiles drop constraint if exists social_gallery_tiles_image_url_check;
alter table public.social_gallery_tiles add constraint social_gallery_tiles_image_url_check check (length(image_url) <= 2000);

alter table public.social_gallery_tiles
  add column if not exists link_url text not null default ''
  check (length(link_url) <= 500);
