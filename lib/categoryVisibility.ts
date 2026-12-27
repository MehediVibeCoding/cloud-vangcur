// ফাইলের পাথ: lib/categoryVisibility.ts
// ওয়েবসাইটে কোন ক্যাটাগরি দেখাবে ও কোন সিরিয়ালে — এই একটাই নিয়ম।
//   ১) 'all' (All Products) সবসময় প্রথমে
//   ২) 'rgb' (RGB Light) দ্বিতীয়
//   ৩) বাকিগুলো প্রোডাক্ট-সংখ্যা বেশি থেকে কম (সমান হলে আগের ক্রম)
//   ৪) প্রোডাক্টহীন ক্যাটাগরি বাদ (প্রোডাক্ট যোগ হলে নিজে থেকেই ফিরে আসবে)
import { prodInCat } from './productData';
import type { Category, Product } from '@/types';

const PINNED = ['all', 'rgb'];

export function arrangeCategories(
  cats: Category[],
  products: { cat?: string | null; cats?: string[] | null }[] | null | undefined,
): Category[] {
  // প্রোডাক্টের তথ্য আনা না গেলে সব ক্যাটাগরি আগের মতোই থাকবে (মেনু ফাঁকা হবে না)
  if (!products || !products.length) return cats;

  const rank = (id: string) => {
    const i = PINNED.indexOf(id);
    return i === -1 ? PINNED.length : i;
  };

  return cats
    .map((c) => ({
      c,
      n: products.filter((p) => prodInCat({ cat: p.cat || '', cats: p.cats || [] } as Pick<Product, 'cat' | 'cats'>, c.id)).length,
    }))
    .filter((x) => x.c.id === 'all' || x.n > 0)
    .sort((a, b) => rank(a.c.id) - rank(b.c.id) || b.n - a.n)
    .map((x) => x.c);
}
