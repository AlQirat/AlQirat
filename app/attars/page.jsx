import Header from "@/components/Header";
import AttarCombos from "@/components/AttarCombos";
import Footer from "@/components/Footer";
import { fetchStorefrontAttarOffers, loadCatalogForPage, loadContentForPage } from "@/lib/storefrontServer";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Attars | Al Qirat Perfumes",
  description: "Traditional concentrated attars from Al Qirat Perfumes. Buy a single attar, or pick a set of your choice at one special combo price.",
};

// Attars are sold singly or as sets, with one combo per bottle size (price, set size and visibility are managed in Admin > Attar).
export default async function AttarsPage({ searchParams }) {
  const [shopCatalog, content, offers] = await Promise.all([
    loadCatalogForPage(),
    loadContentForPage(),
    fetchStorefrontAttarOffers().catch((error) => {
      console.error("Unable to load the attar combos:", error.message);
      return [];
    }),
  ]);

  const addSlug = typeof searchParams?.add === "string" ? searchParams.add.slice(0, 200) : "";
  const sizeParam = typeof searchParams?.size === "string" ? searchParams.size.trim().toLowerCase() : "";
  const preselect = addSlug ? { slug: addSlug, qty: Number(searchParams?.qty) || 1 } : null;
  // Open the combo the customer asked for: their chosen size, else the first combo that contains the attar they added.
  const initial =
    offers.find((offer) => sizeParam && String(offer.size_label || "").toLowerCase() === sizeParam) ||
    (addSlug && offers.find((offer) => offer.products.some((product) => product.slug === addSlug))) ||
    offers[0] ||
    null;

  return (
    <>
      <Header initialCatalog={shopCatalog} initialContent={content} />
      <AttarCombos initialOffers={offers} initialSlug={initial?.slug || ""} preselect={preselect} />
      <Footer />
    </>
  );
}
