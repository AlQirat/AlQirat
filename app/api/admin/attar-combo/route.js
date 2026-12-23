import { NextResponse } from "next/server";
import { createAdminCatalogClient, isAuthorizedAdminRequest } from "@/lib/adminCatalog";
import { validateAdminImageUrl } from "@/lib/adminImageUrl";

export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store, max-age=0" };
const offerColumns = "id,slug,title,subtitle,description,hero_eyebrow,hero_button_label,banner_image_url,mobile_banner_image_url,combo_price,bundle_quantity,min_quantity,max_quantity,size_label,is_active,updated_at";

function unauthorized() {
  return NextResponse.json({ error: "Administrator authentication is required." }, { status: 401 });
}

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}

function wholeNumber(value, label, min, max) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) throw new Error(`${label} must be a whole number between ${min} and ${max}.`);
  return number;
}

function text(value, label, max, required = false) {
  const result = typeof value === "string" ? value.trim() : "";
  if (required && !result) throw new Error(`${label} is required.`);
  if (result.length > max) throw new Error(`${label} must be ${max} characters or fewer.`);
  return result;
}

// "6 ml" -> "6ml". Used for the combo's URL slug (attar-combo-6ml); the label itself is kept as typed.
function sizeSlug(size) {
  return size.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20);
}

function sizeLabel(value, required) {
  const size = text(value, "Bottle size", 30, required);
  if (size && !/^[A-Za-z0-9][A-Za-z0-9 .\-]*$/.test(size)) throw new Error("Bottle size can only contain letters, numbers, spaces, dots and dashes (for example 6ml or 12 ml).");
  if (size && !sizeSlug(size)) throw new Error("Bottle size must include letters or numbers.");
  return size;
}

function offerFields(input) {
  const bundleQuantity = wholeNumber(input.bundle_quantity, "Attars per combo", 2, 12);
  const maxSets = wholeNumber(input.max_sets, "Maximum combo sets per order", 1, 20);
  const comboPrice = Number(input.combo_price);
  if (!Number.isFinite(comboPrice) || comboPrice <= 0 || comboPrice > 1000000) throw new Error("Combo price must be a number greater than 0.");
  if (typeof input.is_active !== "boolean") throw new Error("Active must be true or false.");
  const title = text(input.title, "Page title", 160, true);
  const subtitle = text(input.subtitle, "Subtitle", 300);
  const desktopBanner = validateAdminImageUrl(input.banner_image_url, "Desktop banner");
  const maxQuantity = bundleQuantity * maxSets;
  return {
    title,
    name: title,
    subtitle: subtitle || null,
    description: text(input.description, "Description", 1000) || null,
    hero_eyebrow: text(input.hero_eyebrow, "Small heading line", 160) || null,
    hero_button_label: text(input.hero_button_label, "Button text", 60) || null,
    banner_image_url: desktopBanner || null,
    mobile_banner_image_url: validateAdminImageUrl(input.mobile_banner_image_url, "Mobile banner") || desktopBanner || null,
    combo_price: Math.round(comboPrice * 100) / 100,
    bundle_quantity: bundleQuantity,
    // Attars can also be bought singly at their own price; complete sets get the combo price.
    min_quantity: 1,
    require_full_sets: false,
    max_quantity: maxQuantity,
    max_quantity_per_product: maxQuantity,
    showcase_heading: title,
    showcase_description: subtitle || title,
    is_active: input.is_active,
  };
}

async function readAttarCombos(supabase) {
  const [{ data: offers, error }, { data: attars, error: attarError }] = await Promise.all([
    supabase.from("combo_offers").select(offerColumns).eq("collection", "attar").order("combo_price"),
    supabase.from("products").select("id,name,slug,price,stock_quantity,image_url,is_active,variants").eq("collection", "attar").order("created_at"),
  ]);
  if (error) throw new Error(error.message);
  if (attarError) throw new Error(attarError.message);
  return { offers, attars: attars || [] };
}

// An active combo needs at least one active attar that has this combo's size (the database links them automatically).
async function countEligibleAttars(supabase, offerId) {
  const { count, error } = await supabase
    .from("combo_offer_products")
    .select("product_id,products!inner(is_active)", { count: "exact", head: true })
    .eq("offer_id", offerId)
    .eq("is_active", true)
    .eq("products.is_active", true);
  if (error) throw new Error(error.message);
  return count || 0;
}

function failure(error, status = 400) {
  return NextResponse.json({ error: error instanceof SyntaxError ? "Invalid request." : error.message || "Unable to save the attar combo." }, { status, headers: noStore });
}

export async function GET(request) {
  if (!isAuthorizedAdminRequest(request)) return unauthorized();
  try {
    return NextResponse.json(await readAttarCombos(createAdminCatalogClient()), { headers: noStore });
  } catch (error) {
    console.error("Unable to load the attar combos:", error.message);
    return failure(error, 500);
  }
}

// Update one combo.
export async function PUT(request) {
  if (!isAuthorizedAdminRequest(request)) return unauthorized();
  if (!sameOrigin(request)) return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  try {
    const input = (await request.json())?.offer || {};
    const id = typeof input.id === "string" ? input.id : "";
    if (!id) throw new Error("Combo id is required.");
    const fields = offerFields(input);
    const supabase = createAdminCatalogClient();

    const { data: current, error: currentError } = await supabase.from("combo_offers").select("id,size_label,is_active").eq("id", id).eq("collection", "attar").maybeSingle();
    if (currentError) throw new Error(currentError.message);
    if (!current) throw new Error("This attar combo no longer exists.");

    const size = sizeLabel(input.size_label, false);
    // Save the fields first (keeping the current on/off state); the database re-links attars when the size changes.
    const { error } = await supabase.from("combo_offers").update({ ...fields, size_label: size || null, is_active: fields.is_active ? current.is_active : false }).eq("id", id);
    if (error) throw new Error(error.message);

    if (fields.is_active) {
      if ((await countEligibleAttars(supabase, id)) === 0) {
        await supabase.from("combo_offers").update({ is_active: false }).eq("id", id);
        throw new Error(`No active attar has a ${size || "matching"} size option yet, so the combo was saved but kept off. Add that size (with price and stock) to an attar, then turn it on.`);
      }
      if (!current.is_active) {
        const { error: activateError } = await supabase.from("combo_offers").update({ is_active: true }).eq("id", id);
        if (activateError) throw new Error(activateError.message);
      }
    }
    return NextResponse.json(await readAttarCombos(supabase), { headers: noStore });
  } catch (error) {
    return failure(error);
  }
}

// Add a combo for another bottle size.
export async function POST(request) {
  if (!isAuthorizedAdminRequest(request)) return unauthorized();
  if (!sameOrigin(request)) return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  try {
    const input = (await request.json())?.offer || {};
    const size = sizeLabel(input.size_label, true);
    const comboPrice = Number(input.combo_price);
    if (!Number.isFinite(comboPrice) || comboPrice <= 0 || comboPrice > 1000000) throw new Error("Combo price must be a number greater than 0.");
    const bundleQuantity = wholeNumber(input.bundle_quantity ?? 3, "Attars per combo", 2, 12);
    const title = `${size}: Any ${bundleQuantity} Attars for ₹${comboPrice}`;
    const slug = `attar-combo-${sizeSlug(size)}`;

    const supabase = createAdminCatalogClient();
    const { error } = await supabase.from("combo_offers").insert({
      slug,
      name: title,
      title,
      subtitle: `Pick any ${bundleQuantity} attars in ${size} at one special combo price.`,
      description: "Buy one attar at its own price, or mix and match a set for the special combo price.",
      banner_image_url: "/images/home/category-attars.jpg",
      mobile_banner_image_url: "/images/home/category-attars.jpg",
      cta_label: "Shop Attars",
      cta_href: "/attars",
      default_unit_price: 299,
      combo_price: Math.round(comboPrice * 100) / 100,
      bundle_quantity: bundleQuantity,
      min_quantity: 1,
      max_quantity: bundleQuantity * 10,
      max_quantity_per_product: bundleQuantity * 10,
      allow_same_product: true,
      allow_mixed_products: true,
      showcase_badge: "Attar Combo",
      showcase_heading: title,
      showcase_description: `Pick any ${bundleQuantity} attars in ${size} at one special price.`,
      collection: "attar",
      require_full_sets: false,
      size_label: size,
      is_active: false,
    });
    if (error) throw new Error(error.code === "23505" ? `A combo for ${size} already exists.` : error.message);
    return NextResponse.json(await readAttarCombos(supabase), { status: 201, headers: noStore });
  } catch (error) {
    return failure(error);
  }
}

// Remove a combo. If customers' carts or past orders still point at it, it is switched off instead.
export async function DELETE(request) {
  if (!isAuthorizedAdminRequest(request)) return unauthorized();
  if (!sameOrigin(request)) return NextResponse.json({ error: "Request origin is not allowed." }, { status: 403 });
  try {
    const id = new URL(request.url).searchParams.get("id") || "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Combo id is required.");
    const supabase = createAdminCatalogClient();
    const { data: found, error: findError } = await supabase.from("combo_offers").select("id").eq("id", id).eq("collection", "attar").maybeSingle();
    if (findError) throw new Error(findError.message);
    if (!found) throw new Error("This attar combo no longer exists.");
    const { error } = await supabase.from("combo_offers").delete().eq("id", id);
    if (error) {
      if (error.code !== "23503") throw new Error(error.message);
      const { error: offError } = await supabase.from("combo_offers").update({ is_active: false }).eq("id", id);
      if (offError) throw new Error(offError.message);
    }
    return NextResponse.json(await readAttarCombos(supabase), { headers: noStore });
  } catch (error) {
    return failure(error);
  }
}
