'use client';

import { useEffect, useState, useRef, type ComponentType } from 'react';
import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import FloatCartBadge from './cart/FloatCartBadge';
import ConfirmDialog from './ui/ConfirmDialog';
import {
  OPEN_CART_EVENT, OPEN_WISHLIST_EVENT, OPEN_TRACK_ORDER_EVENT,
  OPEN_WAIT_OVERLAY_EVENT, SHOW_BG_CONFIRM_EVENT, OPEN_MEMBERSHIP_EVENT, SHOW_POST_RECEIVE_INFO_EVENT,
  OPEN_QUICK_CART_MODAL_EVENT, OPEN_ORDER_LIMIT_EVENT, OPEN_BULK_ORDER_EVENT,
} from '@/lib/uiEvents';
import { trackInAppNav, noteAccountOrigin, variantHistoryOnNav } from '@/lib/navBack';
import { useDetailNavHistory } from '@/lib/useDetailNavHistory';
import { useLanguageStore } from '@/lib/store/languageStore';
import { useThemeStore } from '@/lib/store/themeStore';
import { useCartStore } from '@/lib/store/cartStore';
import { useWishlistStore } from '@/lib/store/wishlistStore';
import { useAuthStore } from '@/lib/store/authStore';
import { TOAST_EVENT, type ToastDetail, type ToastType, showToast } from '@/lib/toast';
import { RESERVED_URL_PREFIXES } from '@/types/guides';
import ScrollMemory from './layout/ScrollMemory';
import AuthEffects from './auth/AuthEffects';
import { ConnectionPanel } from './checkout/OrderFallback';
import { DEFAULT_WA_LINK } from '@/lib/floatButtonsData';
import { lockBody, unlockBody } from '@/lib/bodyScrollLock';
import RouteProgress from './layout/RouteProgress';

const CartSidebar = dynamic(() => import('./cart/CartSidebar'), { ssr: false });
const WishlistDrawer = dynamic(() => import('./cart/WishlistDrawer'), { ssr: false });
const TrackOrderModal = dynamic(() => import('./cart/TrackOrderModal'), { ssr: false });
const PendingLockModal = dynamic(() => import('./modals/PendingLockModal'), { ssr: false });
const FloatContactButtons = dynamic(() => import('./layout/FloatContactButtons'), { ssr: false });
const BackToTopButton = dynamic(() => import('./layout/BackToTopButton'), { ssr: false });

// RareOverlays-এ "অর্ডার করুন", অর্ডারের পরের পপআপ ইত্যাদি আছে। ডেপ্লয়ের পর পুরনো ট্যাবে বা দুর্বল নেটওয়ার্কে
// এই চাঙ্ক লোড ব্যর্থ হতে পারে। তাই ব্যর্থ হলে নিজে থেকে আরও ২ বার চেষ্টা (১.২ ও ২.৫ সেকেন্ড পর)।
// তবুও ব্যর্থ হলে একটা খালি কম্পোনেন্ট ফেরত দিয়ে 'vc:rareFailed' ইভেন্ট ছোড়া হয় — নিচে GlobalOverlays
// তখন (শুধু যদি গ্রাহক কিছু খুলতে চেয়ে থাকে) রিলোড/WhatsApp প্যানেল দেখায়।
function loadRareOverlays(): Promise<{ default: ComponentType }> {
  const attempt = (n: number): Promise<{ default: ComponentType }> =>
    import('./RareOverlays').catch((err: unknown) => {
      if (n >= 2) {
        try {
          const e = err as { name?: string; message?: string } | null;
          const reason = e && (e.name || e.message) ? `${e.name || 'Error'}: ${e.message || ''}` : String(err);
          window.dispatchEvent(new CustomEvent('vc:rareFailed', { detail: { reason: reason.slice(0, 120) } }));
        } catch {
          /* ignore */
        }
        const Empty: ComponentType = () => null;
        return { default: Empty };
      }
      return new Promise<void>((resolve) => setTimeout(resolve, n === 0 ? 1200 : 2500)).then(() => attempt(n + 1));
    });
  return attempt(0);
}
const RareOverlays = dynamic(loadRareOverlays, { ssr: false });

// ────────────────────────────────────────────────────────────────────────────────
// টোস্ট আইকনসমূহ — বৃত্তাকার গাঢ় রঙের ভেতর সাদা SVG আইকন
// ────────────────────────────────────────────────────────────────────────────────
function ToastSuccessIcon() {
  return (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-white shadow-xs">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    </span>
  );
}

function ToastErrorIcon() {
  return (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-800 text-white shadow-xs">
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
        <path d="M18 6L6 18M6 6l12 12" />
      </svg>
    </span>
  );
}

function ToastInfoIcon() {
  return (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-sky-800 text-white shadow-xs">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
      </svg>
    </span>
  );
}

function ToastWarningIcon() {
  return (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-800 text-white shadow-xs">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      </svg>
    </span>
  );
}

const TOAST_THEMES: Record<ToastType, { bg: string; text: string; icon: React.ReactNode }> = {
  success: {
    bg: 'bg-emerald-50/95 border-emerald-300/80',
    text: 'text-emerald-950',
    icon: <ToastSuccessIcon />,
  },
  error: {
    bg: 'bg-rose-50/95 border-rose-300/80',
    text: 'text-rose-950',
    icon: <ToastErrorIcon />,
  },
  info: {
    bg: 'bg-sky-50/95 border-sky-300/80',
    text: 'text-sky-950',
    icon: <ToastInfoIcon />,
  },
  warning: {
    bg: 'bg-amber-50/95 border-amber-300/80',
    text: 'text-amber-950',
    icon: <ToastWarningIcon />,
  },
};

export default function GlobalOverlays() {
  const [cartOpen, setCartOpen] = useState(false);
  const [wishOpen, setWishOpen] = useState(false);
  const [trackOpen, setTrackOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  // RareOverlays লোডের অবস্থা: waiting = কোনো ইভেন্ট জমে আছে, চাঙ্ক এখনো আসেনি; failReason = সব চেষ্টা ব্যর্থ
  const [rareWaiting, setRareWaiting] = useState(false);
  const [showRareSpinner, setShowRareSpinner] = useState(false);
  const [rareFailReason, setRareFailReason] = useState<string | null>(null);
  const [rareFailCount, setRareFailCount] = useState(0);
  const [toast, setToast] = useState<{ message: string; type: ToastType; visible: boolean } | null>(null);
  
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pathname = usePathname();
  const lang = useLanguageStore((s) => s.lang);

  // প্রোডাক্ট/গাইড পেজের সব ইন-সাইট লিংকে একই ব্যাক-হিস্ট্রি নিয়ম + ব্যাকে ফিরলে পেজ উপর থেকে (lib/useDetailNavHistory.ts)
  useDetailNavHistory();

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // "ফিরে যান" বাটনের জন্য সাইটের ভেতরের নেভিগেশন গোনা (দেখুন lib/navBack.ts)
  const popRef = useRef(false);
  const firstPathRef = useRef(true);
  const prevPathRef = useRef<string | null>(null);
  useEffect(() => {
    // 🛠️ ফিক্স (ডিসেম্বর ২০২৬): আগে যেকোনো popstate-ই "ব্যাক" ধরা হতো। কিন্তু মডাল/ফিল্টার-প্যানেল/কার্ট বন্ধ করতে history.back() চললে
    // পাথ বদলায় না — পতাকা সত্য থেকে যেত, আর পরের *সামনে-যাওয়া* নেভিগেশনকেও ব্যাক ধরে গণনা (vc_inapp_nav) বাড়ার বদলে কমত।
    // ধাপে ধাপে গণনা ০-তে নেমে গেলে "ফিরে যান" আসল ব্যাকের বদলে সরাসরি হোমে নিয়ে যেত (কখনো হোমে, কখনো ঠিক — এই অনিয়মের কারণ)।
    // এখন শুধু সেই popstate-ই ব্যাক/ফরওয়ার্ড, যেটায় পাথ সত্যিই বদলেছে।
    const onPop = () => {
      if (window.location.pathname !== prevPathRef.current) popRef.current = true;
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    const prev = prevPathRef.current;
    prevPathRef.current = pathname;
    // অ্যাকাউন্টে কোন পেজ থেকে ঢুকলাম মনে রাখা (প্রোডাক্ট হলে "ফিরে যান" সেখানেই ফিরবে)
    noteAccountOrigin(prev, pathname);
    if (firstPathRef.current) { firstPathRef.current = false; return; }
    variantHistoryOnNav(pathname, popRef.current);
    trackInAppNav(popRef.current);
    popRef.current = false;
  }, [pathname]);

  // RareOverlays দেরিতে লোড হয় (idle/Safari-তে ~২.৫ সেকেন্ড)। এর আগে "Order Now"/"Notify me" ইত্যাদির
  // ইভেন্ট ডিসপ্যাচ হলে শোনার কেউ থাকে না। তাই ইভেন্টগুলো জমিয়ে রাখি, RareOverlays তৈরি (vc:rareReady)
  // হলে আবার ডিসপ্যাচ করি; আর ইভেন্ট আসামাত্র লোড শুরু করি।
  useEffect(() => {
    const names = [
      OPEN_WAIT_OVERLAY_EVENT, SHOW_BG_CONFIRM_EVENT, OPEN_MEMBERSHIP_EVENT, SHOW_POST_RECEIVE_INFO_EVENT,
      OPEN_QUICK_CART_MODAL_EVENT, OPEN_ORDER_LIMIT_EVENT, OPEN_BULK_ORDER_EVENT,
      'vc:stockNotify', // = STOCK_NOTIFY_EVENT (lib/productData.ts) — productData এখানে ইমপোর্ট না করে বান্ডল হালকা রাখা
    ];
    const pending: Event[] = [];
    const onEarly = (e: Event) => { pending.push(e); setMounted(true); setRareWaiting(true); };
    const onReady = () => {
      names.forEach((n) => window.removeEventListener(n, onEarly));
      const queued = pending.splice(0);
      queued.forEach((e) => window.dispatchEvent(new CustomEvent(e.type, { detail: (e as CustomEvent).detail })));
      setRareWaiting(false);
      setRareFailReason(null);
      try { sessionStorage.removeItem('vc_rare_fail'); } catch { /* ignore */ }
    };
    names.forEach((n) => window.addEventListener(n, onEarly));
    window.addEventListener('vc:rareReady', onReady, { once: true });
    return () => {
      names.forEach((n) => window.removeEventListener(n, onEarly));
      window.removeEventListener('vc:rareReady', onReady);
    };
  }, []);

  // সব চেষ্টা ব্যর্থ হলে: কারণ রাখা + এই সেশনে কতবার ব্যর্থ হলো গোনা (দ্বিতীয়বার ব্যর্থ হলে WhatsApp বাটনও আসে)
  useEffect(() => {
    const onFailed = (e: Event) => {
      const reason = String((e as CustomEvent<{ reason?: string }>).detail?.reason || 'unknown');
      let count = 1;
      try {
        count = (parseInt(sessionStorage.getItem('vc_rare_fail') || '0', 10) || 0) + 1;
        sessionStorage.setItem('vc_rare_fail', String(count));
      } catch { /* ignore */ }
      setRareFailCount(count);
      setRareFailReason(reason);
    };
    window.addEventListener('vc:rareFailed', onFailed);
    return () => window.removeEventListener('vc:rareFailed', onFailed);
  }, []);

  // অপেক্ষা চলাকালে: ০.৬ সেকেন্ড পর স্পিনার (দ্রুত লোডে ঝলক এড়াতে); ২০ সেকেন্ডেও না এলে ব্যর্থ ধরা
  useEffect(() => {
    if (!rareWaiting || rareFailReason) { setShowRareSpinner(false); return undefined; }
    const spin = setTimeout(() => setShowRareSpinner(true), 600);
    const giveUp = setTimeout(() => {
      window.dispatchEvent(new CustomEvent('vc:rareFailed', { detail: { reason: 'TIMEOUT' } }));
    }, 20000);
    return () => { clearTimeout(spin); clearTimeout(giveUp); };
  }, [rareWaiting, rareFailReason]);

  const rareErrorOpen = Boolean(rareWaiting && rareFailReason);
  useEffect(() => {
    if (!rareErrorOpen) return undefined;
    lockBody();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRareWaiting(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      unlockBody();
    };
  }, [rareErrorOpen]);

  useEffect(() => {
    useLanguageStore.getState().hydrateLanguage();
    useAuthStore.getState().hydrate();
    useCartStore.getState().hydrate();
    useWishlistStore.getState().hydrate();
    useThemeStore.getState().hydrate();
  }, []);

  // 🚀 ব্রাউজার Idle অবস্থায় পৌঁছালে শান্তভাবে ব্যাকগ্রাউন্ডে রেয়ার ওভারলে মাউন্ট করা (৯৫ KB Unused JS ফিক্স)
  useEffect(() => {
    let idleId: number | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(() => setMounted(true), { timeout: 3500 });
    } else {
      timerId = setTimeout(() => setMounted(true), 2500);
    }

    return () => {
      if (idleId !== null && typeof window !== 'undefined' && 'cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleId);
      }
      if (timerId) clearTimeout(timerId);
    };
  }, []);

  // 🔔 সেন্ট্রালাইজড টোস্ট ইভেন্ট লিসেনার
  useEffect(() => {
    const onShowToast = (e: Event) => {
      const detail = (e as CustomEvent<ToastDetail>).detail;
      if (!detail || !detail.message) return;

      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }

      setToast({
        message: detail.message,
        type: detail.type || 'success',
        visible: true,
      });

      // ত্রুটির বার্তা পড়ার জন্য বেশি সময় (৩.৭ সেকেন্ড); সফল/ওয়ার্নিং/তথ্য — ২.৮ সেকেন্ড
      toastTimerRef.current = setTimeout(() => {
        setToast((prev) => (prev ? { ...prev, visible: false } : null));
      }, (detail.type || 'success') === 'error' ? 3700 : 2800);
    };

    window.addEventListener(TOAST_EVENT, onShowToast);
    return () => {
      window.removeEventListener(TOAST_EVENT, onShowToast);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // 🌐 অফলাইন ও অনলাইন নেটওয়ার্ক কানেকশন ট্র্যাকার
  useEffect(() => {
    const handleOffline = () => {
      showToast(lang === 'en' ? 'Internet connection disconnected' : 'ইন্টারনেট সংযোগ বিচ্ছিন্ন হয়েছে', 'warning');
    };
    const handleOnline = () => {
      showToast(lang === 'en' ? 'Internet connection restored' : 'ইন্টারনেট সংযোগ পুনরায় চালু হয়েছে', 'success');
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [lang]);

  const hideFloatingBadges = pathname?.startsWith('/checkout') ?? false;
  const isProductPage = pathname?.startsWith('/product/') ?? false;
  const firstSegment = pathname?.split('/').filter(Boolean)[0] ?? '';
  const isGuidePage = pathname !== '/' && !RESERVED_URL_PREFIXES.includes(firstSegment);

  useEffect(() => {
    const onOpenCart = () => { setMounted(true); setCartOpen(true); };
    const onOpenWish = () => { setMounted(true); setWishOpen(true); };
    const onOpenTrack = () => { setMounted(true); setTrackOpen(true); };
    window.addEventListener(OPEN_CART_EVENT, onOpenCart);
    window.addEventListener(OPEN_WISHLIST_EVENT, onOpenWish);
    window.addEventListener(OPEN_TRACK_ORDER_EVENT, onOpenTrack);
    return () => {
      window.removeEventListener(OPEN_CART_EVENT, onOpenCart);
      window.removeEventListener(OPEN_WISHLIST_EVENT, onOpenWish);
      window.removeEventListener(OPEN_TRACK_ORDER_EVENT, onOpenTrack);
    };
  }, []);

  return (
    <>
      {/* 🔵 সাইটের ভেতরের লিংকে ক্লিক করলে মাথায় স্কাই-ব্লু প্রগ্রেস বার */}
      <RouteProgress />
      {/* 🌟 ইউনিভার্সাল ডায়নামিক টোস্ট রেন্ডারার */}
      <div
        aria-live="polite"
        className={`pointer-events-none fixed bottom-7 left-1/2 z-[1300] flex -translate-x-1/2 items-center gap-2.5 rounded-full border px-4 py-2.5 shadow-sh2 transition-[opacity,transform] duration-300 ease-out max-w-[95vw] sm:max-w-xl ${
          toast && toast.visible
            ? 'translate-y-0 opacity-100'
            : 'translate-y-4 opacity-0 pointer-events-none'
        } ${toast ? TOAST_THEMES[toast.type].bg : 'bg-sky-50/95 border-sky-300/80'}`}
      >
        {toast && TOAST_THEMES[toast.type].icon}
        <span
          className={`font-body text-[13px] font-bold tracking-normal leading-snug ${
            toast ? TOAST_THEMES[toast.type].text : 'text-sky-950'
          }`}
        >
          {toast?.message}
        </span>
      </div>

      {/* ⏳ গ্রাহক কিছু খুলতে চেয়েছে কিন্তু RareOverlays এখনো আসেনি: স্পিনার → (ব্যর্থ হলে) রিলোড বাটন → (আবার ব্যর্থ হলে) WhatsApp */}
      {rareWaiting && showRareSpinner && !rareFailReason && (
        <div role="status" aria-live="polite" className="pointer-events-none fixed inset-0 z-[1250] flex items-center justify-center">
          <span className="flex items-center gap-2 rounded-full bg-white/95 px-4 py-2.5 font-body text-[13px] font-bold text-ink shadow-sh2">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="animate-spin" aria-hidden="true">
              <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.75" opacity="0.22" />
              <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" />
            </svg>
            {lang === 'en' ? 'Loading…' : 'লোড হচ্ছে…'}
          </span>
        </div>
      )}

      {rareWaiting && rareFailReason && (
        <div className="fixed inset-0 z-[1250] flex items-center justify-center bg-ink/55 p-5">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={lang === 'en' ? 'The page could not load fully' : 'পেজটি পুরোপুরি লোড হয়নি'}
            className="w-full max-w-[400px]"
          >
            <ConnectionPanel
              lang={lang === 'en' ? 'en' : 'bn'}
              title={lang === 'en' ? 'The page could not load fully' : 'পেজটি পুরোপুরি লোড হয়নি'}
              body={lang === 'en'
                ? 'This usually happens when the internet is slow or the site was just updated. Please reload the page.'
                : 'ইন্টারনেট ধীর থাকলে বা সাইট এইমাত্র আপডেট হলে এমন হতে পারে। অনুগ্রহ করে পেজটি রিলোড করুন।'}
              onRetry={() => window.location.reload()}
            />
            {rareFailCount >= 2 && (
              <a
                href={`${DEFAULT_WA_LINK}?text=${encodeURIComponent(
                  lang === 'en'
                    ? `The website is not loading properly for me (the order/popup screen did not open). Please help.\n\nProblem code: OVERLAY_LOAD_FAILED\nReason: ${rareFailReason}\nPage: ${typeof window !== 'undefined' ? window.location.pathname : ''}\nTime: ${new Date().toISOString()}\nDevice: ${typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 90) : ''}`
                    : `ওয়েবসাইটে সমস্যা হচ্ছে — অর্ডার/পপআপ স্ক্রিন খুলছে না। অনুগ্রহ করে সাহায্য করুন।\n\nসমস্যার কোড: OVERLAY_LOAD_FAILED\nকারণ: ${rareFailReason}\nপেজ: ${typeof window !== 'undefined' ? window.location.pathname : ''}\nসময়: ${new Date().toISOString()}\nডিভাইস: ${typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 90) : ''}`,
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[#25D366] py-[13.5px] font-body text-[15px] font-bold text-white shadow-sh2 no-underline transition-[filter] duration-brand hover:brightness-[1.03] active:scale-[0.97]"
              >
                {lang === 'en' ? 'Tell us on WhatsApp' : 'WhatsApp-এ আমাদের জানান'}
              </a>
            )}
            <button
              type="button"
              onClick={() => setRareWaiting(false)}
              className="mx-auto mt-3 block cursor-pointer font-body text-[13px] font-bold text-white/90 hover:text-white"
            >
              {lang === 'en' ? 'Close' : 'বন্ধ করুন'}
            </button>
          </div>
        </div>
      )}

      <CartSidebar isOpen={cartOpen} onClose={() => setCartOpen(false)} />
      <WishlistDrawer isOpen={wishOpen} onClose={() => setWishOpen(false)} />
      <TrackOrderModal isOpen={trackOpen} onClose={() => setTrackOpen(false)} />
      <PendingLockModal />
      <ConfirmDialog />
      <ScrollMemory />
      <AuthEffects />
      
      {!hideFloatingBadges && !isGuidePage && <FloatCartBadge />}

      {mounted && (
        <>
          {!hideFloatingBadges && !isProductPage && !isGuidePage && <FloatContactButtons />}
          {!hideFloatingBadges && <BackToTopButton />}
          <RareOverlays />
        </>
      )}
    </>
  );
}
