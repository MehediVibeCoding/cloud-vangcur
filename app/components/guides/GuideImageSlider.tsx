// ফাইলের পাথ: app/components/guides/GuideImageSlider.tsx
// [NEW] গাইড পেজের Hero আর "একক ছবি" (image) ব্লকে একাধিক ছবি একটা একটা করে উল্টে দেখার স্লাইডার।
//
// 🧩 কীভাবে কাজ করে: ব্লকে `images` (২টা বা বেশি) থাকলে এই স্লাইডার দেখায়; না থাকলে (বা ১টা থাকলে)
// আগের মতোই একক ছবি। তাই পুরনো কোনো পেজ বদলায় না।
// 📱 স্ক্রল-স্ন্যাপ ভিত্তিক: মোবাইলে আঙুল দিয়ে সোয়াইপ করা যায় (নেটিভ, কোনো লাইব্রেরি লাগে না),
//    পাশে < > বাটন আর নিচে ডট আছে।
// ⚠️ Tailwind শুধু সোর্সে পুরো লিটারেল ক্লাস-নাম দেখলে CSS বানায় — তাই এখানে কোনো ক্লাস ডাইনামিক জোড়া লাগানো হয়নি।

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GuideSliderImage } from '@/types/guides';
import { GuideChevronIcon } from './GuideIcons';
import { optimizeCloudinaryUrl, buildImageSrcSet } from '@/lib/cloudinaryUrl';

type Lang = 'bn' | 'en';

/** স্লাইডে দেখানোর ছবির তালিকা: `images` থাকলে সেটাই (খালি URL বাদ দিয়ে), না থাকলে একক `image`। */
export function resolveGuideSlides(
  images: GuideSliderImage[] | undefined,
  image: GuideSliderImage | undefined
): GuideSliderImage[] {
  const list = (images ?? []).filter((i) => i?.url?.trim());
  if (list.length > 0) return list;
  return image?.url?.trim() ? [image] : [];
}

export default function GuideImageSlider({
  slides,
  lang,
  frameClass,
  sizes,
  srcSetWidths,
  eagerFirst = false,
  onIndexChange,
}: {
  slides: GuideSliderImage[];
  lang: Lang;
  /** ফ্রেমের অনুপাতের Tailwind ক্লাস (যেমন 'aspect-[3/4]') — ছবি লোডের আগেই জায়গা ধরা থাকে */
  frameClass: string;
  sizes: string;
  /** দিলে srcset বানায় (পুরো-চওড়া ছবির জন্য); না দিলে একটাই ৭২০px ভার্সন */
  srcSetWidths?: readonly number[];
  /** প্রথম স্লাইডের ছবি সাথে সাথে লোড (Hero-র জন্য) */
  eagerFirst?: boolean;
  onIndexChange?: (index: number) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const count = slides.length;

  const goTo = useCallback(
    (target: number) => {
      const el = scrollerRef.current;
      if (!el || count === 0) return;
      const next = ((target % count) + count) % count; // শেষ থেকে প্রথমে ঘুরে আসে
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollTo({ left: next * el.clientWidth, behavior: reduced ? 'auto' : 'smooth' });
    },
    [count]
  );

  useEffect(() => {
    const onResize = () => {
      const el = scrollerRef.current;
      if (el) el.scrollTo({ left: index * el.clientWidth, behavior: 'auto' });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [index]);

  function handleScroll() {
    const el = scrollerRef.current;
    if (!el || !el.clientWidth) return;
    const next = Math.round(el.scrollLeft / el.clientWidth);
    if (next !== index && next >= 0 && next < count) {
      setIndex(next);
      onIndexChange?.(next);
    }
  }

  const prevLabel = lang === 'en' ? 'Previous photo' : 'আগের ছবি';
  const nextLabel = lang === 'en' ? 'Next photo' : 'পরের ছবি';

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label={lang === 'en' ? 'Photo slider' : 'ছবির স্লাইডার'}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); goTo(index - 1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); goTo(index + 1); }
      }}
    >
      <div className={`relative w-full overflow-hidden rounded-[14px] bg-brand-bg/40 ${frameClass}`}>
        <div
          ref={scrollerRef}
          onScroll={handleScroll}
          className="absolute inset-0 flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {slides.map((slide, i) => (
            <div
              key={`${slide.url}-${i}`}
              className="relative h-full w-full shrink-0 snap-center snap-always"
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} / ${count}`}
            >
              {/* সাধারণ <img>: ছবির সিস্টেম R2 → Cloudflare /cdn-cgi/image/ (next/image লাগে না) */}
              <img
                src={optimizeCloudinaryUrl(slide.url, 720)}
                srcSet={srcSetWidths ? buildImageSrcSet(slide.url, srcSetWidths) : undefined}
                sizes={sizes}
                alt={slide.alt?.[lang] ?? ''}
                loading={eagerFirst && i === 0 ? 'eager' : 'lazy'}
                decoding="async"
                draggable={false}
                className="absolute inset-0 h-full w-full object-cover"
              />
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => goTo(index - 1)}
          aria-label={prevLabel}
          className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-ink shadow-sh1 backdrop-blur-sm transition-transform active:scale-[0.97]"
        >
          <GuideChevronIcon className="h-4 w-4 rotate-90" />
        </button>
        <button
          type="button"
          onClick={() => goTo(index + 1)}
          aria-label={nextLabel}
          className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/85 text-ink shadow-sh1 backdrop-blur-sm transition-transform active:scale-[0.97]"
        >
          <GuideChevronIcon className="h-4 w-4 -rotate-90" />
        </button>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1">
        {slides.map((_, i) => (
          <button
            key={i}
            type="button"
            onClick={() => goTo(i)}
            aria-label={`${i + 1} / ${count}`}
            aria-current={i === index}
            className="flex min-h-6 min-w-6 items-center justify-center p-1"
          >
            <span
              className={`block h-1.5 rounded-full transition-all duration-300 ${
                i === index ? 'w-4 bg-brand-light' : 'w-1.5 bg-ink/20'
              }`}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
