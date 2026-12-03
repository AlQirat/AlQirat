// Homepage notice banner (scam alert). The bundled image is used until the admin uploads another
// one (Admin > Notice Banner). Empty URLs in the database mean "use the default".
export const DEFAULT_NOTICE_IMAGE = "/images/home/scam-alert.jpg";

const DEFAULT_ALT = "Scam alert: Fraudsters may pose as delivery partners and ask for money — do not pay. Al Qirat never asks for financial details or payments outside its official platform. If you get such a call or message, do not share details; contact us at +91 9045151587.";

// row: the home_notice_banner record, or nothing if it has not been saved yet.
export function toNoticeBanner(row) {
  return {
    image_url: row?.image_url || "",
    mobile_image_url: row?.mobile_image_url || "",
    is_active: row?.is_active ?? true,
  };
}

export function noticeBannerAlt(banner) {
  return banner.image_url ? "Important notice from Al Qirat Perfumes" : DEFAULT_ALT;
}
