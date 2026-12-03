import { DEFAULT_NOTICE_IMAGE, noticeBannerAlt, toNoticeBanner } from "@/lib/noticeBanner";

const optimised = (url) => (url.includes("ik.imagekit.io/") && !url.includes("tr=") ? `${url}${url.includes("?") ? "&" : "?"}tr=f-auto,q-90` : url);

// A plain <picture> rather than SmartImage: the banner is mostly text, so it must keep its own
// shape (never cropped) and may have a different image for phones.
export default function NoticeBanner({ banner = toNoticeBanner() }) {
  if (!banner.is_active) return null;

  return (
    <section aria-label="Important notice" className="bg-cream pt-10 lg:pt-14">
      <div className="container-site">
        <picture>
          {banner.mobile_image_url && <source media="(max-width: 639px)" srcSet={optimised(banner.mobile_image_url)} />}
          <img
            src={optimised(banner.image_url || DEFAULT_NOTICE_IMAGE)}
            alt={noticeBannerAlt(banner)}
            loading="lazy"
            decoding="async"
            className="h-auto w-full rounded-2xl shadow-[0_16px_34px_-24px_rgba(20,40,26,0.6)]"
          />
        </picture>
      </div>
    </section>
  );
}
