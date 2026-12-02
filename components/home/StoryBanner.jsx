import Reveal from "../Reveal";
import SmartImage from "../SmartImage";
import { brand } from "@/lib/brand";

export default function StoryBanner() {
  return (
    // The photo is 3:1. On desktop the section keeps that ratio so the whole bottle is visible (no cropping);
    // below lg the photo sits above the text so copy never overlaps the bottle.
    <section className="relative isolate flex flex-col justify-center overflow-hidden bg-sage-light lg:aspect-[3/1] lg:max-h-[680px]">
      <SmartImage
        src="/images/home/story-qirat-wave.jpg"
        alt=""
        tone="from-sage to-cream"
        className="relative h-72 sm:h-80 lg:absolute lg:inset-0 lg:-z-20 lg:h-auto"
        imgClassName="h-full w-full object-cover object-[78%_center]"
      >
        <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-sage-light to-transparent lg:hidden" />
      </SmartImage>
      <div className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-sage-light from-15% via-sage-light/55 via-40% to-transparent to-65% lg:block" />

      <div className="container-site flex items-center py-10 lg:py-14">
        <Reveal from="left" className="max-w-[460px]">
          <p className="text-[11px] font-medium uppercase tracking-[0.5em] text-ink/60">Our Story</p>
          <h2 className="mt-4 font-serif text-4xl font-semibold leading-[1.08] text-ink lg:text-5xl xl:text-[54px]">
            More Than
            <br />
            a Fragrance
          </h2>
          <p className="mt-5 max-w-[400px] text-[14.5px] leading-relaxed text-ink/75">
            At {brand.legalName}, we bring you fragrances that reflect heritage, elegance and modern sophistication. Each
            scent is carefully selected to leave a lasting impression.
          </p>
          <a href="/about" className="btn-forest mt-7 !px-6 !py-3">
            Our Story
          </a>
        </Reveal>
      </div>
    </section>
  );
}
