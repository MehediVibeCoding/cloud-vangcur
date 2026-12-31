'use client';

// ফাইলের পাথ: app/components/layout/RouteProgress.tsx
// [NEW, ডিসেম্বর ২০২৬] পেজের মাথায় পাতলা স্কাই-ব্লু প্রগ্রেস বার — সাইটের ভেতরের লিংকে ক্লিক করলেই চলতে শুরু করে, নতুন পেজ এলে
// শেষ হয়ে মিলিয়ে যায়। গ্রাহক বুঝতে পারে "ক্লিক কাজ করেছে" (আগে মোবাইলে পেজ বদলাতে সময় লাগলে মনে হতো কিছুই হচ্ছে না)।
// কীভাবে কাজ করে (লাইব্রেরি ছাড়া, ~১ KB):
//  • window-এ capture-ফেজে click শোনে। শুধু সাধারণ বাঁ-ক্লিক, একই সাইটের, আলাদা URL-এর <a>-তে (নতুন ট্যাব/ডাউনলোড/#anchor বাদ)।
//  • preventDefault করা লিংকেও চলে: প্রোডাক্ট কার্ড/"ফিরে যান" নিজেরাই router দিয়ে যায় (preventDefault + push), তাই সেটা দেখে বাদ দিলে বার প্রায় কোথাও চলত না।
//    শুধু লিংকের ভেতরের বাটন (উইশলিস্ট/কার্টের বাটন) বাদ — ওগুলো নেভিগেশন নয়।
//  • router.push কোড থেকে হলে startRouteProgress() (lib/routeProgress.ts) ডেকে চালানো হয়।
//  • শেষ হওয়ার সংকেত: location.href বদলে যাওয়া (Next নেভিগেশন কমিট করলে URL বদলায়)। ১০ সেকেন্ডে নিজে থেকে শেষ (আটকে থাকে না)।
//  • DOM সরাসরি বদলায় (state/re-render নেই), তাই অ্যাপের বাকি অংশে কোনো প্রভাব নেই।
import { useEffect, useRef } from 'react';
import { ROUTE_PROGRESS_START_EVENT } from '@/lib/routeProgress';

const MAX_MS = 10000;

export default function RouteProgress() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return undefined;
    let trickle: ReturnType<typeof setInterval> | null = null;
    let watch: ReturnType<typeof setInterval> | null = null;
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    let giveUp: ReturnType<typeof setTimeout> | null = null;
    let progress = 0;
    let active = false;

    const set = (p: number) => {
      progress = p;
      bar.style.transform = `scaleX(${p})`;
    };
    const clearAll = () => {
      if (trickle) clearInterval(trickle);
      if (watch) clearInterval(watch);
      if (giveUp) clearTimeout(giveUp);
      trickle = watch = giveUp = null;
    };
    const finish = () => {
      if (!active) return;
      active = false;
      clearAll();
      bar.style.transition = 'transform 220ms ease-out';
      set(1);
      hideTimer = setTimeout(() => {
        bar.style.transition = 'opacity 260ms ease-out';
        bar.style.opacity = '0';
        hideTimer = setTimeout(() => {
          bar.style.transition = 'none';
          set(0);
        }, 280);
      }, 200);
    };
    const start = () => {
      if (active) return;
      active = true;
      if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
      const startHref = window.location.href;
      bar.style.transition = 'none';
      bar.style.opacity = '1';
      set(0.08);
      // পরের ফ্রেমে ট্রানজিশন চালু করে দ্রুত ~২০%-এ ওঠে, তারপর ধীরে ধীরে ৯০%-এর দিকে (কখনো পৌঁছায় না)
      requestAnimationFrame(() => {
        if (!active) return;
        bar.style.transition = 'transform 380ms cubic-bezier(.2,.8,.2,1)';
        set(0.22);
      });
      trickle = setInterval(() => {
        const step = (0.9 - progress) * 0.12;
        set(Math.min(0.9, progress + Math.max(0.004, step)));
      }, 380);
      watch = setInterval(() => {
        if (window.location.href !== startHref) finish();
      }, 80);
      giveUp = setTimeout(finish, MAX_MS);
    };

    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a');
      if (!a || !a.href) return;
      // কার্ডের ভেতরের বাটন (উইশলিস্ট, কার্টে যোগ) নেভিগেশন নয়
      const btn = (e.target as Element).closest('button, [role="button"]');
      if (btn && a.contains(btn)) return;
      if (a.target && a.target !== '_self') return;
      if (a.hasAttribute('download')) return;
      let url: URL;
      try { url = new URL(a.href, window.location.href); } catch { return; }
      if (url.origin !== window.location.origin) return;
      const cur = window.location;
      if (url.pathname === cur.pathname && url.search === cur.search) return; // একই পেজ / শুধু #anchor
      start();
    };

    window.addEventListener('click', onClick, true);
    window.addEventListener(ROUTE_PROGRESS_START_EVENT, start);
    return () => {
      window.removeEventListener('click', onClick, true);
      window.removeEventListener(ROUTE_PROGRESS_START_EVENT, start);
      clearAll();
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 z-[2147483000] h-[3px] overflow-hidden"
      style={{ top: 'env(safe-area-inset-top, 0px)' }}
    >
      <div
        ref={barRef}
        className="h-full w-full origin-left bg-gradient-to-r from-info via-brand-light to-[#7CC4FF] shadow-[0_0_8px_rgba(68,167,252,.65)]"
        style={{ transform: 'scaleX(0)', opacity: 1, willChange: 'transform' }}
      />
    </div>
  );
}
