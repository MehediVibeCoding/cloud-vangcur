'use client';

import { useState, useRef, useEffect, useCallback, useMemo, useId } from 'react';
import Link from 'next/link';
import {
  DEFAULT_CATEGORIES, CATEGORY_FILTER_EVENT, brandifyCategoryIcon, scopeSvgIds, makeCatSlug, VC_ICON_THEME,
} from '@/lib/categoryData';
import { sanitizeSvgHtml } from '@/lib/sanitize';
import { useT } from '@/lib/i18n/useT';
import type { Category } from '@/types';

// আইকন-সার্কেলের স্টাইল — lib/categoryData.ts-এর VC_ICON_THEME-এর সাথে মেলে
const CIRCLE_STYLE = {
  trust:
    'border border-[#D6EAFC] bg-[#ECF6FE] shadow-[0_1px_4px_rgba(68,167,252,.12)] group-hover:border-brand-light/50 group-hover:bg-[#E0F0FE] dark:border-[#2B4A75] dark:bg-[#1B2F4E] dark:shadow-[0_2px_10px_rgba(0,0,0,.35)] dark:group-hover:border-[#3F6BA3] dark:group-hover:bg-[#223B60]',
  slate:
    'border border-[#D3E7FB] bg-[#EEF6FF] shadow-[0_1px_4px_rgba(68,167,252,.12)] group-hover:border-brand-light/50 group-hover:bg-[#E2F0FF] dark:border-[#3E5F8E] dark:bg-[#2A4468] dark:shadow-[0_2px_10px_rgba(0,0,0,.35)] dark:group-hover:border-[#5679A8] dark:group-hover:bg-[#31507A]',
  // লাইট: ব্র্যান্ড-টিন্ট সার্কেল (trust-এর মতো); ডার্ক: আগের slate সার্কেলই (অপরিবর্তিত)
  branddeep:
    'border border-[#D6EAFC] bg-[#ECF6FE] shadow-[0_1px_4px_rgba(68,167,252,.12)] group-hover:border-brand-light/50 group-hover:bg-[#E0F0FE] dark:border-[#3E5F8E] dark:bg-[#2A4468] dark:shadow-[0_2px_10px_rgba(0,0,0,.35)] dark:group-hover:border-[#5679A8] dark:group-hover:bg-[#31507A]',
} as const;

function CatIcon({ icon }: { icon?: string }) {
  const uid = useId();
  const isSvg = typeof icon === 'string' && icon.trim().startsWith('<svg');
  if (isSvg) {
    return (
      <span
        className="vc-cat-icon flex h-[30px] w-[30px] shrink-0 items-center justify-center [&_svg]:!h-[30px] [&_svg]:!w-[30px] md:h-[34px] md:w-[34px] md:[&_svg]:!h-[34px] md:[&_svg]:!w-[34px]"
        dangerouslySetInnerHTML={{ __html: sanitizeSvgHtml(scopeSvgIds(brandifyCategoryIcon(icon), uid)) }}
      />
    );
  }
  return <span className="text-2xl leading-none">{icon || '📦'}</span>;
}

interface CategoriesProps {
  initialCategories?: Category[];
}

export default function Categories({ initialCategories }: CategoriesProps) {
  const { lang } = useT();
  const [cats] = useState<Category[]>(
    initialCategories && initialCategories.length ? initialCategories : DEFAULT_CATEGORIES
  );
  const [catPage, setCatPage] = useState(0);
  const [perPage, setPerPage] = useState(4);
  // 🧱 CLS ফিক্স: SSR/হাইড্রেশনের আগে perPage অজানা — আগে ডেস্কটপেও ৪টা টাইল এঁকে পরে ৮টা হতো (লাফ)।
  // এখন হাইড্রেশনের আগে প্রথম ৮টা টাইলই আঁকা হয়; ৫–৮ নম্বর CSS দিয়ে শুধু মোবাইল (≤768px) এ লুকানো থাকে —
  // ফলে প্রথম পেইন্ট থেকেই মোবাইলে ৪টা, ডেস্কটপে ৮টা; হাইড্রেশনের পর স্বাভাবিক perPage-ভিত্তিক পেজিনেশন।
  const [hydrated, setHydrated] = useState(false);

  const viewportRef = useRef<HTMLDivElement>(null);
  const prevBtnRef = useRef<HTMLButtonElement>(null);
  const nextBtnRef = useRef<HTMLButtonElement>(null);
  const btnResetTimerRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const touchRef = useRef({ x: 0, y: 0 });

  const maxPage = Math.max(0, Math.ceil(cats.length / perPage) - 1);

  const applyResponsive = useCallback(() => {
    if (typeof window === 'undefined') return;
    const width = window.innerWidth;
    const pp = width <= 768 ? 4 : 8;
    setPerPage(pp);
    setCatPage((p) => {
      const nextMax = Math.max(0, Math.ceil(cats.length / pp) - 1);
      return Math.max(0, Math.min(p, nextMax));
    });
  }, [cats.length]);

  useEffect(() => {
    applyResponsive();
    setHydrated(true);
    window.addEventListener('resize', applyResponsive);
    return () => window.removeEventListener('resize', applyResponsive);
  }, [applyResponsive]);

  // আনমাউন্টে চলমান বাটন-রিসেট timeout পরিষ্কার
  useEffect(() => {
    const timers = btnResetTimerRef.current;
    return () => {
      Object.values(timers).forEach((id) => clearTimeout(id));
    };
  }, []);

  const slide = (dir: number, btnKey: 'prev' | 'next') => {
    setCatPage((p) => {
      let next = p + dir;
      if (next > maxPage) next = 0;
      if (next < 0) next = maxPage;
      return next;
    });

    const btn = btnKey === 'prev' ? prevBtnRef.current : nextBtnRef.current;
    if (btn) {
      btn.classList.add('scale-95', 'bg-brand-light', 'text-white', 'border-brand-light');
      clearTimeout(btnResetTimerRef.current[btnKey]);
      btnResetTimerRef.current[btnKey] = setTimeout(() => {
        btn?.classList.remove('scale-95', 'bg-brand-light', 'text-white', 'border-brand-light');
      }, 350);
    }
  };

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onTouchStart = (e: TouchEvent) => {
      touchRef.current.x = e.touches[0].clientX;
      touchRef.current.y = e.touches[0].clientY;
    };
    const onTouchEnd = (e: TouchEvent) => {
      const dx = e.changedTouches[0].clientX - touchRef.current.x;
      const dy = e.changedTouches[0].clientY - touchRef.current.y;
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 36) {
        slide(dx < 0 ? 1 : -1, dx < 0 ? 'next' : 'prev');
      }
    };
    vp.addEventListener('touchstart', onTouchStart, { passive: true });
    vp.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      vp.removeEventListener('touchstart', onTouchStart);
      vp.removeEventListener('touchend', onTouchEnd);
    };
  // NOTE (audit): এই react-hooks/exhaustive-deps warning ইচ্ছা করেই ঠিক করা হয়নি — dependency আন্দাজে যোগ করলে অসীম লুপ বা অপ্রত্যাশিত রি-রান হতে পারে।
  // বদলানোর আগে আচরণ ভালো করে যাচাই করুন (এই hook-এর জন্য আলাদা করে ইচ্ছাকৃত কিনা যাচাই হয়নি)।
  }, [maxPage]);

  const handleSelect = (catId: string) => {
    try {
      const url = catId === 'all' ? '/' : `/?cat=${encodeURIComponent(catId)}`;
      window.history.replaceState({ ...(window.history.state || {}), homeCurrent: true, vcCat: catId }, '', url);
    } catch {
      // ignore
    }
    window.dispatchEvent(new CustomEvent(CATEGORY_FILTER_EVENT, { detail: { catId } }));

    const prodSec = document.getElementById('prodSec');
    if (prodSec) {
      const navbarOffset = 85;
      const targetY = prodSec.getBoundingClientRect().top + window.scrollY - navbarOffset;
      window.scrollTo({ top: targetY, behavior: 'smooth' });
    }
  };

  const currentCategories = useMemo(() => {
    if (!hydrated) return cats.slice(0, 8);
    const start = catPage * perPage;
    return cats.slice(start, start + perPage);
  }, [cats, catPage, perPage, hydrated]);

  const pageCount = maxPage + 1;

  return (
    <div id="catCardsGrid" className="mx-auto mb-11 min-h-[140px] max-w-[1300px] scroll-mt-24 overflow-hidden px-3.5 sm:px-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="border-l-[3px] border-brand-light pl-3 text-lg font-bold sm:text-xl text-ink">
          {lang === 'en' ? (
            <>All <span className="text-brand-light">Categories</span></>
          ) : (
            <>ক্যাটাগরি <span className="text-brand-light">সমূহ</span></>
          )}
        </h2>
      </div>

      <div className="relative px-8 sm:px-[38px] md:px-[44px]">
        <button
          type="button"
          ref={prevBtnRef}
          className="absolute left-0 top-1/2 z-[5] flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border-2 border-border-base bg-white text-base font-bold leading-none text-brand-light shadow-sh1 transition-brand hover:border-brand-light hover:bg-brand-light hover:text-white md:h-9 md:w-9 md:text-xl"
          onClick={() => slide(-1, 'prev')}
          aria-label="Previous Category"
        >
          &#8249;
        </button>

        <div className="touch-pan-y overflow-hidden py-1" ref={viewportRef}>
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
            {currentCategories.map((cat, idx) => (
              <Link
                key={cat.id}
                prefetch={false}
                href={cat.id === 'all' ? '/products' : `/category/${makeCatSlug(cat.id)}`}
                className={`group flex min-h-[58px] cursor-pointer items-center gap-2 rounded-[14px] border-[1.5px] border-brand-light/25 bg-white p-2 shadow-sh1 transition-brand hover:-translate-y-0.5 hover:border-brand-light hover:shadow-[0_8px_22px_rgba(68,167,252,.28)] md:min-h-[66px] md:gap-3 md:p-3 active:scale-[0.97]${
                  !hydrated && idx >= 4 ? ' max-[768px]:hidden' : ''
                }`}
                onClick={(e) => {
                  // Ctrl/Cmd/Shift/মিডল-ক্লিকে ব্রাউজারের স্বাভাবিক লিংক (নতুন ট্যাব); সাধারণ বাম-ক্লিকে আগের স্মুথ ফিল্টার
                  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  handleSelect(cat.id);
                }}
              >
                <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] group-hover:scale-110 md:h-[52px] md:w-[52px] ${CIRCLE_STYLE[VC_ICON_THEME]}`}>
                  <CatIcon icon={cat.icon} />
                </div>
                <div className="line-clamp-2 min-w-0 flex-1 font-body text-xs font-bold leading-[1.3] text-black dark:text-[#F8FAFC] md:text-[13px]">
                  {cat.name}
                </div>
              </Link>
            ))}
          </div>
        </div>

        <button
          type="button"
          ref={nextBtnRef}
          className="absolute right-0 top-1/2 z-[5] flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border-2 border-border-base bg-white text-base font-bold leading-none text-brand-light shadow-sh1 transition-brand hover:border-brand-light hover:bg-brand-light hover:text-white md:h-9 md:w-9 md:text-xl"
          onClick={() => slide(1, 'next')}
          aria-label="Next Category"
        >
          &#8250;
        </button>
      </div>

      <div className="mt-3.5 flex justify-center gap-1.5">
        {Array.from({ length: pageCount }).map((_, p) => (
          <button
            type="button"
            key={p}
            aria-label={`Go to category page ${p + 1}`}
            className={`relative h-1.5 cursor-pointer rounded-full transition-all duration-300 before:absolute before:-inset-2.5 before:content-[''] ${
              p === catPage ? 'w-5 bg-brand-light' : 'w-1.5 bg-border-base'
            }`}
            onClick={() => setCatPage(p)}
          />
        ))}
      </div>
    </div>
  );
}
