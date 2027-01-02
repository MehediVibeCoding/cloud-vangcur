'use client';

import { canGoBackInApp } from '@/lib/navBack';
import { startRouteProgress } from '@/lib/routeProgress';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import Footer from '@/app/components/layout/Footer';
import ProductCard from '@/app/components/home/ProductCard';
import { searchProducts, matchCategories } from '@/lib/searchData';
import { fetchProductsByIds } from '@/lib/productData';
import { DEFAULT_CATEGORIES } from '@/lib/categoryData';
import { arrangeCategories } from '@/lib/categoryVisibility';
import { sanitizeSvgHtml } from '@/lib/sanitize';
import { brandifyCategoryIcon, scopeSvgIds } from '@/lib/categoryData';
import { showToast } from '@/lib/toast';
import { useT } from '@/lib/i18n/useT';
import { RippleLayer, rippleThen } from '@/lib/ripple';
import type { Category, Product } from '@/types';
import SearchFilterPanel, { ActiveFilterChips } from './SearchFilterPanel';
import SearchPager from './SearchPager';
import {
  EMPTY_FILTERS, applyFilters, buildFacets, buildSearchUrl, queryBrandKey,
  filtersSignature, hasActiveFilters, parseFilters, type SearchFilters,
} from '@/lib/searchFilters';

// পেজপ্রতি ৪০টা পণ্য (মালিকের সিদ্ধান্ত, ডিসেম্বর ২০২৬)। ২ কলাম (মোবাইল) ও ৪ কলামে ৪০ পুরো সারিতে মেলে;
// ৩ কলাম (ট্যাবলেট) ও ৬ কলামে (বড় ডেস্কটপ) ৪০ মেলে না — তাই সেখানে ৪২ (পুরো সারি), যাতে কোনো পেজে সারি অসম্পূর্ণ না থাকে।
const PRODS_PER_PAGE = 40;
function pageSizeForViewport(): number {
  if (typeof window === 'undefined') return PRODS_PER_PAGE;
  const w = window.innerWidth;
  if (w >= 1280) return 42; // xl: ৬ কলাম × ৭ সারি
  if (w >= 1024) return 40; // lg: ৪ কলাম × ১০ সারি
  if (w >= 768) return 42;  // md: ৩ কলাম × ১৪ সারি
  return 40;                // মোবাইল/sm: ২ কলাম × ২০ সারি
}
// সার্চ-ইনডেক্স মডিউল-মেমরিতে রাখা হয় (ক্লায়েন্ট-নেভিগেশনে মডিউল বেঁচে থাকে): প্রোডাক্ট থেকে ব্যাক করলে ইনডেক্স আবার
// আনার অপেক্ষা (স্কেলেটন → ছোট পেজ → স্ক্রল ভুল জায়গা/ফুটারে) থাকে না, ফলাফল প্রথম রেন্ডারেই বসে।
// ৫ মিনিটের বেশি পুরনো হলে নতুন করে আনা হয় (নতুন/বদলানো প্রোডাক্ট ধরতে)।
const INDEX_MEM_TTL_MS = 5 * 60 * 1000;
let memIndex: { at: number; products: Product[] } | null = null;
function readMemIndex(): Product[] | null {
  if (!memIndex) return null;
  if (Date.now() - memIndex.at > INDEX_MEM_TTL_MS) { memIndex = null; return null; }
  return memIndex.products;
}
const MAX_SEARCH_LEN = 60;

function SearchHeader({ query, onApply, filterSlot }: { query: string; onApply: (v: string) => void; filterSlot?: React.ReactNode }) {
  const { t, lang } = useT();
  const router = useRouter();
  const [value, setValue] = useState(query);
  const lastLimitToastRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // ইউজার শব্দের শেষে স্পেস টাইপ করলে URL-এর (trim করা) মান যেন সেই স্পেস মুছে না দেয়
  useEffect(() => { setValue((prev) => (prev.trim() === query ? prev : query)); }, [query]);

  const handleBackToHome = (e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    rippleThen(e, () => {
      if (canGoBackInApp()) {
        router.back();
      } else {
        router.replace('/');
      }
    });
  };

  const handleChange = (rawVal: string) => {
    if (rawVal.length >= MAX_SEARCH_LEN) {
      const now = Date.now();
      if (now - lastLimitToastRef.current > 2200) {
        lastLimitToastRef.current = now;
        showToast(
          lang === 'en'
            ? 'Search limit reached (maximum 60 characters)'
            : 'সার্চের সর্বোচ্চ সীমা ৬০ অক্ষরে পৌঁছে গেছে',
          'error'
        );
      }
    }
    const clean = rawVal.replace(/[<>`]/g, '').slice(0, MAX_SEARCH_LEN);
    // শুধু ড্রাফট বদলায় — সার্চ প্রয়োগ হয় Enter বা সার্চ-আইকনে (কুপনের "প্রয়োগ/মুছুন"-এর মতো)
    setValue(clean);
  };

  const trimmedValue = value.trim();
  // প্রয়োগ-করা শব্দের সাথে ইনপুট হুবহু মিললে "মুছুন", নইলে সার্চ-আইকন
  const isApplied = trimmedValue.length > 0 && trimmedValue === query;

  const applySearch = () => {
    if (!trimmedValue) return;
    onApply(trimmedValue);
    inputRef.current?.blur(); // মোবাইলে কিবোর্ড নামিয়ে ফলাফল দেখানো
  };

  const clearSearch = () => {
    setValue('');
    onApply('');
    inputRef.current?.focus();
  };

  return (
    <div className="sticky top-[14px] z-[900] mx-2 mb-1.5 mt-[14px] max-[400px]:mx-1.5 sm:mx-3">
      <nav className="navbar-glass relative z-[900] rounded-[35px] border border-white/70 bg-white/80 shadow-sh1 backdrop-blur-[10px]">
        <div className="mx-auto flex h-[62px] max-w-[1300px] items-center gap-2.5 px-3 sm:gap-3 sm:px-5">
          <Link prefetch={false}
            href="/"
            onClick={handleBackToHome}
            aria-label={lang === 'en' ? 'Back to Home' : 'ফিরে যান'}
            title={lang === 'en' ? 'Back to Home' : 'ফিরে যান'}
            className="vc-press group relative before:absolute before:content-[''] before:-inset-y-[10px] before:-left-3 before:-right-1 md:before:hidden flex h-11 shrink-0 items-center gap-1.5 min-[420px]:gap-2 rounded-full border border-border-base bg-white/80 pl-2 pr-3 min-[420px]:pr-3.5 backdrop-blur-md hover:border-brand-light hover:bg-brand-bg/40 no-underline max-[400px]:pr-2 max-[400px]:pl-1.5"
          >
            <RippleLayer />
            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-light text-white shadow-xs transition-transform duration-brand group-hover:scale-105">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 12H5M12 19l-7-7 7-7" />
              </svg>
            </div>
            <span className="hidden min-[420px]:inline font-body text-[13px] font-extrabold text-ink transition-colors duration-brand group-hover:text-brand-light">
              {lang === 'en' ? 'Back to Home' : 'ফিরে যান'}
            </span>
            <span className="min-[420px]:hidden font-body text-[12px] font-extrabold text-ink transition-colors duration-brand group-hover:text-brand-light">
              {lang === 'en' ? 'Back' : 'ফিরে যান'}
            </span>
          </Link>

          <div className="relative flex-1">
            <svg className="pointer-events-none absolute left-[15px] top-1/2 -translate-y-1/2 text-brand-light/70" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
            </svg>
            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              maxLength={MAX_SEARCH_LEN}
              value={value}
              placeholder={query ? t('পুনরায় সার্চ করুন...') : (lang === 'en' ? 'Search products...' : 'পণ্য খুঁজুন...')}
              onChange={(e) => handleChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  applySearch();
                }
              }}
              autoComplete="off"
              aria-label={t('পুনরায় সার্চ করুন...')}
              style={{ outline: 'none', WebkitAppearance: 'none' }}
              className={`h-11 w-full rounded-full border border-border-base bg-white text-[14px] font-medium text-ink outline-none focus:outline-none focus:ring-0 focus-visible:outline-none transition-colors duration-200 focus:border-brand-light pl-10 ${value ? 'pr-[4.5rem]' : 'pr-4'}`}
            />
            {value && (
              // 🛠️ ফিক্স: আগে এই বাটনে top-1/2 + -translate-y-1/2 (Tailwind ক্লাস)
              // আর framer-motion-এর whileTap স্কেল — দুটোই একসাথে CSS "transform"
              // প্রপার্টি নিয়ন্ত্রণ করার চেষ্টা করত। ট্যাপ করলে framer-motion নিজের
              // transform (scale) বসিয়ে Tailwind-এর translateY(-50%) মুছে ফেলত,
              // ফলে বাটনটা হঠাৎ অর্ধেক উচ্চতা নিচে "নেমে" যেত। এখন translateY
              // বাদ দিয়ে বাইরের একটা flex-centered wrapper (inset-y-0 + items-center)
              // দিয়ে ভার্টিক্যাল সেন্টারিং করা হচ্ছে, তাই ভেতরের motion.button-এর
              // নিজের transform শুধু স্কেল-অ্যানিমেশনের জন্যই ফাঁকা থাকে — পজিশন
              // আর নড়ে না। পাশাপাশি চোখে-লাগা নীল সার্কেল X বাদ দিয়ে একটা হালকা
              // "মুছুন" টেক্সট-বাটন বসানো হয়েছে, যেটা কম জোরালো/কম বিরক্তিকর লাগবে।
              <div className="absolute inset-y-0 right-2 flex items-center">
                {isApplied ? (
                  <motion.button
                    type="button"
                    onClick={clearSearch}
                    whileTap={{ scale: 0.97 }}
                    transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                    aria-label={t('মুছুন')}
                    className="flex h-7 items-center rounded-full px-2.5 font-body text-[11.5px] font-bold text-muted transition-colors duration-brand hover:bg-surface-muted hover:text-brand-light"
                  >
                    {t('মুছুন')}
                  </motion.button>
                ) : (
                  <motion.button
                    type="button"
                    onClick={applySearch}
                    whileTap={{ scale: 0.97 }}
                    transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                    aria-label={lang === 'en' ? 'Search' : 'সার্চ করুন'}
                    className="flex h-7 w-8 items-center justify-center rounded-full bg-brand-light text-white transition-colors duration-brand hover:brightness-105"
                  >
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
                    </svg>
                  </motion.button>
                )}
              </div>
            )}
          </div>
          {filterSlot}
        </div>
      </nav>
    </div>
  );
}

function SearchGlyph() {
  return (
    <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-brand-bg/50 to-surface-muted text-brand-light/60">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
      </svg>
    </div>
  );
}

function ArrowRightIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 12h15M13 5.5 20 12l-7 6.5" />
    </svg>
  );
}

const brandCtaBtnClass = 'inline-flex items-center gap-2 rounded-full border-none bg-gradient-to-r from-info to-brand-light px-7 py-3 font-body text-sm font-bold text-white no-underline shadow-sh2 transition-colors duration-brand hover:brightness-[1.03]';

function CategoryIcon({ icon }: { icon?: string }) {
  const uid = useId();
  const isSvg = typeof icon === 'string' && icon.trim().startsWith('<svg');
  if (isSvg) {
    return (
      <span
        className="flex h-5 w-5 shrink-0 items-center justify-center vc-cat-icon text-brand-light [&_svg]:!h-5 [&_svg]:!w-5"
        dangerouslySetInnerHTML={{ __html: sanitizeSvgHtml(scopeSvgIds(brandifyCategoryIcon(icon), uid)) }}
      />
    );
  }
  return <span className="text-base leading-none">{icon || '📂'}</span>;
}

function NoQueryState() {
  const { t } = useT();
  return (
    <div className="flex flex-col items-center gap-3 px-5 py-20 text-center">
      <SearchGlyph />
      <p className="text-[15px] font-bold text-ink">{t('কিছু লিখে সার্চ করুন')}</p>
      <div className="my-1 flex w-full max-w-xs items-center gap-3 text-[12px] text-muted">
        <span className="h-px flex-1 bg-border-base" />
        {t('অথবা')}
        <span className="h-px flex-1 bg-border-base" />
      </div>
      <Link prefetch={false} href="/" className={brandCtaBtnClass}>
        {t('ওয়েবসাইটের হোম পেইজে ফিরে যান')} <ArrowRightIcon />
      </Link>
    </div>
  );
}

function ZeroResultsState({ query }: { query: string }) {
  const { t, lang } = useT();
  return (
    <div className="flex flex-col items-center gap-3 px-5 py-16 text-center">
      <SearchGlyph />
      <p className="text-[15px] font-bold text-ink">
        {lang === 'en' ? <>No products found for &quot;{query}&quot;</> : <>&quot;{query}&quot; এর জন্য কোনো পণ্য পাওয়া যায়নি</>}
      </p>
      <p className="max-w-sm text-[13px] text-muted">{t('অন্য কোনো নাম দিয়ে উপরের সার্চ বক্সে খুঁজে দেখুন, অথবা নিচের বাটনে ক্লিক করে ওয়েবসাইটের হোম পেইজে ফিরে যান।')}</p>
      <Link prefetch={false} href="/" className={`mt-1 ${brandCtaBtnClass}`}>
        {t('ওয়েবসাইটের হোম পেইজে ফিরে যান')} <ArrowRightIcon />
      </Link>
    </div>
  );
}

function EndOfResults() {
  const { t } = useT();
  return (
    <div className="col-span-full flex flex-col items-center gap-3.5 px-4 pb-2 pt-7 text-center">
      <p className="font-body text-[13.5px] font-medium text-muted">{t('আর কোনো প্রোডাক্ট নেই')}</p>
      <Link prefetch={false} href="/" className={brandCtaBtnClass}>
        {t('ওয়েবসাইটের হোম পেইজে ফিরে যান')} <ArrowRightIcon />
      </Link>
    </div>
  );
}

function cleanQuery(raw: string): string {
  return raw.replace(/[<>`]/g, '').trim().slice(0, MAX_SEARCH_LEN);
}

// ফলাফলের তালিকা — নাম্বার পেজিনেশনসহ (১ ২ ৩ … পরের), /products পেজের মতো।
// আগে এখানে ইনফিনিট-স্ক্রল + "আরো প্রোডাক্ট দেখুন" বাটন ছিল; এখন প্রতিটা পেজে ডিভাইস অনুযায়ী নির্দিষ্ট সংখ্যা কার্ড,
// আর নিচে পেজ-নাম্বার। `key={query|ফিল্টার}` দিয়ে বসানো হয়, তাই শব্দ/ফিল্টার বদলালে আবার ১ নম্বর পেজ থেকে শুরু হয় —
// কিন্তু দাম/স্টকের আপডেট বা ইনডেক্স লোড হওয়ায় বর্তমান পেজ আর রিসেট হয় না।
function ResultsList({ results, total, initialPage }: { results: Product[]; total: number; initialPage: number }) {
  const { t } = useT();
  const supabase = useRef(createClient()).current;

  // সার্ভার/প্রথম রেন্ডারে সবসময় PRODS_PER_PAGE (হাইড্রেশন মিলে যায়); mount-এর পর ডিভাইস অনুযায়ী বদলায়
  const [pageSize, setPageSize] = useState(() => pageSizeForViewport());
  const [page, setPage] = useState(Math.max(1, initialPage));
  const topRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setPageSize(pageSizeForViewport()); }, []);

  // বাকি ম্যাচ এখনো ইনডেক্স থেকে আসছে — তখন মোট সংখ্যা `total`, আসা তালিকা তার চেয়ে ছোট
  const pending = results.length < total;
  const knownCount = Math.max(results.length, total);
  const totalPages = Math.max(1, Math.ceil(knownCount / pageSize));
  // ইনডেক্স লোড শেষে মোট পেজ কমে গেলে (বা URL-এ বড় ?page= থাকলে) শেষ পেজে নামিয়ে আনি
  const curPage = pending ? page : Math.min(page, totalPages);
  const start = (curPage - 1) * pageSize;
  const pageItems = results.slice(start, start + pageSize);
  const waitingForData = pending && pageItems.length === 0; // দূরের পেজ, কিন্তু ডেটা এখনো আসেনি

  const goToPage = useCallback((p: number) => {
    setPage(p);
    try {
      const u = new URL(window.location.href);
      if (p > 1) u.searchParams.set('page', String(p));
      else u.searchParams.delete('page');
      window.history.replaceState(window.history.state, '', u.pathname + u.search);
    } catch {
      // ignore
    }
    // নতুন পেজের শুরুতে — স্টিকি হেডারের নিচে — স্ক্রল
    const el = topRef.current;
    if (el) {
      const y = el.getBoundingClientRect().top + window.scrollY - 90;
      window.scrollTo({ top: Math.max(0, y), left: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, []);

  // 🔒 দাম/স্টক আপডেট (প্রতি ৩ মিনিটে, ট্যাব দৃশ্যমান থাকলে) — শুধু যে প্রোডাক্টগুলো
  // এখন স্ক্রিনে আছে সেগুলোর জন্য। ফলাফল আলাদা `fresh` ম্যাপে থাকে; ব্যর্থ হলে বা ফাঁকা
  // এলে কিছুই মোছা হয় না (আগে ব্যর্থ হলে পুরো তালিকা মুছে "০টি পণ্য" হয়ে যেত)।
  const [fresh, setFresh] = useState<Map<string, Product>>(() => new Map());
  const visibleIdsRef = useRef<(number | string)[]>([]);
  visibleIdsRef.current = pageItems.map((p) => p.id);

  useEffect(() => {
    let cancelled = false;
    const POLL_MS = 600000;
    const VISIBILITY_COOLDOWN_MS = 120000;
    let lastTickAt = Date.now();

    const tick = async () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      lastTickAt = Date.now();
      const ids = visibleIdsRef.current.slice(0, 60);
      if (!ids.length) return;

      try {
        const ctl = new AbortController();
        const timeout = setTimeout(() => ctl.abort(), 6000);
        const res = await fetch('/api/live-products', { signal: ctl.signal });
        clearTimeout(timeout);
        if (res.ok) {
          const json = (await res.json()) as {
            items?: { id: number | string; price: number; old: number; stock: number; badge: string }[];
          };
          if (cancelled) return;
          if (Array.isArray(json.items) && json.items.length > 0) {
            const liveMap = new Map(json.items.map((i) => [String(i.id), i]));
            setFresh((prev) => {
              const next = new Map(prev);
              for (const id of ids) {
                const live = liveMap.get(String(id));
                if (live) {
                  const existing = next.get(String(id));
                  next.set(String(id), existing ? { ...existing, ...live } : ({ ...live } as Product));
                }
              }
              return next;
            });
            return;
          }
        }
      } catch {
        // Fallback to fetchProductsByIds if live endpoint fails
      }

      try {
        const rows = await fetchProductsByIds(supabase, ids);
        if (cancelled || !rows.length) return;
        setFresh((prev) => {
          const next = new Map(prev);
          for (const r of rows) next.set(String(r.id), r);
          return next;
        });
      } catch {
        // ignore
      }
    };

    const timer = setInterval(tick, POLL_MS);
    const onVisible = () => {
      if (typeof document !== 'undefined' && !document.hidden && Date.now() - lastTickAt >= VISIBILITY_COOLDOWN_MS) {
        void tick();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [supabase]);

  const visibleItems = pageItems.map((p) => {
    const f = fresh.get(String(p.id));
    return f ? { ...p, ...f } : p;
  });

  const isLastPage = curPage >= totalPages && !pending;

  return (
    <div ref={topRef}>
      {waitingForData ? (
        <div className="flex h-[200px] items-center justify-center gap-2 text-[13px] text-muted">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="animate-spin">
            <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" />
          </svg>
          {t('লোড হচ্ছে...')}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {visibleItems.map((p, i) => (
            <ProductCard key={p.id} prod={p} isFirst={i === 0} index={i} />
          ))}
          {isLastPage && <EndOfResults />}
        </div>
      )}
      <SearchPager page={curPage} totalPages={totalPages} onChange={goToPage} />
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="rounded-[18px] bg-white p-1 shadow-[0_4px_14px_rgba(0,88,199,.12)]">
          <div className="aspect-[0.57] animate-pulse rounded-[14px] bg-brand-bg/30" />
        </div>
      ))}
    </div>
  );
}

interface SearchClientProps {
  initialQuery: string;
  initialResults: Product[];
  initialTotal: number;
  initialCategories?: Category[];
}

export default function SearchClient({ initialQuery, initialResults, initialTotal, initialCategories }: SearchClientProps) {
  const { t, lang } = useT();
  const searchParams = useSearchParams();
  const router = useRouter();
  const urlQuery = cleanQuery(searchParams.get('q') || '');
  // প্রয়োগ-করা সার্চ শব্দ লোকাল স্টেটে (Enter/আইকনে বদলায়); URL বাইরে থেকে (অন্য সার্চ থেকে এলে) বদলালে মিলিয়ে নেওয়া হয়।
  // আগে সরাসরি useSearchParams-এর উপর নির্ভর ছিল — replaceState-এ তা সবসময় ধরা পড়ত না, তাই নতুন শব্দে কিছুই হতো না।
  const [query, setQuery] = useState(urlQuery);
  const lastUrlQueryRef = useRef(urlQuery);
  useEffect(() => {
    if (lastUrlQueryRef.current === urlQuery) return;
    lastUrlQueryRef.current = urlQuery;
    setQuery(urlQuery);
  }, [urlQuery]);

  const cats = initialCategories && initialCategories.length ? initialCategories : DEFAULT_CATEGORIES;

  // সার্ভার শুধু প্রথম সার্চের মিলে যাওয়া প্রোডাক্ট পাঠায়। ব্যবহারকারী এই পেজেই নতুন শব্দ লিখলে
  // (অথবা ম্যাচ অনেক হলে) তখনই — একবার — হালকা ইনডেক্স আনা হয় (/api/search-index, সার্ভারের
  // একই ক্যাশ), আর পরের সব সার্চ ব্রাউজারেই চলে।
  const truncated = initialTotal > initialResults.length;
  const needIndex = query !== initialQuery || truncated;
  const [index, setIndex] = useState<Product[] | null>(() => readMemIndex());
  const [indexError, setIndexError] = useState(false);
  const fetchingRef = useRef(false);

  const loadSearchIndex = useCallback(() => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    setIndexError(false);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    fetch('/api/search-index', { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { products?: Product[] } | null) => {
        clearTimeout(timer);
        if (d && Array.isArray(d.products) && d.products.length) {
          memIndex = { at: Date.now(), products: d.products };
          setIndex(d.products);
          setIndexError(false);
        } else if (initialResults.length > 0) {
          setIndex(initialResults);
          setIndexError(false);
        } else {
          setIndex(null);
          setIndexError(true);
        }
      })
      .catch(() => {
        clearTimeout(timer);
        if (initialResults.length > 0) {
          setIndex(initialResults);
          setIndexError(false);
        } else {
          setIndex(null);
          setIndexError(true);
        }
      })
      .finally(() => { fetchingRef.current = false; });
  }, [initialResults]);

  useEffect(() => {
    if (!needIndex || index || fetchingRef.current) return;
    loadSearchIndex();
  }, [needIndex, index, loadSearchIndex]);

  // ── ফিল্টার ও সর্ট ──────────────────────────────────────────────────────────
  // INTENTIONAL: query লোকাল স্টেটে থাকে; URL শুধু history.replaceState দিয়ে আপডেট হয় (নেভিগেশন ছাড়া)।
  // অবস্থা লোকাল স্টেটে (তাৎক্ষণিক), URL-এ লেখা হয় history.replaceState দিয়ে (সার্ভার রিকোয়েস্ট ছাড়া)।
  // শুরুর মান useSearchParams থেকে — শেয়ার করা লিংক খুললে সার্ভারের প্রথম HTML-ই ফিল্টার-করা আসে।
  const [filters, setFilters] = useState<SearchFilters>(() => parseFilters(searchParams));
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const searchParamsSig = searchParams.toString();
  const lastParamsSigRef = useRef(searchParamsSig);
  useEffect(() => {
    if (lastParamsSigRef.current === searchParamsSig) return;
    lastParamsSigRef.current = searchParamsSig;
    const parsed = parseFilters(searchParams);
    setFilters((prev) => (filtersSignature(prev) === filtersSignature(parsed) ? prev : parsed));
  }, [searchParamsSig, searchParams]);

  // null = এখনো লোড হচ্ছে
  const baseResults = useMemo<Product[] | null>(() => {
    if (!query) return [];
    if (index) return searchProducts(index, query);
    if (query === initialQuery) return initialResults;
    return null;
  }, [query, index, initialQuery, initialResults]);

  const results = useMemo<Product[] | null>(
    () => (baseResults === null ? null : applyFilters(baseResults, filters)),
    [baseResults, filters],
  );
  const facets = useMemo(
    () => (baseResults ? buildFacets(baseResults, filters, cats) : { brands: [], cats: [], prices: [] }),
    [baseResults, filters, cats],
  );
  const brandLabels = useMemo(() => Object.fromEntries(facets.brands.map((b) => [b.key, b.label])), [facets.brands]);
  const catLabels = useMemo(() => Object.fromEntries(facets.cats.map((c) => [c.key, c.label])), [facets.cats]);
  // সার্চ শব্দ নিজেই ব্র্যান্ডের নাম (যেমন "hoco") হলে ব্র্যান্ড-ফিল্টার লুকিয়ে ক্যাটাগরি-ফিল্টারই থাকে
  const showBrandFilter = useMemo(() => !baseResults || !queryBrandKey(query, baseResults), [baseResults, query]);
  const filtersActive = hasActiveFilters(filters);
  const filterSig = filtersSignature(filters);

  // পেজ নম্বর (?page=N): শুধু প্রথম লোডে URL থেকে পড়া হয় (শেয়ার/ব্যাক করা লিংকে ওই পেজেই নামবে)।
  // শব্দ বা ফিল্টার বদলালে ফলাফল নতুন, তাই আবার ১ নম্বর পেজ — ?page= তখন URL থেকে বাদ যায়।
  const initialPageRef = useRef<number>((() => {
    const n = parseInt(searchParams.get('page') || '1', 10);
    return Number.isFinite(n) && n > 1 && n < 10000 ? n : 1;
  })());
  const firstListKeyRef = useRef<string | null>(null);

  // ফিল্টার বদলালে URL আপডেট (কোয়েরি থাকলে)
  const urlFirstRunRef = useRef(true);
  // ফিল্টার প্যানেল খোলা থাকাকালীন URL বদলালে useHistoryModal-এর history-স্লট (URL মিলিয়ে দেখা হয়) নষ্ট হয়ে একটা বাড়তি
  // এন্ট্রি রয়ে যেত — তাই খোলা অবস্থায় URL লেখা স্থগিত; বন্ধের পর (ব্যাক-এন্ট্রি সরার জন্য একটু সময় দিয়ে) একবারে লেখা হয়।
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const panelWasOpenRef = useRef(false);
  useEffect(() => {
    if (!query) return undefined;
    if (filterPanelOpen) {
      panelWasOpenRef.current = true;
      return undefined;
    }
    const write = () => {
      const wasFirst = urlFirstRunRef.current;
      urlFirstRunRef.current = false;
      const url = buildSearchUrl(query, filters);
      if (typeof window === 'undefined') return;
      const cur = new URL(window.location.href);
      const pg = cur.searchParams.get('page');
      cur.searchParams.delete('page');
      const curNoPage = cur.pathname + cur.search;
      if (url !== curNoPage) {
        // প্রথম রান ছাড়া সবসময় page বাদ; প্রথম রানে (URL-এর ফরম্যাট আলাদা হলেও) পেজ নম্বর ধরে রাখি
        window.history.replaceState(window.history.state, '', wasFirst && pg ? `${url}&page=${encodeURIComponent(pg)}` : url);
      }
    };
    if (panelWasOpenRef.current) {
      panelWasOpenRef.current = false;
      const timer = setTimeout(write, 180);
      return () => clearTimeout(timer);
    }
    write();
    return undefined;
  }, [filters, query, filterPanelOpen]);

  // URL আপডেট শুধু ব্রাউজারের history-তে — Next.js-এর সার্ভার-রিকোয়েস্ট ছাড়া (router.replace
  // প্রতিবার সার্ভার থেকে পুরো পেজ আবার আনত)। useSearchParams এটা নিজে ধরে নেয়।
  const handleApply = useCallback((value: string) => {
    const clean = cleanQuery(value);
    // নতুন শব্দে আগের ব্র্যান্ড/ক্যাটাগরি-নির্বাচন অপ্রাসঙ্গিক হতে পারে — তাই শুধু ওই দুটো মুছে যায়; দাম/সর্ট/স্টক থাকে
    if (filtersRef.current.brands.length || filtersRef.current.cats.length) {
      setFilters((f) => (f.brands.length || f.cats.length ? { ...f, brands: [], cats: [] } : f));
      filtersRef.current = { ...filtersRef.current, brands: [], cats: [] };
    }
    setQuery(clean);
    window.history.replaceState(window.history.state, '', buildSearchUrl(clean, filtersRef.current));
  }, []);

  const goToHomeCategory = useCallback((catId: string) => {
    // হোমে গিয়ে ক্যাটাগরির পণ্য দেখানোর সময় হিরো কার্ডের এন্ট্রি অ্যানিমেশন যেন না চলে —
    // <html>-এ একটা অ্যাট্রিবিউট বসাই (HeroSlider/TrustStrip-এর CSS ও ScrollReveal এটা দেখে অ্যানিমেশন বন্ধ রাখে)।
    // অ্যাট্রিবিউটটা সরানো হয় না: সরালে `animation: none` উঠে গিয়ে CSS অ্যানিমেশন নতুন করে শুরু হতো (কয়েক সেকেন্ড পর
    // কার্ড হঠাৎ আবার ফেড-ইন)। নতুন ডকুমেন্ট (পুরো রিলোড) পেলেই অ্যাট্রিবিউট আপনা-আপনি যায়।
    document.documentElement.setAttribute('data-skip-home-anim', '');
    startRouteProgress();
    router.push(`/?cat=${encodeURIComponent(catId)}`);
  }, [router]);

  const matchedCats = useMemo(
    () => (index ? matchCategories(arrangeCategories(cats, index), query, 8) : []),
    [cats, query, index],
  );
  const hasQuery = query.length > 0;
  const count = results === null ? null : (filtersActive || index || query !== initialQuery ? results.length : initialTotal);
  const total = count ?? 0;
  const showCategorySection = matchedCats.length > 0;
  const showCountLine = count !== null && (matchedCats.length > 0 || count > 0);

  // প্রথম তালিকার key মনে রাখি: শুধু সেটার জন্যই URL-এর ?page= কাজ করে; পরে শব্দ/ফিল্টার বদলালে ১ নম্বর পেজ
  const listKey = `${query}|${filterSig}`;
  if (firstListKeyRef.current === null) firstListKeyRef.current = listKey;
  const initialPage = listKey === firstListKeyRef.current ? initialPageRef.current : 1;

  return (
    <>
      <SearchHeader
        query={query}
        onApply={handleApply}
        filterSlot={(
          <SearchFilterPanel
            filters={filters}
            onChange={setFilters}
            brands={facets.brands}
            categories={facets.cats}
            showBrands={showBrandFilter}
            prices={facets.prices}
            resultCount={count ?? 0}
            lang={lang}
            hidden={!hasQuery}
            onOpenChange={setFilterPanelOpen}
          />
        )}
      />

      <div className="mx-auto mb-11 mt-3 min-h-[40vh] max-w-[1300px] px-5">
        {!hasQuery ? (
          <NoQueryState />
        ) : (
          <>
            {showCategorySection && (
              <div className="mb-4">
                <h2 className="mb-2.5 text-[13px] font-bold text-ink">{t('ক্যাটাগরি')}</h2>
                <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                  {matchedCats.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => goToHomeCategory(c.id)}
                      className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-border-base bg-white px-4 py-2.5 text-[13px] font-semibold text-ink transition-colors duration-brand hover:border-brand-light hover:bg-[#F0F8FF] dark:hover:bg-brand-dark-card"
                    >
                      <CategoryIcon icon={c.icon} />
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {showCountLine && (
              <p role="status" aria-live="polite" className="mb-4 text-[13px] text-muted">{lang === 'en' ? `${count} products found` : `${count}টি পণ্য পাওয়া গেছে`}</p>
            )}

            <ActiveFilterChips filters={filters} onChange={setFilters} brandLabels={brandLabels} catLabels={catLabels} lang={lang} />

            {indexError && results === null ? (
              <div className="flex flex-col items-center gap-3 px-5 py-14 text-center">
                <SearchGlyph />
                <p className="text-[15px] font-bold text-ink">
                  {lang === 'en' ? 'Network error loading search index' : 'সার্চ ইনডেক্স লোড করতে সমস্যা হয়েছে'}
                </p>
                <button type="button" onClick={loadSearchIndex} className={brandCtaBtnClass}>
                  {lang === 'en' ? 'Try again' : 'আবার চেষ্টা করুন'}
                </button>
              </div>
            ) : results === null ? (
              <ResultsSkeleton />
            ) : results.length === 0 && filtersActive && baseResults && baseResults.length > 0 ? (
              <div className="flex flex-col items-center gap-3 px-5 py-14 text-center">
                <SearchGlyph />
                <p className="text-[15px] font-bold text-ink">
                  {lang === 'en' ? 'No products match these filters' : 'এই ফিল্টারে কোনো পণ্য মেলেনি'}
                </p>
                <button type="button" onClick={() => setFilters({ ...EMPTY_FILTERS, sort: filters.sort })} className={brandCtaBtnClass}>
                  {lang === 'en' ? 'Clear all filters' : 'সব ফিল্টার মুছুন'}
                </button>
              </div>
            ) : results.length === 0 ? (
              <ZeroResultsState query={query} />
            ) : (
              <ResultsList key={listKey} results={results} total={total} initialPage={initialPage} />
            )}
          </>
        )}
      </div>

      <Footer eager />
    </>
  );
}
