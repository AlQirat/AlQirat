// Product collections that live outside the regular shop catalog. Keep in sync with the check constraints
// in supabase/migrations/20261124_product_collections.sql and 20261124_attar_collection.sql.
export const COLLECTIONS = {
  "special-edition": {
    // The key "special-edition" is stored in the database, so it stays; only the public name and URL changed.
    label: "Best Selling Fragrance",
    plural: "Best Selling Fragrances",
    path: "/best-selling-fragrances",
    legacyPaths: ["/special-editions"],
    eyebrow: "Customer Favourites",
    description: "Our most loved fragrances, chosen by our customers.",
  },
  "gift-set": {
    label: "Gift Set",
    plural: "Gift Sets",
    path: "/gift-sets",
    eyebrow: "Perfect for Every Occasion",
    description: "Considered gift sets from Al Qirat, presented for someone special.",
  },
  attar: {
    label: "Attar",
    plural: "Attars",
    path: "/attars",
    eyebrow: "Pure Perfume Oils",
    description: "Traditional alcohol-free attars, concentrated perfume oils made to be worn close to the skin.",
  },
};

// Combo offers (combo_offers.slug). Attars are always ordered through the combo of their size:
// one or two cost their own price, and every complete set gets the combo price automatically.
export const DEFAULT_COMBO_SLUG = "choose-any-3";
// Attar combos: "attar-combo" (6ml) plus one per extra size, e.g. "attar-combo-12ml".
export const ATTAR_COMBO_SLUG = "attar-combo";
export const isAttarComboSlug = (slug) => /^attar-combo(-[a-z0-9]{1,20})?$/.test(String(slug || ""));
export const ATTAR_COMBO_PATH = "/attars";

// True for products whose cart line belongs to a combo offer (attars) instead of being a regular cart item.
export function isComboOnlyProduct(product) {
  return product?.collection === "attar";
}

// The attar builder with this product pre-selected. Used when it cannot be added to the cart directly.
export function comboOnlyProductHref(product, quantity = 1) {
  const qty = Math.max(1, Math.floor(Number(quantity)) || 1);
  return `${ATTAR_COMBO_PATH}?add=${encodeURIComponent(product.slug)}${qty > 1 ? `&qty=${qty}` : ""}`;
}

// Returns the collection key when valid, null when absent, and undefined when the value is not recognised.
export function parseCollection(value) {
  if (value === undefined || value === null || value === "") return null;
  return Object.prototype.hasOwnProperty.call(COLLECTIONS, value) ? value : undefined;
}
