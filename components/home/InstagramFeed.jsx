import { FaInstagram } from "react-icons/fa";
import Reveal from "../Reveal";
import SmartImage from "../SmartImage";
import Ornament from "./Ornament";
import SocialCarousel from "./SocialCarousel";
import { brand } from "@/lib/brand";
import { DEFAULT_SOCIAL_TILES, mergeSocialTiles } from "@/lib/socialTiles";

// Each tile opens its Instagram post, or the brand profile if no post link is saved
// (a live feed would need the Instagram API). Managed in Admin > Instagram Gallery.
export default function InstagramFeed({ tiles = mergeSocialTiles() }) {
  const { instagram, instagramHandle } = brand.social;
  if (!instagram) return null;

  const swipeable = tiles.length > DEFAULT_SOCIAL_TILES.length;
  const cards = tiles.map((tile) => (
    <a
      key={tile.position}
      href={tile.link || instagram}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${tile.alt} on Instagram`}
      className="group relative block overflow-hidden rounded-xl shadow-[0_16px_34px_-24px_rgba(20,40,26,0.6)]"
    >
      <SmartImage
        src={tile.src}
        alt={tile.alt}
        tone="from-sage to-cream"
        className="aspect-square"
        imgClassName="h-full w-full object-cover transition duration-700 group-hover:scale-110"
      />
      <span className="absolute inset-0 flex items-center justify-center bg-ink/0 text-white opacity-0 transition duration-300 group-hover:bg-ink/45 group-hover:opacity-100">
        <FaInstagram size={28} />
      </span>
    </a>
  ));

  return (
    <section className="bg-cream py-16 lg:py-20">
      <div className="container-site">
        <Reveal className="text-center">
          <h2 className="font-serif text-4xl font-semibold text-ink lg:text-5xl">Join the {brand.shortName} Family</h2>
          <Ornament className="mt-3" />
          <a
            href={instagram}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-2.5 text-[15px] text-ink/70 transition hover:text-gold-dark"
          >
            <FaInstagram size={22} />
            {instagramHandle}
          </a>
        </Reveal>

        {swipeable ? (
          <Reveal className="mt-10">
            <SocialCarousel>{cards}</SocialCarousel>
          </Reveal>
        ) : (
          <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6 lg:gap-4">
            {cards.map((card, index) => (
              <Reveal key={card.key} delay={index * 60} from="zoom">
                {card}
              </Reveal>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
