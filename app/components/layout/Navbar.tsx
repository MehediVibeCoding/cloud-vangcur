'use client';

import { startRouteProgress } from '@/lib/routeProgress';
import { useState, useEffect, useRef, useCallback, useMemo, useId, type RefObject } from 'react';
import Link from 'next/link';
import VangcurLogoMark from '@/app/components/ui/VangcurLogoMark';
import { useRouter } from 'next/navigation';
import { motion } from 'motion/react';
import { createClient } from '@/lib/supabase/client';
import { useCartStore } from '@/lib/store/cartStore';
import { prefetchCheckoutOnce } from '@/lib/checkoutPrefetch';
import { prefetchSearchOnce } from '@/lib/searchPrefetch';
import { firstGraphemes } from '@/lib/textCut';
import { lockBody, unlockBody, isModalOpen } from '@/lib/bodyScrollLock';
import { scrollToProductsSection } from '@/lib/scrollToProducts';
import { fetchCatalogIndex, productHref } from '@/lib/productData';
import { optimizeCloudinaryUrl } from '@/lib/cloudinaryUrl';
import { searchProducts, matchCategories as matchCategoriesData } from '@/lib/searchData';
import { DEFAULT_CATEGORIES, fetchCategories, makeCatSlug, CATEGORY_FILTER_EVENT, brandifyCategoryIcon, scopeSvgIds } from '@/lib/categoryData';
import { arrangeCategories } from '@/lib/categoryVisibility';
import { getRecentSearches, addRecentSearch, removeRecentSearch, clearRecentSearches } from '@/lib/recentSearches';
import { sanitizeSvgHtml } from '@/lib/sanitize';
import { WISHLIST_NAV_HIT_EVENT, OPEN_TRACK_ORDER_EVENT } from '@/lib/uiEvents';
import { showToast } from '@/lib/toast';
import { useT } from '@/lib/i18n/useT';
import { RippleLayer, rippleThen } from '@/lib/ripple';
import type { Product, Category, CurrentUser } from '@/types';
import SearchFilterPanel from '@/app/search/SearchFilterPanel';
import { EMPTY_FILTERS, buildSearchUrl } from '@/lib/searchFilters';
import { applyListing, isFiltering, useListingFilterStore } from '@/lib/store/listingFilterStore';
import { suppressHistoryCleanup } from '@/lib/useHistoryModal';
import { canGoBackInApp } from '@/lib/navBack';

const MAX_SEARCH_LEN = 60;
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000;

function getCachedSearchData(): { prods: Product[] | null; cats: Category[] | null } {
  if (typeof window === 'undefined') return { prods: null, cats: null };
  try {
    const rawP = sessionStorage.getItem('vc_search_prods_cache');
    const rawC = sessionStorage.getItem('vc_search_cats_cache');
    const rawTs = sessionStorage.getItem('vc_search_cache_ts');
    const ts = Number(rawTs) || 0;
    if (Date.now() - ts < SEARCH_CACHE_TTL_MS && rawP) {
      return {
        prods: JSON.parse(rawP),
        cats: rawC ? JSON.parse(rawC) : null,
      };
    }
  } catch {
    // ignore
  }
  return { prods: null, cats: null };
}

function setCachedSearchData(prods: Product[], cats: Category[]) {
  if (typeof window === 'undefined') return;
  try {
    if (prods.length) sessionStorage.setItem('vc_search_prods_cache', JSON.stringify(prods));
    if (cats.length) sessionStorage.setItem('vc_search_cats_cache', JSON.stringify(cats));
    sessionStorage.setItem('vc_search_cache_ts', String(Date.now()));
  } catch {
    // storage might be full, safe to ignore
  }
}

interface NavbarProps {
  cartCount?: number;
  wishCount?: number;
  onCartClick?: () => void;
  onWishClick?: () => void;
  onLoginClick?: () => void;
  onTrackClick?: () => void;
  currentUser?: CurrentUser | null;
  onAccountClick?: () => void;
  sticky?: boolean;
  showHomeButton?: boolean;
  /** "ফিরে যান"-এর নিজস্ব আচরণ; true ফেরত দিলে সাধারণ ব্যাক চলে না */
  onBackButton?: () => boolean;
}

function formatNavbarName(name?: string | null): string {
  if (!name) return '';
  const clean = name.trim();
  if (!clean) return '';
  const firstName = clean.split(/\s+/)[0] || '';
  // চোখে-দেখা ৫টা অক্ষর (বাংলা কার-চিহ্ন/যুক্তাক্ষর ভাঙে না)
  return firstGraphemes(firstName, 5);
}

function getNavbarInitials(name?: string | null): string {
  if (!name) return '?';
  const clean = name.trim();
  if (!clean) return '?';
  const words = clean.split(/\s+/);
  // প্রথম দুই শব্দের প্রথম অক্ষর (অক্ষরের মাঝখানে কাটে না)
  return words.slice(0, 2).map((w) => firstGraphemes(w, 1)).join('').toUpperCase();
}

function SearchIcon({ className = '' }: { className?: string }) {
  return (
    <svg className={className} width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
    </svg>
  );
}

function NavWishlistIcon({
  wrapRef, liquidPhase,
}: {
  wrapRef: RefObject<HTMLDivElement | null>;
  liquidPhase: 'idle' | 'filling' | 'full' | 'draining';
}) {
  const filled = liquidPhase === 'filling' || liquidPhase === 'full';
  const clipTop = filled ? 0 : 100;
  const duration = liquidPhase === 'filling' ? '650ms' : liquidPhase === 'draining' ? '500ms' : '0ms';
  const easing = liquidPhase === 'draining' ? 'cubic-bezier(.55,0,.55,1)' : 'cubic-bezier(.34,1.56,.64,1)';
  const heartPath = 'M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z';
  return (
    <div id="nav-wishlist-icon" ref={wrapRef} className="relative flex h-5 w-5 items-center justify-center">
      <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
        <path d={heartPath} />
      </svg>
      <div
        className={`pointer-events-none absolute inset-0 ${liquidPhase === 'filling' ? 'animate-liquid-wobble' : ''}`}
        style={{ clipPath: `inset(${clipTop}% 0 0 0)`, transition: `clip-path ${duration} ${easing}` }}
      >
        <svg width="20" height="20" fill="#44A7FC" stroke="none" viewBox="0 0 24 24">
          <path d={heartPath} />
        </svg>
      </div>
    </div>
  );
}

function SearchThumb({ imgVal }: { imgVal?: string }) {
  const isUrl = typeof imgVal === 'string' && (imgVal.startsWith('http://') || imgVal.startsWith('https://'));
  return (
    <div className="flex h-[42px] w-[42px] shrink-0 items-center justify-center overflow-hidden rounded-[9px] bg-surface-muted text-[22px]">
      {isUrl
        ? <img src={optimizeCloudinaryUrl(imgVal, 120)} alt="" className="h-10 w-10 rounded-md object-cover" loading="lazy" decoding="async" />
        : <span className="text-2xl">{imgVal || '📦'}</span>}
    </div>
  );
}

function CategoryIcon({ icon }: { icon?: string }) {
  const uid = useId();
  const isSvg = typeof icon === 'string' && icon.trim().startsWith('<svg');
  if (isSvg) {
    return (
      <div
        className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[9px] bg-brand-bg vc-cat-icon text-brand-light [&_svg]:!h-[22px] [&_svg]:!w-[22px]"
        dangerouslySetInnerHTML={{ __html: sanitizeSvgHtml(scopeSvgIds(brandifyCategoryIcon(icon), uid)) }}
      />
    );
  }
  return <div className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[9px] bg-brand-bg text-xl">{icon || '📂'}</div>;
}

function matchCategoryList(cats: Category[], q: string): Category[] {
  return matchCategoriesData(cats, q, 5);
}

// নাম সবসময় শুরু থেকে দেখানো হয় — সামনের দিকে কখনো "..." বসে না।
// লম্বা নাম কাটার কাজ CSS করে (line-clamp-2): শুধু শেষে "..." আসে, দরকার হলে দুই লাইনে ভেঙে।
function highlightMatch(text: string, q: string) {
  const needle = q.trim();
  const idx = needle ? text.toLowerCase().indexOf(needle.toLowerCase()) : -1;
  if (idx === -1) return text;
  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + needle.length);
  const after = text.slice(idx + needle.length);
  return (
    <>{before}<span className="bg-brand-light-hover/20 text-brand-light font-bold">{match}</span>{after}</>
  );
}

const searchInputClass = 'w-full rounded-full border-[1.5px] border-brand-light/20 bg-brand-bg/25 py-[9px] pl-10 pr-3.5 font-body text-base text-ink placeholder:text-muted focus:border-brand-light focus:bg-white focus:outline-none focus:ring-0 focus-visible:outline-none outline-none';
const desktopSearchInputClass = 'w-full cursor-text rounded-full border-[1.5px] border-brand-light/20 bg-brand-bg/25 py-[9px] pl-10 pr-3.5 font-body text-[13px] text-ink placeholder:text-muted focus:border-brand-light focus:bg-white focus:outline-none focus:ring-0 focus-visible:outline-none outline-none';

const DEFAULT_POPULAR_SEARCHES = [
  'Neon Light', 'Smart Watch', 'Power Bank', 'TWS Earbuds', 'Headphone', 'Humidifier',
];

function SearchDefaultPanel({
  recentSearches, popularSearches, popularCategories, onPickRecent, onRemoveRecent, onClearRecent, onGoToCat,
}: {
  recentSearches: string[];
  popularSearches: string[];
  popularCategories: Category[];
  onPickRecent: (term: string) => void;
  onRemoveRecent: (term: string) => void;
  onClearRecent: () => void;
  onGoToCat: (id: string) => void;
}) {
  const { t } = useT();
  return (
    <div className="py-1.5">
      {recentSearches.length > 0 ? (
        <>
          <div className="flex items-center justify-between px-3.5 pb-1.5 pt-1.5 text-[11px] font-bold uppercase tracking-[.5px] text-muted">
            <span>{t('সাম্প্রতিক অনুসন্ধান')}</span>
            <button type="button" className="cursor-pointer text-[11px] font-semibold uppercase text-brand-light hover:underline" onClick={(e) => { e.stopPropagation(); onClearRecent(); }}>{t('সব মুছুন')}</button>
          </div>
          <div className="flex flex-wrap gap-2 px-3.5 pb-2.5">
            {recentSearches.map((term) => (
              <span
                key={term}
                className="flex items-center gap-1.5 rounded-full bg-surface-muted py-1.5 pl-3.5 pr-2 text-[12.5px] font-medium text-ink transition-colors hover:bg-border-base"
              >
                <button
                  type="button"
                  className="cursor-pointer"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onPickRecent(term)}
                >
                  {term}
                </button>
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                  className="flex h-[16px] w-[16px] shrink-0 items-center justify-center rounded-full text-muted hover:bg-white hover:text-brand-light"
                  onClick={(e) => { e.stopPropagation(); onRemoveRecent(term); }}
                  aria-label={t('মুছুন')}
                >
                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
                </motion.button>
              </span>
            ))}
          </div>
          <div className="mx-3.5 mb-1.5 h-px bg-border-base" />
        </>
      ) : popularSearches.length > 0 && (
        <>
          <div className="px-3.5 pb-1.5 pt-1.5 text-[11px] font-bold uppercase tracking-[.5px] text-muted">
            {t('জনপ্রিয় সার্চ')}
          </div>
          <div className="flex flex-wrap gap-2 px-3.5 pb-2.5">
            {popularSearches.map((term) => (
              <button
                key={term}
                type="button"
                className="cursor-pointer rounded-full bg-surface-muted py-1.5 px-3.5 text-[12.5px] font-medium text-ink transition-colors hover:bg-border-base"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPickRecent(term)}
              >
                {term}
              </button>
            ))}
          </div>
          <div className="mx-3.5 mb-1.5 h-px bg-border-base" />
        </>
      )}
      {popularCategories.length > 0 && (
        <>
          <div className="flex items-center justify-between px-3.5 pb-2 pt-1.5 text-[11px] font-bold uppercase tracking-[.5px] text-muted">
            <span>{t('জনপ্রিয় ক্যাটাগরি')}</span>
          </div>
          <div className="grid grid-cols-4 gap-2 px-3.5 pb-3">
            {popularCategories.map((c) => (
              <button
                type="button"
                key={c.id}
                className="flex flex-col items-center gap-1.5 rounded-[12px] p-1.5 text-center transition-colors hover:bg-surface-muted"
                onClick={() => onGoToCat(c.id)}
              >
                <CategoryIcon icon={c.icon} />
                <span className="line-clamp-1 text-[11px] font-semibold text-ink">{c.name}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function SearchDropdown({
  searchQuery, searchResults, catResults, onGoToSearch, onGoToCat, onPick, wide, positioned = true, tall = false,
  isDefaultView = false, recentSearches = [], popularSearches = [], popularCategories = [], onPickRecent, onRemoveRecent, onClearRecent,
}: {
  searchQuery: string;
  searchResults: Product[];
  catResults: Category[];
  onGoToSearch: () => void;
  onGoToCat: (id: string) => void;
  onPick: () => void;
  wide?: boolean;
  positioned?: boolean;
  tall?: boolean;
  isDefaultView?: boolean;
  recentSearches?: string[];
  popularSearches?: string[];
  popularCategories?: Category[];
  onPickRecent?: (term: string) => void;
  onRemoveRecent?: (term: string) => void;
  onClearRecent?: () => void;
}) {
  const { t, lang } = useT();
  const catName = (catId: string) => (catResults.find((c) => c.id === catId) || {}).name || catId;
  return (
    <div
      className={`search-dropdown-reveal search-dropdown-glass ${positioned ? `absolute z-[1100] ${wide ? '-left-5 -right-5' : 'left-0 right-0'}` : 'relative z-[1100] w-full'} ${tall ? 'max-h-[55vh] supports-[height:100dvh]:max-h-[55dvh]' : 'max-h-[420px]'} flex flex-col overflow-hidden rounded-[14px] border border-white/60 bg-white/95 shadow-sh1 backdrop-blur-[8px]`}
      style={positioned ? { top: 'calc(100% + 14px)' } : undefined}
    >
      {isDefaultView ? (
        <div className="sleek-scrollbar overflow-y-auto">
          <SearchDefaultPanel
            recentSearches={recentSearches}
            popularSearches={popularSearches}
            popularCategories={popularCategories}
            onPickRecent={(term) => onPickRecent?.(term)}
            onRemoveRecent={(term) => onRemoveRecent?.(term)}
            onClearRecent={() => onClearRecent?.()}
            onGoToCat={onGoToCat}
          />
        </div>
      ) : searchResults.length === 0 && catResults.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-3.5 py-5 text-center text-[13px] text-muted">
          <SearchIcon className="text-muted/60" />
          <span>
            {lang === 'en'
              ? <>No products found for &quot;<strong className="text-ink">{searchQuery}</strong>&quot;</>
              : <>&quot;<strong className="text-ink">{searchQuery}</strong>&quot; এর জন্য কোনো পণ্য পাওয়া যায়নি</>}
          </span>
        </div>
      ) : (
        <>
          <div className="sleek-scrollbar flex-1 overflow-y-auto">
            {searchResults.length > 0 && (
              <>
                <div className="flex items-center justify-between border-b border-border-base px-3.5 pb-1.5 pt-2 text-[11px] font-bold uppercase tracking-[.5px] text-muted">
                  <span aria-live="polite">{lang === 'en' ? `${searchResults.length} products found` : `${searchResults.length}টি পণ্য পাওয়া গেছে`}</span>
                  <button type="button" className="cursor-pointer text-[11px] font-semibold uppercase text-brand-light hover:underline" onClick={onGoToSearch}>{t('সব দেখুন →')}</button>
                </div>
                <div className="px-3.5 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-[.7px] text-muted">{t('পণ্য')}</div>
                {searchResults.map((p) => (
                  <Link prefetch={false}
                    key={p.id}
                    href={productHref(p)}
                    className="flex items-center gap-3 px-3.5 py-2.5 text-inherit no-underline transition-colors hover:bg-surface-muted"
                    onClick={onPick}
                  >
                    <SearchThumb imgVal={(p.imgs || [])[0]} />
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 break-words text-[13px] font-semibold leading-[1.35]">{highlightMatch(p.name, searchQuery)}</div>
                      <div className="mt-0.5 text-[11px] text-muted">
                        {catName(p.cat)}{p.stock <= 0 && <> · <span className="text-brand-light">{t('স্টক শেষ')}</span></>}
                      </div>
                    </div>
                    <div className="shrink-0 text-[13px] font-bold">৳{Number(p.price).toLocaleString('en-US')}</div>
                  </Link>
                ))}
              </>
            )}
            {catResults.length > 0 && (
              <>
                {searchResults.length > 0 && <div className="mx-3.5 my-1 h-px bg-border-base" />}
                <div className="px-3.5 pb-1 pt-2 text-[11px] font-bold uppercase tracking-[.7px] text-muted">{t('ক্যাটাগরি')}</div>
                {catResults.map((c) => (
                  <button type="button" key={c.id} className="flex w-full cursor-pointer items-center gap-3 px-3.5 py-[9px] text-left transition-colors hover:bg-surface-muted" onClick={() => onGoToCat(c.id)}>
                    <CategoryIcon icon={c.icon} />
                    <span className="block min-w-0 flex-1">
                      <span className="block text-[13px] font-semibold">{c.name}</span>
                      <span className="mt-0.5 block text-[11px] text-muted">{t('ক্যাটাগরি দেখুন →')}</span>
                    </span>
                  </button>
                ))}
              </>
            )}
          </div>
          {searchResults.length > 0 && (
            <div className="shrink-0 border-t border-border-base px-3.5 py-2.5 text-center">
              <button
                className="flex w-full min-w-0 items-center justify-center gap-1.5 overflow-hidden rounded-lg bg-brand-light px-3 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-brand-light-hover"
                onClick={onGoToSearch}
              >
                <span className="shrink-0"><SearchIcon /></span>
                {lang === 'en' ? (
                  <span className="flex min-w-0 items-baseline whitespace-nowrap">
                    <span className="shrink-0">See all results for&nbsp;</span>
                    <span className="min-w-0 truncate">&quot;{searchQuery}&quot;</span>
                  </span>
                ) : (
                  <span className="flex min-w-0 items-baseline whitespace-nowrap">
                    <span className="min-w-0 truncate">&quot;{searchQuery}&quot;</span>
                    <span className="shrink-0">&nbsp;এর সব ফলাফল দেখুন</span>
                  </span>
                )}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function Navbar({
  cartCount = 0, wishCount = 0, onCartClick, onWishClick, onLoginClick, onTrackClick, currentUser, onAccountClick,
  sticky = true, showHomeButton = false, onBackButton,
}: NavbarProps) {
  const { t, lang } = useT();
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();

  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<Product[]>([]);
  const [catResults, setCatResults] = useState<Category[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [desktopSearchHovered, setDesktopSearchHovered] = useState(false);
  const [desktopSearchFocused, setDesktopSearchFocused] = useState(false);
  const [desktopSearchGeo, setDesktopSearchGeo] = useState<{ left: number; width: number } | null>(null);

  const desktopNavRowRef = useRef<HTMLDivElement>(null);
  const desktopSearchWrapRef = useRef<HTMLDivElement>(null);
  const desktopSearchBoxRef = useRef<HTMLDivElement>(null);
  const mobileSearchAreaRef = useRef<HTMLDivElement>(null);
  const mobileSearchToggleRef = useRef<HTMLButtonElement>(null);
  const cartBtnRef = useRef<HTMLButtonElement>(null);
  const wishIconWrapRef = useRef<HTMLDivElement>(null);
  const [wishLiquidPhase, setWishLiquidPhase] = useState<'idle' | 'filling' | 'full' | 'draining'>('idle');
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const prodsRef = useRef<Product[]>([]);
  const catsRef = useRef<Category[]>(DEFAULT_CATEGORIES);
  const lastLimitToastRef = useRef(0);
  const searchDataLoadingRef = useRef(false);

  const hasResults = searchResults.length > 0 || catResults.length > 0;
  const desktopSearchExpanded = desktopSearchHovered || desktopSearchFocused || showDropdown;
  const isDefaultView = showDropdown && !searchQuery.trim();
  // প্রোডাক্ট-ডেটা লোড হওয়ার পর শুধু প্রোডাক্টওয়ালা ক্যাটাগরি থেকে প্রথম ৪টা
  const [popularCategories, setPopularCategories] = useState<Category[]>([]);
  const refreshPopular = useCallback(() => {
    if (!prodsRef.current.length) return;
    setPopularCategories(arrangeCategories(catsRef.current, prodsRef.current).filter((c) => c.id !== 'all').slice(0, 4));
  }, []);
  const popularSearches = DEFAULT_POPULAR_SEARCHES;

  // প্রি-ফেচ শুধু ব্রাউজার idle হলে — প্রথম লোডে LCP ও হাইড্রেশনের সাথে নেটওয়ার্ক-প্রতিযোগিতা এড়াতে।
  // আগে প্রতিটা ভিজিটরের (গেস্টসহ) জন্য ৫টা রুট আনকন্ডিশনালি প্রিফেচ হতো। এখন শর্তসাপেক্ষ:
  // - /checkout: কার্টে আইটেম থাকলেই, নইলে দরকার নেই
  // - /account, /account/orders: লগইন করা থাকলেই, গেস্টের জন্য অপ্রয়োজনীয়
  // - /search: সরানো হলো — এটা একমাত্র ডায়নামিক (ƒ) রুট, মানে প্রিফেচ হলে আসল ফাংশন-ইনভোকেশন
  //   লাগে; ব্যবহারকারী সার্চ বক্সে হাত দিলে অন্য জায়গায় এমনিতেই প্রিফেচ হয় (দেখুন নিচের হ্যান্ডলারগুলো)
  // - /track-order: রাখা হলো, স্ট্যাটিক রুট বলে ফাংশন খরচ নেই, বাংলাদেশে অর্ডার-ট্র্যাকিং সাধারণ ব্যবহার
  // 🛡️ রিকোয়েস্ট-সেভিং (২০২৬-১১): কার্টে পণ্য থাকলে প্রতিটা পেজ-নেভিগেশনে নয়, পেজ-সেশনে মাত্র একবার প্রিফেচ
  // (মডিউল-ফ্ল্যাগ + sessionStorage; ট্যাব-সেশনে মোট একবার)।
  useEffect(() => {
    const run = () => {
      // কার্টে পণ্য থাকলে এবং এই ব্রাউজার-সেশনে আগে না হয়ে থাকলে — একবারই (lib/checkoutPrefetch.ts)
      prefetchCheckoutOnce((href) => router.prefetch(href), cartCount);
    };
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(run, { timeout: 5000 });
      return () => window.cancelIdleCallback(id);
    }
    const t = setTimeout(run, 3000);
    return () => clearTimeout(t);
  }, [router, cartCount]);

  // সার্চ-ডেটা (ক্যাটালগ-ইনডেক্স + ক্যাটাগরি) — এখন শুধু সার্চ বক্স ব্যবহারের সময় লোড হয়
  // (ফোকাস/হোভার/টাইপ/মোবাইল-সার্চ খোলা)। আগে প্রতিটি ভিজিটরের জন্য ১.৫ সেকেন্ড পর নিজে
  // থেকে লোড হতো, সার্চ না করলেও — তাতে প্রতি ভিজিটরে একটা Worker-রিকোয়েস্ট ও KV-রিড যেত।
  // চলতি লোডের Promise রেখে দেওয়া হয়, যাতে প্রথম কী-স্ট্রোকের সার্চ লোড শেষ হওয়া পর্যন্ত
  // অপেক্ষা করে (ফাঁকা ফলাফল না দেখায়)।
  const searchDataPromiseRef = useRef<Promise<void> | null>(null);
  const initSearchData = useCallback((): Promise<void> => {
    if (prodsRef.current.length > 0) return Promise.resolve();
    if (searchDataPromiseRef.current) return searchDataPromiseRef.current;

    const cached = getCachedSearchData();
    if (cached.prods && cached.prods.length) {
      prodsRef.current = cached.prods;
      if (cached.cats && cached.cats.length) {
        catsRef.current = cached.cats;
      }
      refreshPopular();
      return Promise.resolve();
    }

    searchDataLoadingRef.current = true;
    const promise = (async () => {
      try {
        const [customRows, catList] = await Promise.all([
          fetchCatalogIndex(supabase),
          fetchCategories(supabase),
        ]);

        if (customRows && customRows.length) {
          prodsRef.current = customRows;
        }
        if (catList && catList.length) {
          catsRef.current = catList;
        }

        setCachedSearchData(prodsRef.current, catsRef.current);
        refreshPopular();
      } catch {
        // fail safe
      } finally {
        searchDataLoadingRef.current = false;
        searchDataPromiseRef.current = null;
      }
    })();
    searchDataPromiseRef.current = promise;
    return promise;
  }, [supabase, refreshPopular]);

  useEffect(() => {
    const cached = getCachedSearchData();
    if (cached.prods && cached.prods.length) {
      prodsRef.current = cached.prods;
      if (cached.cats && cached.cats.length) {
        catsRef.current = cached.cats;
      }
    }
    // ক্যাশ না থাকলে এখানে আর নিজে থেকে লোড করা হয় না — সার্চ বক্সে ফোকাস/হোভার/টাইপ করলে
    // initSearchData() চলবে (নিচের হ্যান্ডলারগুলো)।
    refreshPopular();
  }, [refreshPopular]);

  useEffect(() => {
    setRecentSearches(getRecentSearches());
  }, []);

  useEffect(() => {
    if (mobileSearchOpen) {
      mobileSearchInputRef.current?.focus();
    }
  }, [mobileSearchOpen]);

  useEffect(() => {
    if (!mobileSearchOpen) return undefined;
    const startY = window.scrollY;
    let armed = false;
    const armTimer = setTimeout(() => { armed = true; }, 500);
    const onScroll = () => {
      if (typeof window !== 'undefined' && window.visualViewport && window.visualViewport.scale !== 1) {
        return;
      }
      // ফিল্টার প্যানেলে লেখার সময় কিবোর্ডের কারণে পেজ নড়লে সার্চ বন্ধ হবে না (হলে প্যানেলও চলে যেত)
      if (document.activeElement?.closest('[data-vc-filter-panel]')) return;
      if (armed && Math.abs(window.scrollY - startY) > 15) {
        setMobileSearchOpen(false);
        setShowDropdown(false);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(armTimer);
      window.removeEventListener('scroll', onScroll);
    };
  }, [mobileSearchOpen]);

  const cartAddedTick = useCartStore((s) => s.addedTick);
  const prevCartAddedTick = useRef(cartAddedTick);
  useEffect(() => {
    if (cartAddedTick === prevCartAddedTick.current) return;
    prevCartAddedTick.current = cartAddedTick;
    const btn = cartBtnRef.current;
    if (!btn) return;
    btn.classList.remove('animate-cart-jiggle');
    void btn.offsetWidth;
    btn.classList.add('animate-cart-jiggle');
    window.setTimeout(() => btn.classList.remove('animate-cart-jiggle'), 750);
  }, [cartAddedTick]);

  useEffect(() => {
    const onHit = () => {
      const wrap = wishIconWrapRef.current;
      if (wrap) {
        wrap.classList.remove('animate-cart-jiggle');
        void wrap.offsetWidth;
        wrap.classList.add('animate-cart-jiggle');
        window.setTimeout(() => wrap.classList.remove('animate-cart-jiggle'), 750);
      }
      setWishLiquidPhase('filling');
    };
    window.addEventListener(WISHLIST_NAV_HIT_EVENT, onHit);
    return () => window.removeEventListener(WISHLIST_NAV_HIT_EVENT, onHit);
  }, []);

  useEffect(() => {
    if (wishLiquidPhase === 'filling') {
      const t = window.setTimeout(() => setWishLiquidPhase('full'), 650);
      return () => clearTimeout(t);
    }
    if (wishLiquidPhase === 'full') {
      const t = window.setTimeout(() => setWishLiquidPhase('draining'), 260);
      return () => clearTimeout(t);
    }
    if (wishLiquidPhase === 'draining') {
      const t = window.setTimeout(() => setWishLiquidPhase('idle'), 500);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [wishLiquidPhase]);

  useEffect(() => {
    let raf = 0;
    function measure() {
      if (typeof window !== 'undefined' && window.visualViewport && window.visualViewport.scale !== 1) {
        return;
      }
      const wrap = desktopSearchWrapRef.current;
      const row = desktopNavRowRef.current;
      if (!wrap || !row) return;
      const wrapRect = wrap.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      if (wrapRect.width === 0 || rowRect.width === 0) return;
      const expandedWidth = Math.min(560, rowRect.width - 260);
      const expandedLeftAbs = rowRect.left + (rowRect.width - expandedWidth) / 2;
      setDesktopSearchGeo({ left: expandedLeftAbs - wrapRect.left, width: expandedWidth });
    }
    measure();
    raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // ডেস্কটপ সার্চ বক্স হোভার ডিটেকশন — এলিমেন্টের নিজের mouseenter/mouseleave এর বদলে
  // আসল মাউস মুভমেন্ট ইভেন্টের উপর ভিত্তি করে সম্পূর্ণ কন্টেইনমেন্ট চেক করা হয়। এতে করে
  // বক্সটি বড়/ছোট হওয়ার সময় (CSS transition) ব্রাউজারের নিজস্ব হোভার রি-হিট-টেস্ট এর
  // কারণে যে flicker loop (বড় → ছোট → বড় ...) তৈরি হতো, সেটা আর হবে না — কারণ স্টেট শুধু
  // প্রকৃত মাউস নড়াচড়ায় আপডেট হয়, অ্যানিমেশন ফ্রেমে নয়। কার্সার সম্পূর্ণ বক্সের ভেতরে
  // থাকলেই কেবল এক্সপ্যান্ড হবে, সামান্য বাইরে গেলেই কোলাপ্স হয়ে যাবে।
  useEffect(() => {
    function onWindowMouseMove(e: MouseEvent) {
      const box = desktopSearchBoxRef.current;
      if (!box) return;
      // মডাল/ড্রয়ার খোলা থাকলে পেছনের সার্চ বক্স hover-এ বড়-ছোট হবে না
      if (isModalOpen()) {
        setDesktopSearchHovered((prev) => (prev ? false : prev));
        return;
      }
      const rect = box.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const fullyInside = (
        e.clientX >= rect.left && e.clientX <= rect.right
        && e.clientY >= rect.top && e.clientY <= rect.bottom
      );
      setDesktopSearchHovered((prev) => {
        if (fullyInside === prev) return prev;
        if (fullyInside) {
          initSearchData();
          prefetchSearchOnce(router);
        }
        return fullyInside;
      });
    }
    // মাউস পুরো ব্রাউজার উইন্ডো/ভিউপোর্ট ছেড়ে চলে গেলেও বক্সটি নিশ্চিতভাবে ছোট হয়ে যাবে
    function onDocumentLeave() {
      setDesktopSearchHovered(false);
    }
    window.addEventListener('mousemove', onWindowMouseMove);
    document.documentElement.addEventListener('mouseleave', onDocumentLeave);
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      document.documentElement.removeEventListener('mouseleave', onDocumentLeave);
    };
  }, [initSearchData, router]);

  useEffect(() => {
    if (mobileSearchOpen) return undefined;
    if (desktopSearchExpanded || !searchQuery) return undefined;
    const t = setTimeout(() => {
      setSearchQuery('');
      setSearchResults([]);
      setCatResults([]);
      setShowDropdown(false);
    }, 7000);
    return () => clearTimeout(t);
  }, [desktopSearchExpanded, searchQuery, mobileSearchOpen]);

  const runSearch = useCallback((q: string) => {
    setSearchResults(searchProducts(prodsRef.current, q).slice(0, 6));
    setCatResults(matchCategoryList(arrangeCategories(catsRef.current, prodsRef.current), q));
  }, []);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
  }, []);

  const handleSearchInput = useCallback((value: string) => {
    initSearchData();

    const rawLen = value.length;
    if (rawLen >= MAX_SEARCH_LEN) {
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

    const clean = value.replace(/[<>`]/g, '').slice(0, MAX_SEARCH_LEN);
    setSearchQuery(clean);
    setShowDropdown(true);
    prefetchSearchOnce(router);
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (!clean.trim()) {
      setSearchResults([]);
      setCatResults([]);
      return;
    }
    debounceTimerRef.current = setTimeout(() => {
      initSearchData().then(() => runSearch(clean));
    }, 280);
  }, [runSearch, router, lang, initSearchData]);

  const goToCat = (catId: string) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setShowDropdown(false);
    setMobileSearchOpen(false);
    setSearchQuery('');
    setSearchResults([]);
    setCatResults([]);

    if (typeof window !== 'undefined' && window.location.pathname === '/') {
      try {
        const url = catId === 'all' ? '/' : `/?cat=${encodeURIComponent(catId)}`;
        window.history.replaceState({ homeCurrent: true, vcCat: catId }, '', url);
      } catch {
        // ignore
      }
      window.dispatchEvent(new CustomEvent(CATEGORY_FILTER_EVENT, { detail: { catId } }));
      scrollToProductsSection();
    } else {
      startRouteProgress();
      router.push(catId === 'all' ? '/' : `/?cat=${encodeURIComponent(catId)}`);
    }
  };

  // ── সার্চ বক্সের ফিল্টার: কিছু লেখা থাকলে সার্চ-ফলাফলে, না থাকলে সব প্রোডাক্টে (হোমের প্রোডাক্ট অংশ) ──
  const [navFilters, setNavFilters] = useState(EMPTY_FILTERS);
  const [navFilterOpen, setNavFilterOpen] = useState(false);
  const typed = searchQuery.trim();
  const navMatches = navFilterOpen && prodsRef.current.length
    ? (typed ? searchProducts(prodsRef.current, typed) : prodsRef.current)
    : null;

  const [, setNavDataTick] = useState(0); // প্রোডাক্ট লোড শেষে প্যানেল নতুন করে আঁকতে
  const onNavFilterOpen = (open: boolean) => {
    setNavFilterOpen(open);
    if (!open) return;
    initSearchData().then(() => setNavDataTick((n) => n + 1));
    if (!typed) setNavFilters(useListingFilterStore.getState().byKey.all?.filters || EMPTY_FILTERS);
  };

  const showFilteredOnHome = (next = navFilters) => {
    useListingFilterStore.getState().setFilters('all', next);
    setShowDropdown(false);
    setMobileSearchOpen(false);
    if (document.getElementById('prodSec')) {
      window.dispatchEvent(new CustomEvent(CATEGORY_FILTER_EVENT, { detail: { catId: 'all' } }));
      scrollToProductsSection();
    } else {
      suppressHistoryCleanup();
      startRouteProgress();
      router.push('/?cat=all');
    }
  };

  const applyNavFilters = (next: typeof navFilters) => {
    if (!typed) { showFilteredOnHome(next); return; }
    suppressHistoryCleanup();
    goToSearchWith(next);
  };

  const navFilterButton = (
    <div className={`absolute inset-y-0 flex items-center ${searchQuery ? 'right-9' : 'right-2'}`}
      // শুধু ফিল্টার-বাটনে চাপলে সার্চ-বক্সের ফোকাস ধরে রাখা। প্যানেল portal-এ থাকলেও React-এর ইভেন্ট এখানে উঠে আসে,
      // তাই আগে প্যানেলের দামের ঘরে ট্যাপ করলে ফোকাস পড়ত না (কিবোর্ড খুলত না)
      onMouseDown={(e) => { if (e.currentTarget.contains(e.target as Node)) e.preventDefault(); }}
    >
      <SearchFilterPanel
        variant="icon"
        filters={navFilters}
        onChange={setNavFilters}
        brands={[]}
        categories={[]}
        showBrands={false}
        prices={navMatches ? applyListing(navMatches, { ...navFilters, min: null, max: null }).map((p) => p.price) : []}
        resultCount={navMatches ? applyListing(navMatches, navFilters).length : null}
        lang={lang}
        onOpenChange={onNavFilterOpen}
        onApply={applyNavFilters}
      />
    </div>
  );

  const goToSearch = () => goToSearchWith(navFilters);

  const goToSearchWith = (next: typeof navFilters) => {
    const q = searchQuery.replace(/[<>`]/g, '').trim().slice(0, MAX_SEARCH_LEN);
    if (!q) return;
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    setRecentSearches(addRecentSearch(q));
    setShowDropdown(false);
    setMobileSearchOpen(false);
    setSearchQuery('');
    setSearchResults([]);
    setCatResults([]);
    startRouteProgress();
    router.push(buildSearchUrl(q, next));
    setNavFilters(EMPTY_FILTERS);
  };

  const handleSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    if (searchQuery.trim()) goToSearch();
    else if (isFiltering(navFilters)) showFilteredOnHome();
  };

  const pickRecentSearch = (term: string) => {
    initSearchData();
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    const cleanTerm = term.replace(/[<>`]/g, '').slice(0, MAX_SEARCH_LEN);
    setSearchQuery(cleanTerm);
    setShowDropdown(true);
    runSearch(cleanTerm);
  };

  const removeRecentSearchTerm = (term: string) => {
    setRecentSearches(removeRecentSearch(term));
  };

  const clearAllRecentSearches = () => {
    clearRecentSearches();
    setRecentSearches([]);
  };

  const handleAccountClick = () => {
    if (onAccountClick) {
      onAccountClick();
    } else {
      router.push('/account');
    }
  };

  const handleTrackClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (currentUser) {
      router.push('/account/orders');
    } else if (onTrackClick) {
      onTrackClick();
    } else {
      window.dispatchEvent(new CustomEvent(OPEN_TRACK_ORDER_EVENT));
    }
  };

  const handleBackToHome = (e: React.MouseEvent<HTMLElement>) => {
    e.preventDefault();
    rippleThen(e, () => {
      if (onBackButton?.()) return;
      if (canGoBackInApp()) {
        router.back();
      } else {
        router.replace('/');
      }
    });
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const insideDesktop = !!desktopSearchWrapRef.current?.contains(target);
      const insideMobile = !!mobileSearchAreaRef.current?.contains(target);
      const insideToggle = !!mobileSearchToggleRef.current?.contains(target);
      const insideFilter = !!(target as Element).closest?.('[data-vc-filter-panel]');
      if (!insideDesktop && !insideMobile && !insideToggle && !insideFilter) setShowDropdown(false);
    };
    document.addEventListener('click', handleClickOutside, true);
    return () => document.removeEventListener('click', handleClickOutside, true);
  }, []);

  useEffect(() => {
    if (!showDropdown) return undefined;
    const handleKeydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowDropdown(false);
    };
    document.addEventListener('keydown', handleKeydown);
    return () => document.removeEventListener('keydown', handleKeydown);
  }, [showDropdown]);

  useEffect(() => {
    if (!showDropdown) return;
    if (searchQuery.trim() && !hasResults) return;
    lockBody();
    return () => unlockBody();
  }, [showDropdown, hasResults, searchQuery]);

  return (
    <div className={`z-[900] mx-2 mb-1.5 mt-[14px] max-[400px]:mx-1.5 sm:mx-3 ${sticky ? 'sticky top-[14px]' : 'relative'}`}>
      {showDropdown && (
        <div
          className="fixed inset-0 z-[850]"
          onClick={() => setShowDropdown(false)}
        />
      )}

      {/* 🔒 ফিক্স (পারফরম্যান্স অপটিমাইজেশন, ২০২৬-১০): এই নাভবারটা sticky (স্ক্রলের
          সাথে স্ক্রিনে আটকে থাকে), আর backdrop-blur প্রতি স্ক্রল ফ্রেমেই রিক্যালকুলেট
          হয় — এটা মোবাইল GPU-তে স্ক্রলের সবচেয়ে ভারী রিপেইন্ট খরচগুলোর একটা। ব্লারের
          পরিমাণ মোবাইলে হালকা করা হলো (৬px), ডেস্কটপে (sm:) আগের মতোই ১০px — ভিজুয়ালি
          ফারাক প্রায় অদৃশ্য (পেছনে প্রায়-অস্বচ্ছ bg-white/80 থাকার কারণে), কিন্তু
          স্ক্রলের সময় রিপেইন্ট খরচ উল্লেখযোগ্যভাবে কমে। iOS Safari-এর জন্য আলাদা
          `@supports (-webkit-hyphens: none)` override আছে globals.css-এ — ওখানেও
          একই মোবাইল-ভ্যারিয়েন্ট যোগ করা হয়েছে। */}
      <nav
        className={`navbar-glass relative z-[900] border border-white/70 bg-white/80 shadow-sh1 backdrop-blur-[6px] sm:backdrop-blur-[10px] ${mobileSearchOpen ? 'rounded-t-[35px] rounded-b-none border-b-0 md:rounded-[35px] md:border-b' : 'rounded-[35px]'}`}
      >
        <div ref={desktopNavRowRef} className="relative mx-auto flex h-[62px] max-w-[1300px] items-center gap-[14px] px-3 max-[400px]:gap-2 sm:px-5 2xl:max-w-[1560px]">
          <div className="flex w-full items-center justify-between gap-2 max-[400px]:gap-1.5 sm:gap-3">
            
            {showHomeButton ? (
              <Link prefetch={false}
                href="/"
                onClick={handleBackToHome}
                aria-label={lang === 'en' ? 'Back to Home' : 'ফিরে যান'}
                title={lang === 'en' ? 'Back to Home' : 'ফিরে যান'}
                className="vc-press group relative before:absolute before:content-[''] before:-inset-y-[10px] before:-left-3 before:-right-1 md:before:hidden flex shrink-0 items-center gap-1.5 min-[420px]:gap-2 rounded-full border border-border-base/70 bg-white/80 py-1.5 pl-2 pr-3 min-[420px]:pr-3.5 shadow-xs backdrop-blur-md hover:border-brand-light hover:bg-brand-bg/40 no-underline max-[400px]:pr-2 max-[400px]:pl-1.5"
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
            ) : (
              /* ইচ্ছাকৃতভাবে <a> ট্যাগ (Next.js Link নয়): লোগোতে ক্লিক করলে SPA নেভিগেশন না করে
                 পুরো ওয়েবসাইট রিফ্রেশ/রিলোড হবে, এমনকি হোম পেজে থাকা অবস্থায়ও */
              // eslint-disable-next-line @next/next/no-html-link-for-pages
              <a className="flex shrink-0 items-center no-underline" href="/">
                <span className="flex shrink-0 items-center">
                  <VangcurLogoMark
                    aria-label="Vangcur Gadgets"
                    data-vc-logo=""
                    className="h-7 w-auto select-none text-brand-light max-[400px]:h-6 md:h-8"
                  />
                </span>
              </a>
            )}

            <div className="flex items-center gap-2 md:gap-3">
              <div
                ref={desktopSearchWrapRef}
                className="relative z-10 hidden md:block md:h-10 md:w-[240px] lg:w-[300px]"
              >
                <div
                  ref={desktopSearchBoxRef}
                  style={desktopSearchExpanded && desktopSearchGeo ? { left: desktopSearchGeo.left, width: desktopSearchGeo.width } : undefined}
                  className={`absolute left-0 top-0 h-full w-full rounded-full transition-[left,width] duration-300 ease-out ${desktopSearchExpanded ? 'z-[1000]' : ''}`}
                  onClick={(e) => e.stopPropagation()}
                >
                  <svg className="pointer-events-none absolute left-[13px] top-1/2 -translate-y-1/2 text-brand-light/70" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
                  </svg>
                  <input
                    type="search"
                    maxLength={MAX_SEARCH_LEN}
                    placeholder={t('প্রোডাক্ট খুঁজুন...')}
                    value={searchQuery}
                    onChange={(e) => handleSearchInput(e.target.value)}
                    onKeyDown={handleSearchKey}
                    onFocus={() => {
                      initSearchData();
                      setDesktopSearchFocused(true);
                      setShowDropdown(true);
                      prefetchSearchOnce(router);
                    }}
                    onBlur={() => setDesktopSearchFocused(false)}
                    autoComplete="off"
                    name="product-search"
                    aria-label={t('প্রোডাক্ট খুঁজুন...')}
                    style={{ outline: 'none', WebkitAppearance: 'none' }}
                    className={`${desktopSearchInputClass} h-full ${searchQuery ? 'pr-[68px]' : 'pr-11'}`}
                  />
                  {navFilterButton}
                  {searchQuery && (
                    // 🛠️ ফিক্স: একই translate-y-1/2 + framer-motion transform সংঘর্ষ
                    // (দেখুন মোবাইল সার্চ বক্সের একই ফিক্সের কমেন্ট) — flex-centered
                    // wrapper দিয়ে সমাধান, স্টাইল অপরিবর্তিত।
                    <div className="absolute inset-y-0 right-2.5 flex items-center">
                      <motion.button
                        type="button"
                        onClick={() => { if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current); setSearchQuery(''); setSearchResults([]); setCatResults([]); setShowDropdown(false); }}
                        whileTap={{ scale: 0.97 }}
                        transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                        className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-bg text-brand-light transition-colors hover:bg-brand-light hover:text-white"
                        title={t('মুছুন')}
                        aria-label={t('মুছুন')}
                      >
                        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
                      </motion.button>
                    </div>
                  )}
                  {showDropdown && (
                    <SearchDropdown
                      searchQuery={searchQuery}
                      searchResults={searchResults}
                      catResults={catResults}
                      onGoToSearch={goToSearch}
                      onGoToCat={goToCat}
                      onPick={() => setShowDropdown(false)}
                      isDefaultView={isDefaultView}
                      recentSearches={recentSearches}
                      popularSearches={popularSearches}
                      popularCategories={popularCategories}
                      onPickRecent={pickRecentSearch}
                      onRemoveRecent={removeRecentSearchTerm}
                      onClearRecent={clearAllRecentSearches}
                    />
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2">
                <motion.button
                  whileTap={{ scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                  className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] text-ink transition-colors hover:bg-surface-muted hover:text-brand-light"
                  onClick={onWishClick}
                  title="Wishlist"
                  aria-label={`${lang === 'en' ? 'Wishlist' : 'উইশলিস্ট'}${wishCount > 0 ? ` (${wishCount})` : ''}`}
                >
                  <NavWishlistIcon wrapRef={wishIconWrapRef} liquidPhase={wishLiquidPhase} />
                  <span className={`absolute right-[2px] top-[2px] h-[15px] w-[15px] items-center justify-center rounded-full bg-brand-light text-[10px] font-bold text-white ${wishCount > 0 ? 'flex animate-badge-hot-glow' : 'hidden'}`}>{wishCount}</span>
                </motion.button>

                <motion.button
                  whileTap={{ scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                  className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] text-ink transition-colors hover:bg-surface-muted hover:text-brand-light"
                  ref={cartBtnRef}
                  onClick={onCartClick}
                  title={t('কার্ট')}
                  aria-label={`${t('কার্ট')}${cartCount > 0 ? ` (${cartCount})` : ''}`}
                >
                  <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                    <circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" />
                    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                  </svg>
                  <span className={`absolute right-[2px] top-[2px] h-[15px] w-[15px] items-center justify-center rounded-full bg-brand-light text-[10px] font-bold text-white ${cartCount > 0 ? 'flex animate-badge-hot-glow' : 'hidden'}`}>{cartCount}</span>
                </motion.button>

                {currentUser ? (
                  // 🛠️ ফিক্স: আগে showHomeButton true থাকলে (মানে হোম পেজ ছাড়া
                  // বাকি সব পেজে) শুধু অ্যাভাটার (initials) দেখাত, নাম দেখাত না।
                  // এখন সবখানেই (হোম পেজের মতোই) অ্যাভাটার + নাম একসাথে দেখাবে —
                  // "ফিরে যান" বাটন দেখানো না-দেখানোর সাথে এর কোনো সম্পর্ক নেই।
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                    className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-surface-muted p-1 pr-3 font-body text-[13px] font-semibold text-ink transition-colors hover:bg-border-base"
                    onClick={handleAccountClick}
                    title={currentUser.name || t('আমার অ্যাকাউন্ট')}
                  >
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-light text-[11px] font-bold text-white shadow-sh1">
                      {getNavbarInitials(currentUser.name)}
                    </div>
                    <span className="font-bold">{formatNavbarName(currentUser.name) || t('অ্যাকাউন্ট')}</span>
                  </motion.button>
                ) : (
                  <motion.button
                    whileTap={{ scale: 0.97 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                    className="flex h-9 shrink-0 items-center justify-center rounded-full bg-brand-light px-3.5 font-body text-[13px] font-semibold text-white shadow-sh1 transition-all hover:bg-brand-light-hover hover:shadow-sh2 max-[400px]:px-2.5 max-[400px]:text-[12px] md:px-[18px]"
                    onClick={onLoginClick}
                  >
                    {t('লগইন করুন')}
                  </motion.button>
                )}

                <motion.button
                  whileTap={{ scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 24 }}
                  className="hidden min-[401px]:flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] text-ink transition-colors hover:bg-surface-muted hover:text-brand-light"
                  onClick={handleTrackClick}
                  title={t('অর্ডার ট্র্যাক করুন')}
                  aria-label={t('অর্ডার ট্র্যাক করুন')}
                >
                  <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <path d="M9 17H7A5 5 0 017 7h2" /><path d="M15 7h2a5 5 0 010 10h-2" />
                    <line x1="8" y1="12" x2="16" y2="12" />
                  </svg>
                </motion.button>

                <button
                  ref={mobileSearchToggleRef}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] text-ink transition-colors hover:bg-surface-muted hover:text-brand-light md:hidden"
                  onClick={(e) => {
                    e.stopPropagation();
                    initSearchData();
                    const next = !mobileSearchOpen;
                    setMobileSearchOpen(next);
                    setShowDropdown(next);
                    prefetchSearchOnce(router);
                  }}
                  title="Search"
                  aria-label={lang === 'en' ? 'Search' : 'সার্চ'}
                  aria-expanded={mobileSearchOpen}
                >
                  <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                    <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      </nav>

      <div className="relative md:hidden" ref={mobileSearchAreaRef}>
        <div
          className={`grid overflow-hidden transition-[grid-template-rows,opacity] duration-200 ease-out ${mobileSearchOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'}`}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="navbar-glass relative z-[900] -mt-px rounded-b-[22px] border border-t-0 border-white/60 bg-white/80 px-5 pb-3 pt-2 backdrop-blur-[8px]">
              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <svg className="pointer-events-none absolute left-[13px] top-1/2 -translate-y-1/2 text-brand-light/70" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
                </svg>
                <input
                  type="search"
                  maxLength={MAX_SEARCH_LEN}
                  placeholder={t('প্রোডাক্ট খুঁজুন...')}
                  value={searchQuery}
                  onChange={(e) => handleSearchInput(e.target.value)}
                  onKeyDown={handleSearchKey}
                  onFocus={() => {
                    initSearchData();
                    setShowDropdown(true);
                    prefetchSearchOnce(router);
                  }}
                  onTouchStart={() => {
                    initSearchData();
                    prefetchSearchOnce(router);
                  }}
                  ref={mobileSearchInputRef}
                  autoComplete="off"
                  aria-label={t('প্রোডাক্ট খুঁজুন...')}
                  style={{ outline: 'none', WebkitAppearance: 'none' }}
                  className={`${searchInputClass} ${searchQuery ? 'pr-[68px]' : 'pr-11'}`}
                />
                {navFilterButton}
                {searchQuery && (
                  // 🛠️ ফিক্স: top-1/2 + -translate-y-1/2 (Tailwind) আর framer-motion-এর
                  // whileTap স্কেল একসাথে transform নিয়ন্ত্রণ করার চেষ্টা করায় ট্যাপ
                  // করলে বাটনটা মাঝে মাঝে নিচে নেমে যেত (translateY মুছে যেত)। এখন
                  // একটা flex-centered wrapper (inset-y-0 + items-center) দিয়ে সেন্টার
                  // করা হচ্ছে, motion.button-এর নিজের transform শুধু স্কেলের জন্যই
                  // ব্যবহার হয় — স্টাইল অপরিবর্তিত, শুধু পজিশন আর নড়ে না।
                  <div className="absolute inset-y-0 right-2.5 flex items-center">
                    <motion.button
                      whileTap={{ scale: 0.97 }}
                      transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                      className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-bg text-brand-light transition-colors hover:bg-brand-light hover:text-white"
                      onClick={() => { if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current); setSearchQuery(''); setSearchResults([]); setCatResults([]); setShowDropdown(false); }}
                      title={t('মুছুন')}
                      aria-label={t('মুছুন')}
                    >
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12" /></svg>
                    </motion.button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {mobileSearchOpen && showDropdown && (
          <div className="absolute left-0 right-0 top-full z-[900] mt-1.5" onClick={(e) => e.stopPropagation()}>
            <SearchDropdown
              searchQuery={searchQuery}
              searchResults={searchResults}
              catResults={catResults}
              onGoToSearch={goToSearch}
              onGoToCat={goToCat}
              onPick={() => { setShowDropdown(false); setMobileSearchOpen(false); }}
              positioned={false}
              tall
              isDefaultView={isDefaultView}
              recentSearches={recentSearches}
              popularSearches={popularSearches}
              popularCategories={popularCategories}
              onPickRecent={pickRecentSearch}
              onRemoveRecent={removeRecentSearchTerm}
              onClearRecent={clearAllRecentSearches}
            />
          </div>
        )}
      </div>
    </div>
  );
}
