// Attar pricing against the real database functions: singles at their own price, complete sets at the combo price.
// Runs in one transaction that is always rolled back; no user, product, cart or order is left behind.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import pg from "pg";
import nextEnv from "@next/env";
import { calculateComboPricing } from "../lib/comboPricing.js";

nextEnv.loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
const client = new pg.Client({ connectionString: process.env.DATABASE_URL || process.env.Direct_connection_str, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 10000 });
const query = async (sql, values) => (await client.query(sql, values)).rows;
const user = randomUUID();
let passed = 0;

async function rejected(operation, pattern) {
  await client.query("savepoint expected");
  let failure;
  try { await operation(); } catch (error) { failure = error; }
  await client.query("rollback to savepoint expected");
  assert.match(failure?.message || "(no error)", pattern);
  passed += 1;
}

try {
  await client.connect();
  await client.query("begin");
  await client.query("set local statement_timeout = '15s'");
  await client.query("set local lock_timeout = '3s'");
  await client.query(fs.readFileSync(new URL("../supabase/migrations/20261223_attar_single_purchase.sql", import.meta.url), "utf8"));

  await client.query("insert into auth.users (id,email,raw_user_meta_data) values ($1,$2,'{}')", [user, `attar-${user}@example.com`]);
  await client.query("insert into public.customers (auth_user_id,full_name,email,phone) values ($1,'Attar Test',$2,'9000000000') on conflict (auth_user_id) do nothing", [user, `attar-${user}@example.com`]);
  const [{ id: address }] = await query("insert into public.delivery_addresses (auth_user_id,label,recipient_name,phone,address_line_1,city,state,postal_code,country,is_default) values ($1,'Default','Attar Test','9000000000','Test street 1','Indore','Madhya Pradesh','452001','India',true) returning id", [user]);
  await client.query("update public.delivery_settings set cod_enabled = true");
  await client.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [user, JSON.stringify({ sub: user, role: "authenticated" })]);

  // Two throwaway attars per size, linked to the size's combo by the database trigger.
  const offers = {};
  for (const [size, price, combo] of [["6ml", 320, 799], ["12ml", 420, 1099]]) {
    const [offer] = await query("update public.combo_offers set combo_price=$2, bundle_quantity=3, is_active=true where collection='attar' and lower(size_label)=$1 returning id,combo_price,bundle_quantity,min_quantity,require_full_sets", [size, combo]);
    assert.ok(offer, `${size} attar combo exists`);
    assert.equal(offer.min_quantity, 1);
    assert.equal(offer.require_full_sets, false);
    const products = [];
    for (const name of ["A", "B"]) {
      const [product] = await query("insert into public.products (name,slug,short_description,price,stock_quantity,image_url,variants,collection,is_active) values ('Test Attar '||$1,$2,'Test',$3,5,'/x.png',$4,'attar',true) returning id", [name, `test-attar-${randomUUID()}`, price, JSON.stringify([{ size, price, stock: 5 }])]);
      products.push({ product_id: product.id, unit_price: price });
    }
    offers[size] = { ...offer, products };
  }

  const line = (size, index, quantity) => ({ offer_id: offers[size].id, product_id: offers[size].products[index].product_id, quantity });
  const saveCart = async (lines) => (await query("select public.save_customer_cart_v2('[]'::jsonb,$1::jsonb) as id", [JSON.stringify(lines)]))[0].id;
  const cases = [
    ["1 x 6ml", [line("6ml", 0, 1)], 320],
    ["2 x 6ml", [line("6ml", 0, 1), line("6ml", 1, 1)], 640],
    ["3 x 6ml", [line("6ml", 0, 2), line("6ml", 1, 1)], 799],
    ["4 x 6ml", [line("6ml", 0, 2), line("6ml", 1, 2)], 1119],
    ["6 x 6ml", [line("6ml", 0, 3), line("6ml", 1, 3)], 1598],
    ["1 x 12ml", [line("12ml", 0, 1)], 420],
    ["3 x 12ml", [line("12ml", 0, 3)], 1099],
    ["2 x 6ml + 1 x 12ml (sizes never mix into a set)", [line("6ml", 0, 2), line("12ml", 0, 1)], 1060],
    ["3 x 6ml + 1 x 12ml", [line("6ml", 0, 3), line("12ml", 0, 1)], 1219],
  ];
  for (const [label, lines, expected] of cases) {
    const cart = await saveCart(lines);
    const [totals] = await query("select * from public.customer_cart_totals($1)", [cart]);
    assert.equal(Number(totals.subtotal), expected, label);
    const shown = Object.values(offers).reduce((sum, offer) => sum + calculateComboPricing(offer, lines.filter((item) => item.offer_id === offer.id).map(({ product_id, quantity }) => ({ product_id, quantity }))).total, 0);
    assert.equal(shown, expected, `${label}: storefront price matches the database`);
    console.log(`ok  ${label} = ₹${expected}`);
    passed += 1;
  }

  await rejected(() => saveCart([line("6ml", 0, 6)]), /requested size and quantity/);
  await rejected(() => saveCart([line("6ml", 0, 31)]), /unavailable|must contain/);

  const stock = async () => Number((await query("select variants->0->>'stock' as stock from public.products where id=$1", [offers["6ml"].products[0].product_id]))[0].stock);
  for (const [method, place] of [
    ["razorpay", async () => (await query("select public.prepare_customer_razorpay_order($1) as result", [address]))[0].result.order_number],
    ["cod", async () => { await query("select public.cancel_pending_razorpay_orders_for_customer()"); return (await query("select public.place_customer_order($1) as number", [address]))[0].number; }],
  ]) {
    await saveCart([line("6ml", 0, 1)]);
    const before = await stock();
    const number = await place();
    const [order] = await query("select id,subtotal,discount_amount,payment_method from public.orders where order_number=$1", [number]);
    const items = await query("select variant_label,quantity,unit_price,line_total from public.order_items where order_id=$1", [order.id]);
    assert.equal(order.payment_method, method);
    assert.equal(Number(order.subtotal), 320);
    assert.equal(Number(order.discount_amount), 0);
    assert.equal(items.length, 1);
    assert.deepEqual([items[0].variant_label, items[0].quantity, Number(items[0].line_total)], ["6ml", 1, 320]);
    if (method === "cod") assert.equal(await stock(), before - 1);
    console.log(`ok  single attar ${method} order = ₹320 (6ml x 1)`);
    passed += 1;
  }
  console.log(`${passed} checks passed. Everything rolled back.`);
} catch (error) {
  console.error("FAILED:", error.message);
  process.exitCode = 1;
} finally {
  await client.query("rollback").catch(() => {});
  await client.end().catch(() => {});
}
