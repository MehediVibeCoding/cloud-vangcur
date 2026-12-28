'use client';

import { memo, startTransition, useEffect, useRef, useState } from 'react';
import ProductCard from '@/app/components/home/ProductCard';
import type { Product } from '@/types';

// /products ও কালেকশন পেজের গ্রিড।
//
// আগের ভার্চুয়ালাইজার স্ক্রলের *পরে* কার্ড বানাত ও দূরের কার্ড মুছত — কম দামের ফোনে আঙুল আগে চলে যেত, ফলে ফাঁকা
// স্ক্রিন ও লাফ দেখা যেত। এখন:
//  ১. শুরুতেই প্রতিটা প্রোডাক্টের জায়গা (হুবহু কার্ডের মাপে) থাকে, তাই পেজের উচ্চতা কখনো বদলায় না।
//  ২. প্রথম কয়েকটা আসল কার্ড, বাকিগুলো ফোন ফাঁকা থাকলে অল্প অল্প করে বসে — স্ক্রলের অপেক্ষা না করে।
//  ৩. একবার বসলে আর মোছা হয় না, আঁকাও বাদ রাখা হয় না (দ্রুত স্ক্রলে ফাঁকা বাক্স দেখাত)।
//  ৪. স্ক্রিনের কাছাকাছি জায়গার কার্ড আগে বসে এবং ছবি আগেভাগে নামে।

const INITIAL_CARDS = 12;
const BATCH_SIZE = 6;
const NEAR_MARGIN = '1200px 0px';

const Slot = memo(function Slot({ prod, index, ready, near }: { prod: Product; index: number; ready: boolean; near: boolean }) {
  return (
    <div data-slot={index}>
      {ready || near ? (
        <ProductCard prod={prod} index={index} preloadImage={near} />
      ) : (
        <div aria-hidden="true" className="rounded-[18px] bg-white p-1 shadow-[0_4px_14px_rgba(0,88,199,.12)]">
          <div className="aspect-[0.57] rounded-[14px] bg-surface-muted" />
        </div>
      )}
    </div>
  );
});

export default function ProgressiveProductGrid({ products }: { products: Product[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [readyCount, setReadyCount] = useState(INITIAL_CARDS);
  const [near, setNear] = useState<ReadonlySet<number>>(() => new Set<number>());

  // বাকি কার্ড ব্যাচে বসানো
  useEffect(() => {
    if (readyCount >= products.length) return;
    const next = () => startTransition(() => setReadyCount((n) => n + BATCH_SIZE));
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(next, { timeout: 200 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(next, 60); // Safari-তে requestIdleCallback নেই
    return () => window.clearTimeout(id);
  }, [readyCount, products.length]);

  // স্ক্রিনের কাছে আসা জায়গাগুলো চিহ্নিত করা (একবার কাছে এলে চিহ্ন থেকে যায়)
  useEffect(() => {
    const root = containerRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        const found: number[] = [];
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          found.push(Number((e.target as HTMLElement).dataset.slot));
          io.unobserve(e.target);
        }
        if (found.length) setNear((prev) => new Set([...prev, ...found]));
      },
      { rootMargin: NEAR_MARGIN },
    );
    Array.from(root.children).forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [products]);

  return (
    <div ref={containerRef} className="grid grid-cols-2 gap-3.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {products.map((p, i) => (
        <Slot key={p.id} prod={p} index={i} ready={i < readyCount} near={near.has(i)} />
      ))}
    </div>
  );
}
