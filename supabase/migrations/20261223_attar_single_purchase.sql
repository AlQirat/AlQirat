-- Attars can be bought singly at their own price; every complete set still gets the combo price.
-- Example (6ml): 1 = ₹320, 2 = ₹640, 3 = ₹799, 4 = ₹799 + ₹320.
-- combo_cart_lines already prices extra units at the attar's own price, so only the offer rules change.
-- Safe to re-run.

update public.combo_offers
set min_quantity = 1,
    require_full_sets = false,
    updated_at = now()
where collection = 'attar'
  and (min_quantity <> 1 or require_full_sets);

update public.combo_offers
set description = 'Buy one attar at its own price, or mix and match a set for the special combo price.',
    updated_at = now()
where collection = 'attar'
  and description = 'Our attars are sold as a combo. Mix different attars or repeat a favourite.';
