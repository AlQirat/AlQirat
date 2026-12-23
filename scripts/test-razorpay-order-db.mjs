// Online checkout against the real database functions: a pending Razorpay order is reused only while it matches the cart.
// Runs in one transaction that is always rolled back and never calls Razorpay.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import pg from "pg";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
const client = new pg.Client({ connectionString: process.env.DATABASE_URL || process.env.Direct_connection_str, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 10000 });
const query = async (sql, values) => (await client.query(sql, values)).rows;
const user = randomUUID();
let passed = 0;
const ok = (label) => { passed += 1; console.log(`ok  ${label}`); };

try {
  await client.connect();
  await client.query("begin");
  await client.query("set local statement_timeout = '15s'");
  await client.query("set local lock_timeout = '3s'");
  await client.query(fs.readFileSync(new URL("../supabase/migrations/20261223_razorpay_refresh_changed_cart.sql", import.meta.url), "utf8"));

  const email = `razorpay-${user}@example.com`;
  await client.query("insert into auth.users (id,email,raw_user_meta_data) values ($1,$2,'{}')", [user, email]);
  await client.query("insert into public.customers (auth_user_id,full_name,email,phone) values ($1,'Payment Test',$2,'9000000000') on conflict (auth_user_id) do nothing", [user, email]);
  const [{ id: address }] = await query("insert into public.delivery_addresses (auth_user_id,label,recipient_name,phone,address_line_1,city,state,postal_code,country,is_default) values ($1,'Default','Payment Test','9000000000','Test street 1','Indore','Madhya Pradesh','452001','India',true) returning id", [user]);
  await client.query("update public.delivery_settings set free_shipping_threshold = 0, standard_shipping_amount = 0");

  const [offer] = await query("update public.combo_offers set combo_price=799, bundle_quantity=3, min_quantity=1, require_full_sets=false, is_active=true where collection='attar' and lower(size_label)='6ml' returning id");
  assert.ok(offer, "6ml attar combo exists");
  const [attar] = await query("insert into public.products (name,slug,short_description,price,stock_quantity,image_url,variants,collection,is_active) values ('Test Attar',$1,'Test',320,20,'/x.png',$2,'attar',true) returning id", [`test-attar-${randomUUID()}`, JSON.stringify([{ size: "6ml", price: 320, stock: 20 }])]);
  const perfumeSlug = `test-perfume-${randomUUID()}`;
  await client.query("insert into public.products (name,slug,short_description,price,stock_quantity,image_url,variants,is_active) values ('Test Perfume',$1,'Test',500,20,'/x.png',$2,true)", [perfumeSlug, JSON.stringify([{ size: "50ml", price: 500, stock: 10 }, { size: "100ml", price: 500, stock: 10 }])]);

  await client.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [user, JSON.stringify({ sub: user, role: "authenticated" })]);
  await client.query("set local role authenticated");
  const saveCart = (attars, perfumeSize = null) => query("select public.save_customer_cart_v2($1::jsonb,$2::jsonb)", [
    JSON.stringify(perfumeSize ? [{ slug: perfumeSlug, quantity: 1, variant_size: perfumeSize }] : []),
    JSON.stringify(attars ? [{ offer_id: offer.id, product_id: attar.id, quantity: attars }] : []),
  ]);
  const prepare = async () => (await query("select public.prepare_customer_razorpay_order($1) as result", [address]))[0].result;
  const attach = async (order) => {
    const razorpayId = `order_${randomUUID().replaceAll("-", "").slice(0, 14)}`;
    await query("select public.set_customer_razorpay_order_id($1,$2)", [order.order_id, razorpayId]);
    return razorpayId;
  };
  const read = async (order) => (await query("select status,payment_status,total,(select sum(quantity)::integer from public.order_items where order_id=orders.id) as units from public.orders where id=$1", [order.order_id]))[0];

  await saveCart(1);
  const one = await prepare();
  assert.equal(one.amount, 32000);
  const oneRazorpayId = await attach(one);
  await saveCart(1);
  const again = await prepare();
  assert.deepEqual([again.order_id, again.razorpay_order_id, again.amount], [one.order_id, oneRazorpayId, 32000]);
  ok("unchanged cart reuses the same order (₹320)");

  await saveCart(3);
  const three = await prepare();
  assert.notEqual(three.order_id, one.order_id);
  assert.deepEqual([three.amount, three.razorpay_order_id], [79900, null]);
  assert.equal((await read(three)).units, 3);
  assert.deepEqual([(await read(one)).status, (await read(one)).payment_status], ["cancelled", "failed"]);
  ok("cart changed 1 -> 3: new order for ₹799, old one cancelled");
  const threeRazorpayId = await attach(three);

  await saveCart(1);
  const back = await prepare();
  assert.equal(back.amount, 32000);
  assert.ok(![one.order_id, three.order_id].includes(back.order_id));
  ok("cart changed 3 -> 1: new order for ₹320");

  await saveCart(0, "50ml");
  const small = await prepare();
  await saveCart(0, "100ml");
  const large = await prepare();
  assert.equal(small.amount, large.amount);
  assert.notEqual(small.order_id, large.order_id);
  await saveCart(0, "100ml");
  assert.equal((await prepare()).order_id, large.order_id);
  ok("same amount but another size: new order; unchanged regular item: reused");

  await query("update public.delivery_addresses set address_line_1='New street 9' where id=$1", [address]);
  const moved = await prepare();
  assert.notEqual(moved.order_id, large.order_id);
  assert.equal((await query("select shipping_address->>'address_line_1' as line from public.orders where id=$1", [moved.order_id]))[0].line, "New street 9");
  ok("changed address: new order with the new address");

  await client.query("reset role");
  const pending = await query("select id from public.orders where cart_id=(select cart_id from public.orders where id=$1) and status='pending'", [moved.order_id]);
  assert.deepEqual(pending.map((row) => row.id), [moved.order_id]);
  ok("only one pending order per cart");

  const stock = async () => Number((await query("select variants->0->>'stock' as stock from public.products where id=$1", [attar.id]))[0].stock);
  const before = await stock();
  await query("select public.mark_razorpay_payment($1,'pay_testlate1')", [threeRazorpayId]);
  const late = await read(three);
  assert.deepEqual([late.status, late.payment_status, Number(late.total), late.units], ["confirmed", "paid", 799, 3]);
  assert.equal(await stock(), before - 3);
  await query("select public.mark_razorpay_payment($1,'pay_testlate1')", [threeRazorpayId]);
  assert.equal(await stock(), before - 3);
  ok("late payment on a replaced order is confirmed once, with its own items and stock");

  console.log(`${passed} checks passed. Everything rolled back.`);
} catch (error) {
  console.error("FAILED:", error.message);
  process.exitCode = 1;
} finally {
  await client.query("rollback").catch(() => {});
  await client.end().catch(() => {});
}
