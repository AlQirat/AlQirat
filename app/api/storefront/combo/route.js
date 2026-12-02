import { NextResponse } from "next/server";
import { DEFAULT_COMBO_SLUG, isAttarComboSlug } from "@/lib/collections";
import { fetchStorefrontAttarOffers, fetchStorefrontComboOffer } from "@/lib/storefrontServer";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "no-store, max-age=0" };

// GET /api/storefront/combo                     -> { offer }  the perfume combo
// GET /api/storefront/combo?slug=attar-combo... -> { offer }  one attar combo
// GET /api/storefront/combo?collection=attar    -> { offers } every active attar combo (one per size)
export async function GET(request) {
  const params = new URL(request.url).searchParams;
  try {
    if (params.get("collection") === "attar") {
      return NextResponse.json({ offers: await fetchStorefrontAttarOffers() }, { headers });
    }
    const requested = params.get("slug") || DEFAULT_COMBO_SLUG;
    if (requested !== DEFAULT_COMBO_SLUG && !isAttarComboSlug(requested)) {
      return NextResponse.json({ error: "Unknown combo offer." }, { status: 400 });
    }
    const offer = await fetchStorefrontComboOffer(requested);
    return NextResponse.json({ offer: offer?.is_active ? offer : null }, { headers });
  } catch (error) {
    console.error("Unable to load the combo offer:", error.message);
    return NextResponse.json({ error: "Unable to load this combo offer." }, { status: 500 });
  }
}
