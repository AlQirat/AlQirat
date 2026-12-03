"use client";

import { Children, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

// Phones: a plain grid, 2 tiles per line, no swiping. Wider screens: a swipeable row with
// 3 tiles in view (6 on large screens) and arrows that wrap around at either end.
export default function SocialCarousel({ children }) {
  const row = useRef(null);

  function move(direction) {
    const element = row.current;
    if (!element) return;
    const end = element.scrollWidth - element.clientWidth;
    if (direction > 0 && element.scrollLeft >= end - 2) return element.scrollTo({ left: 0, behavior: "smooth" });
    if (direction < 0 && element.scrollLeft <= 2) return element.scrollTo({ left: end, behavior: "smooth" });
    element.scrollBy({ left: direction * element.clientWidth, behavior: "smooth" });
  }

  const arrow = "absolute top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white text-ink shadow-lg transition hover:bg-gold sm:flex";

  return (
    <div className="relative">
      <div ref={row} className="no-scrollbar grid grid-cols-2 gap-3 pb-2 sm:flex sm:snap-x sm:snap-mandatory sm:overflow-x-auto lg:gap-4">
        {Children.map(children, (child) => (
          <div className="min-w-0 sm:w-[calc((100%-1.5rem)/3)] sm:shrink-0 sm:snap-start lg:w-[calc((100%-5rem)/6)]">{child}</div>
        ))}
      </div>
      <button type="button" aria-label="Previous photos" onClick={() => move(-1)} className={`${arrow} -left-3`}>
        <ChevronLeft size={20} />
      </button>
      <button type="button" aria-label="Next photos" onClick={() => move(1)} className={`${arrow} -right-3`}>
        <ChevronRight size={20} />
      </button>
    </div>
  );
}
