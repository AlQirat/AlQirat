-- Admin-managed photos for the homepage "Join the Al Qirat Family" gallery (6 fixed slots).
-- A missing row means the bundled default photo is shown. Safe to re-run.
create table if not exists public.social_gallery_tiles (
  position smallint primary key check (position between 1 and 6),
  image_url text not null check (length(image_url) between 1 and 2000),
  updated_at timestamptz not null default now()
);

drop trigger if exists social_gallery_tiles_set_updated_at on public.social_gallery_tiles;
create trigger social_gallery_tiles_set_updated_at before update on public.social_gallery_tiles for each row execute function public.set_updated_at();

-- Read and written only through the server (service role): row level security on, no public access.
alter table public.social_gallery_tiles enable row level security;
revoke all on public.social_gallery_tiles from anon, authenticated;
