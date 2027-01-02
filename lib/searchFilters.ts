// ফাইলের পাথ: lib/searchFilters.ts
// [NEW] সার্চ রেজাল্ট পেজের ফিল্টার ও সর্ট — পুরোটাই ইন-মেমোরি (সার্চ ফলাফল আগে থেকেই ব্রাউজারে
// থাকে), তাই ফিল্টার বদলালে কোনো নেটওয়ার্ক রিকোয়েস্ট বা লোডিং-ফ্ল্যাশ নেই। অবস্থা URL-এ থাকে
// (?q=..&brand=..&min=..&max=..&stock=1&sort=..), তাই লিংক শেয়ার ও ব্যাক বাটন ঠিক কাজ করে।

import type { Product } from '@/types';

export type SortKey = 'relevance' | 'price_asc' | 'price_desc' | 'newest';

export interface SearchFilters {
  brands: string[]; // ব্র্যান্ডের কী (ছোট হাতের, trim করা)
  cats: string[]; // ক্যাটাগরি আইডি (ছোট হাতের, trim করা) — সার্চ-ফলাফলের ভেতরের ক্যাটাগরি ফিল্টার
  min: number | null;
  max: number | null;
  inStock: boolean;
  sort: SortKey;
}

export const EMPTY_FILTERS: SearchFilters = { brands: [], cats: [], min: null, max: null, inStock: false, sort: 'relevance' };

const SORT_KEYS: SortKey[] = ['relevance', 'price_asc', 'price_desc', 'newest'];
const MAX_BRANDS = 12;
const MAX_CATS = 8;

export const brandKey = (b: string | undefined | null): string => (b || '').trim().toLowerCase();

function toNum(v: string | null | undefined): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n < 10_000_000 ? Math.floor(n) : null;
}

// URLSearchParams-সদৃশ (get/getAll) যেকোনো কিছু থেকে পড়ে — সার্ভার ও ক্লায়েন্ট দুই জায়গায় একই
export function parseFilters(sp: { get(k: string): string | null; getAll(k: string): string[] }): SearchFilters {
  const sortRaw = sp.get('sort') as SortKey | null;
  let min = toNum(sp.get('min'));
  let max = toNum(sp.get('max'));
  if (min != null && max != null && min > max) [min, max] = [max, min];
  return {
    brands: Array.from(new Set(sp.getAll('brand').map(brandKey).filter(Boolean))).slice(0, MAX_BRANDS),
    cats: Array.from(new Set(sp.getAll('cat').map(brandKey).filter((c) => c && c !== 'all'))).slice(0, MAX_CATS),
    min,
    max,
    inStock: sp.get('stock') === '1',
    sort: sortRaw && SORT_KEYS.includes(sortRaw) ? sortRaw : 'relevance',
  };
}

export function countActiveFilters(f: SearchFilters): number {
  return f.brands.length + f.cats.length + (f.min != null || f.max != null ? 1 : 0) + (f.inStock ? 1 : 0);
}

export const hasActiveFilters = (f: SearchFilters): boolean => countActiveFilters(f) > 0;

// ফিল্টার/সর্ট বদলালে নতুন ListResults যেন শুরু থেকে শুরু হয় — তার জন্য স্থিতিশীল স্বাক্ষর
export function filtersSignature(f: SearchFilters): string {
  return [f.brands.join(','), f.cats.join(','), f.min ?? '', f.max ?? '', f.inStock ? 1 : 0, f.sort].join('|');
}

export function buildSearchUrl(query: string, f: SearchFilters): string {
  if (!query) return '/search';
  const parts = [`q=${encodeURIComponent(query)}`];
  f.brands.forEach((b) => parts.push(`brand=${encodeURIComponent(b)}`));
  f.cats.forEach((c) => parts.push(`cat=${encodeURIComponent(c)}`));
  if (f.min != null) parts.push(`min=${f.min}`);
  if (f.max != null) parts.push(`max=${f.max}`);
  if (f.inStock) parts.push('stock=1');
  if (f.sort !== 'relevance') parts.push(`sort=${f.sort}`);
  return `/search?${parts.join('&')}`;
}

function numericId(p: Product): number {
  const n = Number(p.id);
  return Number.isFinite(n) ? n : 0;
}

// lib/productData.ts-এর prodInCat-এর হুবহু নিয়ম (সেটা ক্লায়েন্ট-স্টোর ইমপোর্ট করে, তাই সার্ভার-নিরাপদ এই ফাইলে কপি)
function inCat(p: Pick<Product, 'cat' | 'cats'>, catId: string): boolean {
  if (Array.isArray(p.cats) && p.cats.length) {
    return p.cats.some((c) => String(c || '').trim().toLowerCase() === catId);
  }
  return String(p.cat || '').trim().toLowerCase() === catId;
}

export interface PriceRange { min: number | null; max: number | null }

const ROUND_STEPS = [10000, 5000, 2500, 1000, 500, 250, 100, 50, 10, 5];

// lo-র চেয়ে বড় কিন্তু hi-এর বেশি নয়, এমন সবচেয়ে "গোল" সংখ্যা
function roundBetween(lo: number, hi: number): number {
  for (const step of ROUND_STEPS) {
    const m = (Math.floor(lo / step) + 1) * step;
    if (m <= hi) return m;
  }
  return hi;
}

/** ফলাফলের দাম থেকে সর্বোচ্চ ৬টা রেঞ্জ। প্রতিটা রেঞ্জে অন্তত একটা পণ্য থাকে; দাম একটাই হলে কোনো রেঞ্জ নেই। */
export function buildPriceRanges(prices: number[], maxRanges = 6): PriceRange[] {
  const sorted = prices.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  const distinct = new Set(sorted).size;
  if (distinct < 2) return [];
  const count = Math.min(maxRanges, distinct);
  const cuts = new Set<number>();
  for (let i = 1; i < count; i++) {
    const lo = sorted[Math.max(0, Math.floor((i * sorted.length) / count) - 1)];
    const hi = sorted.find((n) => n > lo);
    if (hi !== undefined) cuts.add(roundBetween(lo, hi));
  }
  const b = Array.from(cuts).sort((x, y) => x - y);
  if (!b.length) return [];
  return [
    { min: null, max: b[0] },
    ...b.slice(1).map((max, i) => ({ min: b[i], max })),
    { min: b[b.length - 1], max: null },
  ];
}

export function applyFilters(list: Product[], f: SearchFilters): Product[] {
  let out = list;
  if (f.cats.length) out = out.filter((p) => f.cats.some((c) => inCat(p, c)));
  if (f.brands.length) {
    const set = new Set(f.brands);
    out = out.filter((p) => set.has(brandKey(p.brand)));
  }
  if (f.min != null) out = out.filter((p) => p.price >= (f.min as number));
  if (f.max != null) out = out.filter((p) => p.price <= (f.max as number));
  if (f.inStock) out = out.filter((p) => (p.stock ?? 0) > 0);
  if (f.sort === 'price_asc') out = [...out].sort((a, b) => a.price - b.price);
  else if (f.sort === 'price_desc') out = [...out].sort((a, b) => b.price - a.price);
  else if (f.sort === 'newest') out = [...out].sort((a, b) => numericId(b) - numericId(a));
  return out;
}

export interface BrandFacet { key: string; label: string; count: number }
export interface CatFacet { key: string; label: string; count: number }

/** সার্চ শব্দ কোনো ব্র্যান্ডের নাম ধরলে (পুরো শব্দ হিসেবে) সেই ব্র্যান্ডের কী; নইলে null — তখন ব্র্যান্ড-ফিল্টারের বদলে ক্যাটাগরি-ফিল্টার দেখানো হয় */
export function queryBrandKey(query: string, matches: Product[]): string | null {
  const q = ` ${query.trim().toLowerCase().replace(/\s+/g, ' ')} `;
  if (q.trim().length < 2) return null;
  const seen = new Set<string>();
  for (const p of matches) {
    const k = brandKey(p.brand);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    if (q.includes(` ${k} `)) return k;
  }
  return null;
}

// ফিল্টার প্যানেলের জন্য: ব্র্যান্ড ও ক্যাটাগরি-তালিকা (সংখ্যাসহ) ও দামগুলো — সার্চ-ম্যাচের ওপর, নিজের ধরনের ফিল্টার বাদে বাকি ফিল্টার ধরে
export function buildFacets(
  matches: Product[],
  f: SearchFilters,
  categories: { id: string; name: string }[] = [],
): { brands: BrandFacet[]; cats: CatFacet[]; prices: number[] } {
  const base = applyFilters(matches, { ...f, brands: [], sort: 'relevance' });
  const map = new Map<string, BrandFacet>();
  for (const p of base) {
    const k = brandKey(p.brand);
    if (!k) continue;
    const cur = map.get(k);
    if (cur) cur.count += 1;
    else map.set(k, { key: k, label: (p.brand || '').trim(), count: 1 });
  }
  // নির্বাচিত ব্র্যান্ড কোনো কারণে সংখ্যা ০ হয়ে গেলেও তালিকায় থাকবে, যাতে বাদ দেওয়া যায়
  for (const k of f.brands) if (!map.has(k)) map.set(k, { key: k, label: k, count: 0 });
  const brands = Array.from(map.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  // ক্যাটাগরি: শুধু ফলাফলে সত্যিই যেসব ক্যাটাগরির পণ্য আছে (সংখ্যা > ০) — 'all' বাদ
  const catBase = applyFilters(matches, { ...f, cats: [], sort: 'relevance' });
  const cmap = new Map<string, CatFacet>();
  for (const c of categories) {
    const key = brandKey(c.id);
    if (!key || key === 'all' || cmap.has(key)) continue;
    const count = catBase.reduce((n, p) => n + (inCat(p, key) ? 1 : 0), 0);
    if (count > 0) cmap.set(key, { key, label: c.name, count });
  }
  for (const k of f.cats) if (!cmap.has(k)) cmap.set(k, { key: k, label: categories.find((c) => brandKey(c.id) === k)?.name || k, count: 0 });
  const cats = Array.from(cmap.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const prices = applyFilters(matches, { ...f, min: null, max: null, sort: 'relevance' }).map((p) => p.price);
  return { brands, cats, prices };
}
