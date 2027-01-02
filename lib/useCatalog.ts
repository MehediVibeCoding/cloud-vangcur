// ফাইলের পাথ: lib/useCatalog.ts
// ফিল্টার ব্যবহার করলে তখনই পুরো (হালকা) প্রোডাক্ট লিস্ট আনে। null = এখনো আসেনি।
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { fetchCatalogIndex } from '@/lib/productData';
import type { Product } from '@/types';

export function useCatalog(enabled: boolean): Product[] | null {
  const [list, setList] = useState<Product[] | null>(null);
  // তালিকা খালি/ব্যর্থ হলেও effect আবার চলবে না — আগে [] বদলাতেই নতুন রিকোয়েস্ট, অর্থাৎ থামাহীন লুপ হতো।
  // পরের চেষ্টা হয় ফিল্টার আবার খুললে।
  const loaded = !!list?.length;
  useEffect(() => {
    if (!enabled || loaded) return;
    let alive = true;
    fetchCatalogIndex(createClient())
      .then((rows) => { if (alive) setList(rows); })
      .catch(() => { if (alive) setList([]); });
    return () => { alive = false; };
  }, [enabled, loaded]);
  return list;
}
