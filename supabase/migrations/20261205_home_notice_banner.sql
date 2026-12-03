-- Admin-managed notice banner (scam alert) on the homepage. Single row; empty URL = bundled default image.
-- Safe to re-run.
create table if not exists public.home_notice_banner (
  id boolean primary key default true check (id),
  image_url text not null default '' check (length(image_url) <= 2000),
  mobile_image_url text not null default '' check (length(mobile_image_url) <= 2000),
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

drop trigger if exists home_notice_banner_set_updated_at on public.home_notice_banner;
create trigger home_notice_banner_set_updated_at before update on public.home_notice_banner for each row execute function public.set_updated_at();

-- Read and written only through the server (service role): row level security on, no public access.
alter table public.home_notice_banner enable row level security;
revoke all on public.home_notice_banner from anon, authenticated;
