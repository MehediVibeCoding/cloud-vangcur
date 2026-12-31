'use client';

// এলিমেন্টটা স্ক্রিনের কাছাকাছি (rootMargin) এলে নির্দিষ্ট পেজ(গুলো) ডেটাসহ একবার প্রিফেচ করে।
// PrefetchKind.FULL না দিলে শুধু লোডিং-খোলস আসে, ক্লিকের পর আবার রিকোয়েস্ট যায়।
// অকারণ রিকোয়েস্ট এড়াতে শুধু "সকল প্রোডাক্ট দেখুন" বাটনে ব্যবহার হয়।
import { useEffect, type RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';

export function usePrefetchWhenVisible(ref: RefObject<Element | null>, hrefs: string[], rootMargin = '300px 0px') {
  const router = useRouter();
  const key = hrefs.join('|');
  useEffect(() => {
    const el = ref.current;
    if (!el || !key || typeof IntersectionObserver === 'undefined') return undefined;
    // ডেটা-সেভার মোড বা খুব ধীর নেটওয়ার্কে প্রিফেচ বাদ (ক্লিকে সাধারণভাবে লোড হবে)
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    if (conn?.saveData || conn?.effectiveType === 'slow-2g' || conn?.effectiveType === '2g') return undefined;
    const list = key.split('|');
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        for (const h of list) {
          try { router.prefetch(h, { kind: PrefetchKind.FULL }); } catch { /* প্রিফেচ ব্যর্থ হলে কিছু ভাঙে না */ }
        }
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, key, rootMargin, router]);
}
