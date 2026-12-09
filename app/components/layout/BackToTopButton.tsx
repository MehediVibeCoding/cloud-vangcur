'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { useT } from '@/lib/i18n/useT';

// পেজ বদলের পর স্ক্রল স্থির হতে এতক্ষণ অপেক্ষা — তারপর বর্তমান স্ক্রল দেখে একবার সিদ্ধান্ত নিই
// (ব্যাকে লিস্ট-পেজে ফিরলে সেভ করা স্ক্রল ফেরে, তখনও বাটন ঠিকঠাক আসবে)।
const NAV_SETTLE_MS = 800;

export default function BackToTopButton() {
  const { t } = useT();
  const pathname = usePathname();
  // কোন পাথে বাটন দেখানো হচ্ছে তা মনে রাখি: পাথ বদলালেই (নতুন রেন্ডারেই) বাটন আপনাআপনি লুকায় —
  // আগের পেজের বড় স্ক্রল নিয়ে নতুন পেজে ঝিলিক দেওয়া বন্ধ।
  const [shownPath, setShownPath] = useState<string | null>(null);
  const visible = shownPath === pathname;

  const tickingRef = useRef(false);
  const pathRef = useRef(pathname);
  const settledRef = useRef(true);
  const checkRef = useRef<() => void>(() => {});

  useEffect(() => {
    const check = () => {
      tickingRef.current = false;
      const isMobile = window.innerWidth <= 768;
      const threshold = isMobile ? 600 : 850;
      const y = window.scrollY;
      if (!settledRef.current) {
        // নেভিগেশনের পর স্ক্রল এখনো আগের পেজের উচ্চ মানে আটকে থাকলে দেখাই না;
        // স্ক্রল থ্রেশহোল্ডের নিচে নামলেই "স্থির" ধরি।
        if (y > threshold) return;
        settledRef.current = true;
      }
      const shouldShow = y > threshold;
      setShownPath(shouldShow ? pathRef.current : null);
    };
    checkRef.current = check;

    const onScroll = () => {
      if (tickingRef.current) return;
      tickingRef.current = true;
      requestAnimationFrame(check);
    };

    check();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  // পেজ (pathname) বদলালে: স্ক্রল স্থির না হওয়া পর্যন্ত লুকানো; NAV_SETTLE_MS পরে একবার জোর করে যাচাই।
  useEffect(() => {
    if (pathRef.current === pathname) return;
    pathRef.current = pathname;
    settledRef.current = false;
    const id = window.setTimeout(() => {
      settledRef.current = true;
      checkRef.current();
    }, NAV_SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [pathname]);

  return (
    // key={pathname}: পেজ বদলালে AnimatePresence নতুন করে বসে, ফলে বাটন exit অ্যানিমেশন ছাড়াই সঙ্গে সঙ্গে সরে যায়।
    <AnimatePresence key={pathname}>
      {visible && (
        <motion.button
          type="button"
          initial={{ opacity: 0, scale: 0.7, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.7, y: 10 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          whileTap={{ scale: 0.88 }}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          title={t('উপরে যান')}
          aria-label={t('উপরে যান')}
          className="fixed bottom-[164px] right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-brand-light text-white shadow-sh3 transition-colors duration-brand hover:bg-brand-light-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-light focus-visible:ring-offset-2"
        >
          <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
            <path d="M12 19V5" />
            <path d="M5 12l7-7 7 7" />
          </svg>
        </motion.button>
      )}
    </AnimatePresence>
  );
}
