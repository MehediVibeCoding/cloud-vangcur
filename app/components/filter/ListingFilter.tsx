'use client';

// ফাইলের পাথ: app/components/filter/ListingFilter.tsx
// লিস্টিং পেজের শিরোনামের ডান পাশের ছোট ফিল্টার আইকন (সার্চ পেজের একই প্যানেল)।
import SearchFilterPanel from '@/app/search/SearchFilterPanel';
import { applyListing, useListingEntry, useListingFilterStore } from '@/lib/store/listingFilterStore';
import { useT } from '@/lib/i18n/useT';
import type { Product } from '@/types';

export default function ListingFilter({ storeKey, items, onOpenChange }: {
  storeKey: string;
  items: Product[] | null;
  onOpenChange?: (open: boolean) => void;
}) {
  const { lang } = useT();
  const { filters } = useListingEntry(storeKey);
  const setFilters = useListingFilterStore((s) => s.setFilters);
  const prices = (items || []).map((p) => p.price);
  return (
    <SearchFilterPanel
      variant="icon"
      filters={filters}
      onChange={(f) => setFilters(storeKey, f)}
      brands={[]}
      categories={[]}
      showBrands={false}
      priceBounds={prices.length ? { min: Math.min(...prices), max: Math.max(...prices) } : null}
      resultCount={items ? applyListing(items, filters).length : null}
      lang={lang}
      onOpenChange={onOpenChange}
    />
  );
}
