"use client";

import { useEffect, useState } from "react";
import ComboOfferPage from "./ComboOfferPage";
import { useStorefrontAttarOffers } from "./useStorefrontData";

const currency = (value) => `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

// The attar page: one combo per size (e.g. 6ml and 12ml). With a single combo there is nothing to choose,
// so the tabs only appear when there are two or more.
export default function AttarCombos({ initialOffers = [], initialSlug = "", preselect = null }) {
  const { data } = useStorefrontAttarOffers(initialOffers);
  const offers = data.offers?.length ? data.offers : initialOffers;
  const [selectedSlug, setSelectedSlug] = useState(initialSlug || offers[0]?.slug || "");
  const selected = offers.find((offer) => offer.slug === selectedSlug) || offers[0] || null;

  // If the selected combo was switched off or renamed in Admin, fall back to the first one.
  useEffect(() => {
    if (selected && selected.slug !== selectedSlug) setSelectedSlug(selected.slug);
  }, [selected, selectedSlug]);

  function choose(offer) {
    setSelectedSlug(offer.slug);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("add");
      url.searchParams.delete("qty");
      if (offer.size_label) url.searchParams.set("size", offer.size_label);
      else url.searchParams.delete("size");
      window.history.replaceState({}, "", url);
    } catch {
      // The URL update is cosmetic.
    }
  }

  // Never fall through to the perfume combo when there is no attar combo.
  if (!selected) {
    return (
      <main className="min-h-[60vh] bg-cream px-4 py-20">
        <div className="mx-auto max-w-xl rounded-3xl border border-gold/20 bg-white p-10 text-center shadow-sm">
          <h1 className="font-serif text-3xl text-ink">Our Attar Combos Are Taking a Pause</h1>
          <p className="mt-3 text-stone-500">Please check back soon for our next attar combo.</p>
          <a href="/shop" className="btn-gold mt-7 inline-flex">Continue Shopping</a>
        </div>
      </main>
    );
  }

  return (
    <>
      {offers.length > 1 && (
        <nav aria-label="Choose a bottle size" className="border-b border-gold/25 bg-cream">
          <div className="container-site no-scrollbar flex gap-2.5 overflow-x-auto py-3">
            {offers.map((offer) => {
              const active = offer.slug === selected?.slug;
              return (
                <button
                  key={offer.slug}
                  type="button"
                  onClick={() => choose(offer)}
                  aria-pressed={active}
                  className={`shrink-0 rounded-full border px-5 py-2.5 text-left text-xs font-semibold transition sm:text-sm ${
                    active ? "border-forest bg-forest text-white shadow-md" : "border-gold/40 bg-white text-ink hover:border-forest"
                  }`}
                >
                  <span className="block text-sm font-bold sm:text-base">{offer.size_label || "Standard"}</span>
                  <span className={`block text-[11px] font-medium ${active ? "text-white/80" : "text-stone-500"}`}>
                    Any {offer.bundle_quantity} for {currency(offer.combo_price)}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
      <ComboOfferPage
        key={selected?.slug || "none"}
        initialOffer={selected}
        slug={selected?.slug || ""}
        preselect={selected && selected.slug === initialSlug ? preselect : null}
      />
    </>
  );
}
