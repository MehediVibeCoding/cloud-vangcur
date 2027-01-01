// ফাইলের পাথ: lib/useCatalog.ts
// ফিল্টার ব্যবহার করলে তখনই পুরো (হালকা) প্রোডাক্ট লিস্ট আনে। null = এখনো আসেনি।
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { fetchCatalogIndex } from '@/lib/productData';
import type { Product } from '@/types';

export function useCatalog(enabled: boolean): Product[] | null {
  const [list, setList] = useState<Product[] | null>(null);
  useEffect(() => {
    if (!enabled || list?.length) return;
    let alive = true;
    fetchCatalogIndex(createClient())
      .then((rows) => { if (alive) setList(rows); })
      .catch(() => { if (alive) setList([]); });
    return () => { alive = false; };
  }, [enabled, list]);
  return list;
}
