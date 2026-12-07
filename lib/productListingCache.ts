// ফাইলের পাথ: lib/productListingCache.ts
// [NEW] সার্ভার-সাইডে প্রোডাক্ট-লিস্টিংয়ের ক্যাশ (২৪ ঘণ্টা, কুকি ছাড়া anon ক্লায়েন্ট, 'catalog' ট্যাগ)।
//
// কেন: /products পেজ আর হোমের ক্যাটাগরি-বদল (fetchProductsPageAction) আগে প্রতিটি ভিজিটে ডাটাবেজ থেকে
// পুরো ক্যাটালগের হালকা সারি (id, cat, cats, stock) স্ক্যান করত — /products-এ দুইবার (প্রোব + আসল পেজ),
// তার ওপর ক্যাটাগরি-তালিকা ও পেজের ভারী ডেটা। এই মডিউল সেই স্ক্যান আর পেজ-ডেটা ক্যাশে রাখে, তাই
// ভিজিটর যত-ই বাড়ুক ডাটাবেজে কোয়েরি যায় ২৪ ঘণ্টায় (বা অ্যাডমিন বদলালে) একবার।
// অ্যাডমিন প্রোডাক্ট বদলালে revalidateTag('catalog') সব একসাথে মুছে দেয় (app/api/revalidate-catalog)।
//
// 🛡️ ক্যাশ-কী ঘেঁটে দেওয়ার (cache-bust) আক্রমণ ঠেকাতে: ক্যাটাগরি lowercase+trim করা হয়; অজানা
// ক্যাটাগরির ক্ষেত্রে ক্যাশ-করা সারি থেকেই খালি উত্তর আসে (কোনো নতুন ক্যাশ-এন্ট্রি/ডাটাবেজ কল ছাড়া);
// পেজ নম্বর ক্ল্যাম্প হয়ে আসে; আর ক্যাশ-করা পেজ-কোয়েরি শুধু নির্দিষ্ট (offset, limit) কম্বিনেশনে।
//
// ব্যর্থতা কখনো ক্যাশে বসে না: ভেতরের ফাংশন ব্যর্থ হলে throw করে (unstable_cache থ্রো-করা ফলাফল রাখে না),
// আর বাইরের ফাংশনগুলো তখন আগের সরাসরি-ডাটাবেজ পথে ফিরে যায় — আচরণ আগের মতোই।

import { unstable_cache } from 'next/cache';
import { createClient } from '@supabase/supabase-js';
import {
  fetchOrderedRows,
  orderedIdsForCategory,
  fetchProductsPage,
  fetchProductsPageFromIds,
  computeProductsListPaging,
  PRODUCTS_PAGE_SIZE,
  PRODUCTS_LOAD_MORE_BATCHES,
  type ProductsPageResult,
  type OrderedIdRow,
} from '@/lib/productData';
import { getCachedCategories } from '@/lib/catalogIndex';
import { DEFAULT_CATEGORIES } from '@/lib/categoryData';
import type { Category } from '@/types';

type Paging = ReturnType<typeof computeProductsListPaging>;

function anonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key);
}

/** ক্যাটাগরির ক্যাশ-কী: prodInCat-ও lowercase+trim করে মেলায়, তাই ফলাফল একই — শুধু কী-র বৈচিত্র্য কমে */
export function normalizeCat(category: string | null | undefined): string {
  return String(category || '').trim().toLowerCase() || 'all';
}

async function loadOrderedRowsOrThrow(): Promise<OrderedIdRow[]> {
  const supabase = anonClient();
  if (!supabase) throw new Error('supabase env missing');
  const rows = await fetchOrderedRows(supabase);
  if (!rows) throw new Error('ordered rows fetch failed'); // ব্যর্থতা ক্যাশে বসবে না
  return rows;
}

// ক) তালিকা-পেজের (হোম/প্রোডাক্টস/ক্যাটাগরি) সারি — ট্যাগ `list`। দাম/ব্যাজ/স্টক-০-পেরোনো ইত্যাদিতে মোছা হয়।
const getCachedOrderedRows = unstable_cache(loadOrderedRowsOrThrow, ['vc-ordered-rows-v1'], {
  revalidate: 86400,
  tags: ['catalog', 'list'],
});

// খ) শুধু প্রোডাক্ট-পেজের রিলেটেড-হিসাবের সারি — আলাদা কী ও আলাদা ট্যাগ (`prodrows`)।
// ⚠️ কেন আলাদা: Next ক্যাশ-পড়া পেজে ওই ক্যাশের ট্যাগ জুড়ে দেয়। প্রোডাক্ট পেজ ক) পড়লে সব প্রোডাক্ট পেজে `list` ট্যাগ বসত,
// আর দাম/ব্যাজ বদলে revalidateTag('list') সব প্রোডাক্ট পেজ মুছে দিত (সূক্ষ্ম পার্জের উদ্দেশ্য নষ্ট)। এখন প্রোডাক্ট পেজ পায়
// শুধু `catalog` (পুরো-পার্জে) ও `prodrows` — যা মোছা হয় শুধু ক্রম/ক্যাটাগরি/সদস্য-তালিকা সত্যিই বদলালে (revalidate-catalog দেখুন)।
const getCachedOrderedRowsForProductPages = unstable_cache(loadOrderedRowsOrThrow, ['vc-ordered-rows-pp-v1'], {
  revalidate: 86400,
  tags: ['catalog', 'prodrows'],
});

/**
 * প্রোডাক্ট পেজের রিলেটেড-হিসাবের জন্য: ক্যাশ-করা হালকা সারি (id, cat, cats, stock), sort_order অনুযায়ী।
 * আগে প্রতিটা প্রোডাক্ট-পেজ রেন্ডারে ডাটাবেজ থেকে পুরো ক্যাটালগের এই সারি স্ক্যান হতো (১,০০০ প্রোডাক্টে ~৭০KB পার্স);
 * এখন ক্যাশ থেকে (তালিকা-পেজের ক্যাশ থেকে আলাদা — ওপরের খ) দেখুন)। ব্যর্থ হলে null — কলার তখন আগের সরাসরি-ডাটাবেজ পথে যায়।
 * ⚠️ এখানে স্টক-০-এ ক্রম বদলানো সর্বোচ্চ ২৪ ঘণ্টা দেরিতে (রিলেটেড ৪টা কার্ডের ক্রম); তালিকা-পেজে তা দ্রুত (getListingOrderedRowsCached)।
 */
export async function getOrderedRowsCached(): Promise<OrderedIdRow[] | null> {
  try {
    return await getCachedOrderedRowsForProductPages();
  } catch {
    return null;
  }
}

/** তালিকা-পেজের ক্যাশ-করা সারি (ক) — revalidate-catalog স্টক ০-সীমা পেরোল কিনা মেলাতে এটা পড়ে */
export async function getListingOrderedRowsCached(): Promise<OrderedIdRow[] | null> {
  try {
    return await getCachedOrderedRows();
  } catch {
    return null;
  }
}

/**
 * F4: ক্যাটাগরিতে অন্তত একটা প্রোডাক্ট আছে কিনা — ক্যাশ-করা হালকা সারি (id, cat, cats, stock) থেকে,
 * তাই নতুন ডাটাবেজ কোয়েরি লাগে না। ব্যর্থ হলে null ("জানি না") — কলার তখন পেজ noindex করবে না,
 * যাতে সাময়িক ডাটাবেজ-ত্রুটিতে আসল ক্যাটাগরি ভুলে সার্চ থেকে বাদ না পড়ে।
 */
export async function categoryHasProductsCached(category: string): Promise<boolean | null> {
  try {
    const rows = await getCachedOrderedRows();
    return orderedIdsForCategory(rows, normalizeCat(category)).length > 0;
  } catch {
    return null;
  }
}

// একটা (ক্যাটাগরি, offset, limit)-এর পেজ — ভারী GRID_COLS সহ। শুধু আগে থেকে জানা, সীমিত কম্বিনেশনে ডাকা হয়।
const getCachedProductsPage = unstable_cache(
  async (cat: string, offset: number, limit: number): Promise<ProductsPageResult> => {
    const supabase = anonClient();
    if (!supabase) throw new Error('supabase env missing');
    const rows = await fetchOrderedRows(supabase);
    if (!rows) throw new Error('ordered rows fetch failed');
    const ids = orderedIdsForCategory(rows, cat);
    return fetchProductsPageFromIds(supabase, ids, offset, limit, true);
  },
  ['vc-products-page-v1'],
  { revalidate: 86400, tags: ['catalog', 'list'] },
);

export interface ProductsListingData {
  cats: Category[];
  paging: Paging;
  productsPage: ProductsPageResult;
}

/**
 * /products পেজের ডেটা (ক্যাটাগরি-তালিকা, পেজিং, পেজের প্রোডাক্ট) — সবই ক্যাশ থেকে।
 * কোনো কারণে ব্যর্থ হলে null; তখন পেজ আগের সরাসরি-ডাটাবেজ কোডে ফিরে যায়।
 */
export async function loadProductsListingCached(
  category: string,
  requestedPage: number,
): Promise<ProductsListingData | null> {
  try {
    const cat = normalizeCat(category);
    const [catsRaw, rows] = await Promise.all([getCachedCategories(), getCachedOrderedRows()]);
    const cats = catsRaw.length ? catsRaw : DEFAULT_CATEGORIES;

    const ids = orderedIdsForCategory(rows, cat);
    const paging = computeProductsListPaging(ids.length, requestedPage);

    // অজানা/খালি ক্যাটাগরি: আগের মতোই খালি তালিকা, কিন্তু কোনো ডাটাবেজ কল বা নতুন ক্যাশ-এন্ট্রি ছাড়া
    const productsPage: ProductsPageResult = ids.length
      ? await getCachedProductsPage(cat, paging.offset, paging.limit)
      : { products: [], hasMore: false, total: 0 };

    return { cats, paging, productsPage };
  } catch {
    return null;
  }
}

function clampInt(v: number, min: number, max: number): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return min;
  return Math.min(Math.max(n, min), max);
}

/**
 * হোমপেজের "ক্যাটাগরি বদলানো / আরও লোড" (server action) — ProductGrid এটাই ডাকে।
 * ক্যাটাগরি-বদলের (offset 0, limit = PRODUCTS_PAGE_SIZE) পেজ পুরোটা ক্যাশ থেকে; অন্য কম্বিনেশনে
 * (ডিপ-লিংকে ফোকাস-করা প্রোডাক্ট) ক্যাশ-করা সারি থেকে আইডি বের করে শুধু পেজের কোয়েরি সরাসরি।
 */
export async function fetchProductsPageForAction(
  category: string,
  offset: number,
  limit: number,
): Promise<ProductsPageResult> {
  const cat = normalizeCat(category);
  const off = clampInt(offset, 0, 100000);
  const allowedLimits = new Set([PRODUCTS_PAGE_SIZE, ...PRODUCTS_LOAD_MORE_BATCHES]);
  const lim = allowedLimits.has(limit) ? limit : PRODUCTS_PAGE_SIZE;
  try {
    const rows = await getCachedOrderedRows();
    const ids = orderedIdsForCategory(rows, cat);
    if (!ids.length) return { products: [], hasMore: false, total: 0 };

    if (off === 0 && lim === PRODUCTS_PAGE_SIZE) {
      return await getCachedProductsPage(cat, 0, lim);
    }
    const supabase = anonClient();
    if (!supabase) throw new Error('supabase env missing');
    return await fetchProductsPageFromIds(supabase, ids, off, lim, true);
  } catch {
    // ক্যাশ/কোয়েরি ব্যর্থ — আগের সরাসরি পথ
    const supabase = anonClient();
    if (!supabase) return { products: [], hasMore: false, total: 0 };
    return fetchProductsPage(supabase, cat, off, lim);
  }
}
