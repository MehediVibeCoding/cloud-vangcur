'use client';

// /products-এর পেজ-সিঁড়ি: "ফিরে যান" আর ফোনের ব্যাক, দুটোই সবসময় N → N-1 → … → ১ → যেখান থেকে ঢুকেছিল।
// উপায়: ব্রাউজার-হিস্ট্রিতে পেজগুলো ক্রম অনুযায়ী সাজানো থাকে।
//  • সামনে লাফ (১ → ৪): মাঝের ২, ৩-এর খালি এন্ট্রি বসানো হয় (রিকোয়েস্ট ছাড়া); ব্যাকে ওখানে নামলে তখন লোড হয়।
//  • পেছনে (৪ → ২): নতুন এন্ট্রি নয়, হিস্ট্রিতেই ২ ধাপ পেছনে যায়।
// খালি এন্ট্রি (vcHole) Next.js-কে restore করতে দেওয়া হয় না (দিলে রিলোডের পর স্কেলেটনে আটকে যেত) — নিজে replace দিয়ে আনা হয়।
// history.state.vcDown = এই এন্ট্রির ঠিক নিচে পরপর কয়টা আগের পেজ আছে।
import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { useRouter } from 'next/navigation';

const urlPage = () => Math.max(1, Number(/\/page\/(\d+)$/.exec(window.location.pathname)?.[1]) || 1);
// এত ms-এর মধ্যে নতুন পেজ না এলে স্কেলেটন (আগে থেকে আনা থাকলে স্কেলেটন ঝলকায় না)
const SKELETON_DELAY_MS = 120;
const readDown = () => Math.max(0, Number(window.history.state?.vcDown) || 0);
const writeDown = (n: number) => window.history.replaceState({ ...window.history.state, vcDown: n }, '');

// রাউটার নতুন পেজ বসানোর পর ওই এন্ট্রিতে কত বসবে (কম্পোনেন্ট নতুন করে মাউন্ট হলেও থাকে)
let pending: { page: number; down: number } | null = null;

let loadHole: ((href: string) => void) | null = null;
let onHole: (() => void) | null = null;

// capture-ফেজ: Next.js-এর popstate লিসেনারের আগে চলে
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', (e: PopStateEvent) => {
    if (!e.state?.vcHole || !loadHole) return;
    e.stopImmediatePropagation();
    pending = { page: urlPage(), down: Math.max(0, Number(e.state.vcDown) || 0) };
    onHole?.();
    loadHole(window.location.pathname + window.location.search);
  }, true);
}

export function usePageLadder(page: number, hrefFor: (p: number) => string) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const hrefRef = useRef(hrefFor);
  hrefRef.current = hrefFor;
  const timer = useRef(0);
  const showSkeletonSoon = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setLoading(true), SKELETON_DELAY_MS);
  }, []);

  const replaceWith = useCallback((target: number, down: number) => {
    pending = { page: target, down };
    router.replace(hrefRef.current(target));
  }, [router]);

  useEffect(() => {
    loadHole = (href) => router.replace(href);
    onHole = () => setLoading(true);
    return () => { onHole = null; };
  }, [router]);

  useEffect(() => {
    setLoading(false);
    if (pending?.page === page && urlPage() === page) {
      writeDown(pending.down);
      pending = null;
    }
    return () => window.clearTimeout(timer.current);
  }, [page]);

  // পেজ-নম্বরে চাপ
  const onPageClick = useCallback((target: number, e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (target === page) return;
    showSkeletonSoon();
    const down = readDown();
    if (target > page) {
      let d = down;
      for (let p = page + 1; p < target; p++) {
        d += 1;
        window.history.pushState({ ...window.history.state, vcDown: d, vcHole: true }, '', hrefRef.current(p));
      }
      pending = { page: target, down: d + 1 };
      return; // শেষ ধাপটা <Link> নিজেই push করে
    }
    e.preventDefault();
    const steps = page - target;
    if (steps <= down) window.history.go(-steps);
    else if (down === 0) replaceWith(target, 0);
    else {
      window.addEventListener('popstate', () => window.setTimeout(() => replaceWith(target, 0), 0), { once: true });
      window.history.go(-down);
    }
  }, [page, replaceWith, showSkeletonSoon]);

  // "ফিরে যান"। false দিলে Navbar-এর সাধারণ আচরণ (যেখান থেকে ঢুকেছিল সেখানে) চলে।
  const onBack = useCallback(() => {
    if (page <= 1) return false;
    if (readDown() > 0) window.history.back();
    else replaceWith(page - 1, 0);
    return true;
  }, [page, replaceWith]);

  return { onPageClick, onBack, loading };
}
