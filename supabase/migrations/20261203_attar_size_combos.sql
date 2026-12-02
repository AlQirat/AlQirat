-- Size combos for attars: one combo offer per size (e.g. "6ml: any 3 for ₹799", "12ml: any 3 for ₹1299").
--  * an attar is eligible for a size combo when it has that size option (with a price and stock);
--  * the combo's order lines carry the size as variant_label, so the existing COD and Razorpay stock logic
--    deducts that size's stock automatically;
--  * the rules from 20261202_attar_combo.sql stay (attars are never sold singly, only complete sets).
-- Safe to re-run.

alter table public.combo_offers
  add column if not exists size_label text check (size_label is null or length(trim(size_label)) between 1 and 30);

-- Links attars to one attar combo offer. No size label = every attar (standard bottle, base price).
create or replace function public.sync_attar_offer_products(p_offer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  wanted_size text;
begin
  select lower(trim(size_label)) into wanted_size
  from public.combo_offers
  where id = p_offer_id and collection = 'attar';
  if not found then return; end if;

  insert into public.combo_offer_products (offer_id, product_id, unit_price, sort_order, is_active)
  select p_offer_id, products.id, coalesce(matched.price, products.price), 0, true
  from public.products
  left join lateral (
    select (variant.value ->> 'price')::numeric as price
    from jsonb_array_elements(coalesce(products.variants, '[]'::jsonb)) as variant(value)
    where lower(trim(variant.value ->> 'size')) = wanted_size
    limit 1
  ) as matched on true
  where products.collection = 'attar'
    and (wanted_size is null or wanted_size = '' or matched.price is not null)
  on conflict (offer_id, product_id) do update set unit_price = excluded.unit_price, is_active = true;

  if wanted_size is not null and wanted_size <> '' then
    update public.combo_offer_products as links
    set is_active = false
    where links.offer_id = p_offer_id
      and links.product_id in (
        select products.id from public.products
        where products.collection = 'attar'
          and not exists (
            select 1 from jsonb_array_elements(coalesce(products.variants, '[]'::jsonb)) as variant(value)
            where lower(trim(variant.value ->> 'size')) = wanted_size
          )
      );
  end if;
end;
$$;
revoke all on function public.sync_attar_offer_products(uuid) from public;

-- An attar was added or changed (price, sizes): refresh every attar offer.
create or replace function public.sync_attar_combo_products()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  attar_offer record;
begin
  if new.collection is distinct from 'attar' then return new; end if;
  for attar_offer in select id from public.combo_offers where collection = 'attar' loop
    perform public.sync_attar_offer_products(attar_offer.id);
  end loop;
  return new;
end;
$$;
revoke all on function public.sync_attar_combo_products() from public;

drop trigger if exists products_sync_attar_combo on public.products;
create trigger products_sync_attar_combo
after insert or update of price, collection, variants on public.products
for each row execute function public.sync_attar_combo_products();

-- An attar offer was created or its size changed: refresh its eligible attars.
create or replace function public.sync_attar_offer_on_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.collection = 'attar' then perform public.sync_attar_offer_products(new.id); end if;
  return new;
end;
$$;
revoke all on function public.sync_attar_offer_on_change() from public;

drop trigger if exists combo_offers_sync_attar on public.combo_offers;
create trigger combo_offers_sync_attar
after insert or update of size_label, collection on public.combo_offers
for each row execute function public.sync_attar_offer_on_change();

-- Combo order lines carry the offer's size, so stock is deducted from that size by the existing order functions.
create or replace function public.set_combo_order_item_size()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  offer_size text;
begin
  if new.combo_offer_id is not null and new.variant_label is null then
    select nullif(trim(size_label), '') into offer_size from public.combo_offers where id = new.combo_offer_id;
    if offer_size is not null then
      -- Use the exact spelling stored on the product's size option so the stock lookup matches.
      new.variant_label := coalesce((
        select variant.value ->> 'size'
        from public.products, jsonb_array_elements(coalesce(products.variants, '[]'::jsonb)) as variant(value)
        where products.id = new.product_id and lower(trim(variant.value ->> 'size')) = lower(offer_size)
        limit 1
      ), offer_size);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.set_combo_order_item_size() from public;

drop trigger if exists order_items_combo_size on public.order_items;
create trigger order_items_combo_size
before insert on public.order_items
for each row execute function public.set_combo_order_item_size();

-- The existing attar combo becomes the 6ml combo; a 12ml combo is added (switched off until its price is set in Admin).
update public.combo_offers
set size_label = '6ml',
    title = '6ml: Any 3 Attars for ₹' || trim(to_char(combo_price, 'FM999999990.##')),
    name = '6ml: Any 3 Attars for ₹' || trim(to_char(combo_price, 'FM999999990.##'))
where slug = 'attar-combo' and size_label is null;

insert into public.combo_offers (
  id, slug, name, title, subtitle, description, banner_image_url, mobile_banner_image_url,
  cta_label, cta_href, default_unit_price, combo_price, bundle_quantity, min_quantity,
  max_quantity, max_quantity_per_product, allow_same_product, allow_mixed_products,
  showcase_badge, showcase_heading, showcase_description, collection, require_full_sets, size_label, is_active
)
values (
  '80000000-0000-4000-8000-000000000003',
  'attar-combo-12ml',
  '12ml: Any 3 Attars for ₹1299',
  '12ml: Any 3 Attars for ₹1299',
  'Pick any 3 attars in 12ml at one special combo price.',
  'Our attars are sold as a combo. Mix different attars or repeat a favourite.',
  '/images/home/category-attars.jpg',
  '/images/home/category-attars.jpg',
  'Shop Attars',
  '/attars',
  699, 1299, 3, 3, 30, 30, true, true,
  'Attar Combo', '12ml: Any 3 Attars for ₹1299', 'Pick any 3 attars in 12ml at one special price.',
  'attar', true, '12ml', false
)
on conflict (slug) do nothing;

-- Link the eligible attars for every attar combo now.
select public.sync_attar_offer_products(id) from public.combo_offers where collection = 'attar';

-- validate_customer_cart: same as 20261202_attar_combo.sql, plus per-size stock for size combos.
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

  -- Size combos (e.g. 6ml x 3): each attar needs enough stock in that size.
  if exists (
    select 1
    from public.cart_combo_items as combo_items
    join public.combo_offers as offers on offers.id = combo_items.offer_id and nullif(trim(offers.size_label), '') is not null
    join public.products on products.id = combo_items.product_id
    where combo_items.cart_id = p_cart_id
      and coalesce((
        select (variant.value ->> 'stock')::integer
        from jsonb_array_elements(coalesce(products.variants, '[]'::jsonb)) as variant(value)
        where lower(trim(variant.value ->> 'size')) = lower(trim(offers.size_label))
        limit 1
      ), -1) < combo_items.quantity
  ) then
    raise exception 'One or more attars are unavailable in the requested size and quantity.';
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
      select combo_items.product_id, sum(combo_items.quantity)::integer as quantity
      from public.cart_combo_items as combo_items
      join public.combo_offers as offers on offers.id = combo_items.offer_id
      where combo_items.cart_id = p_cart_id and nullif(trim(offers.size_label), '') is null
      group by combo_items.product_id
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
