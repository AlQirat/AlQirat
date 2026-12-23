"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createProductSlug } from "@/lib/productCatalog";
import { calculateComboPricing, clearComboDraft, mergeComboSelections } from "@/lib/comboPricing";
import { ATTAR_COMBO_PATH, isComboOnlyProduct } from "@/lib/collections";
import { useStorefrontAttarOffers, useStorefrontCatalog, useStorefrontComboOffer } from "./useStorefrontData";

const STORAGE_KEY = "al_qirat_cart";
const CartContext = createContext(null);

function normalizeCartItem(product, quantity) {
  const variant = product.variant;
  const productSlug = product.slug || createProductSlug(product.name);
  const variantKey = variant ? `-${variant.size}` : "";
  return {
    slug: productSlug + variantKey,
    productSlug,
    name: product.name + (variant ? ` (${variant.size})` : ""),
    price: Number(variant?.price ?? product.price),
    compareAtPrice: Number(variant?.compare_at_price ?? product.compareAtPrice) || null,
    src: product.src,
    quantity: Math.max(1, Number(quantity) || 1),
    variant: variant ? { size: variant.size, price: variant.price, compare_at_price: variant.compare_at_price } : null,
  };
}

function normalizeComboCartItem(offer, selections) {
  const pricing = calculateComboPricing(offer, selections);
  const bundleQuantity = Math.max(1, Number(offer.bundle_quantity) || 1);
  const isAttar = offer.collection === "attar";
  // One or two attars are a normal purchase, so the line is not shown as a combo until a set is complete.
  const isSingles = isAttar && pricing.bundleCount === 0;
  const remainder = pricing.totalQuantity % bundleQuantity;
  const cheapestUnit = Math.min(...pricing.lines.map((line) => line.unit_price));
  const comboPrice = Number(offer.combo_price) || 0;
  return {
    kind: "combo",
    slug: `combo-${offer.id}`,
    offerId: offer.id,
    offerSlug: offer.slug,
    // Where the customer edits this combo, and whether only complete sets can be ordered .
    editHref: isAttar
      ? `${ATTAR_COMBO_PATH}${offer.size_label ? `?size=${encodeURIComponent(offer.size_label)}` : ""}`
      : "/combos",
    sizeLabel: offer.size_label || "",
    bundleQuantity,
    incompleteBy: offer.require_full_sets && remainder !== 0 ? bundleQuantity - remainder : 0,
    isAttar,
    comboPrice,
    savings: pricing.discount,
    // How many more attars bring the next set to the combo price (0 when there is nothing to gain).
    nextSetIn: isAttar && !offer.require_full_sets && remainder !== 0 && comboPrice < cheapestUnit * bundleQuantity
      ? bundleQuantity - remainder
      : 0,
    name: isSingles ? "Attars" : offer.name || offer.title,
    src: isSingles ? pricing.lines[0]?.image_url || pricing.lines[0]?.src || offer.banner_image_url : offer.banner_image_url,
    quantity: 1,
    totalQuantity: pricing.totalQuantity,
    price: pricing.total,
    selections: pricing.lines.map((selection) => ({
      product_id: selection.product_id,
      name: selection.name,
      slug: selection.slug,
      src: selection.image_url || selection.src,
      stock_quantity: selection.stock_quantity,
      unit_price: selection.unit_price,
      quantity: selection.quantity,
    })),
  };
}

export function getCartLineTotal(item) {
  return item.kind === "combo" ? Number(item.price) : Number(item.price) * Number(item.quantity);
}

// The attar builder starts from its draft plus the cart. A change made in the cart is the customer's latest
// choice, so the older draft is dropped; otherwise it would bring removed attars back.
function dropAttarDraft(item) {
  if (item?.isAttar) clearComboDraft(item.offerId);
}

function persistCart(items) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

export function CartProvider({ children }) {
  const { products: catalogProducts, error: catalogError } = useStorefrontCatalog();
  const { data: comboData } = useStorefrontComboOffer();
  const { data: attarData } = useStorefrontAttarOffers();
  const [items, setItems] = useState([]);
  const itemsRef = useRef([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const storedItems = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "[]");
      if (Array.isArray(storedItems)) {
        itemsRef.current = storedItems;
        setItems(storedItems);
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    } finally {
      setLoaded(true);
    }
  }, []);

  const findOffer = useCallback(
    (offerId) => [comboData.offer, ...(attarData.offers || [])].find((offer) => offer && offer.id === offerId) || null,
    [comboData.offer, attarData.offers],
  );

  useEffect(() => {
    if (!loaded || !catalogProducts.length) return;
    const currentItems = itemsRef.current;
    const nextItems = currentItems.map((item) => {
      if (item.kind === "combo") {
        const offer = findOffer(item.offerId);
        if (!offer) return item;
        const eligibleIds = new Set(offer.products.map((product) => String(product.product_id || product.id)));
        const stale = item.selections.some((selection) => !eligibleIds.has(String(selection.product_id)));
        const refreshed = normalizeComboCartItem(offer, item.selections);
        return { ...refreshed, stale };
      }
        const itemProductSlug = item.productSlug || item.slug.replace(/-(6ml|12ml)$/, "");
        const product = catalogProducts.find(
          (candidate) => (candidate.slug || createProductSlug(candidate.name)) === itemProductSlug,
        );

        // A temporary catalog/API mismatch must never erase a customer's cart.
        if (!product) return item;
        // Attars live in their size's combo line; drop any attar saved as a regular item in an old cart.
        if (isComboOnlyProduct(product)) return null;

        const variant = item.variant
          ? product.variants?.find((candidate) => candidate.size === item.variant.size)
          : null;
        const availableStock = variant?.stock ?? product.stockQuantity;
        const quantity = Number.isFinite(availableStock) && availableStock > 0
          ? Math.min(item.quantity, availableStock)
          : item.quantity;

        return {
          ...item,
          productSlug: itemProductSlug,
          name: product.name + (variant ? ` (${variant.size})` : ""),
          price: Number(variant?.price ?? product.price),
          compareAtPrice: Number(variant?.compare_at_price ?? product.compareAtPrice) || null,
          src: product.src,
          quantity,
        };
    }).filter(Boolean);

    if (JSON.stringify(nextItems) !== JSON.stringify(currentItems)) {
      itemsRef.current = nextItems;
      persistCart(nextItems);
      setItems(nextItems);
    }
  }, [catalogProducts, findOffer, loaded]);

  // Adds an attar to the combo line of its size, so the third one brings the set price automatically.
  // Returns false when it cannot be added here (offer off or still loading, sold out, or limit reached).
  const addAttar = useCallback((product, quantity, offerSlug) => {
    const matches = (attarData.offers || []).filter((offer) => offer.products?.some((item) => item.slug === product.slug));
    const listedSize = String(product.variants?.[0]?.size || "").trim().toLowerCase();
    const offer = matches.find((candidate) => candidate.slug === offerSlug)
      || matches.find((candidate) => String(candidate.size_label || "").trim().toLowerCase() === listedSize)
      || matches[0];
    if (!offer || offer.require_full_sets) return false;

    const item = offer.products.find((candidate) => candidate.slug === product.slug);
    const productId = String(item.product_id || item.id);
    const currentItems = itemsRef.current;
    const existing = currentItems.find((candidate) => candidate.kind === "combo" && candidate.offerId === offer.id);
    const selections = existing?.selections || [];
    const already = Number(selections.find((selection) => String(selection.product_id) === productId)?.quantity || 0);
    const total = selections.reduce((sum, selection) => sum + (Number(selection.quantity) || 0), 0);
    const maxTotal = Math.max(1, Number(offer.max_quantity) || 1);
    const room = Math.min(
      (Number(item.stock_quantity) || 0) - already,
      (offer.allow_same_product === false ? 1 : Number(offer.max_quantity_per_product) || maxTotal) - already,
      maxTotal - total,
    );
    const wanted = Math.max(1, Math.floor(Number(quantity)) || 1);
    if (room < wanted) return false;

    const nextLine = normalizeComboCartItem(offer, mergeComboSelections(selections, [{ ...item, product_id: productId, quantity: wanted }]));
    const nextItems = existing
      ? currentItems.map((candidate) => (candidate.slug === existing.slug ? nextLine : candidate))
      : [...currentItems, nextLine];
    itemsRef.current = nextItems;
    persistCart(nextItems);
    setItems(nextItems);
    return true;
  }, [attarData.offers]);

  // Returns true when the product is in the cart. For attars, options.offerSlug picks the size.
  const addItem = useCallback((product, quantity = 1, options = {}) => {
    if (isComboOnlyProduct(product)) return addAttar(product, quantity, options.offerSlug);
    const nextItem = normalizeCartItem(product, quantity);
    const currentItems = itemsRef.current;
    const existing = currentItems.find((item) => item.slug === nextItem.slug);
    const nextItems = !existing ? [...currentItems, nextItem] : currentItems.map((item) =>
      item.slug === nextItem.slug
        ? { ...item, quantity: item.quantity + nextItem.quantity }
        : item,
    );
    itemsRef.current = nextItems;
    persistCart(nextItems);
    setItems(nextItems);
    return true;
  }, [addAttar]);

  const addComboItem = useCallback((offer, selections, options = {}) => {
    const currentItems = itemsRef.current;
    const existing = currentItems.find((item) => item.kind === "combo" && item.offerId === offer.id);
    const maxQty = Math.max(1, Number(offer?.max_quantity) || 40);
    let finalSelections = selections;
    if (existing && !options.replace) {
      const merged = mergeComboSelections(existing.selections, selections);
      const mergedTotal = merged.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
      finalSelections = mergedTotal <= maxQty ? merged : selections;
    }
    const nextCombo = normalizeComboCartItem(offer, finalSelections);
    const nextItems = existing
      ? currentItems.map((item) => item.slug === existing.slug ? nextCombo : item)
      : [...currentItems, nextCombo];
    itemsRef.current = nextItems;
    persistCart(nextItems);
    setItems(nextItems);
  }, []);

  const updateComboSelection = useCallback((slug, productId, quantity) => {
    const currentItems = itemsRef.current;
    const item = currentItems.find((candidate) => candidate.kind === "combo" && candidate.slug === slug);
    const offer = item ? findOffer(item.offerId) : null;
    const product = offer?.products?.find((candidate) => String(candidate.product_id || candidate.id) === String(productId));
    if (!offer || !item || !product) return;
    dropAttarDraft(item);

    const currentSelection = item.selections.find((selection) => String(selection.product_id) === String(productId));
    const currentQuantity = Number(currentSelection?.quantity || 0);
    const maximumTotal = Math.max(1, Number(offer.max_quantity) || 1);
    const maximumPerProduct = Math.max(1, Number(offer.max_quantity_per_product) || maximumTotal);
    const availableStock = Number(product.stock_quantity);
    const stockLimit = Number.isFinite(availableStock) && availableStock > 0 ? availableStock : currentQuantity;
    const requestedQuantity = Math.max(0, Number(quantity) || 0);
    const maximumByOffer = Math.max(0, maximumTotal - (item.totalQuantity - currentQuantity));
    const sameProductLimit = offer.allow_same_product === false ? 1 : maximumPerProduct;
    if (!currentSelection && offer.allow_mixed_products === false && item.selections.length > 0) return;
    const nextQuantity = Math.min(requestedQuantity, sameProductLimit, stockLimit, maximumByOffer);
    const nextSelections = item.selections
      .map((selection) => String(selection.product_id) === String(productId) ? { ...product, ...selection, product_id: String(productId), quantity: nextQuantity } : selection)
      .filter((selection) => selection.quantity > 0);

    if (!currentSelection && nextQuantity > 0) nextSelections.push({ ...product, product_id: String(productId), quantity: nextQuantity });
    const nextItems = nextSelections.length === 0
      ? currentItems.filter((candidate) => candidate.slug !== slug)
      : currentItems.map((candidate) => candidate.slug === slug ? normalizeComboCartItem(offer, nextSelections) : candidate);
    itemsRef.current = nextItems;
    persistCart(nextItems);
    setItems(nextItems);
  }, [findOffer]);

  const updateQuantity = useCallback((slug, quantity) => {
    const nextItems = itemsRef.current
      .map((item) => item.slug === slug ? { ...item, quantity: Math.max(0, quantity) } : item)
      .filter((item) => item.quantity > 0);
    itemsRef.current = nextItems;
    persistCart(nextItems);
    setItems(nextItems);
  }, []);

  const removeItem = useCallback((slug) => {
    dropAttarDraft(itemsRef.current.find((item) => item.slug === slug));
    const nextItems = itemsRef.current.filter((item) => item.slug !== slug);
    itemsRef.current = nextItems;
    persistCart(nextItems);
    setItems(nextItems);
  }, []);

  const clearCart = useCallback(() => {
    itemsRef.current.forEach(dropAttarDraft);
    itemsRef.current = [];
    persistCart([]);
    setItems([]);
  }, []);
  const itemCount = items.reduce((total, item) => total + (item.kind === "combo" ? item.totalQuantity : item.quantity), 0);
  const subtotal = items.reduce((total, item) => total + getCartLineTotal(item), 0);
  const value = useMemo(
    () => ({ items, loaded, itemCount, subtotal, catalogProducts, catalogError, addItem, addComboItem, updateComboSelection, updateQuantity, removeItem, clearCart }),
    [items, loaded, itemCount, subtotal, catalogProducts, catalogError, addItem, addComboItem, updateComboSelection, updateQuantity, removeItem, clearCart],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider.");
  return context;
}
