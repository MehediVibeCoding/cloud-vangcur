'use client';

// ফাইলের পাথ: app/components/filter/FilteredProducts.tsx
// ফিল্টার চালু থাকলে লিস্টিং পেজের গ্রিড: চিপ, পণ্য, পেজ নম্বর। paged=false হলে শুধু প্রথম পেজ (হোম)।
import { useMemo } from 'react';
import ProgressiveProductGrid from '@/app/components/product/ProgressiveProductGrid';
import ListingPager from '@/app/components/ui/ListingPager';
import { ActiveFilterChips } from '@/app/search/SearchFilterPanel';
import { applyListing, useListingEntry, useListingFilterStore } from '@/lib/store/listingFilterStore';
import { EMPTY_FILTERS } from '@/lib/searchFilters';
import { PRODUCTS_PAGE_SIZE } from '@/lib/productData';
import { useT } from '@/lib/i18n/useT';
import type { Product } from '@/types';

export default function FilteredProducts({ storeKey, items, paged = true }: { storeKey: string; items: Product[] | null; paged?: boolean }) {
  const { lang } = useT();
  const en = lang === 'en';
  const { filters, page } = useListingEntry(storeKey);
  const setFilters = useListingFilterStore((s) => s.setFilters);
  const setPage = useListingFilterStore((s) => s.setPage);
  const list = useMemo(() => applyListing(items || [], filters), [items, filters]);
  const totalPages = Math.max(1, Math.ceil(list.length / PRODUCTS_PAGE_SIZE));
  const cur = paged ? Math.min(page, totalPages) : 1;
  const shown = useMemo(() => list.slice((cur - 1) * PRODUCTS_PAGE_SIZE, cur * PRODUCTS_PAGE_SIZE), [list, cur]);

  if (!items) return <p className="py-16 text-center text-sm text-muted">{en ? 'Loading…' : 'লোড হচ্ছে…'}</p>;

  return (
    <>
      <ActiveFilterChips filters={filters} onChange={(f) => setFilters(storeKey, f)} brandLabels={{}} catLabels={{}} lang={lang} />
      {shown.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <p className="text-sm text-muted">{en ? 'No products match this filter' : 'এই ফিল্টারে কোনো পণ্য নেই'}</p>
          <button type="button" onClick={() => setFilters(storeKey, EMPTY_FILTERS)} className="rounded-full border border-brand-light bg-[#F0F8FF] px-5 py-2.5 text-sm font-bold text-ink dark:bg-brand-dark-card">
            {en ? 'Reset filter' : 'ফিল্টার রিসেট করুন'}
          </button>
        </div>
      ) : (
        <ProgressiveProductGrid key={cur} products={shown} />
      )}
      {paged && totalPages > 1 && (
        <ListingPager page={cur} totalPages={totalPages} onChange={(p) => { setPage(storeKey, p); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
      )}
    </>
  );
}
