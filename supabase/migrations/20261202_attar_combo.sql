-- Attars are sold only as a combo (default: any 3 for ₹799), managed from Admin > Attar Combo.
-- Re-uses the existing multi-offer combo tables: cart_combo_items / combo_cart_lines already work per offer.
-- Safe to re-run.

alter table public.combo_offers
  add column if not exists collection text check (collection is null or collection in ('special-edition', 'gift-set', 'attar')),
  add column if not exists require_full_sets boolean not null default false;

insert into public.combo_offers (
  id, slug, name, title, subtitle, description, banner_image_url, mobile_banner_image_url,
  cta_label, cta_href, default_unit_price, combo_price, bundle_quantity, min_quantity,
  max_quantity, max_quantity_per_product, allow_same_product, allow_mixed_products,
  showcase_badge, showcase_heading, showcase_description, collection, require_full_sets, is_active
)
values (
  '80000000-0000-4000-8000-000000000002',
  'attar-combo',
  'Attar Combo',
  'Any 3 Attars for ₹799',
  'Pick any 3 attars of your choice at one special combo price.',
  'Our attars are sold as a combo. Mix different attars or repeat a favourite.',
  '/images/home/category-attars.jpg',
  '/images/home/category-attars.jpg',
  'Shop Attars',
  '/attars',
  299, 799, 3, 3, 30, 30, true, true,
  'Attar Combo', 'Any 3 Attars for ₹799', 'Pick any 3 attars of your choice at one special price.',
  'attar', true, true
)
on conflict (slug) do nothing;

-- Every active attar is eligible for the attar combo automatically (price follows the attar's own price).
-- Hide an attar from the combo by deactivating it in Admin > Attar.
create or replace function public.sync_attar_combo_products()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  attar_offer_id uuid;
begin
  if new.collection is distinct from 'attar' then return new; end if;
  select id into attar_offer_id from public.combo_offers where slug = 'attar-combo';
  if attar_offer_id is null then return new; end if;
  insert into public.combo_offer_products (offer_id, product_id, unit_price, sort_order, is_active)
  values (
    attar_offer_id, new.id, new.price,
    (select count(*)::integer from public.combo_offer_products where offer_id = attar_offer_id),
    true
  )
  on conflict (offer_id, product_id) do update set unit_price = excluded.unit_price;
  return new;
end;
$$;
revoke all on function public.sync_attar_combo_products() from public;

drop trigger if exists products_sync_attar_combo on public.products;
create trigger products_sync_attar_combo
after insert or update of price, collection on public.products
for each row execute function public.sync_attar_combo_products();

-- Backfill: existing attars.
insert into public.combo_offer_products (offer_id, product_id, unit_price, sort_order, is_active)
select offers.id, products.id, products.price,
  (row_number() over (order by products.created_at, products.id) - 1)::integer, true
from public.combo_offers as offers
join public.products on products.collection = 'attar'
where offers.slug = 'attar-combo'
on conflict (offer_id, product_id) do nothing;

-- Same function as 20261029_combo_offers.sql, plus two rules:
--   1. attars can never be bought as single cart items (combo only);
--   2. an offer with require_full_sets only accepts complete sets (e.g. 3, 6, 9 attars).
create or replace function public.validate_customer_cart(p_cart_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  combo_row record;
begin
  if p_cart_id is null then raise exception 'Your cart is empty.'; end if;

  if not exists (select 1 from public.carts where id = p_cart_id and status = 'active') then
    raise exception 'Your cart is empty.';
  end if;

  if exists (
    select 1
    from public.cart_items as items
    join public.products on products.id = items.product_id
    where items.cart_id = p_cart_id and products.collection = 'attar'
  ) then
    raise exception 'Attars are sold only as a combo set. Please choose your attars on the Attars page.';
  end if;

  if exists (
    select 1
    from public.cart_items as items
    join public.products on products.id = items.product_id
    where items.cart_id = p_cart_id
      and (
        not products.is_active
        or items.unit_price is null
        or (items.variant_size is null and products.stock_quantity < items.quantity)
        or (
          items.variant_size is not null
          and coalesce((
            select (variant.value ->> 'stock')::integer
            from jsonb_array_elements(products.variants) as variant(value)
            where variant.value ->> 'size' = items.variant_size
            limit 1
          ), -1) < items.quantity
        )
      )
  ) then
    raise exception 'One or more products are unavailable in the requested quantity.';
  end if;

  if exists (
    select 1
    from public.cart_combo_items as combo_items
    left join public.combo_offers as offers on offers.id = combo_items.offer_id and offers.is_active
    left join public.combo_offer_products as offer_products
      on offer_products.offer_id = combo_items.offer_id
      and offer_products.product_id = combo_items.product_id
      and offer_products.is_active
    left join public.products on products.id = combo_items.product_id and products.is_active
    where combo_items.cart_id = p_cart_id
      and (
        offers.id is null or offer_products.product_id is null or products.id is null
        or (offers.collection is not null and products.collection is distinct from offers.collection)
      )
  ) then
    raise exception 'The combo offer or one of its products changed. Please refresh and select your products again.';
  end if;

  for combo_row in
    select
      offers.id as offer_id,
      offers.bundle_quantity,
      offers.min_quantity,
      offers.max_quantity,
      offers.max_quantity_per_product,
      offers.allow_same_product,
      offers.allow_mixed_products,
      offers.require_full_sets,
      sum(combo_items.quantity)::integer as total_quantity
    from public.cart_combo_items as combo_items
    join public.combo_offers as offers on offers.id = combo_items.offer_id and offers.is_active
    where combo_items.cart_id = p_cart_id
    group by offers.id, offers.bundle_quantity, offers.min_quantity, offers.max_quantity,
      offers.max_quantity_per_product, offers.allow_same_product, offers.allow_mixed_products, offers.require_full_sets
  loop
    if combo_row.total_quantity < combo_row.min_quantity or combo_row.total_quantity > combo_row.max_quantity then
      raise exception 'The combo selection must contain between % and % items.', combo_row.min_quantity, combo_row.max_quantity;
    end if;
    if combo_row.require_full_sets and mod(combo_row.total_quantity, combo_row.bundle_quantity) <> 0 then
      raise exception 'Please choose items in complete sets of %.', combo_row.bundle_quantity;
    end if;
    if not combo_row.allow_same_product and exists (
      select 1 from public.cart_combo_items
      where cart_id = p_cart_id and offer_id = combo_row.offer_id and quantity > 1
    ) then
      raise exception 'This combo does not allow repeated items.';
    end if;
    if not combo_row.allow_mixed_products and (
      select count(*) from public.cart_combo_items
      where cart_id = p_cart_id and offer_id = combo_row.offer_id
    ) > 1 then
      raise exception 'This combo allows only one product.';
    end if;
    if exists (
      select 1 from public.cart_combo_items
      where cart_id = p_cart_id and offer_id = combo_row.offer_id
        and quantity > combo_row.max_quantity_per_product
    ) then
      raise exception 'One item exceeds the maximum allowed quantity for this combo.';
    end if;
  end loop;

  if exists (
    with requested as (
      select product_id, sum(quantity)::integer as quantity
      from public.cart_combo_items
      where cart_id = p_cart_id
      group by product_id
      union all
      select product_id, sum(quantity)::integer
      from public.cart_items
      where cart_id = p_cart_id and variant_size is null
      group by product_id
    ), totals as (
      select product_id, sum(quantity)::integer as quantity
      from requested group by product_id
    )
    select 1
    from totals
    join public.products on products.id = totals.product_id
    where products.stock_quantity < totals.quantity
  ) then
    raise exception 'One or more products are unavailable in the requested quantity.';
  end if;

  if not exists (select 1 from public.cart_items where cart_id = p_cart_id)
    and not exists (select 1 from public.cart_combo_items where cart_id = p_cart_id) then
    raise exception 'Your cart is empty.';
  end if;
end;
$$;

revoke all on function public.validate_customer_cart(uuid) from public;

notify pgrst, 'reload schema';
