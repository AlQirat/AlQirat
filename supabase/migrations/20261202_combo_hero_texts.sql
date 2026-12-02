-- Editable hero texts for combo pages (used by the attar combo; empty = built-in default text). Safe to re-run.
alter table public.combo_offers
  add column if not exists hero_eyebrow text check (hero_eyebrow is null or length(hero_eyebrow) <= 160),
  add column if not exists hero_button_label text check (hero_button_label is null or length(hero_button_label) <= 60);

notify pgrst, 'reload schema';
