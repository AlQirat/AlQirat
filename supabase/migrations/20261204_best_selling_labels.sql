-- "Special Edition" was renamed to "Best Selling Fragrances" (name and URL /best-selling-fragrances).
-- The code and old-URL redirect ship with the app; this keeps the editable content rows in step.
-- Only rows still carrying the old values are touched, so it never overwrites later admin edits. Safe to re-run.

update public.categories
set redirect_url = '/best-selling-fragrances'
where redirect_url = '/special-editions';

update public.hero_slides
set title = 'Best Selling Fragrances',
    subtitle = 'Our most loved fragrances, chosen by our customers.',
    cta_label = 'Shop Best Selling',
    cta_href = '/best-selling-fragrances',
    updated_at = now()
where cta_href = '/special-editions';
