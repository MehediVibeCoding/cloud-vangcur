'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { fetchFullOrder, readLatestGuestOrder, clearPendingOrder } from '@/lib/orderStatus';
import { mapSupabaseOrderRow } from '@/lib/orderMapping';
import { readInvoicePhone } from '@/lib/invoicePhone';
import { showToast } from '@/lib/toast';
import { DEFAULT_FOOTER } from '@/lib/footerData';
import { useT } from '@/lib/i18n/useT';
import { RippleLayer, rippleThen } from '@/lib/ripple';
import SkeletonTransition from '@/app/components/ui/SkeletonTransition';
import { InvoiceLoadingSkeleton } from '@/app/components/ui/Skeletons';
import { ConnectionPanel } from '@/app/components/checkout/OrderFallback';
import { InvoiceCardBody, INVOICE_FIXED_WIDTH, type InvoiceContact } from '@/lib/invoice/InvoiceCardBody';
import { buildInvoiceViewModel } from '@/lib/invoice/invoiceViewModel';
import { OPEN_TRACK_ORDER_EVENT } from '@/lib/uiEvents';
import type { Order } from '@/types';
import { DesktopBackdrop } from '@/app/components/ui/DesktopBackdrop';
import { MAX_INVOICE_DOWNLOADS } from '@/lib/invoice/invoiceLimit';

// সার্ভার রেন্ডারের সর্বোচ্চ অপেক্ষা ৪৫ সেকেন্ড (app/api/invoice/png/route.ts) — ক্লায়েন্ট তার একটু পরে হাল ছাড়ে
const DOWNLOAD_TIMEOUT_MS = 50000;
const STATUS_TIMEOUT_MS = 10000;

function IconChevronLeft() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
}

function IconDownload() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 19h14" />
    </svg>
  );
}

function IconSpinner() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" className="animate-spin">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.4" strokeOpacity="0.25" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function IconCheckCircle() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}


export default function InvoiceClient() {
  const { t, lang } = useT();
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useRef(createClient()).current;

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloadCount, setDownloadCount] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [statusReady, setStatusReady] = useState(false);
  const [serviceBlocked, setServiceBlocked] = useState(false);
  // অটো-ডাউনলোড শুরু হওয়ার অপেক্ষায় আছে কিনা (স্ট্যাটাস যাচাই + ৬৫০ms ডিলে পর্যন্ত true)
  const [autoPending, setAutoPending] = useState(true);
  // সর্বশেষ ডাউনলোড চেষ্টা ব্যর্থ হয়েছে কিনা
  const [failed, setFailed] = useState(false);
  // vc_contact সেটিংটা এখন অ্যাডমিন প্যানেল থেকে এডিট করার কোনো উপায় নেই
  // (ফিচার সরানো হয়েছে), তাই এটা Supabase থেকে না এনে সরাসরি ডিফল্ট মান
  // ব্যবহার করা হচ্ছে।
  const contact: InvoiceContact = {
    phoneLabel: DEFAULT_FOOTER.contact.phoneLabel,
    email: DEFAULT_FOOTER.contact.email,
  };
  const [downloading, setDownloading] = useState(false);
  const [previewScale, setPreviewScale] = useState(1);
  const [lookupPhone, setLookupPhone] = useState<string | undefined>(undefined);
  // অর্ডার তথ্য আনতে ব্যর্থ হলে হোমে না পাঠিয়ে পেজেই "আবার চেষ্টা" দেখানো হয়
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const downloadRef = useRef<() => void>(() => {});

  const retryLoad = () => {
    setLoadError(false);
    setLoading(true);
    setReloadKey((k) => k + 1);
  };

  // স্ক্রিনের মাপ অনুযায়ী মোবাইল ডিভাইসে জুম স্কেলিং হিসাব (কখনোই লেখা ভেঙে নিচে নামবে না)
  useEffect(() => {
    const handleResize = () => {
      if (typeof window !== 'undefined') {
        const availableWidth = Math.min(window.innerWidth - 24, 480);
        const scale = availableWidth / INVOICE_FIXED_WIDTH;
        setPreviewScale(Math.min(1, Math.max(0.65, scale)));
      }
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const paramOrderId = searchParams.get('id') || searchParams.get('orderId');
      // 🔒 নতুন লিংকে ফোন URL-এ থাকে না (ট্যাবের sessionStorage-এ থাকে); URL-এর phone শুধু পুরনো লিংকের ফলব্যাক
      const paramPhone = searchParams.get('phone');
      const stashedPhone = paramOrderId ? readInvoicePhone(paramOrderId) : '';

      const pendingLsId = typeof window !== 'undefined' ? localStorage.getItem('vc_pending_ls') : null;
      const pendingPhone = typeof window !== 'undefined' ? localStorage.getItem('vc_pending_phone_ls') : null;
      const latestGuest = readLatestGuestOrder();

      const finalOrderId = paramOrderId || pendingLsId || latestGuest?.id;
      const finalPhone = stashedPhone || paramPhone || pendingPhone || latestGuest?.phone;

      if (!finalOrderId) {
        if (!cancelled) {
          showToast(t('❌ কোনো অর্ডার পাওয়া যায়নি'));
          router.replace('/');
        }
        return;
      }

      try {
        const row = await fetchFullOrder(supabase, String(finalOrderId), finalPhone || undefined);
        if (cancelled) return;

        if (!row) {
          // হোমে না পাঠিয়ে পেজেই "আবার চেষ্টা" (নেটওয়ার্ক হিঁচকিতেও fetchFullOrder null দেয়)
          setLoadError(true);
          setLoading(false);
          return;
        }

        setLoadError(false);
        setOrder(mapSupabaseOrderRow(row));
        setLookupPhone(finalPhone || undefined);
        setLoading(false);
      } catch {
        if (!cancelled) {
          setLoadError(true);
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [searchParams, supabase, router, t, reloadKey]);

  useEffect(() => {
    if (!order) return undefined;
    let cancelled = false;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), STATUS_TIMEOUT_MS);

    (async () => {
      try {
        const params = new URLSearchParams({ id: String(order.id), status: '1' });
        if (lookupPhone) params.set('phone', lookupPhone);
        const res = await fetch(`/api/invoice/png?${params.toString()}`, { cache: 'no-store', signal: controller.signal });
        const json = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok && json?.ok && typeof json.remaining === 'number') {
          setRemaining(json.remaining);
        }
      } catch {
        // অজানা থাকলে বাটন চালু থাকে; সীমা সার্ভারই আটকায়
      } finally {
        clearTimeout(timeoutId);
        if (!cancelled) setStatusReady(true);
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [order, lookupPhone]);

  // 🎯 সার্ভার-জেনারেটেড ডাউনলোড ইঞ্জিন — headless Chromium দিয়ে বানানো ছবি
  // fetch করে আনা হয়, তাই স্ক্রিনে যা দেখা যায় ঠিক তাই-ই ডাউনলোড হয়
  // (html2canvas আর ব্যবহার হচ্ছে না, তাই এর font/CSS-transform সীমাবদ্ধতাও নেই)।
  const downloadPNG = useCallback(async () => {
    if (downloading || !order || remaining === 0 || serviceBlocked) return;
    setDownloading(true);
    setFailed(false);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);

    try {
      const params = new URLSearchParams({ id: String(order.id) });
      if (lookupPhone) params.set('phone', lookupPhone);

      const res = await fetch(`/api/invoice/png?${params.toString()}`, { cache: 'no-store', signal: controller.signal });

      if (res.status === 403) {
        const json = await res.json().catch(() => null);
        if (json?.limitReached) {
          setRemaining(0);
          return;
        }
      }

      if (res.status === 503) {
        setServiceBlocked(true);
        return;
      }

      if (!res.ok) throw new Error(`invoice png request failed: ${res.status}`);

      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.download = `Vangcur_Invoice_${String(order.orderNum || '').replace('#', '')}.png`;
      link.href = objectUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

      const rawHeader = res.headers.get('X-Invoice-Remaining');
      const headerRemaining = rawHeader !== null && rawHeader.trim() !== '' ? Number(rawHeader) : NaN;
      setRemaining(Number.isFinite(headerRemaining) ? headerRemaining : (prev) => (prev === null ? null : Math.max(prev - 1, 0)));
      setDownloadCount((prev) => prev + 1);
    } catch {
      setFailed(true);
      showToast(t('❌ ডাউনলোড ব্যর্থ হয়েছে। আবার চেষ্টা করুন।'));
    } finally {
      clearTimeout(timeoutId);
      setDownloading(false);
    }
  }, [downloading, order, remaining, serviceBlocked, lookupPhone, t]);

  downloadRef.current = downloadPNG;

  // 🚀 গ্রাহকের পূর্বানুমোদিত নির্দেশে পেজে আসামাত্র জিরো-ক্লিক অটো-ডাউনলোড —
  // শুধু যদি এই অর্ডারের ইনভয়েস আগে কখনো ডাউনলোড না হয়ে থাকে।
  useEffect(() => {
    if (loading || !order || !statusReady || !autoPending) return undefined;
    if (remaining !== MAX_INVOICE_DOWNLOADS) {
      setAutoPending(false);
      return undefined;
    }
    const timer = setTimeout(() => {
      setAutoPending(false);
      downloadRef.current();
    }, 650);
    return () => clearTimeout(timer);
  }, [loading, order, statusReady, remaining, autoPending]);

  const isLimitReached = remaining === 0;
  const isLocked = isLimitReached || serviceBlocked;
  const hasDownloaded = downloadCount > 0 || (remaining !== null && remaining < MAX_INVOICE_DOWNLOADS);
  // ইনভয়েস তৈরি/যাচাইয়ের কাজ চলছে কিনা — এই পুরো সময়টায় ব্যানার থাকবে, ফিরে যাওয়া বন্ধ থাকবে
  // (আগে একটা ফিক্সড ৪ সেকেন্ডের টাইমার ছিল, যে কারণে ডাউনলোড চলাকালেই ব্যানার উধাও হতো)
  const busy = downloading || (!statusReady && !serviceBlocked) || autoPending;
  const canClose = !busy;

  const handleGoBack = () => {
    if (!canClose) return;

    const from = searchParams.get('from');

    // 🔁 এখানে ইচ্ছাকৃতভাবে router.replace() ব্যবহার করা হচ্ছে, router.push() নয়।
    // ইনভয়েস পেজে ঢোকার সময় হিস্টরি স্ট্যাকে ইতিমধ্যে একটা এন্ট্রি যোগ হয়ে গেছে
    // (ট্র্যাক-অর্ডার/অ্যাকাউন্ট পেজ থেকে)। এখান থেকে push করে ফিরে গেলে স্ট্যাকে
    // ওই একই পেজের আরেকটা ডুপ্লিকেট এন্ট্রি জমত, যার ফলে ব্যবহারকারী ফিজিক্যাল
    // ব্যাক বাটনে চাপ দিলে আবার এই ইনভয়েস পেজেই ফিরে আসতেন (ইনভয়েস ↔ ট্র্যাক-অর্ডার
    // অসীম লুপ)। replace() বর্তমান (ইনভয়েস) এন্ট্রিটাকেই বদলে দেয়, তাই স্ট্যাক
    // পরিষ্কার থাকে এবং লুপ তৈরি হয় না।
    if (from === 'account') {
      router.replace('/account/orders');
      return;
    }

    if (from === 'track') {
      router.replace('/track-order');
      return;
    }

    // 🆕 অ্যান-লগইন ইউজার যখন কোনো পেজের ওপর খোলা "অর্ডার ট্র্যাক করুন" পপআপ থেকে
    // ইনভয়েস খুলেছিলেন (পুরো /track-order পেজ থেকে নয়) — তখন সেই আগের পেজেই ফিরিয়ে
    // নিয়ে popup আবার খুলে দেওয়া হচ্ছে, যাতে /track-order পুরো পেজে চলে না যায়।
    // এখানে ইচ্ছাকৃতভাবে history.back()/useHistoryModal-এর স্ট্যাক স্পর্শ করা হচ্ছে না
    // (সেটা অন্য অনেক ফ্লো শেয়ার করে) — শুধু সরাসরি রিপ্লেস + একটা গ্লোবাল ইভেন্ট দিয়ে
    // পপআপ রিওপেন করা হচ্ছে, তাই অন্য কোনো back-navigation ফ্লো ভাঙার ঝুঁকি নেই।
    if (from === 'track-modal') {
      // 🛡️ Open Redirect ঠেকাতে শুধু একই সাইটের পাথ (`/...`, `//` বা `/\\` নয়) অনুমোদিত
      const rawReturnTo = searchParams.get('returnTo') || '/';
      const returnTo =
        rawReturnTo.startsWith('/') && !rawReturnTo.startsWith('//') && !rawReturnTo.startsWith('/\\')
          ? rawReturnTo
          : '/';
      router.replace(returnTo);
      if (typeof window !== 'undefined') {
        setTimeout(() => window.dispatchEvent(new CustomEvent(OPEN_TRACK_ORDER_EVENT)), 150);
      }
      return;
    }

    try {
      if (order?.id) {
        sessionStorage.setItem(`vc_confirm_dismissed_${order.id}`, '1');
      }
      sessionStorage.setItem('vc_show_post_receive_after_invoice', '1');
    } catch {
      // ignore
    }
    clearPendingOrder();
    router.replace('/');
  };

  if (loadError && !order) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-gradient-to-b from-brand-bg via-[#DCEBFD] to-white px-5 py-10 sm:min-h-screen">
        <div className="w-full max-w-[400px]">
          <ConnectionPanel
            lang={lang === 'en' ? 'en' : 'bn'}
            title={lang === 'en' ? 'Could not load your invoice' : 'ইনভয়েসটি লোড করা যায়নি'}
            body={lang === 'en'
              ? 'This usually happens when the internet is slow or unstable. Please try again.'
              : 'সাধারণত ইন্টারনেট ধীর বা অস্থির থাকলে এমন হয়। অনুগ্রহ করে আবার চেষ্টা করুন।'}
            onRetry={retryLoad}
          />
          <button
            type="button"
            onClick={() => router.replace('/')}
            className="mx-auto mt-2 block cursor-pointer font-body text-[13px] font-bold text-muted hover:text-ink"
          >
            {lang === 'en' ? 'Back to home' : 'হোমে ফিরে যান'}
          </button>
        </div>
      </div>
    );
  }

  if (loading || !order) {
    return (
      <SkeletonTransition isReady={false} skeleton={<InvoiceLoadingSkeleton />}>
        {null}
      </SkeletonTransition>
    );
  }

  const { ds, advancePaid, balanceDue, isFreeShipping, dueMsg } = buildInvoiceViewModel(order);

  const toLocalDigits = (n: number) => (lang === 'en' ? String(n) : String(n).replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]));

  return (
    <SkeletonTransition isReady skeleton={<InvoiceLoadingSkeleton />}>
      {/* 🔒 data-clarity-mask: Clarity চালু থাকলেও ইনভয়েসের লেখা (নাম/ফোন/ঠিকানা) রেকর্ডিংয়ে মাস্ক থাকে */}
      <main data-clarity-mask="True" className="sleek-scrollbar relative min-h-dvh sm:min-h-screen overflow-x-hidden bg-gradient-to-b from-brand-bg via-[#DCEBFD] to-white flex flex-col justify-between lg:bg-none">
        {/* 💻 শুধু ল্যাপটপ: ফিক্সড প্রিমিয়াম ব্যাকগ্রাউন্ড */}
        <DesktopBackdrop />
        <div className="sticky top-0 z-20 w-full border-b border-ink/10 bg-white/95 px-4 py-2.5 sm:py-3 shadow-xs backdrop-blur-md">
          <div className="mx-auto flex max-w-[520px] items-center justify-between gap-3">
            <button
              onClick={(e) => rippleThen(e, handleGoBack)}
              disabled={!canClose}
              title={canClose ? undefined : (lang === 'en' ? 'Preparing your invoice first…' : 'আগে ইনভয়েসটি তৈরি হচ্ছে…')}
              className="vc-press relative flex items-center gap-1.5 rounded-full border border-border-base bg-white px-4 py-2 font-body text-[13px] font-bold text-ink disabled:cursor-default disabled:opacity-40 enabled:hover:bg-surface-muted cursor-pointer"
            >
              <RippleLayer />
              <IconChevronLeft />
              <span>{t('ফিরে যান')}</span>
            </button>

            {!isLocked && (
              <button
                onClick={downloadPNG}
                disabled={busy}
                className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-brand-light to-brand-light-hover px-5 py-2 font-body text-[13px] font-bold text-white shadow-sh1 transition-all duration-brand disabled:cursor-not-allowed disabled:opacity-50 enabled:hover:brightness-[1.03] enabled:active:scale-95 cursor-pointer"
              >
                {busy ? (
                  <IconSpinner />
                ) : hasDownloaded && !failed ? (
                  <IconCheckCircle />
                ) : (
                  <IconDownload />
                )}
                <span>
                  {downloading
                    ? t('তৈরি হচ্ছে...')
                    : busy
                    ? (lang === 'en' ? 'Preparing...' : 'প্রস্তুত হচ্ছে...')
                    : failed
                    ? (lang === 'en' ? 'Try again' : 'আবার চেষ্টা করুন')
                    : hasDownloaded
                    ? (lang === 'en'
                        ? `Download again${remaining !== null ? ` (${remaining} left)` : ''}`
                        : `আবার ডাউনলোড${remaining !== null ? ` (বাকি ${toLocalDigits(remaining)} বার)` : ''}`)
                    : t('ছবি ডাউনলোড')}
                </span>
              </button>
            )}
          </div>
        </div>

        {busy && (
          <div className="relative z-10 flex shrink-0 items-center justify-center gap-2 bg-brand-bg/40 px-4 py-2 text-center font-body text-[12px] font-semibold text-brand-light border-b border-brand-light/20">
            <IconSpinner />
            <span>
              {downloading
                ? (lang === 'en'
                    ? 'Your invoice is being downloaded, please wait...'
                    : 'আপনার ইনভয়েস ডাউনলোড হচ্ছে, একটু অপেক্ষা করুন...')
                : t('আপনার ইনভয়েস প্রস্তুত হচ্ছে, একটু অপেক্ষা করুন...')}
            </span>
          </div>
        )}

        {!busy && failed && !isLocked && (
          <div className="relative z-10 flex shrink-0 items-center justify-center gap-2 bg-red-50 px-4 py-2 text-center font-body text-[12px] font-semibold text-red-700 border-b border-red-200">
            <span>
              {lang === 'en'
                ? 'Could not generate the invoice. Please try again.'
                : 'ইনভয়েস তৈরি করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'}
            </span>
          </div>
        )}

        {isLocked && (
          <div className="relative z-10 flex shrink-0 items-center justify-center gap-2 bg-amber-50 px-4 py-2 text-center font-body text-[12px] font-semibold text-amber-800 border-b border-amber-200">
            <span>
              {isLimitReached
                ? (lang === 'en'
                    ? `You have used all ${MAX_INVOICE_DOWNLOADS} downloads for this order. Please take a screenshot of this invoice to save it.`
                    : `এই অর্ডারের ${toLocalDigits(MAX_INVOICE_DOWNLOADS)} বার ডাউনলোডের সীমা শেষ। ইনভয়েসটি সংরক্ষণ করতে এই পেজের স্ক্রিনশট নিয়ে রাখুন।`)
                : (lang === 'en'
                    ? 'The invoice download is unavailable right now. Please take a screenshot of this invoice to save it.'
                    : 'এই মুহূর্তে ইনভয়েস ডাউনলোড করা যাচ্ছে না। ইনভয়েসটি সংরক্ষণ করতে এই পেজের স্ক্রিনশট নিয়ে রাখুন।')}
            </span>
          </div>
        )}

        {!busy && !failed && !isLocked && downloadCount > 0 && (
          <div className="relative z-10 flex shrink-0 items-center justify-center gap-2 bg-emerald-50 py-2 font-body text-[12px] font-semibold text-emerald-700 border-b border-emerald-200">
            <IconCheckCircle />
            <span>{t('ইনভয়েস সফলভাবে ডাউনলোড হয়েছে')}</span>
          </div>
        )}

        {/* 🌟 সিঙ্গেল-সোর্স কার্ড: স্ক্রিন ও ডাউনলোডে ১০০% হুবহু এক */}
        <div className="relative z-10 flex-1 px-3 py-4 sm:p-7 flex flex-col items-center justify-start">
          <div
            style={{
              width: `${INVOICE_FIXED_WIDTH * previewScale}px`,
              height: 'auto',
              overflow: 'visible',
              display: 'flex',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                width: `${INVOICE_FIXED_WIDTH}px`,
                minWidth: `${INVOICE_FIXED_WIDTH}px`,
                maxWidth: `${INVOICE_FIXED_WIDTH}px`,
                backgroundColor: '#FFFFFF',
                color: '#1E293B',
                fontFamily: "var(--font-dm-sans), 'Noto Sans Bengali', var(--font-bengali), sans-serif",
                boxSizing: 'border-box',
                borderRadius: '20px',
                border: '1px solid #E2E8F0',
                position: 'relative',
                overflow: 'hidden',
                WebkitTextSizeAdjust: '100%',
                transform: previewScale < 1 ? `scale(${previewScale})` : 'none',
                transformOrigin: 'top center',
                boxShadow: '0 8px 30px rgba(68,167,252,0.12)',
              }}
            >
              <InvoiceCardBody
                order={order}
                ds={ds}
                contact={contact}
                dueMsg={dueMsg}
                advancePaid={advancePaid}
                balanceDue={balanceDue}
                isFreeShipping={isFreeShipping}
              />
            </div>
          </div>
        </div>
      </main>
    </SkeletonTransition>
  );
}
