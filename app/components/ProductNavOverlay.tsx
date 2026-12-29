'use client';

// 🧭 প্রোডাক্ট লিংকে (কার্ড, রিলেটেড, সার্চ — যেকোনো জায়গা) ক্লিক হলে:
//   ১) সঙ্গে সঙ্গে ছোট্ট একটা হিন্ট রাখে — lib/productNavHint.ts (কার্ড থেকে হলে ProductCard তাতে কার্ডের তথ্য জোড়ে),
//      যাতে স্কেলেটন ঠিক আকৃতির হয় এবং কার্ডের জানা তথ্য সঙ্গে সঙ্গে দেখানো যায়।
//   ২) যদি ১৫০ms পরও নেভিগেশন শেষ না হয় (URL বদলায়নি — অর্থাৎ Next.js এখনো কোনো fallback দেখায়নি),
//      তখন তবেই প্রোডাক্ট-স্কেলেটন ওভারলে দেখায়। পেজ দ্রুত এলে/ক্যাশে থাকলে ওভারলে কখনোই আসে না।
//   ৩) URL বদলালেই (পেজ বা তার নিজস্ব loading এসে গেছে — দুটোতেই একই স্কেলেটন) ওভারলে সরে যায়।
//
// কোনো নেটওয়ার্ক রিকোয়েস্ট/প্রিফেচ করে না। ব্যর্থ নেভিগেশনে ৮ সেকেন্ড পর নিজে থেকেই সরে যায়।
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { setProductNavHint, clearProductNavHint } from '@/lib/productNavHint';
import { rememberCardImageSrc } from '@/lib/cloudinaryUrl';
import ProductSkeletonAuto from '@/app/components/product/ProductSkeletonAuto';
import ProductImagePreloader from '@/app/components/product/ProductImagePreloader';

const OVERLAY_DELAY_MS = 150;
const OVERLAY_MAX_MS = 8000;
const HERO_DELAY_MS = 60; // ছবি-ট্রানজিশন চললে স্কেলেটন একটু আগে আনা হয়, যাতে ছবির গন্তব্য থাকে
const HERO_WAIT_MS = 600;

type ViewTransitionDoc = Document & {
  startViewTransition?: (update: () => Promise<void>) => { ready: Promise<void>; finished: Promise<void> };
};

// কার্ডের ছবি উড়ে গিয়ে প্রোডাক্ট পেজের ছবির জায়গায় বসে। সাপোর্ট না থাকলে কিছুই হয় না।
function startHeroTransition(img: HTMLImageElement): boolean {
  const doc = document as ViewTransitionDoc;
  if (!doc.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const before = new Set(document.querySelectorAll('[data-vt-hero]'));
  let hero: HTMLElement | null = null;
  const clear = () => {
    img.style.viewTransitionName = '';
    if (hero) hero.style.viewTransitionName = '';
  };
  img.style.viewTransitionName = 'vc-hero';
  const transition = doc.startViewTransition(
    () =>
      new Promise<void>((resolve) => {
        const started = Date.now();
        // ট্রানজিশনের সময় requestAnimationFrame থেমে থাকে, তাই setInterval
        const timer = window.setInterval(() => {
          const found = Array.from(document.querySelectorAll<HTMLElement>('[data-vt-hero]')).find((el) => !before.has(el));
          if (!found && Date.now() - started < HERO_WAIT_MS) return;
          window.clearInterval(timer);
          img.style.viewTransitionName = '';
          if (found) {
            hero = found;
            hero.style.viewTransitionName = 'vc-hero';
          }
          resolve();
        }, 16);
      }),
  );
  transition.ready.catch(() => {});
  transition.finished.then(clear, clear);
  return true;
}

export default function ProductNavOverlay() {
  const pathname = usePathname();
  const [overlayOn, setOverlayOn] = useState(false);
  const fromPathRef = useRef<string | null>(null);
  const delayTimerRef = useRef<number | undefined>(undefined);
  const maxTimerRef = useRef<number | undefined>(undefined);

  const hide = useCallback(() => {
    window.clearTimeout(delayTimerRef.current);
    window.clearTimeout(maxTimerRef.current);
    fromPathRef.current = null;
    setOverlayOn(false);
  }, []);

  // নেভিগেশন শেষ (URL বদলেছে) → ওভারলে সরাও
  useEffect(() => {
    if (fromPathRef.current !== null && pathname !== fromPathRef.current) hide();
  }, [pathname, hide]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      // নতুন ট্যাব/মডিফায়ার/ডান-ক্লিক হলে সাধারণ নেভিগেশন নয় — কিছু করার দরকার নেই
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as Element | null;
      const a =
        target && typeof target.closest === 'function'
          ? (target.closest('a[href^="/product/"]') as HTMLAnchorElement | null)
          : null;
      if (!a) return;
      if (a.target && a.target !== '_self') return;
      if (a.hasAttribute('download')) return;

      const fromPath = window.location.pathname;
      // নিজের পেজের লিংকে ক্লিক — নেভিগেশন হবে না, ওভারলে আটকে যাবে — তাই বাদ
      if (a.pathname === fromPath) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      // কার্ডের ছবি যে URL-এ আসলে ডাউনলোড হয়েছে সেটা মনে রাখি — ডিটেইল পেজের স্কেলেটন/ভিত্তি-স্তর হুবহু সেটাই চাইবে
      // (lib/cloudinaryUrl.ts-এর rememberCardImageSrc দেখুন)। ছবি পুরো লোড না হয়ে থাকলে কিছু করি না।
      const cardImg = a.querySelector('img');
      if (cardImg && cardImg.complete && cardImg.naturalWidth > 0) {
        const m = cardImg.currentSrc.match(/\/cdn-cgi\/image\/[^/]+\/(https?:\/\/.+)$/);
        if (m) rememberCardImageSrc(m[1], cardImg.currentSrc);
      }

      // কার্ড থেকে হলে ProductCard-এর onClickCapture এর পরে এই হিন্টে কার্ডের তথ্য জুড়ে দেবে; অন্য জায়গা (সার্চ/অফার
      // ইত্যাদি) থেকে হলে তথ্য থাকে না — তখন সাধারণ স্কেলেটন
      setProductNavHint(null, fromPath);
      fromPathRef.current = fromPath;
      window.clearTimeout(delayTimerRef.current);
      window.clearTimeout(maxTimerRef.current);
      const flying = !!cardImg && cardImg.complete && cardImg.naturalWidth > 0 && startHeroTransition(cardImg);
      delayTimerRef.current = window.setTimeout(() => {
        // ১৫০ms পরও URL একই = নেভিগেশন এখনো চলছে এবং Next.js কিছু দেখায়নি → আমাদের স্কেলেটন
        if (window.location.pathname !== fromPathRef.current) return;
        setOverlayOn(true);
        maxTimerRef.current = window.setTimeout(() => {
          clearProductNavHint();
          hide();
        }, OVERLAY_MAX_MS);
      }, flying ? HERO_DELAY_MS : OVERLAY_DELAY_MS);
    };
    const onPop = () => hide(); // ব্যাক/ফরওয়ার্ড চাপলে আটকে থাকা ওভারলে সরাও

    // capture=true: Next.js <Link> এর নিজের onClick (router.push) এর আগেই চলবে
    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPop);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPop);
      window.clearTimeout(delayTimerRef.current);
      window.clearTimeout(maxTimerRef.current);
    };
  }, [hide]);

  useEffect(() => {
    if (!overlayOn) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearProductNavHint();
        hide();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [overlayOn, hide]);

  return (
    <>
      {overlayOn ? <ProductSkeletonAuto /> : null}
      {/* গ্যালারির বাকি ছবি শান্ত অবস্থায় ব্রাউজার-ক্যাশে আনে — Worker/ডাটাবেজে কোনো রিকোয়েস্ট নেই */}
      <ProductImagePreloader />
    </>
  );
}
