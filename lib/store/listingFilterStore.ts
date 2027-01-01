// ফাইলের পাথ: lib/store/listingFilterStore.ts
// হোম/প্রোডাক্টস/কালেকশন পেজের ফিল্টার। শুধু মেমোরিতে থাকে: পেজ বদলালে বা ব্যাক করলে থাকে, রিলোডে মুছে যায়।
import { create } from 'zustand';
import { EMPTY_FILTERS, applyFilters, countActiveFilters, type SearchFilters } from '@/lib/searchFilters';
import type { Product } from '@/types';

interface Entry { filters: SearchFilters; page: number }
const DEFAULT_ENTRY: Entry = { filters: EMPTY_FILTERS, page: 1 };

interface State {
  byKey: Record<string, Entry>;
  setFilters: (key: string, filters: SearchFilters) => void;
  setPage: (key: string, page: number) => void;
}

const useStore = create<State>((set) => ({
  byKey: {},
  setFilters: (key, filters) => set((s) => ({ byKey: { ...s.byKey, [key]: { filters, page: 1 } } })),
  setPage: (key, page) => set((s) => ({ byKey: { ...s.byKey, [key]: { ...(s.byKey[key] || DEFAULT_ENTRY), page } } })),
}));

export const useListingFilterStore = useStore;
export const useListingEntry = (key: string): Entry => useStore((s) => s.byKey[key] || DEFAULT_ENTRY);

export const isFiltering = (f: SearchFilters): boolean => countActiveFilters(f) > 0 || f.sort !== 'relevance';

/** সর্ট না বাছলে স্বাভাবিক তালিকার মতো স্টক-শেষ পণ্য শেষে থাকে */
export function applyListing(list: Product[], f: SearchFilters): Product[] {
  const out = applyFilters(list, f);
  if (f.sort !== 'relevance') return out;
  return [...out].sort((a, b) => (a.stock <= 0 ? 1 : 0) - (b.stock <= 0 ? 1 : 0));
}
