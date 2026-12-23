-- Online checkout: reuse the pending Razorpay order only while it still matches the cart, amount and address.
-- Before, a customer who closed Razorpay, changed the cart and paid again was charged for the old cart.
-- A replaced order is cancelled, not deleted: if a payment for it still arrives (for example from another tab),
-- mark_razorpay_payment finds it by its Razorpay id and confirms it, so no payment is lost.
-- Safe to re-run.

create or replace function public.prepare_customer_razorpay_order(p_address_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  current_customer public.customers%rowtype;
  selected_address public.delivery_addresses%rowtype;
  address_snapshot jsonb;
  active_cart_id uuid;
  existing_order public.orders%rowtype;
  existing_items jsonb;
  cart_lines jsonb;
  created_order_id uuid;
  created_order_number text;
  calculated_subtotal numeric(12, 2);
  calculated_regular_subtotal numeric(12, 2);
  calculated_discount numeric(12, 2);
  calculated_shipping numeric(12, 2);
  free_shipping_threshold numeric(12, 2) := 999;
  standard_shipping_amount numeric(12, 2) := 90;
begin
  if current_user_id is null then raise exception 'Authentication is required.'; end if;
  select * into current_customer from public.customers where auth_user_id = current_user_id for update;
  if not found then raise exception 'Customer profile was not found.'; end if;
  select * into selected_address from public.delivery_addresses where id = p_address_id and auth_user_id = current_user_id;
  if not found then raise exception 'Delivery address was not found.'; end if;
  select carts.id into active_cart_id from public.carts where carts.auth_user_id = current_user_id and carts.status = 'active' for update;
  if active_cart_id is null then raise exception 'Your cart is empty.'; end if;

  perform public.validate_customer_cart(active_cart_id);
  select totals.regular_subtotal, totals.subtotal, totals.discount_amount
  into calculated_regular_subtotal, calculated_subtotal, calculated_discount
  from public.customer_cart_totals(active_cart_id) as totals;
  select settings.free_shipping_threshold, settings.standard_shipping_amount into free_shipping_threshold, standard_shipping_amount from public.delivery_settings as settings order by settings.updated_at desc limit 1;
  calculated_shipping := case when calculated_subtotal >= free_shipping_threshold then 0 else standard_shipping_amount end;
  address_snapshot := jsonb_build_object('recipient_name', selected_address.recipient_name, 'phone', selected_address.phone, 'address_line_1', selected_address.address_line_1, 'address_line_2', selected_address.address_line_2, 'city', selected_address.city, 'state', selected_address.state, 'postal_code', selected_address.postal_code, 'country', selected_address.country);

  select * into existing_order from public.orders where orders.cart_id = active_cart_id and orders.payment_method = 'razorpay' and orders.payment_status = 'pending' and orders.status = 'pending' for update;
  if found then
    -- Combo lines are identified by their offer; their size label is filled in by a trigger on order_items.
    select coalesce(jsonb_agg(line order by line), '[]'::jsonb) into existing_items
    from (
      select jsonb_build_array(items.product_id, items.combo_offer_id, case when items.combo_offer_id is null then items.variant_label end, items.quantity, items.line_total) as line
      from public.order_items as items where items.order_id = existing_order.id
    ) as saved;
    select coalesce(jsonb_agg(line order by line), '[]'::jsonb) into cart_lines
    from (
      select jsonb_build_array(items.product_id, null::uuid, items.variant_size, items.quantity, round(items.unit_price * items.quantity, 2)) as line
      from public.cart_items as items where items.cart_id = active_cart_id
      union all
      select jsonb_build_array(lines.product_id, lines.offer_id, null::text, lines.quantity, lines.line_total)
      from public.combo_cart_lines(active_cart_id) as lines
    ) as current_lines;

    if existing_items = cart_lines
      and existing_order.total = calculated_subtotal + calculated_shipping
      and existing_order.shipping_address = address_snapshot then
      return jsonb_build_object('order_id', existing_order.id, 'order_number', existing_order.order_number, 'razorpay_order_id', existing_order.razorpay_order_id, 'amount', round(existing_order.total * 100)::bigint, 'currency', 'INR');
    end if;

    update public.orders
    set status = 'cancelled',
        payment_status = 'failed',
        payment_failure_reason = 'Replaced by a new order because the cart or address changed before payment.',
        updated_at = now()
    where id = existing_order.id;
  end if;

  created_order_number := 'ALQ-' || to_char(clock_timestamp(), 'YYYYMMDD-HH24MISS') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5));

  insert into public.orders (order_number, customer_id, customer_email, shipping_address, cart_id, status, payment_status, payment_method, subtotal, discount_amount, shipping_amount, total)
  values (created_order_number, current_customer.id, current_customer.email, address_snapshot,
    active_cart_id, 'pending', 'pending', 'razorpay', calculated_subtotal, calculated_discount, calculated_shipping, calculated_subtotal + calculated_shipping
  ) returning id into created_order_id;

  insert into public.order_items (order_id, product_id, product_name, variant_label, unit_price, quantity, line_total)
  select created_order_id, products.id, products.name, cart_items.variant_size, cart_items.unit_price, cart_items.quantity, round(cart_items.unit_price * cart_items.quantity, 2)
  from public.cart_items join public.products on products.id = cart_items.product_id where cart_items.cart_id = active_cart_id;
  insert into public.order_items (order_id, product_id, product_name, variant_label, unit_price, quantity, line_total, combo_offer_id)
  select created_order_id, products.id, products.name, null, lines.effective_unit_price, lines.quantity, lines.line_total, lines.offer_id
  from public.combo_cart_lines(active_cart_id) as lines join public.products on products.id = lines.product_id;

  return jsonb_build_object('order_id', created_order_id, 'order_number', created_order_number, 'razorpay_order_id', null, 'amount', round((calculated_subtotal + calculated_shipping) * 100)::bigint, 'currency', 'INR');
end;
$$;

notify pgrst, 'reload schema';
