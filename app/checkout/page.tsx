'use client';

import { cleanTyping } from '@/lib/profanityFilter';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'motion/react';
import { createClient } from '@/lib/supabase/client';
import { createOrder } from '@/app/actions/checkout';
import { ConnectionPanel, InlineNotice, OrderFailedPanel, OrderReceivedScreen, ServiceDownPanel } from '@/app/components/checkout/OrderFallback';
import { browserOffline, checkOrderPath, classifyFailure, type NetVerdict } from '@/lib/connectivity';
import { buildWhatsAppOrderUrl } from '@/lib/orderWhatsApp';
import { withTimeout } from '@/lib/withTimeout';
import { getFingerprintId } from '@/lib/fingerprint';
import {
  checkOAuthCallback, mergeGuestOrdersToUser, signInWithGoogle,
} from '@/lib/authData';
import { useAuthStore } from '@/lib/store/authStore';
import { useCartStore } from '@/lib/store/cartStore';
import { showToast } from '@/lib/toast';
import { trackBeginCheckout, trackPurchase } from '@/lib/analytics';
import { recordLocalOrderTimestamp } from '@/lib/productData';
import { OPEN_ORDER_LIMIT_EVENT, OPEN_BULK_ORDER_EVENT } from '@/lib/uiEvents';
import { openPendingLockModal } from '@/lib/pendingLock';
import {
  getAppliedCoupon,
  saveAppliedCoupon,
  removeAppliedCoupon,
  validateCoupon,
  localizeCouponError,
  recalculateDiscount,
  COUPON_CHANGE_EVENT,
  type AppliedCoupon,
} from '@/lib/couponData';
import { getLegendaryVoucherStatus } from '@/lib/membershipData';

const LoginModal = dynamic(() => import('@/app/components/auth/LoginModal'), { ssr: false });
const PreConfirmLoginModal = dynamic(() => import('@/app/components/checkout/PreConfirmLoginModal'), { ssr: false });
const PolicyModal = dynamic(() => import('@/app/components/checkout/PolicyModal'), { ssr: false });

import {
  DISTRICTS,
  DEFAULT_SHIP_CFG,
  getShipOptions,
  getDistrictLabel,
  shipPrice,
  validatePhone,
  validateAddress,
  validateEmail,
  fetchBkashNumber,
  fetchShipConfig,
  checkOrderServiceUp,
  calculateAdvancePayment,
  MAX_ONLINE_ORDER_TOTAL,
  checkIsPrivilegedClient,
  type ShipConfig,
} from '@/lib/checkoutData';
import { BKASH_NUMBER, NAGAD_NUMBER } from '@/lib/siteContact';
import { PAYMENT_METHODS, BANKS, validateTxnForMethod, type PaymentMethod } from '@/lib/paymentMethods';
import {
  sanitizePlainName, validateName, isReservedName, MAX_NAME_LEN,
  sanitizeEmailInput, sanitizeAddressInput, MAX_ADDR_LEN, sanitizePhoneInput, bnDigitsToEn, PHONE_INPUT_MAX_CHARS, suggestEmailFix } from '@/lib/security';
import { saveDraft, clearDraft, getDraft } from '@/lib/draftRecovery';
import { sendLead } from '@/lib/leadCapture';
import { useT } from '@/lib/i18n/useT';
import { fetchMyProfile } from '@/lib/profileData';
import type { CartItem } from '@/types';
import { DesktopBackdrop } from '@/app/components/ui/DesktopBackdrop';

const MAX_COUPON_LEN = 25;
const MAX_EMAIL_LEN = 254;

interface CheckoutErrors {
  eN?: string;
  eP?: string;
  eD?: string;
  eA?: string;
  eEmail?: string;
  eShip?: string;
  eTxn?: string;
  eL4?: string;
  eBank?: string;
}

// 💳 পেমেন্ট ট্যাবের রং — বিকাশ গোলাপি, নগদ কমলা, ব্যাংক নীল (ভেতরের রং হালকা + সাদা gradient; টেক্সট/আইকন ব্র্যান্ডের মূল রঙে)
const PM_THEME: Record<PaymentMethod, { label: string; card: string; box: string; accent: string; pill: string; note: string; dashed: string }> = {
  bkash: {
    label: 'বিকাশ',
    card: 'border-[#E2136E]/25',
    box: 'border-[#E2136E]/20 from-[#FFF7FA] via-white to-[#FFEBF2]/75',
    accent: 'text-[#E2136E]',
    pill: 'border-[#E2136E]/35 bg-[#FFF6FA] text-[#E2136E]',
    note: 'border-[#E2136E]/80 bg-gradient-to-r from-[#FFF6FA] to-white',
    dashed: 'border-[#E2136E]/40 bg-white/80 text-[#E2136E]',
  },
  nagad: {
    label: 'নগদ',
    card: 'border-[#EA6A12]/25',
    box: 'border-[#EA6A12]/20 from-[#FFF9F4] via-white to-[#FFEDE0]/75',
    accent: 'text-[#EA6A12]',
    pill: 'border-[#EA6A12]/35 bg-[#FFF8F2] text-[#EA6A12]',
    note: 'border-[#EA6A12]/80 bg-gradient-to-r from-[#FFF8F2] to-white',
    dashed: 'border-[#EA6A12]/40 bg-white/80 text-[#EA6A12]',
  },
  bank: {
    label: 'ব্যাংক',
    card: 'border-brand-light/25',
    box: 'border-brand-light/20 from-[#F5FAFF] via-white to-[#E6F1FE]/75',
    accent: 'text-brand-light',
    pill: 'border-brand-light/35 bg-[#F4F9FF] text-brand-light',
    note: 'border-brand-light/80 bg-gradient-to-r from-[#F4F9FF] to-white',
    dashed: 'border-brand-light/40 bg-white/80 text-brand-light',
  },
};
const QR_IMAGE_URL = 'https://img.vangcur.com/hero-cards/BanglaQr.jpg.jpeg';
// ব্যাংক ট্যাবের নীল QR (public/ থেকে — বাইরের CDN লাগে না; পিক্সেল অপরিবর্তিত, স্ক্যান করে যাচাই করা)
const BANK_QR_IMAGE_URL = '/qr-bank-blue.png';
// 🖼️ লোগো কোডের ভেতরেই (data URI) — আলাদা রিকোয়েস্ট নেই, ধাপ ২ খুললে ঝলক দেয় না
const BKASH_LOGO_SRC = 'data:image/webp;base64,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';
const NAGAD_LOGO_SRC = 'data:image/webp;base64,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';

const checkoutStepVariants = {
  enter: (dir: number) => ({ opacity: 0, x: dir >= 0 ? 24 : -24 }),
  center: { opacity: 1, x: 0 },
  exit: (dir: number) => ({ opacity: 0, x: dir >= 0 ? -24 : 24 }),
};

const fieldLabelClass = 'mb-1.5 block font-body text-[12.5px] font-bold text-ink';
const optionalTagClass = 'font-body text-[11px] font-normal text-muted';
const fieldInputClass = (hasError?: boolean) =>
  `w-full rounded-[14px] border-[1.5px] bg-white pl-10 pr-3.5 py-2.5 font-body text-base text-ink transition-brand duration-brand outline-none ${
    hasError
      ? 'border-red-400 bg-red-50/50 focus:border-red-500'
      : 'border-border-base focus:border-brand-light focus:bg-white'
  }`;
const fieldIconClass = 'pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-brand-light';
const fieldErrClass = 'mt-1.5 flex items-center gap-1 font-body text-[11.5px] font-semibold text-red-600';

// 🗺️ কাস্টম জেলা ড্রপডাউন — নেটিভ <select>-এ Android/Chrome এ প্রথমবার ওপেন করলে
// রেডিও-বাবলগুলো বাম পাশে ভুল জায়গায় ফ্ল্যাশ করে দেখানোর ব্রাউজার-নেটিভ বাগ এড়াতে
// পুরোপুরি কাস্টম লিস্টবক্স ব্যবহার করা হচ্ছে, যাতে রেন্ডারিং সবসময় আমাদের কন্ট্রোলে থাকে।
// Google OAuth থেকে অর্ডার কনফার্ম করতে ফিরে এলে সেভ করা pending আইটেম (না থাকলে null)।
// আলাদা ফাংশনে রাখা হয়েছে যাতে CheckoutPage-এর ইফেক্ট ছোট থাকে (ESLint React-Compiler বিশ্লেষণ ক্র্যাশ এড়াতে)।
function readOAuthPendingItems(): CartItem[] | null {
  try {
    if (localStorage.getItem('vc_post_login_action') !== 'confirmOrder') return null;
    const pending = JSON.parse(localStorage.getItem('vc_pending_order_data') || 'null');
    if (pending && Array.isArray(pending.items) && pending.items.length > 0) return pending.items as CartItem[];
  } catch {
    // ignore
  }
  return null;
}

function DistrictSelect({
  id,
  value,
  onChange,
  options,
  getLabel,
  placeholder,
  hasError,
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly string[];
  getLabel: (d: string) => string;
  placeholder: string;
  hasError?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDocDown = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('touchstart', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('touchstart', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`${fieldInputClass(hasError)} flex items-center justify-between pr-9 text-left`}
      >
        <span className={value ? '' : 'text-muted'}>{value ? getLabel(value) : placeholder}</span>
      </button>
      <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-muted">
        <IconChevronDown open={open} />
      </span>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            role="listbox"
            className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-[260px] overflow-y-auto rounded-[14px] border-[1.5px] border-border-base bg-white p-1.5 shadow-sh2"
          >
            {options.map((d) => (
              <button
                key={d}
                type="button"
                role="option"
                aria-selected={value === d}
                onClick={() => { onChange(d); setOpen(false); }}
                className={`flex w-full items-center justify-between rounded-[10px] px-3 py-2.5 text-left font-body text-[13.5px] transition-colors ${
                  value === d ? 'bg-brand-bg/50 font-bold text-brand-light' : 'text-ink hover:bg-brand-bg/25'
                }`}
              >
                <span>{getLabel(d)}</span>
                {value === d && (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                )}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
const btnNextClass =
  'shimmer-sheen w-full rounded-full bg-gradient-to-r from-info to-brand-light py-[13.5px] font-body text-[15px] font-bold text-white shadow-sh2 transition-[filter] duration-brand hover:brightness-[1.03] disabled:opacity-60';

function IconLock() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2a4.5 4.5 0 0 0-4.5 4.5V9H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-.5V6.5A4.5 4.5 0 0 0 12 2Zm0 2.1A2.4 2.4 0 0 1 14.4 6.5V9H9.6V6.5A2.4 2.4 0 0 1 12 4.1ZM12 13.4a1.5 1.5 0 0 1 .82 2.76l-.17 2.24a.65.65 0 0 1-1.3 0l-.17-2.24A1.5 1.5 0 0 1 12 13.4Z" />
    </svg>
  );
}
function IconClose() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
function IconWarning() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
      <path d="M13.24 3.87 21.4 18a2 2 0 0 1-1.73 3H4.32a2 2 0 0 1-1.73-3L10.76 3.87a2 2 0 0 1 3.48 0ZM12 8.75a.95.95 0 0 0-.95.95v4a.95.95 0 0 0 1.9 0v-4a.95.95 0 0 0-.95-.95Zm0 8.4a1.1 1.1 0 1 0 0-2.2 1.1 1.1 0 0 0 0 2.2Z" />
    </svg>
  );
}
function IconCheck() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 12.5 9.5 17.5 19.5 6" />
    </svg>
  );
}
function IconChevronDown({ open }: { open: boolean }) {
  return (
    <svg
      width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
      className="transition-transform duration-300"
      style={open ? { transform: 'rotate(180deg)' } : undefined}
    >
      <path d="M5.5 8.5 12 15l6.5-6.5" />
    </svg>
  );
}
function IconSpinner() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" className="animate-spin">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2.75" opacity="0.22" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" />
    </svg>
  );
}
function IconUser() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 12.75a5.25 5.25 0 1 0 0-10.5 5.25 5.25 0 0 0 0 10.5Zm0 2.15c-4.55 0-8.75 2.28-8.75 5.7a1.35 1.35 0 0 0 1.35 1.35h14.8a1.35 1.35 0 0 0 1.35-1.35c0-3.42-4.2-5.7-8.75-5.7Z" />
    </svg>
  );
}
function IconPhone() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M7.1 2.5h2.32a1.3 1.3 0 0 1 1.26.98l.74 2.92a1.5 1.5 0 0 1-.4 1.44L9.4 9.46a1 1 0 0 0-.18 1.15 13.9 13.9 0 0 0 6.17 6.17 1 1 0 0 0 1.15-.18l1.62-1.62a1.5 1.5 0 0 1 1.44-.4l2.92.74a1.3 1.3 0 0 1 .98 1.26v2.32a1.65 1.65 0 0 1-1.8 1.65C10.99 19.71 4.29 13.01 3.45 4.3A1.65 1.65 0 0 1 5.1 2.5H7.1Z" />
    </svg>
  );
}
function IconPin() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 22s7.5-6.6 7.5-12.2A7.5 7.5 0 1 0 4.5 9.8C4.5 15.4 12 22 12 22Zm0-9.15a2.85 2.85 0 1 1 0-5.7 2.85 2.85 0 0 1 0 5.7Z" />
    </svg>
  );
}
function IconHome() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2.7 2.35 10.55a1 1 0 0 0 .63 1.78h1.27v8.17a1 1 0 0 0 1 1H9.5a.5.5 0 0 0 .5-.5V15h4v6a.5.5 0 0 0 .5.5h4.25a1 1 0 0 0 1-1v-8.17h1.27a1 1 0 0 0 .63-1.78L12 2.7Z" />
    </svg>
  );
}
function IconInfo() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" className="shrink-0">
      <circle cx="12" cy="12" r="12" fill="currentColor" />
      <rect x="10.85" y="10.3" width="2.3" height="7.3" rx="1.15" fill="white" />
      <circle cx="12" cy="6.9" r="1.4" fill="white" />
    </svg>
  );
}
function IconMail() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z" />
    </svg>
  );
}
function IconBag() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
      <path d="M9.75 7V6a2.25 2.25 0 0 1 4.5 0v1H18a1 1 0 0 1 1 .93l.85 12.5a1.5 1.5 0 0 1-1.5 1.57H5.65a1.5 1.5 0 0 1-1.5-1.57L5 7.93A1 1 0 0 1 6 7h3.75Zm1.5-1v1h1.5V6a.75.75 0 0 0-1.5 0Z" />
    </svg>
  );
}
function IconDoc() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
      <path d="M6.5 2.5A1.5 1.5 0 0 0 5 4v16a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 20V8.5L13 2.5H6.5Zm6.5.94L18.06 8.5H14a1 1 0 0 1-1-1V3.44ZM8 12.75h8v1.5H8v-1.5Zm0 3.5h8v1.5H8v-1.5Zm0-7h4v1.5H8v-1.5Z" />
    </svg>
  );
}
function IconCard() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
      <path d="M3.5 5.5A2 2 0 0 1 5.5 3.5h13a2 2 0 0 1 2 2V8h-19V5.5Zm0 5.25V18a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7.25h-17ZM6 14h4.5v1.75H6V14Z" />
    </svg>
  );
}
function IconArrowRight() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 12h15M13 5.5 20 12l-7 6.5" />
    </svg>
  );
}
function IconArrowLeft() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M19.5 12h-15M11 5.5 4 12l7 6.5" />
    </svg>
  );
}

export default function CheckoutPage() {
  const { t, lang } = useT();
  const router = useRouter();
  const supabase = useRef(createClient()).current;
  const currentUser = useAuthStore((s) => s.currentUser);
  const authHydrated = useAuthStore((s) => s.hydrated);

  const [step, setStep] = useState(1);
  const [stepDirection, setStepDirection] = useState(1);
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [isDirectQuickOrder, setIsDirectQuickOrder] = useState(false);
  const [isResumedDraft, setIsResumedDraft] = useState(false);
  const [hasZeroAdvanceVoucher, setHasZeroAdvanceVoucher] = useState(false);
  const draftLoadedRef = useRef(false);

  useEffect(() => {
    // 🎖️ Legendary সদস্যের অব্যবহৃত "Zero Advance" ভাউচার আছে কিনা —
    // (RLS নিজের সারি ছাড়া কিছু ফেরত দেয় না)। হাইড্রেশন বা লগইনের পরও আপডেট থাকে।
    if (!authHydrated || !currentUser?.id) {
      setHasZeroAdvanceVoucher(false);
      return;
    }
    let cancelled = false;
    getLegendaryVoucherStatus(supabase).then((res) => {
      if (!cancelled && res.ok) setHasZeroAdvanceVoucher(!!res.isAvailable);
    });
    return () => {
      cancelled = true;
    };
  }, [authHydrated, currentUser?.id, supabase]);

  useEffect(() => {
    if (step === 3) {
      router.prefetch('/checkout/status');
    }
  }, [step, router]);

  const [name, setName] = useState('');
  // 🛡️ হানিপট — মানুষের চোখে অদৃশ্য ফিল্ড, শুধু বট পূরণ করে (নিচে JSX-এ দেখুন)
  const [hp, setHp] = useState('');
  const [phone, setPhone] = useState('');
  const [dist, setDist] = useState('');
  const [addr, setAddr] = useState('');
  const [email, setEmail] = useState('');
  const [selectedShip, setSelectedShip] = useState('');
  const [errors, setErrors] = useState<CheckoutErrors>({});
  // ব্যবহারকারী ঘরটা ঠিক করতে শুরু করলেই ওই ঘরের লাল ভুল সরে যায়
  const clearErr = (key: keyof CheckoutErrors) =>
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));

  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [showCouponInputBox, setShowCouponInputBox] = useState(false);
  const [couponError, setCouponError] = useState('');
  // 🔁 শেষ যে কুপন কোডটা সার্ভার রিজেক্ট করেছে (এবং তার এরর মেসেজ)। ইনপুটে হুবহু
  // এই কোডটাই থাকলে বাটনে "প্রয়োগ"-এর বদলে "মুছুন" দেখায়; একটা অক্ষর বদলালেই
  // (যোগ/বাদ/পরিবর্তন) আবার "প্রয়োগ" ফিরে আসে।
  const [failedCoupon, setFailedCoupon] = useState<{ code: string; msg: string } | null>(null);
  const isFailedCouponShown = !!failedCoupon && couponInput === failedCoupon.code;
  const shownCouponError = couponError || (isFailedCouponShown && failedCoupon ? failedCoupon.msg : '');

  const [step1BtnStatus, setStep1BtnStatus] = useState<'idle' | 'verifying' | 'success'>('idle');

  const [showBreakdown, setShowBreakdown] = useState(false);

  const [txn, setTxn] = useState('');
  const [last4, setLast4] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('bkash');
  const [bank, setBank] = useState('');
  const [qrOpen, setQrOpen] = useState(false);
  const [bkashNum, setBkashNum] = useState(BKASH_NUMBER);
  const [copyLabel, setCopyLabel] = useState('Copy');

  const [termsChecked, setTermsChecked] = useState(false);
  const [termsError, setTermsError] = useState(false);
  const [shake, setShake] = useState(false);
  const [shipCfg, setShipCfg] = useState<ShipConfig>(DEFAULT_SHIP_CFG);
  const [policyModalOpen, setPolicyModalOpen] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  // 🛟 ব্যর্থতা-অবস্থা: ধাপ ২-এর সার্ভিস-চেক (null = যাচাই চলছে), শেষ অর্ডার-চেষ্টার এরর,
  // অনেকক্ষণ উত্তর না আসা, আর লাইফবোটে অর্ডার পৌঁছানো
  const [svc, setSvc] = useState<NetVerdict | 'checking'>('checking');
  const [serviceCheckNo, setServiceCheckNo] = useState(0);
  const [svcFails, setSvcFails] = useState(0);
  // অর্ডার-কনফার্মের ফল: service = আমাদের সমস্যা (WhatsApp), maybe_sent/offline/reconnected = কাস্টমারের নেট,
  // business = স্টক শেষ/ভুল তথ্য (শুধু কারণ)
  const [notice, setNotice] = useState<
    { kind: 'service' | 'maybe_sent' | 'offline' | 'reconnected' | 'business'; message: string } | null
  >(null);
  const [confirmFails, setConfirmFails] = useState(0);
  const [slowSubmit, setSlowSubmit] = useState(false);
  const [orderRescued, setOrderRescued] = useState(false);

  // ধাপ ২-এ ঢুকলে যাচাই-স্পিনার; এরপর নীরবে যাচাই চলে (ফ্লিকার ছাড়া)
  useEffect(() => {
    if (step === 2) setSvc('checking');
  }, [step]);

  useEffect(() => {
    if (step !== 2) return;
    let cancelled = false;
    checkOrderPath(supabase).then((v) => {
      if (cancelled) return;
      setSvc(v);
      setSvcFails((n) => (v === 'up' ? 0 : n + 1));
    });
    return () => {
      cancelled = true;
    };
  }, [step, serviceCheckNo, supabase]);

  // ইন্টারনেট ফিরলে (বা সংযোগ নেই অবস্থায় প্রতি ১৫ সেকেন্ডে) নিজে থেকে আবার যাচাই
  useEffect(() => {
    if (step !== 2 || svc === 'up' || svc === 'checking') return;
    const bump = () => setServiceCheckNo((n) => n + 1);
    window.addEventListener('online', bump);
    const timer = setInterval(bump, 15000);
    return () => {
      window.removeEventListener('online', bump);
      clearInterval(timer);
    };
  }, [step, svc]);

  // কনফার্মের ব্যর্থতার পর ইন্টারনেট ফিরলে বার্তা বদলে যায় — অর্ডার নিজে থেকে পাঠানো হয় না, কাস্টমার নিজে চাপবে
  useEffect(() => {
    const onOnline = () =>
      setNotice((n) =>
        n && (n.kind === 'offline' || n.kind === 'maybe_sent')
          ? {
              kind: 'reconnected',
              message:
                lang === 'en'
                  ? 'Your connection is back. Press "Confirm order" again. Do not pay again.'
                  : 'আপনার ইন্টারনেট ফিরেছে। আবার "অর্ডার কনফার্ম করুন" চাপুন। টাকা আবার পাঠাবেন না।',
            }
          : n,
      );
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [lang]);

  useEffect(() => {
    if (!submitting) {
      setSlowSubmit(false);
      return;
    }
    const timer = setTimeout(() => setSlowSubmit(true), 20000);
    return () => clearTimeout(timer);
  }, [submitting]);
  const confirmLockRef = useRef(false);
  const fingerprintIdRef = useRef('');
  // (audit P2-B1) প্রতিটা চেকআউট-চেষ্টার জন্য একটাই কী; সফল হলে পরের অর্ডারের জন্য নতুন হয়
  const idempotencyKeyRef = useRef('');

  const [confirmAnim, setConfirmAnim] = useState<'idle' | 'loading' | 'success'>('idle');
  const confirmAnimStartRef = useRef(0);
  const CONFIRM_ANIM_MIN_MS = 500;

  const [showPreConfirm, setShowPreConfirm] = useState(false);
  const [preConfirmGoogleLoading, setPreConfirmGoogleLoading] = useState(false);
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [loginInitialMode, setLoginInitialMode] = useState<'login' | 'register'>('login');
  const submitOrderNowRef = useRef<(() => void) | null>(null);
  const trackedBeginCheckoutRef = useRef(false);

  useEffect(() => {
    setAppliedCoupon(getAppliedCoupon());
    const onCouponChange = (e: Event) => {
      const c = (e as CustomEvent<{ coupon: AppliedCoupon | null }>).detail?.coupon;
      setAppliedCoupon(c || null);
    };
    window.addEventListener(COUPON_CHANGE_EVENT, onCouponChange);
    return () => window.removeEventListener(COUPON_CHANGE_EVENT, onCouponChange);
  }, []);

  // 🔙 মোবাইল/ব্রাউজার ব্যাক বাটন = আগের ধাপ (পুরো চেকআউট থেকে বের হওয়া নয়)।
  // প্রতিটি ধাপের জন্য একই URL-এ একটা করে history এন্ট্রি থাকে (state.vcStep)। URL বদলায় না, তাই
  // GlobalOverlays/ScrollMemory-র মতো পাথ-ভিত্তিক popstate লিসেনারে প্রভাব নেই (useHistoryModal-ও একই কৌশল নেয়)।
  const stepRef = useRef(1);
  const maxReachedStepRef = useRef(1);
  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  // শুধু স্টেট + sessionStorage বদলায় — history ছোঁয় না (popstate থেকেও এটাই চলে)
  const applyStep = useCallback((n: number) => {
    setStepDirection(n >= stepRef.current ? 1 : -1);
    stepRef.current = n;
    setStep(n);
    try {
      sessionStorage.setItem('vc_checkout_step', String(n));
    } catch {
      // ignore
    }
  }, []);

  const updateStep = (n: number) => {
    if (n > step) {
      // সামনের ধাপ: বর্তমান এন্ট্রিতে ধাপ-চিহ্ন বসিয়ে নতুন এন্ট্রি পুশ
      try {
        const st = window.history.state || {};
        if (typeof st.vcStep !== 'number') window.history.replaceState({ ...st, vcStep: step }, '');
        window.history.pushState({ vcStep: n }, '');
      } catch {
        // ignore
      }
      if (n > maxReachedStepRef.current) maxReachedStepRef.current = n;
    }
    applyStep(n);
  };

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      if (window.location.pathname !== '/checkout') return;
      const st = e.state as { vcStep?: unknown; modalOpen?: unknown } | null;
      let target: number | null = null;
      if (st && typeof st.vcStep === 'number') {
        target = st.vcStep;
      } else if (st && st.modalOpen !== undefined) {
        // মডাল বন্ধের অবশিষ্ট এন্ট্রি — ধাপ বদলাব না (মডাল নিজের লিসেনারে বন্ধ হয়)
        return;
      } else if (stepRef.current > 1) {
        target = 1;
      }
      if (target === null || target === stepRef.current) return;
      // অপ্রাপ্ত ধাপে ফরওয়ার্ড/পুরনো এন্ট্রি দিয়ে লাফ নয়
      if (target > maxReachedStepRef.current) return;
      applyStep(target);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [applyStep]);

  useEffect(() => {
    let hasItems = false;
    let loadedItems: CartItem[] = [];

    // ১. কুইক অর্ডারের জন্য সেশন স্টোরেজ চেক
    try {
      const quickOrder = JSON.parse(sessionStorage.getItem('vc_quick_order_items') || 'null');
      if (Array.isArray(quickOrder) && quickOrder.length) {
        setCartItems(quickOrder);
        loadedItems = quickOrder;
        hasItems = true;
        setIsDirectQuickOrder(true);
      }
    } catch {
      // ignore
    }

    // ২. কুইক অর্ডারের জন্য লোকাল স্টোরেজ ব্যাকআপ চেক
    if (!hasItems) {
      try {
        const quickOrderLs = JSON.parse(localStorage.getItem('vc_quick_order_items') || 'null');
        if (Array.isArray(quickOrderLs) && quickOrderLs.length) {
          setCartItems(quickOrderLs);
          loadedItems = quickOrderLs;
          hasItems = true;
          setIsDirectQuickOrder(true);
        }
      } catch {
        // ignore
      }
    }

    // ৩. লাইভ ইন-মেমোরি Zustand কার্ট চেক
    if (!hasItems) {
      const storeCart = useCartStore.getState().cart;
      if (Array.isArray(storeCart) && storeCart.length > 0) {
        setCartItems(storeCart);
        loadedItems = storeCart;
        hasItems = true;
        setIsDirectQuickOrder(false);
      }
    }

    // ৪. লোকাল স্টোরেজের পারসিস্টেড কার্ট চেক
    if (!hasItems) {
      try {
        const cart = JSON.parse(localStorage.getItem('vc_cart') || '[]');
        const validCart = Array.isArray(cart) ? cart : [];
        if (validCart.length > 0) {
          setCartItems(validCart);
          loadedItems = validCart;
          hasItems = true;
          setIsDirectQuickOrder(false);
        }
      } catch {
        // ignore
      }
    }

    // ৫. পূর্বে পূরণ করা ড্রাফট অর্ডার চেক
    let itemDraftLoaded = false;
    if (!hasItems) {
      try {
        const draft = getDraft();
        if (draft && Array.isArray(draft.items) && draft.items.length > 0) {
          setCartItems(draft.items);
          loadedItems = draft.items;
          hasItems = true;
          setIsDirectQuickOrder(draft.items.length === 1);
          setIsResumedDraft(true);
          if (draft.name) setName((prev) => prev || draft.name || '');
          if (draft.phone) setPhone((prev) => prev || draft.phone || '');
          if (draft.dist) setDist((prev) => prev || draft.dist || '');
          if (draft.addr) setAddr((prev) => prev || draft.addr || '');
          if (draft.email) setEmail((prev) => prev || draft.email || '');
          if (draft.ship) setSelectedShip((prev) => prev || draft.ship || '');
          if (draft.name || draft.phone || draft.addr) itemDraftLoaded = true;
        }
      } catch {
        // ignore
      }
    }

    // ৬. Google OAuth থেকে অর্ডার কনফার্ম করতে ফিরে এলে pending ডেটার আইটেম রাখা
    if (!hasItems) {
      const pendingItems = readOAuthPendingItems();
      if (pendingItems) {
        setCartItems(pendingItems);
        loadedItems = pendingItems;
        hasItems = true;
        itemDraftLoaded = true;
      }
    }

    // কোনো উৎস থেকেই আইটেম না পাওয়া গেলে তবেই হোমপেজে নিরাপদ রিডাইরেক্ট
    if (!hasItems) {
      showToast(t('আপনার কার্ট খালি। অনুগ্রহ করে প্রথমে একটি প্রোডাক্ট কার্টে যোগ করুন।'));
      router.replace('/');
      return;
    }

    if (!trackedBeginCheckoutRef.current && loadedItems.length > 0) {
      trackedBeginCheckoutRef.current = true;
      const initialSubtotal = loadedItems.reduce((s, i) => s + (i.price || 0) * (i.qty || 0), 0);
      trackBeginCheckout(
        loadedItems.map((i) => ({
          item_id: i.id,
          item_name: i.name,
          price: i.price,
          quantity: i.qty,
          item_category: i.cat,
        })),
        initialSubtotal,
      );
    }

    let draftLoaded = itemDraftLoaded;
    try {
      const sessionDraft = JSON.parse(sessionStorage.getItem('vc_form_draft') || 'null');
      // 🛠️ ফিক্স: persistentDraft (localStorage, ২৪ ঘণ্টা পর্যন্ত পুরনো হতে পারে)
      // আগে সবসময় লোড হতো — এমনকি প্রোফাইল সম্পূর্ণ থাকলেও, ফলে সেটাই
      // প্রোফাইল/লাস্ট-অর্ডার প্রায়োরিটি লজিককে সাইলেন্টলি বাইপাস করে দিত।
      // RecoveryToast এই ড্রাফটটা এক্সপ্লিসিটলি "resume" করার জন্যই বানানো
      // (?resume=1 দিয়ে পাঠায়), তাই এখন শুধু সেই ফ্লো থেকে এলেই এটা ব্যবহার
      // হবে। sessionDraft (একই ট্যাবে টাইপ করার সময়ের ড্রাফট) আগের মতোই
      // সবসময় কাজ করবে — রিফ্রেশে টাইপ করা ডেটা হারাবে না।
      const isResumeFlow = new URLSearchParams(window.location.search).get('resume') === '1';
      const persistentDraft = isResumeFlow ? getDraft() : null;
      if (isResumeFlow && persistentDraft) setIsResumedDraft(true);
      const activeDraft = sessionDraft || persistentDraft;

      if (activeDraft && (activeDraft.name || activeDraft.phone || activeDraft.addr)) {
        draftLoaded = true;
        if (activeDraft.name) setName(activeDraft.name);
        if (activeDraft.phone) setPhone(activeDraft.phone);
        if (activeDraft.dist) setDist(activeDraft.dist);
        if (activeDraft.addr) setAddr(activeDraft.addr);
        if (activeDraft.email) setEmail(activeDraft.email);
        if (activeDraft.txn) setTxn(activeDraft.txn);
        if (activeDraft.l4) setLast4(activeDraft.l4);
        if (activeDraft.pm && PAYMENT_METHODS.includes(activeDraft.pm)) setPayMethod(activeDraft.pm);
        if (activeDraft.pb) setBank(String(activeDraft.pb));
        if (activeDraft.ship) setSelectedShip(activeDraft.ship);
      }
    } catch {
      draftLoaded = false;
    }
    draftLoadedRef.current = draftLoaded;

    let finalStep = 1;
    try {
      const savedStep = parseInt(sessionStorage.getItem('vc_checkout_step') || '1', 10);
      if (savedStep === 2 || savedStep === 3) {
        const sDraft = JSON.parse(sessionStorage.getItem('vc_form_draft') || 'null') || getDraft();
        const dName = sDraft?.name || '';
        const dPhone = sDraft?.phone || '';
        const dDist = sDraft?.dist || '';
        const dAddr = sDraft?.addr || '';

        if (validateName(dName) && validatePhone(dPhone) && dDist && validateAddress(dAddr)) {
          setStep(savedStep);
          finalStep = savedStep;
          // পেজ রিলোড/রিজিউমের পর ধাপ ২/৩ এ ফিরলে reachedStep2Ref-ও আবার true করা —
          // নাহলে রিলোডের পরের প্রথম তথ্যের পরিবর্তনেও লিড-সিঙ্ক ভুলভাবে আটকে যাবে
          reachedStep2Ref.current = true;
        } else {
          setStep(1);
          sessionStorage.setItem('vc_checkout_step', '1');
        }
      }
    } catch {
      setStep(1);
    }

    // 🔙 history এন্ট্রি চূড়ান্ত ধাপের সাথে মেলানো (রিলোড/রিজিউমেও ব্যাক = আগের ধাপ)। আগে থেকেই মিললে কিছুই করে না।
    try {
      stepRef.current = finalStep;
      maxReachedStepRef.current = Math.max(maxReachedStepRef.current, finalStep);
      const hs = window.history.state || {};
      if (hs.vcStep !== finalStep) {
        window.history.replaceState({ ...hs, vcStep: 1 }, '');
        for (let i = 2; i <= finalStep; i += 1) window.history.pushState({ vcStep: i }, '');
      }
    } catch {
      // ignore
    }

    const savedShip = sessionStorage.getItem('vc_ship');
    if (savedShip) setSelectedShip(savedShip);

    fetchBkashNumber(supabase).then(setBkashNum);
    fetchShipConfig(supabase).then(setShipCfg);
    getFingerprintId().then((id) => { fingerprintIdRef.current = id; });
  }, [router, supabase, t]);

  useEffect(() => {
    if (!authHydrated || !currentUser?.id || draftLoadedRef.current) return;
    let cancelled = false;
    const userId = currentUser.id;
    if (currentUser.name) setName((prev) => prev || currentUser.name || '');
    if (currentUser.email) setEmail((prev) => prev || currentUser.email || '');
    if (currentUser.phone) setPhone((prev) => prev || currentUser.phone || '');

    (async () => {
      try {
        const profile = await fetchMyProfile(supabase, userId);
        if (cancelled) return;
        if (profile) {
          if (profile.name) setName((prev) => prev || profile.name);
          if (profile.phone) setPhone((prev) => prev || profile.phone);
          if (profile.district) setDist((prev) => prev || profile.district);
          if (profile.address) setAddr((prev) => prev || profile.address);
          if (profile.email) setEmail((prev) => prev || profile.email);
        }

        if (!profile?.address || !profile?.district) {
          const { data: pastOrders } = await supabase
            .from('orders')
            .select('customer_name, customer_phone, customer_district, customer_address, customer_email, shipping')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(1);

          if (!cancelled && pastOrders && pastOrders.length > 0) {
            const last = pastOrders[0];
            setName((prev) => prev || last.customer_name || currentUser.name || '');
            setPhone((prev) => prev || last.customer_phone || currentUser.phone || '');
            setDist((prev) => prev || last.customer_district || '');
            setAddr((prev) => prev || last.customer_address || '');
            setEmail((prev) => prev || last.customer_email || currentUser.email || '');
            if (last.shipping) setSelectedShip((prev) => prev || last.shipping);
          }
        }
      } catch {
        // ignore
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authHydrated, currentUser?.id, currentUser?.name, currentUser?.email, currentUser?.phone, supabase]);

  useEffect(() => {
    (async () => {
      let action: string | null = null;
      try { action = localStorage.getItem('vc_post_login_action'); } catch { /* ignore */ }
      if (action !== 'confirmOrder') return;

      // 🛡️ বাসি ডেটা: ১৫ মিনিটের বেশি পুরনো (বা সময় লেখা নেই) হলে অটো-সাবমিট/ফর্ম-ভরা নয় — ফ্ল্যাগ ও ডেটা মুছে ফেলা
      let stale = true;
      try {
        const rawAge = localStorage.getItem('vc_pending_order_data');
        const savedAt = rawAge ? Number((JSON.parse(rawAge) as { savedAt?: unknown }).savedAt) : 0;
        stale = !savedAt || Date.now() - savedAt > 15 * 60 * 1000;
      } catch { /* ignore — নষ্ট ডেটা বাসি ধরা হবে */ }
      if (stale) {
        try { localStorage.removeItem('vc_post_login_action'); } catch { /* ignore */ }
        try { localStorage.removeItem('vc_pending_order_data'); } catch { /* ignore */ }
        return;
      }

      const safeUser = await checkOAuthCallback(supabase);
      const user = safeUser || useAuthStore.getState().currentUser;
      if (!user) return;

      if (safeUser) {
        // 🛡️ আগে গেস্ট-অর্ডার জোড়া লাগানোর কাজ সম্পূর্ণ শেষ করা হচ্ছে, তারপর লগইন-স্টেট সেট করা হচ্ছে
        await mergeGuestOrdersToUser(supabase, safeUser.phone || '', safeUser.id || '');
        useAuthStore.getState().setCurrentUser(safeUser);
        try {
          sessionStorage.setItem('vc_checkout_oauth_done', '1');
          sessionStorage.removeItem('vc_auth_redirect');
        } catch { /* ignore */ }
      }
      try { localStorage.removeItem('vc_post_login_action'); } catch { /* ignore */ }

      let pending: Record<string, unknown> | null = null;
      try {
        const raw = localStorage.getItem('vc_pending_order_data');
        localStorage.removeItem('vc_pending_order_data');
        pending = raw ? JSON.parse(raw) : null;
      } catch { /* ignore */ }
      if (pending) {
        if (Array.isArray(pending.items) && pending.items.length > 0) {
          setCartItems(pending.items as CartItem[]);
        }
        if (pending.name) setName(pending.name as string);
        if (pending.phone) setPhone(pending.phone as string);
        if (pending.dist) setDist(pending.dist as string);
        if (pending.addr) setAddr(pending.addr as string);
        if (pending.email !== undefined) setEmail(pending.email as string);
        if (pending.txn) setTxn(pending.txn as string);
        if (pending.l4) setLast4(pending.l4 as string);
        if (typeof pending.pm === 'string' && (PAYMENT_METHODS as string[]).includes(pending.pm)) setPayMethod(pending.pm as PaymentMethod);
        if (pending.pb) setBank(String(pending.pb));
        if (pending.ship) setSelectedShip(pending.ship as string);
      }

      showToast(t('লগইন সফল — অর্ডার সম্পন্ন হচ্ছে...'));
      setTimeout(() => submitOrderNowRef.current && submitOrderNowRef.current(), 350);
    })();
  }, [supabase, t]);

  const leadIdRef = useRef<string | null>(null);
  const orderDoneRef = useRef(false);
  const lastLeadFiredTime = useRef<number>(0);
  const latestDraftRef = useRef({ name, phone, dist, addr, email, txn, last4, payMethod, bank, cartItems, selectedShip });

  const flushDraft = useCallback(() => {
    if (orderDoneRef.current) return;
    const d = latestDraftRef.current;
    try {
      sessionStorage.setItem(
        'vc_form_draft',
        JSON.stringify({ name: d.name, phone: d.phone, dist: d.dist, addr: d.addr, email: d.email, txn: d.txn, l4: d.last4, pm: d.payMethod, pb: d.bank }),
      );
    } catch {
      // ignore
    }
    saveDraft({ name: d.name, phone: d.phone, dist: d.dist, addr: d.addr, email: d.email, items: d.cartItems, ship: d.selectedShip });
  }, []);

  useEffect(() => {
    latestDraftRef.current = { name, phone, dist, addr, email, txn, last4, payMethod, bank, cartItems, selectedShip };
    const timer = setTimeout(flushDraft, 350);
    return () => clearTimeout(timer);
  }, [name, phone, dist, addr, email, txn, last4, payMethod, bank, cartItems, selectedShip, flushDraft]);
  // 🛡️ ফিক্স: ধাপ ১ সম্পূর্ণ/যাচাই হয়ে ধাপ ২-এ পৌঁছানোর আগে এই ফ্ল্যাগ false-ই থাকে।
  // তাই ট্যাব মিনিমাইজ/বন্ধ করার সময়কার ব্যাকআপ-ট্রিগার (নিচের pagehide/visibilitychange)
  // শুধু ফোন নম্বরের দৈর্ঘ্য দেখে অসম্পূর্ণ (ধাপ ১-এই আটকে থাকা) তথ্য গুগল শিটে পাঠাবে না —
  // local draft (lib/draftRecovery.ts) ঠিকই প্রতিটা ফিল্ডে সেভ হতে থাকে, শুধু শিট-সিঙ্ক
  // আটকানো হলো। goToStep2()-এ ধাপ ১ পুরোপুরি যাচাই হওয়ার পরই এটা true হয়।
  const reachedStep2Ref = useRef(false);

  const fireLeadSafe = useCallback(() => {
    if (orderDoneRef.current || !reachedStep2Ref.current || !phone || phone.length < 10) return;
    const now = Date.now();
    if (now - lastLeadFiredTime.current < 2000) return;
    lastLeadFiredTime.current = now;

    if (!leadIdRef.current) {
      try {
        leadIdRef.current = sessionStorage.getItem('vc_lead_id') || `LD-${Date.now()}`;
        sessionStorage.setItem('vc_lead_id', leadIdRef.current);
      } catch {
        leadIdRef.current = `LD-${Date.now()}`;
      }
    }

    sendLead({
      leadId: leadIdRef.current as string,
      name,
      phone,
      dist,
      addr,
      email,
      items: cartItems,
    });
  }, [name, phone, dist, addr, email, cartItems]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushDraft();
        fireLeadSafe();
      }
    };
    const onPageHide = () => {
      flushDraft();
      fireLeadSafe();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [fireLeadSafe, flushDraft]);

  // 📮 ড্রাফট রিকভারি: আগে শুধু (ক) ধাপ ২-এ পৌঁছানোর মুহূর্তে এবং (খ) ট্যাব লুকালে/বন্ধ হলে পাঠানো হতো।
  // তাই ধাপ ২/৩-এ এসে অ্যাপের ভেতরেই "ব্যাক" করে বেরিয়ে গেলে (ট্যাব লুকায় না) শেষ তথ্য যেত না।
  // এখন: (১) পেজ ছেড়ে গেলে (unmount) পাঠানো হয়, (২) ধাপ ২-এর পর কোনো ফিল্ড বদলালে ৬ সেকেন্ড থামলে আবার।
  // fireLeadSafe নিজেই orderDone/ধাপ-২/ফোন যাচাই ও ২ সেকেন্ডের থ্রটল করে — অর্ডার সম্পন্ন হলে কিছুই যায় না।
  const fireLeadLatestRef = useRef(fireLeadSafe);
  useEffect(() => {
    fireLeadLatestRef.current = fireLeadSafe;
  }, [fireLeadSafe]);

  useEffect(() => {
    return () => {
      flushDraft();
      fireLeadLatestRef.current();
    };
  }, [flushDraft]);

  useEffect(() => {
    if (!reachedStep2Ref.current) return;
    const t = setTimeout(() => fireLeadSafe(), 6000);
    return () => clearTimeout(t);
  }, [name, phone, dist, addr, email, cartItems, step, fireLeadSafe]);

  const shipOptions = getShipOptions(dist);

  useEffect(() => {
    if (shipOptions.length === 1) {
      if (selectedShip !== shipOptions[0].key) {
        setSelectedShip(shipOptions[0].key);
        try {
          sessionStorage.setItem('vc_ship', shipOptions[0].key);
        } catch {
          // ignore
        }
      }
      return;
    }
    if (selectedShip && !shipOptions.some((opt) => opt.key === selectedShip)) {
      setSelectedShip('');
      try {
        sessionStorage.removeItem('vc_ship');
      } catch {
        // ignore
      }
    }
  }, [dist, selectedShip, shipOptions]);

  const selectShip = (key: string) => {
    setSelectedShip(key);
    try {
      sessionStorage.setItem('vc_ship', key);
    } catch {
      // ignore
    }
  };

  const rawSc = shipPrice(selectedShip, shipCfg);
  const sub = cartItems.reduce((s, i) => s + i.price * i.qty, 0);

  const { discountAmount } = useMemo(() => {
    return recalculateDiscount(appliedCoupon, sub);
  }, [appliedCoupon, sub]);

  const effectiveShippingCost = appliedCoupon?.freeShipping ? 0 : rawSc;
  const effectiveProductSubtotal = Math.max(0, sub - discountAmount);
  const total = Math.max(0, effectiveProductSubtotal + effectiveShippingCost);

  const advanceInfo = useMemo(() => {
    const base = calculateAdvancePayment(total);
    // 🎖️ Legendary ভাউচার সক্রিয় থাকলে অগ্রিম শূন্য দেখানো হচ্ছে — সার্ভার
    // (app/actions/checkout.ts) নিজে আবার স্বাধীনভাবে ভাউচার যাচাই করে,
    // এটা শুধু UI-এর জন্য।
    if (hasZeroAdvanceVoucher) {
      return { ...base, baseAdvance: 0, totalAdvance: 0 };
    }
    return base;
  }, [total, hasZeroAdvanceVoucher]);

  const balance = Math.max(0, total - advanceInfo.totalAdvance);

  const shipOption = getShipOptions(dist).find((o) => o.key === selectedShip);
  const whatsAppOrderUrl = buildWhatsAppOrderUrl(
    {
      name: name.trim(),
      phone: phone.trim(),
      district: getDistrictLabel(dist, lang),
      address: addr.trim(),
      email: email.trim(),
      shippingLabel: shipOption ? (lang === 'en' ? shipOption.nameEn : shipOption.name) : undefined,
      items: cartItems,
      subtotal: sub,
      discount: discountAmount,
      couponCode: appliedCoupon?.code || couponInput.trim() || undefined,
      shippingCost: effectiveShippingCost,
      total,
      advance: advanceInfo.totalAdvance,
      txn: txn.trim() || undefined,
      last4: last4.trim() || undefined,
    },
    lang,
  );

  // সাবটোটাল বা ফোন নম্বর বদলালে আগের ব্যর্থ-কুপনের ফলাফল বাসি হয়ে যায় (যেমন "মিনিমাম
  // অর্ডার"-এর কারণে ফেল করা কুপন এখন পাস করতে পারে) — তাই আবার "প্রয়োগ" করতে দিই।
  useEffect(() => {
    setFailedCoupon(null);
    setCouponError('');
  }, [sub, phone]);

  const couponClearedAtRef = useRef(0);
  const handleClearFailedCoupon = () => {
    couponClearedAtRef.current = Date.now();
    setCouponInput('');
    setCouponError('');
    setFailedCoupon(null);
  };

  const handleApplyCoupon = async (e?: React.FormEvent, customCode?: string) => {
    if (e) e.preventDefault();
    setCouponError('');
    
    const clean = (customCode !== undefined ? customCode : couponInput)
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, MAX_COUPON_LEN);

    if (!clean) {
      // "মুছুন"/Clear চাপার ঠিক পরপরই আসা ফাঁকা সাবমিটে ভুয়া ওয়ার্নিং দেখানো হবে না
      if (Date.now() - couponClearedAtRef.current < 800) return false;
      setCouponError(lang === 'en' ? 'Enter a coupon code' : 'কুপন কোড লিখুন');
      showToast(lang === 'en' ? 'Enter a coupon code' : 'কুপন কোড লিখুন');
      return false;
    }

    setCouponLoading(true);
    const user = useAuthStore.getState().currentUser;
    const res = await validateCoupon(clean, sub, phone || user?.phone, user?.id, fingerprintIdRef.current);
    setCouponLoading(false);

    if (!res.ok || !res.coupon) {
      const errMsg = res.error || (lang === 'en' ? 'Invalid coupon code' : 'কুপন কোডটি সঠিক নয়');
      if (res.transient) {
        // রেট-লিমিট/নেটওয়ার্ক/সার্ভার সমস্যা — কোডটা ভুল প্রমাণিত হয়নি, তাই বাটন "প্রয়োগ"ই থাকে
        setCouponError(errMsg);
      } else {
        setCouponError('');
        setFailedCoupon({ code: clean, msg: errMsg });
      }
      showToast(errMsg, 'error');
      return false;
    }

    saveAppliedCoupon(res.coupon);
    setAppliedCoupon(res.coupon);
    setCouponInput('');
    setCouponError('');
    setFailedCoupon(null);
    setShowCouponInputBox(false);
    showToast(lang === 'en' ? `Coupon "${res.coupon.code}" applied successfully!` : `কুপন "${res.coupon.code}" সফলভাবে যুক্ত হয়েছে!`);
    return true;
  };

  const handleRemoveCoupon = () => {
    removeAppliedCoupon();
    setAppliedCoupon(null);
    setCouponError('');
    showToast(lang === 'en' ? 'Coupon removed' : 'কুপন সরানো হয়েছে');
  };

  const goToStep2 = async () => {
    if (cartItems.length === 0 || step1BtnStatus !== 'idle') {
      if (!cartItems.length) showToast(t('আপনার কার্ট খালি। অনুগ্রহ করে প্রথমে একটি প্রোডাক্ট কার্টে যোগ করুন।'));
      return;
    }

    // 🛡️ শুধুমাত্র DB-ভিত্তিক অ্যাডমিন/মডারেটর যাচাই (আগে হার্ডকোডেড ইমেইল ছিল)
    const user = useAuthStore.getState().currentUser;
    const isMod = await withTimeout(checkIsPrivilegedClient(supabase, user?.id), 4000, false);

    // সার্ভিস বন্ধ থাকলে কুপন যাচাই আটকে রাখবে না — ধাপ ২-এ WhatsApp-অর্ডার দেখানো হবে
    let verifyCoupon = (isDirectQuickOrder || isResumedDraft) && !!couponInput.trim() && !appliedCoupon;
    if (verifyCoupon) {
      setStep1BtnStatus('verifying');
      verifyCoupon = await checkOrderServiceUp(supabase);
      if (!verifyCoupon) setStep1BtnStatus('idle');
    }

    let effectiveTotal = total;
    if (verifyCoupon) {
      const success = await handleApplyCoupon(undefined, couponInput);
      if (!success) {
        setStep1BtnStatus('idle');
        return;
      }

      const freshCoupon = getAppliedCoupon();
      if (freshCoupon) {
        const { discountAmount: freshDisc } = recalculateDiscount(freshCoupon, sub);
        const freshShip = freshCoupon.freeShipping ? 0 : rawSc;
        effectiveTotal = Math.max(0, Math.max(0, sub - freshDisc) + freshShip);
      }

      await new Promise((r) => setTimeout(r, 900));
      setStep1BtnStatus('success');
      await new Promise((r) => setTimeout(r, 300));
      setStep1BtnStatus('idle');
    }

    if (!isMod && effectiveTotal > MAX_ONLINE_ORDER_TOTAL) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(OPEN_BULK_ORDER_EVENT, { detail: { total: effectiveTotal } }));
      }
      return;
    }

    const nextErrors: CheckoutErrors = {};
    if (!validateName(name)) {
      // ব্র্যান্ড/সংরক্ষিত নামে আটকালে আসল কারণটাই বলি ("৩ অক্ষর" বললে কাস্টমার বিভ্রান্ত হয়)
      nextErrors.eN = !name.trim()
        ? t('নাম দিন')
        : name.trim().length >= 3 && isReservedName(name.trim())
          ? t('দুঃখিত, এই নামটি ব্যবহার করা যাবে না')
          : t('নাম কমপক্ষে ৩ অক্ষরের হতে হবে');
    }
    if (!validatePhone(phone.trim())) nextErrors.eP = t('দয়া করে সঠিক মোবাইল নম্বর দিন');
    if (!dist) nextErrors.eD = t('জেলা সিলেক্ট করুন');
    if (!validateAddress(addr.trim())) nextErrors.eA = t('দয়া করে বিস্তারিত ঠিকানা দিন (যেমন: রোড বা বাসা নম্বর)');
    if (email.trim() && !validateEmail(email.trim())) nextErrors.eEmail = t('সঠিক ইমেইল লিখুন (যেমন: name@gmail.com)');
    else if (suggestEmailFix(email)) nextErrors.eEmail = `${t('সঠিক ইমেইল লিখুন (যেমন: name@gmail.com)')} → ${suggestEmailFix(email)}`;
    if (!selectedShip) nextErrors.eShip = t('শিপিং অপশন সিলেক্ট করুন');
    setErrors(nextErrors);
    scrollToFirstError(nextErrors as Record<string, string | undefined>, ['eN', 'eP', 'eD', 'eA', 'eEmail', 'eShip']);
    
    if (Object.keys(nextErrors).length === 0) {
      // INTENTIONAL: ক্লিক হ্যান্ডলারের ভেতরে ref বদল (রেন্ডারে নয়) — আসল বাগ নয়, React-Compiler-স্টাইল false-positive।
      // eslint-disable-next-line react-hooks/immutability
      reachedStep2Ref.current = true;
      fireLeadSafe();
      updateStep(2);
    }
  };

  // ভুল থাকলে প্রথম ভুল ফিল্ডে স্ক্রল (টেক্সট ফিল্ড হলে ফোকাসও) — লম্বা ফর্মে লাল লেখা চোখে না পড়া ঠেকাতে
  const scrollToFirstError = (errs: Record<string, string | undefined>, order: string[]) => {
    const key = order.find((k) => errs[k]);
    if (!key || typeof document === 'undefined') return;
    setTimeout(() => {
      const box = document.getElementById(`vc-f-${key}`);
      if (!box) return;
      box.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const field = box.querySelector('input, textarea') as HTMLInputElement | HTMLTextAreaElement | null;
      if (field && key !== 'eD' && key !== 'eShip') field.focus({ preventScroll: true });
    }, 60);
  };

  const goToStep3 = () => {
    if (hasZeroAdvanceVoucher) {
      updateStep(3);
      return;
    }
    const txnUpper = bnDigitsToEn(txn).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const l4 = bnDigitsToEn(last4).trim().replace(/\D/g, '');
    const nextErrors: CheckoutErrors = {};

    if (payMethod === 'bank' && !bank) {
      nextErrors.eBank = t('অনুগ্রহ করে ব্যাংক সিলেক্ট করুন');
    }

    if (!txnUpper && !l4) {
      nextErrors.eTxn =
        payMethod === 'bkash'
          ? t('ট্রানজেকশন আইডি অবশ্যই ১০ ক্যারেক্টার হতে হবে')
          : t('ট্রানজেকশন আইডি দিন');
      nextErrors.eL4 = t('Transaction ID অথবা শেষ ৪ ডিজিট দিন');
    } else {
      if (txnUpper && !validateTxnForMethod(payMethod, txnUpper)) {
        nextErrors.eTxn =
          payMethod === 'bkash'
            ? t('দয়া করে সঠিক ১০ অক্ষরের বিকাশ ট্রানজেকশন আইডি দিন')
            : payMethod === 'nagad'
              ? t('দয়া করে সঠিক নগদ ট্রানজেকশন আইডি দিন')
              : t('দয়া করে সঠিক ট্রানজেকশন বা রেফারেন্স আইডি দিন');
      }
      if (l4 && !/^\d{4}$/.test(l4)) {
        nextErrors.eL4 = t('শেষ ৪ ডিজিট অবশ্যই ৪টি সংখ্যা হতে হবে');
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors((e) => ({ ...e, eBank: nextErrors.eBank, eTxn: nextErrors.eTxn, eL4: nextErrors.eL4 }));
      const order = payMethod === 'bank' ? ['eBank', 'eL4', 'eTxn'] : ['eTxn', 'eL4'];
      scrollToFirstError(nextErrors as Record<string, string | undefined>, order);
      return;
    }

    if (txnUpper) setTxn(txnUpper);
    if (l4) setLast4(l4);
    setErrors((e) => ({ ...e, eTxn: undefined, eL4: undefined, eBank: undefined }));
    updateStep(3);
  };

  const goBack = (n: number) => {
    // আমাদের ধাপ-এন্ট্রি উপরে থাকলে ব্রাউজার-ব্যাকের মতোই history.back() — যাতে স্ট্যাক ও ধাপ সবসময় মিলে থাকে
    const st = window.history.state as { vcStep?: unknown } | null;
    if (n < step && st && st.vcStep === step) {
      window.history.back();
      // নিরাপত্তা: popstate না এলে নিজেই ধাপ বদলাই
      window.setTimeout(() => {
        if (stepRef.current === step) applyStep(n);
      }, 400);
      return;
    }
    updateStep(n);
  };

  const toggleTerms = () => {
    setTermsChecked((v) => !v);
    setTermsError(false);
  };

  const policyAgreeAndConfirm = () => {
    setTermsChecked(true);
    setPolicyModalOpen(false);
    if (!useAuthStore.getState().currentUser) {
      setTimeout(() => {
        setShowPreConfirm(true);
      }, 150);
      return;
    }
    submitOrderNow();
  };

  const switchPayMethod = (m: PaymentMethod) => {
    if (m === payMethod) return;
    // মাধ্যম বদলালে আগের মাধ্যমের আইডি/ডিজিট সরে যায় — ভুল মাধ্যমের তথ্য জমা পড়া আটকাতে
    setPayMethod(m);
    setTxn('');
    setLast4('');
    setQrOpen(false);
    setErrors((e) => ({ ...e, eTxn: undefined, eL4: undefined, eBank: undefined }));
  };

  const saveQrImage = async () => {
    try {
      const res = await fetch(BANK_QR_IMAGE_URL);
      if (!res.ok) throw new Error('qr fetch failed');
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vangcur-bank-qr.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast(t('QR সেভ হয়েছে'));
    } catch {
      // ইন-অ্যাপ ব্রাউজার/CORS-এ সরাসরি সেভ না হলে ছবিটা নতুন ট্যাবে খোলে — চেপে ধরে সেভ করা যায়
      window.open(BANK_QR_IMAGE_URL, '_blank', 'noopener');
      showToast(t('ছবিটি চেপে ধরে সেভ করুন'));
    }
  };

  const copyBkash = async () => {
    const num = (payMethod === 'nagad' ? NAGAD_NUMBER : bkashNum).replace(/\D/g, '');
    let copied = false;
    try {
      await navigator.clipboard.writeText(num);
      copied = true;
    } catch {
      // ইন-অ্যাপ ব্রাউজারে (Facebook/Messenger) clipboard API ব্লক থাকে — পুরনো পদ্ধতিতে চেষ্টা
      try {
        const ta = document.createElement('textarea');
        ta.value = num;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, num.length);
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      showToast(t('কপি করা যায়নি — নম্বরটি চেপে ধরে কপি করুন'));
      return;
    }
    setCopyLabel(t('কপি হয়েছে!'));
    setTimeout(() => setCopyLabel('Copy'), 2000);
  };

  const handleConfirmClick = () => {
    if (!termsChecked) {
      setTermsError(true);
      setShake(true);
      setTimeout(() => setShake(false), 400);
      return;
    }
    if (!useAuthStore.getState().currentUser) {
      setShowPreConfirm(true);
      return;
    }
    // INTENTIONAL: এটা অর্ডার-কনফার্ম ক্লিক হ্যান্ডলার (রেন্ডার নয়), তাই Date.now() এখানে নিরাপদ — false-positive।
    // eslint-disable-next-line react-hooks/purity
    confirmAnimStartRef.current = Date.now();
    setConfirmAnim('loading');
    router.prefetch('/checkout/status');
    submitOrderNow();
  };

  const submitOrderNow = useCallback(async () => {
    if (confirmLockRef.current) return;

    // 🛡️ শুধুমাত্র DB-ভিত্তিক অ্যাডমিন/মডারেটর যাচাই (আগে হার্ডকোডেড ইমেইল ছিল)
    const user = useAuthStore.getState().currentUser;
    const isMod = await withTimeout(checkIsPrivilegedClient(supabase, user?.id), 4000, false);

    if (!isMod && total > MAX_ONLINE_ORDER_TOTAL) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(OPEN_BULK_ORDER_EVENT, { detail: { total } }));
      }
      setConfirmAnim('idle');
      return;
    }

    // ৬: কনফার্ম চাপার সময় ইন্টারনেট নেই — অর্ডার পাঠানোই হবে না
    if (browserOffline()) {
      setNotice({
        kind: 'offline',
        message:
          lang === 'en'
            ? 'You have no internet connection. Press "Confirm order" again once it is back. Do not pay again.'
            : 'আপনার ইন্টারনেট সংযোগ নেই। সংযোগ এলে আবার "অর্ডার কনফার্ম করুন" চাপুন। টাকা আবার পাঠাবেন না।',
      });
      setConfirmAnim('idle');
      return;
    }

    confirmLockRef.current = true;
    setSubmitting(true);
    setNotice(null);

    // রিলোড/বিকাশ অ্যাপ থেকে ফেরার পরও একই কী — আগের চেষ্টায় অর্ডার সেভ হয়ে গিয়ে থাকলে ডুপ্লিকেট হয় না
    if (!idempotencyKeyRef.current) {
      try {
        idempotencyKeyRef.current = sessionStorage.getItem('vc_idem_key') || '';
      } catch {
        // ignore
      }
    }
    if (!idempotencyKeyRef.current) {
      try {
        idempotencyKeyRef.current = crypto.randomUUID();
      } catch {
        idempotencyKeyRef.current = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
      }
      try {
        sessionStorage.setItem('vc_idem_key', idempotencyKeyRef.current);
      } catch {
        // ignore
      }
    }

    // 🛠️ ফিক্স: আগে fingerprintIdRef শুধু mount-এ (fire-and-forget) সেট হতো —
    // ইউজার ফর্ম দ্রুত সাবমিট করলে (বা autofill থাকলে) প্রমিজ রিজলভ হওয়ার আগেই
    // খালি ভ্যালু পাঠিয়ে দিত, ফলে ডিভাইস-লিমিট চেকটাই স্কিপ হয়ে যেত। এখন সাবমিটের
    // ঠিক আগে (সর্বোচ্চ ২.৫ সেকেন্ড অপেক্ষা করে) ভ্যালু নিশ্চিত করা হচ্ছে।
    if (!fingerprintIdRef.current) {
      try {
        fingerprintIdRef.current = await Promise.race([
          getFingerprintId(),
          new Promise<string>((resolve) => setTimeout(() => resolve(''), 2500)),
        ]);
      } catch {
        // ফিঙ্গারপ্রিন্ট সত্যিই না পাওয়া গেলেও চেকআউট আটকানো হবে না —
        // সার্ভার-সাইড IP-ভিত্তিক ব্যাকস্টপ থাকায় এটা এখন নিরাপদ
      }
    }

    try {
      const result = await createOrder({
        hp,
        name: name.trim(),
        phone: phone.trim(),
        district: dist,
        address: addr.trim(),
        email: email.trim(),
        shipping: selectedShip,
        items: cartItems.map((i) => ({ id: String(i.id), qty: i.qty, name: i.name, price: i.price })),
        paymentTxn: txn.trim(),
        paymentLast4: last4.trim(),
        paymentMethod: payMethod,
        paymentBank: payMethod === 'bank' ? bank : '',
        fingerprintId: fingerprintIdRef.current,
        idempotencyKey: idempotencyKeyRef.current,
        couponCode: appliedCoupon ? appliedCoupon.code : undefined,
        lang,
      });

      // 🛟 সেভ হয়নি, কিন্তু অর্ডার অ্যাডমিনের কাছে পৌঁছেছে — আবার সাবমিট ঠেকাতে লক খোলা হয় না
      if (!result.ok && result.rescued) {
        setSubmitting(false);
        setConfirmAnim('idle');
        setOrderRescued(true);
        orderDoneRef.current = true;
        idempotencyKeyRef.current = '';
        useCartStore.getState().clearCart();
        removeAppliedCoupon();
        clearDraft();
        try {
          sessionStorage.removeItem('vc_idem_key');
          sessionStorage.removeItem('vc_form_draft');
          sessionStorage.removeItem('vc_lead_id');
          sessionStorage.removeItem('vc_quick_order_items');
          localStorage.removeItem('vc_quick_order_items');
          sessionStorage.removeItem('vc_checkout_step');
        } catch {
          // ignore
        }
        return;
      }

      if (!result.ok || !result.data) {
        // ১১: আমাদের সিস্টেম ব্যর্থ (লাইফবোটও যায়নি) → WhatsApp। ১২: স্টক শেষ/ভুল তথ্য → শুধু কারণ।
        setNotice({
          kind: result.infra ? 'service' : 'business',
          message: result.error || t('দুঃখিত, অর্ডার সেভ করা যায়নি। আবার চেষ্টা করুন।'),
        });
        setSubmitting(false);
        setConfirmAnim('idle');
        confirmLockRef.current = false;

        if (result.lock) {
          openPendingLockModal(result.lock);
          return;
        }

        if (!isMod && (result.error?.includes('অপেক্ষা') || result.error?.includes('wait') || result.error?.includes('সীমা') || result.error?.includes('limit'))) {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(OPEN_ORDER_LIMIT_EVENT));
          }
        } else if (!isMod && (result.error?.includes('২০,০০০') || result.error?.includes('20,000') || result.error?.includes('WhatsApp'))) {
          if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(OPEN_BULK_ORDER_EVENT, { detail: { total } }));
          }
        } else {
          showToast(result.error || t('দুঃখিত, অর্ডার সেভ করা যায়নি। আবার চেষ্টা করুন।'), 'error');
        }
        return;
      }

      const { id: orderId, orderNum: num } = result.data;
      idempotencyKeyRef.current = ''; // সফল — পরের অর্ডার নতুন কী পাবে
      try { sessionStorage.removeItem('vc_idem_key'); } catch { /* ignore */ }
      // অর্ডার হয়ে গেছে — এই লুকআপ ব্যর্থ/ধীর হলেও সফল-পথ থামবে না
      const userRes = await withTimeout(supabase.auth.getUser(), 4000).catch(() => null);
      const currentUserId = userRes?.data?.user?.id || null;

      recordLocalOrderTimestamp();
      removeAppliedCoupon();

      trackPurchase(
        num,
        total,
        effectiveShippingCost,
        cartItems.map((i) => ({
          item_id: i.id,
          item_name: i.name,
          price: i.price,
          quantity: i.qty,
          item_category: i.cat,
        })),
      );

      useCartStore.getState().clearCart();
      orderDoneRef.current = true;
      clearDraft();
      try {
        sessionStorage.removeItem('vc_form_draft');
        sessionStorage.removeItem('vc_lead_id');
        sessionStorage.removeItem('vc_quick_order_items');
        localStorage.removeItem('vc_quick_order_items');
        sessionStorage.removeItem('vc_checkout_step');
        localStorage.setItem('vc_pending_ls', String(orderId));
        localStorage.setItem('vc_pending_num_ls', num);
        localStorage.setItem('vc_pending_phone_ls', phone.trim());
        localStorage.setItem('vc_pending_ts', String(Date.now()));
        localStorage.setItem('vc_last_order_time', String(Date.now()));
        sessionStorage.setItem('vc_just_submitted', '1');
      } catch {
        // ignore
      }
      if (!currentUserId) {
        try {
          const guestOrders = JSON.parse(localStorage.getItem('vc_guest_orders') || '[]');
          guestOrders.push({ id: orderId, orderNum: num, phone: phone.trim() });
          localStorage.setItem('vc_guest_orders', JSON.stringify(guestOrders));
        } catch {
          // ignore
        }
      }

      const elapsed = Date.now() - confirmAnimStartRef.current;
      const remaining = Math.max(0, CONFIRM_ANIM_MIN_MS - elapsed);
      window.setTimeout(() => {
        setConfirmAnim('success');
        window.setTimeout(() => {
          router.push('/checkout/status');
        }, 650);
      }, remaining);
    } catch {
      setSubmitting(false);
      setConfirmAnim('idle');
      confirmLockRef.current = false;
      // ৭/১১: উত্তর আসেনি — অর্ডার সেভ হয়েছে কিনা নিশ্চিত নয় (একই idempotency কী থাকায় আবার চাপলে ডুপ্লিকেট হয় না)
      const verdict = await classifyFailure();
      const fails = confirmFails + 1;
      setConfirmFails(fails);
      if (verdict === 'service_down') {
        // সাইটে পৌঁছানো যাচ্ছে অথচ সার্ভার ব্যর্থ — আমাদের সমস্যা
        setNotice({
          kind: 'service',
          message: lang === 'en' ? 'Our system is having a problem right now.' : 'আমাদের সিস্টেমে এখন সমস্যা হচ্ছে।',
        });
      } else {
        const msg =
          lang === 'en'
            ? 'We could not confirm that your order reached us. Do not pay again. Press "Confirm order" again when your connection is stable.'
            : 'অর্ডারটি আমাদের কাছে পৌঁছেছে কিনা নিশ্চিত হওয়া যায়নি। টাকা আবার পাঠাবেন না। ইন্টারনেট ঠিক হলে আবার "অর্ডার কনফার্ম করুন" চাপুন।';
        // ফোন অনলাইন বলছে অথচ দুবার চেষ্টাতেও সাইটে পৌঁছানো যায়নি — আমাদের সাইটই বন্ধ হতে পারে, তাই WhatsApp-ও দেখানো হবে
        setNotice({ kind: verdict === 'offline' ? 'offline' : fails >= 2 ? 'service' : 'maybe_sent', message: msg });
      }
    }
  // NOTE (audit): এই react-hooks/exhaustive-deps warning ইচ্ছা করেই ঠিক করা হয়নি — dependency আন্দাজে যোগ করলে অসীম লুপ বা অপ্রত্যাশিত রি-রান হতে পারে।
  // বদলানোর আগে আচরণ ভালো করে যাচাই করুন (এই hook-এর জন্য আলাদা করে ইচ্ছাকৃত কিনা যাচাই হয়নি)।
  }, [total, name, phone, dist, addr, email, selectedShip, cartItems, txn, last4, payMethod, bank, appliedCoupon, lang, effectiveShippingCost, router, supabase, t, confirmFails]);

  useEffect(() => { submitOrderNowRef.current = submitOrderNow; }, [submitOrderNow]);

  const preConfirmSkip = () => {
    setShowPreConfirm(false);
    submitOrderNow();
  };

  const preConfirmGoLogin = () => {
    setShowPreConfirm(false);
    setTimeout(() => {
      setLoginInitialMode('login');
      setShowLoginModal(true);
    }, 150);
  };

  const preConfirmGoGoogle = async () => {
    if (preConfirmGoogleLoading) return;
    setPreConfirmGoogleLoading(true);
    const pendingData = {
      items: cartItems, ship: selectedShip, name, phone, dist, addr, email, txn, l4: last4, pm: payMethod, pb: bank, savedAt: Date.now(),
    };
    try {
      localStorage.setItem('vc_pending_order_data', JSON.stringify(pendingData));
      localStorage.setItem('vc_post_login_action', 'confirmOrder');
    } catch {
      // ignore
    }
    // ⚠️ পপআপ এখানে বন্ধ করা হচ্ছে না: useHistoryModal বন্ধের সময় deferred history.back() চালায়,
    // যা গুগলে রিডাইরেক্টকে উল্টে দিত (বাটনে ক্লিক করলে শুধু পপআপ উধাও হতো)। রিডাইরেক্টে পেজ ছেড়ে গেলে পপআপ এমনিতেই যাবে।
    let failed = false;
    try {
      const { error } = await signInWithGoogle(supabase, '/checkout');
      failed = !!error;
    } catch {
      failed = true;
    }
    if (failed) {
      setPreConfirmGoogleLoading(false);
      showToast(t('Google লগইন ব্যর্থ হয়েছে'));
      try {
        localStorage.removeItem('vc_pending_order_data');
        localStorage.removeItem('vc_post_login_action');
      } catch {
        // ignore
      }
    }
  };

  return (
    <>
      <div className="relative min-h-dvh overflow-hidden bg-gradient-to-b from-brand-bg/45 via-[#DCEBFD]/55 to-white sm:py-6 lg:bg-none lg:py-10">
        {/* 💻 শুধু ল্যাপটপ: ফিক্সড প্রিমিয়াম ব্যাকগ্রাউন্ড — স্ক্রলে নড়ে না */}
        <DesktopBackdrop />

        <main className="relative z-10 mx-auto min-h-dvh w-full max-w-[580px] overflow-hidden bg-gradient-to-b from-white/95 via-[#F3F8FE]/95 to-white shadow-sh3 sm:min-h-0 sm:rounded-[28px] sm:ring-1 sm:ring-white/80 lg:min-h-0 lg:rounded-[28px] lg:shadow-[0_30px_70px_-24px_rgba(0,88,199,0.32)] dark:lg:shadow-[0_30px_70px_-24px_rgba(0,0,0,0.6)] lg:ring-1 lg:ring-white/80">

          <div className="rounded-b-[20px] rounded-t-none bg-gradient-to-br from-[#85C2FA] to-brand-light px-5 pb-3.5 pt-3.5 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-brand-light shadow-xs">
                  <IconLock />
                </span>
                <h1 className="font-body text-[15.5px] font-extrabold text-white">
                  {step === 1 ? t('নিরাপদ চেকআউট') : step === 2 ? t('নিরাপদ পেমেন্ট') : t('নিরাপদ নিশ্চিতকরণ')}
                </h1>
              </div>
              {step === 1 ? (
                <motion.button
                  type="button"
                  aria-label={t('বন্ধ করুন')}
                  title={t('বন্ধ করুন')}
                  onClick={() => {
                    try {
                      sessionStorage.removeItem('vc_quick_order_items');
                      localStorage.removeItem('vc_quick_order_items');
                    } catch {
                      // ignore
                    }
                    // 🔁 এখানে ইচ্ছাকৃতভাবে router.replace('/') ব্যবহার করা হচ্ছে —
                    // চেকআউটে যে পথ (অ্যাকাউন্ট/হোম/ড্রাফট-রিকভারি, যেখান থেকেই)
                    // দিয়েই আসা হোক না কেন, ক্রস বাটন সবসময় ১০০% নিশ্চিতভাবে
                    // হোমপেজে (/) নিয়ে যাবে, এবং চেকআউট এন্ট্রিটা হিস্ট্রি
                    // স্ট্যাক থেকে replace হয়ে যাবে বলে হোম থেকে ফিজিক্যাল ব্যাক
                    // চাপলে আবার চেকআউটে ফিরে আসার কোনো সুযোগ থাকবে না।
                    router.replace('/');
                  }}
                  whileTap={{ scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                  className="hit-44 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/60 bg-white/35 text-white shadow-xs backdrop-blur-[8px] transition-brand hover:bg-white/45"
                >
                  <IconClose />
                </motion.button>
              ) : (
                <motion.button
                  onClick={() => goBack(step - 1)}
                  aria-label={t('আগের ধাপে যান')}
                  title={t('আগের ধাপে যান')}
                  whileTap={{ scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/60 bg-white/35 text-white shadow-xs backdrop-blur-[8px] transition-brand hover:bg-white/45"
                >
                  <IconArrowLeft />
                </motion.button>
              )}
            </div>
          </div>

          {step === 1 && ((isDirectQuickOrder && cartItems.length === 1) || isResumedDraft) && (
            <div className="mx-6 mb-2 mt-3 rounded-[20px] border border-brand-light/35 bg-white/90 p-4 shadow-xs backdrop-blur-md">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5 font-body text-[11.5px] font-bold uppercase tracking-wide text-brand-light">
                  <IconBag /> {lang === 'en' ? 'YOUR ORDER' : 'আপনার অর্ডার'}
                </div>
                
                {!appliedCoupon && (
                  <button
                    type="button"
                    onClick={() => setShowCouponInputBox((v) => !v)}
                    className="font-body text-[11.5px] font-bold text-brand-light hover:underline transition-colors cursor-pointer"
                  >
                    {showCouponInputBox ? (lang === 'en' ? 'Hide coupon' : 'লুকান') : (lang === 'en' ? 'Have a coupon code?' : 'কুপন কোড আছে?')}
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-1 text-ink">
                {cartItems.map((i) => (
                  <div key={i.id} className="flex items-center justify-between gap-3 font-body text-[13.5px] font-bold">
                    <span className="line-clamp-2 leading-snug">{i.name} × {i.qty}</span>
                    <span className="shrink-0 font-extrabold text-brand-light">৳{(i.price * i.qty).toLocaleString('en-US')}</span>
                  </div>
                ))}
              </div>

              {!appliedCoupon && showCouponInputBox && (
                <div className="mt-3 pt-2.5 border-t border-border-base/70">
                  <form
                    onSubmit={(e) => {
                      // রিজেক্টেড কোড ইনপুটে থাকা অবস্থায় Enter চাপলে একই ভুল কোড আবার সার্ভারে পাঠানো হবে না
                      if (isFailedCouponShown) { e.preventDefault(); return; }
                      handleApplyCoupon(e);
                    }}
                    className="relative flex flex-col gap-1"
                  >
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        value={couponInput}
                        maxLength={MAX_COUPON_LEN}
                        onChange={(e) => {
                          const clean = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, MAX_COUPON_LEN);
                          setCouponInput(clean);
                          if (couponError) setCouponError('');
                        }}
                        placeholder={lang === 'en' ? 'Coupon' : 'কুপন কোড লিখুন...'}
                        className={`w-full rounded-[10px] border bg-white py-2 pl-3 pr-20 font-body text-xs uppercase text-ink outline-none transition-brand placeholder:text-muted/60 ${
                          shownCouponError ? 'border-red-400 bg-red-50/40 focus:border-red-500' : 'border-ink/20 focus:border-brand-light'
                        }`}
                      />
                      <button
                        type={isFailedCouponShown ? 'button' : 'submit'}
                        onClick={isFailedCouponShown ? (e) => { e.preventDefault(); e.stopPropagation(); handleClearFailedCoupon(); } : undefined}
                        disabled={couponLoading || !couponInput.trim()}
                        className={`absolute right-3 top-1/2 -translate-y-1/2 flex items-center justify-center font-body text-[12.5px] font-bold transition-colors disabled:opacity-40 active:scale-[0.97] ${
                          isFailedCouponShown ? 'text-red-500 hover:text-red-600' : 'text-brand-light hover:text-brand-light-hover'
                        }`}
                      >
                        {couponLoading ? (lang === 'en' ? 'Applying...' : 'যাচাই...') : isFailedCouponShown ? (lang === 'en' ? 'Clear' : 'মুছুন') : (lang === 'en' ? 'Apply' : 'প্রয়োগ')}
                      </button>
                    </div>
                    {shownCouponError && (
                      <p className="pl-1 font-body text-[12px] font-semibold text-red-500">{shownCouponError}</p>
                    )}
                  </form>
                </div>
              )}

              {appliedCoupon && (
                <div className="mt-3 pt-2.5 border-t border-border-base/70">
                  <div className="flex items-center justify-between rounded-[10px] border border-emerald-300/80 bg-emerald-50/90 px-3.5 py-2 shadow-xs animate-section-reveal">
                    <div className="flex items-center gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-bold text-white shadow-xs">
                        ✓
                      </span>
                      <div>
                        <div className="font-body text-[12px] font-extrabold uppercase text-emerald-800 leading-tight">
                          {appliedCoupon.code}
                        </div>
                        <div className="font-body text-[11px] font-semibold text-emerald-700 leading-tight">
                          {appliedCoupon.freeShipping
                            ? (lang === 'en' ? 'Free Delivery Applied' : 'ফ্রি ডেলিভারি প্রযোজ্য')
                            : `${lang === 'en' ? 'Discount:' : 'ছাড়:'} -৳${discountAmount.toLocaleString('en-US')}`}
                        </div>
                      </div>
                    </div>
                    <motion.button
                      type="button"
                      onClick={handleRemoveCoupon}
                      whileTap={{ scale: 0.97 }}
                      transition={{ type: 'spring', stiffness: 480, damping: 28 }}
                      className="rounded-full bg-emerald-100 p-1 text-xs font-bold text-emerald-700 hover:bg-emerald-200 transition-colors"
                      title={lang === 'en' ? 'Remove coupon' : 'কুপন মুছুন'}
                    >
                      ✕
                    </motion.button>
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex px-6 pb-2 pt-5 sm:pt-6">
            {[{ n: 1, label: t('তথ্য') }, { n: 2, label: t('পেমেন্ট') }, { n: 3, label: t('নিশ্চিত') }].map((s) => {
              const isDone = step > s.n;
              const isActive = step === s.n;
              return (
                <div
                  key={s.n}
                  className={`relative flex-1 text-center font-body text-[11.5px] font-semibold after:absolute after:left-1/2 after:top-3 after:z-[1] after:h-[2px] after:w-full after:content-[''] last:after:hidden ${isActive || isDone ? 'text-ink font-bold' : 'text-muted'} ${isDone ? 'after:bg-brand-light' : 'after:bg-brand-light/20'}`}
                >
                  <div
                    className={`relative z-10 mx-auto mb-1 flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] font-body text-[11px] font-bold transition-all duration-300 ${isDone || isActive ? 'border-brand-light bg-brand-light text-white shadow-xs' : 'border-brand-light/40 bg-white text-brand-light'}`}
                  >
                    {isDone ? <IconCheck /> : s.n}
                  </div>
                  <div>{s.label}</div>
                </div>
              );
            })}
          </div>

          <div className="px-6 pb-1 pt-1">
            <div className="mb-1 h-1.5 overflow-hidden rounded-full bg-brand-light/15">
              <div
                className="h-full rounded-full bg-brand-light transition-[width] duration-300"
                style={{ width: `${{ 1: 33, 2: 66, 3: 100 }[step]}%` }}
              />
            </div>
            <div className="text-right font-body text-[11px] font-bold text-brand-light">
              {step === 3 ? t('প্রায় সম্পন্ন!') : step === 2 ? t('আর মাত্র ১ ধাপ!') : t('আর মাত্র ২ ধাপ!')}
            </div>
          </div>

          <AnimatePresence mode="wait" custom={stepDirection}>
          {step === 1 && (
            <motion.div
              key="checkout-step-1"
              custom={stepDirection}
              variants={checkoutStepVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.32, ease: [0.4, 0, 0.2, 1] }}
              className="px-6 py-4"
            >
              {/* 🛡️ হানিপট ফিল্ড — মানুষের চোখে/স্ক্রিন-রিডারে একদমই দেখা যায় না, ট্যাব
                  করেও ফোকাস পাওয়া যায় না; শুধু অটো-ফিল করা বট/স্ক্রিপ্ট এটা ধরতে পারে।
                  সার্ভারে (app/actions/checkout.ts) এই ফিল্ডে কিছু এলেই বট ধরে বাতিল হয়। */}
              <input
                type="text"
                name="vc_extra_note"
                value={hp}
                onChange={(e) => setHp(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: '-9999px',
                  width: '1px',
                  height: '1px',
                  opacity: 0,
                  pointerEvents: 'none',
                }}
              />
              <div className="mb-3.5" id="vc-f-eN">
                <label htmlFor="vc-in-name" className={fieldLabelClass}>{t('পূর্ণ নাম')}</label>
                <div className="relative">
                  <span className={fieldIconClass}><IconUser /></span>
                  <input
                    id="vc-in-name"
                    className={fieldInputClass(!!errors.eN)}
                    name="name"
                    autoComplete="name"
                    value={name}
                    maxLength={MAX_NAME_LEN}
                    onChange={(e) => {
                      setName(sanitizePlainName(cleanTyping(e.target.value)));
                      clearErr('eN');
                    }}
                    placeholder={t('আপনার পূর্ণ নাম')}
                  />
                </div>
                {errors.eN && <div className={fieldErrClass}><IconWarning />{errors.eN}</div>}
              </div>

              <div className="mb-3.5" id="vc-f-eP">
                <label htmlFor="vc-in-phone" className={fieldLabelClass}>{t('ফোন নম্বর')} <span className={optionalTagClass}>{t('(বাংলাদেশি নম্বর)')}</span></label>
                <div className="relative">
                  <span className={fieldIconClass}><IconPhone /></span>
                  <input
                    id="vc-in-phone"
                    className={fieldInputClass(!!errors.eP)}
                    name="phone"
                    autoComplete="tel-national"
                    value={phone}
                    maxLength={PHONE_INPUT_MAX_CHARS}
                    inputMode="tel"
                    onChange={(e) => {
                      setPhone(sanitizePhoneInput(e.target.value));
                      clearErr('eP');
                    }}
                    placeholder="01XXXXXXXXX"
                  />
                </div>
                {errors.eP && <div className={fieldErrClass}><IconWarning />{errors.eP}</div>}
              </div>

              <div className="mb-3.5" id="vc-f-eD">
                <label htmlFor="vc-in-dist" className={fieldLabelClass}>{t('জেলা')}</label>
                <div className="relative">
                  <span className={fieldIconClass}><IconPin /></span>
                  <DistrictSelect
                    id="vc-in-dist"
                    value={dist}
                    onChange={setDist}
                    options={DISTRICTS}
                    getLabel={(d) => getDistrictLabel(d, lang)}
                    placeholder={lang === 'en' ? 'Select District' : 'জেলা সিলেক্ট করুন'}
                    hasError={!!errors.eD && !dist}
                  />
                </div>
                {errors.eD && !dist && <div className={fieldErrClass}><IconWarning />{errors.eD}</div>}
              </div>

              <div className="mb-3.5" id="vc-f-eA">
                <label htmlFor="vc-in-addr" className={fieldLabelClass}>{t('সম্পূর্ণ ডেলিভারি ঠিকানা')}</label>
                <div className="relative">
                  <span className={`${fieldIconClass} top-4 translate-y-0`}><IconHome /></span>
                  <textarea
                    id="vc-in-addr"
                    className={fieldInputClass(!!errors.eA)}
                    name="address"
                    autoComplete="street-address"
                    rows={3}
                    value={addr}
                    maxLength={MAX_ADDR_LEN}
                    onChange={(e) => {
                      setAddr(sanitizeAddressInput(cleanTyping(e.target.value)));
                      clearErr('eA');
                    }}
                    placeholder={t('গ্রাম/মহল্লা, রোড, বাসা নম্বর সহ বিস্তারিত লিখুন')}
                  />
                </div>
                {errors.eA && <div className={`${fieldErrClass} -mt-1`}><IconWarning />{errors.eA}</div>}
              </div>

              <div className="mb-3.5" id="vc-f-eEmail">
                <label htmlFor="vc-in-email" className={fieldLabelClass}>{t('ইমেইল')} <span className={optionalTagClass}>{t('(ঐচ্ছিক — ইনভয়েস পাঠানো হবে)')}</span></label>
                <div className="relative">
                  <span className={fieldIconClass}><IconMail /></span>
                  <input
                    id="vc-in-email"
                    className={fieldInputClass(!!errors.eEmail)}
                    type="email"
                    name="email"
                    autoComplete="email"
                    inputMode="email"
                    value={email}
                    maxLength={MAX_EMAIL_LEN}
                    onChange={(e) => {
                      setEmail(sanitizeEmailInput(e.target.value));
                      clearErr('eEmail');
                    }}
                    placeholder="yourname@gmail.com"
                  />
                </div>
                {errors.eEmail && <div className={fieldErrClass}><IconWarning />{errors.eEmail}</div>}
              </div>

              {shipOptions.length > 0 && (
                <div className="mb-4" id="vc-f-eShip">
                  <span className={fieldLabelClass}>{t('শিপিং')}</span>
                  <div className="flex flex-col gap-2.5" role="radiogroup" aria-label={t('শিপিং')}>
                    {shipOptions.map((opt) => (
                      <div
                        role="radio"
                        aria-checked={selectedShip === opt.key}
                        tabIndex={0}
                        key={opt.key}
                        className={`flex cursor-pointer items-center gap-3 rounded-[14px] border-[1.5px] px-3.5 py-3 transition-brand duration-brand ${selectedShip === opt.key ? 'border-brand-light bg-brand-bg/25 ring-1 ring-brand-light/30' : 'border-border-base bg-white/70 hover:bg-white'}`}
                        onClick={() => selectShip(opt.key)}
                        onKeyDown={(e) => {
                          if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); selectShip(opt.key); }
                        }}
                      >
                        <div className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition-all ${selectedShip === opt.key ? 'border-brand-light bg-brand-light' : 'border-border-base bg-white'}`}>
                          {selectedShip === opt.key && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                        </div>
                        <div>
                          <div className="font-body text-[13px] font-bold text-ink">{lang === 'en' ? opt.nameEn : opt.name}</div>
                          <div className="font-body text-[11px] text-muted">{lang === 'en' ? opt.subEn : opt.sub}</div>
                        </div>
                        
                        {appliedCoupon?.freeShipping ? (
                          <div className="ml-auto flex items-center gap-2 rounded-[10px] border border-emerald-300/80 bg-emerald-50/90 px-3 py-1.5 shadow-xs">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[11px] font-bold text-white shadow-xs">
                              ✓
                            </span>
                            <div className="text-left">
                              <div className="font-body text-[12px] font-extrabold uppercase leading-tight text-emerald-800">
                                {appliedCoupon.code}
                              </div>
                              <div className="font-body text-[11px] font-semibold leading-tight text-emerald-700">
                                {lang === 'en' ? 'Free Delivery Applied' : 'ফ্রি ডেলিভারি প্রযোজ্য'}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="ml-auto font-body text-sm font-extrabold text-brand-light">
                            ৳{shipPrice(opt.key, shipCfg)}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                  {errors.eShip && !selectedShip && <div className={fieldErrClass}><IconWarning />{errors.eShip}</div>}
                </div>
              )}

              <div className="pt-2">
                <motion.button
                  className={`${btnNextClass} flex items-center justify-center gap-2`}
                  onClick={goToStep2}
                  disabled={step1BtnStatus !== 'idle'}
                  whileTap={step1BtnStatus === 'idle' ? { scale: 0.97 } : undefined}
                  transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                >
                  {step1BtnStatus === 'verifying' ? (
                    <>
                      <IconSpinner />
                      <span>{lang === 'en' ? 'Verifying Coupon...' : 'কুপন যাচাই হচ্ছে...'}</span>
                    </>
                  ) : step1BtnStatus === 'success' ? (
                    <>
                      <IconCheck />
                      <span>{lang === 'en' ? 'Success!' : 'সফল!'}</span>
                    </>
                  ) : (
                    <>
                      <span>{t('পরবর্তী ধাপ: পেমেন্ট')}</span>
                      <IconArrowRight />
                    </>
                  )}
                </motion.button>
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="checkout-step-2"
              custom={stepDirection}
              variants={checkoutStepVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.32, ease: [0.4, 0, 0.2, 1] }}
              className="px-5 py-4 min-[400px]:px-6"
            >
              {svc === 'checking' ? (
                <div className="flex items-center justify-center gap-2 py-14 font-body text-[13px] font-bold text-muted">
                  <IconSpinner /> {lang === 'en' ? 'Checking…' : 'যাচাই করা হচ্ছে…'}
                </div>
              ) : svc === 'offline' ? (
                <ConnectionPanel
                  lang={lang}
                  title={lang === 'en' ? 'You have no internet connection' : 'আপনার ইন্টারনেট সংযোগ নেই'}
                  body={lang === 'en' ? 'Please do not send any money yet. This page will continue automatically once your internet is back.' : 'এখনই কোনো টাকা পাঠাবেন না। ইন্টারনেট ফিরলে এই পেজ নিজে থেকেই চালু হবে।'}
                  onRetry={() => { setSvc('checking'); setServiceCheckNo((n) => n + 1); }}
                />
              ) : svc === 'unreachable' ? (
                <ConnectionPanel
                  lang={lang}
                  title={lang === 'en' ? 'Connection problem' : 'সংযোগে সমস্যা হচ্ছে'}
                  body={lang === 'en' ? 'We could not reach our site. Please do not send any money yet. We keep retrying automatically.' : 'আমাদের সাইটে পৌঁছানো যাচ্ছে না। এখনই কোনো টাকা পাঠাবেন না। আমরা নিজে থেকে আবার চেষ্টা করছি।'}
                  onRetry={() => { setSvc('checking'); setServiceCheckNo((n) => n + 1); }}
                  href={svcFails >= 2 ? whatsAppOrderUrl : undefined}
                />
              ) : svc === 'service_down' ? (
                <ServiceDownPanel href={whatsAppOrderUrl} lang={lang} onRetry={() => { setSvc('checking'); setServiceCheckNo((n) => n + 1); }} />
              ) : hasZeroAdvanceVoucher ? (
                <>
                  <div className="mb-4 rounded-[20px] border border-emerald-300/70 bg-gradient-to-br from-emerald-50 via-white to-[#ECFDF5] p-5 text-center shadow-xs">
                    <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                      <IconCheck />
                    </div>
                    <h4 className="font-body text-[16px] font-extrabold text-emerald-900">
                      {lang === 'en' ? '100% Cash on Delivery — No Advance Needed' : '১০০% ক্যাশ অন ডেলিভারি — কোনো অগ্রিম লাগবে না'}
                    </h4>
                    <p className="mt-1.5 font-body text-[12.5px] leading-relaxed text-emerald-800/90">
                      {lang === 'en'
                        ? 'This is your one-time Legendary member reward. Pay the full amount in cash when your order is delivered.'
                        : 'এটি আপনার একবারের লিজেন্ডারি মেম্বার রিওয়ার্ড। ডেলিভারির সময় সম্পূর্ণ টাকা ক্যাশে পরিশোধ করবেন।'}
                    </p>
                    <div className="mt-3.5 flex items-center justify-center gap-2 font-body text-sm font-extrabold text-emerald-900">
                      <span>{lang === 'en' ? 'Amount due on delivery:' : 'ডেলিভারিতে পরিশোধযোগ্য:'}</span>
                      <span>৳{total.toLocaleString('en-US')}</span>
                    </div>
                  </div>

                  <div className="pt-2">
                    <motion.button
                      className={`${btnNextClass} flex items-center justify-center gap-2 cursor-pointer`}
                      onClick={goToStep3}
                      whileTap={{ scale: 0.97 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                    >
                      <span>{t('পরবর্তী ধাপ: নিশ্চিত করুন')}</span>
                      <IconArrowRight />
                    </motion.button>
                  </div>
                </>
              ) : (
                <>
              {(() => {
                const th = PM_THEME[payMethod];
                const isWallet = payMethod !== 'bank';
                const walletName = payMethod === 'nagad' ? 'Nagad' : 'bKash';
                const walletNum = payMethod === 'nagad' ? NAGAD_NUMBER : bkashNum;
                const adv = advanceInfo.totalAdvance.toLocaleString('en-US');
                const txnMax = payMethod === 'bkash' ? 10 : payMethod === 'nagad' ? 14 : 30;
                const txnPlaceholder =
                  payMethod === 'bkash'
                    ? 'bKash Transaction ID'
                    : payMethod === 'nagad'
                      ? 'Nagad Transaction ID'
                      : t('ট্রানজেকশন বা রেফারেন্স আইডি');
                const txnField = (
                  <div className="mb-3.5" id="vc-f-eTxn">
                    <label htmlFor="vc-in-txn" className={fieldLabelClass}>
                      {t('ট্রানজেকশন আইডি')}{' '}
                      {payMethod === 'bkash' && <span className={optionalTagClass}>{t('(10 ক্যারেক্টার, যেমন: 8N5O2A3BDE)')}</span>}
                    </label>
                    <div className="relative">
                      <span className={fieldIconClass}><IconDoc /></span>
                      <input
                        id="vc-in-txn"
                        className={`${fieldInputClass(!!errors.eTxn)} placeholder:text-[13px] min-[400px]:placeholder:text-[14px]`}
                        value={txn}
                        maxLength={txnMax}
                        inputMode="text"
                        autoComplete="off"
                        autoCapitalize="characters"
                        autoCorrect="off"
                        spellCheck={false}
                        onChange={(e) => {
                          setTxn(bnDigitsToEn(e.target.value).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, txnMax));
                          if (errors.eTxn || errors.eL4) setErrors((err) => ({ ...err, eTxn: undefined, eL4: undefined }));
                        }}
                        placeholder={txnPlaceholder}
                      />
                    </div>
                    {errors.eTxn && <div className={fieldErrClass}><IconWarning />{errors.eTxn}</div>}
                  </div>
                );
                const last4Field = (
                  <div className="mb-4" id="vc-f-eL4">
                    <label htmlFor="vc-in-l4" className={fieldLabelClass}>
                      {payMethod === 'bank'
                        ? t('ব্যাংক অ্যাকাউন্টের শেষ ৪ ডিজিট')
                        : payMethod === 'nagad'
                          ? t('Send Money করা Nagad নম্বরের শেষ ৪ ডিজিট')
                          : t('Send Money করা bKash নম্বরের শেষ ৪ ডিজিট')}
                    </label>
                    <div className="relative">
                      <span className={fieldIconClass}><IconPhone /></span>
                      <input
                        id="vc-in-l4"
                        className={fieldInputClass(!!errors.eL4)}
                        value={last4}
                        maxLength={4}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="off"
                        onChange={(e) => {
                          setLast4(bnDigitsToEn(e.target.value).replace(/\D/g, '').slice(0, 4));
                          if (errors.eL4 || errors.eTxn) setErrors((err) => ({ ...err, eL4: undefined, eTxn: undefined }));
                        }}
                        placeholder={payMethod === 'bank' ? t('যেমন: 4001') : t('যেমন: 5504')}
                      />
                    </div>
                    {errors.eL4 && <div className={fieldErrClass}><IconWarning />{errors.eL4}</div>}
                  </div>
                );
                const orDivider = (
                  <div className="my-3.5 flex items-center gap-3 font-body text-[11px] font-bold tracking-wide text-muted before:h-[1.5px] before:flex-1 before:bg-border-base after:h-[1.5px] after:flex-1 after:bg-border-base">{t('অথবা')}</div>
                );
                return (
                  <>
              <div className={`mb-4 rounded-[20px] border bg-white p-4 shadow-xs min-[400px]:p-5 ${th.card}`}>
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 font-body text-[15px] font-bold text-ink">
                    <span className={th.accent}><IconCard /></span>
                    <span>{t('এডভান্স পেমেন্ট')}</span>
                    <span className={`font-body text-[17px] font-extrabold ${th.accent}`}>৳{adv}</span>
                  </div>
                  <div className="flex shrink-0 gap-1.5" role="tablist" aria-label={t('পেমেন্টের মাধ্যম')}>
                    {PAYMENT_METHODS.filter((m) => m !== payMethod).map((m) => (
                      <button
                        key={m}
                        type="button"
                        role="tab"
                        aria-selected={false}
                        onClick={() => switchPayMethod(m)}
                        className={`cursor-pointer rounded-full border px-2.5 py-1 font-body text-[11px] font-bold transition-opacity hover:opacity-80 ${PM_THEME[m].pill}`}
                      >
                        {t(PM_THEME[m].label)}
                      </button>
                    ))}
                  </div>
                </div>

                <p className="mb-3.5 font-body text-[12.5px] leading-[1.7] text-muted">
                  {advanceInfo.isHighValue ? (
                    lang === 'en' ? (
                      <>
                        To confirm your order, please {isWallet ? 'Send Money' : 'send'}{' '}
                        <strong className="text-ink">৳{adv}</strong> (5% advance on total bill) {isWallet ? `to the ${walletName} number below.` : 'by scanning the QR below from your bank app.'}{' '}
                        <button
                          type="button"
                          onClick={() => setShowBreakdown((v) => !v)}
                          className="inline font-bold text-brand-light transition-colors hover:text-brand-light-hover ml-1 cursor-pointer"
                        >
                          View Breakdown {showBreakdown ? '↑' : '↓'}
                        </button>
                      </>
                    ) : (
                      <>
                        আপনার অর্ডারটি নিশ্চিত করতে সর্বমোট বিলের ৫% অগ্রিম সহ মোট{' '}
                        <strong className="text-ink">{adv} টাকা</strong> {isWallet ? `নিচের ${walletName} নম্বরে Send Money করুন।` : 'নিচের QR স্ক্যান করে ব্যাংক থেকে পাঠান।'}{' '}
                        <button
                          type="button"
                          onClick={() => setShowBreakdown((v) => !v)}
                          className="inline font-bold text-brand-light transition-colors hover:text-brand-light-hover ml-1 cursor-pointer"
                        >
                          বিস্তারিত হিসাব {showBreakdown ? '↑' : '↓'}
                        </button>
                      </>
                    )
                  ) : (
                    lang === 'en' ? (
                      <>To confirm your order, please {isWallet ? 'Send Money' : 'send'} <strong className="text-ink">৳{adv}</strong> {isWallet ? `to the ${walletName} number below.` : 'by scanning the QR below from your bank app.'}</>
                    ) : (
                      <>অর্ডার নিশ্চিত করতে {isWallet ? `নিচের ${walletName} নম্বরে ${adv} টাকা Send Money করুন।` : `নিচের QR স্ক্যান করে ব্যাংক থেকে ${adv} টাকা পাঠান।`}</>
                    )
                  )}
                </p>

                {advanceInfo.isHighValue && showBreakdown && (
                  <div className="mb-3.5 rounded-[14px] border border-brand-light/35 bg-[#F8FAFC] p-3.5 font-body text-xs shadow-xs transition-all duration-300 animate-section-reveal">
                    <div className="mb-2 font-bold text-ink flex items-center justify-between border-b border-border-base/70 pb-1.5">
                      <span className="font-bold text-ink">{lang === 'en' ? 'Advance Fee Breakdown' : 'অগ্রিম ফি হিসাব'}</span>
                      <span className="text-[11.5px] text-ink font-bold">
                        {lang === 'en' ? 'Total Bill:' : 'ডেলিভারি সহ মোট বিল:'} ৳{total.toLocaleString('en-US')}
                      </span>
                    </div>
                    <div className="flex justify-between py-0.5 text-muted font-normal">
                      <span>{lang === 'en' ? '• 5% Base Advance:' : '• ৫% মূল অগ্রিম:'}</span>
                      <span className="text-muted font-normal">৳{advanceInfo.baseAdvance.toLocaleString('en-US')}</span>
                    </div>
                    <div className="my-1.5 h-px border-t border-dashed border-border-base" />
                    <div className="flex justify-between py-0.5 text-brand-light font-bold">
                      <span>{lang === 'en' ? 'Total Advance Payment:' : 'টোটাল এডভান্স পেমেন্ট:'}</span>
                      <span className="font-extrabold text-[13px]">৳{advanceInfo.totalAdvance.toLocaleString('en-US')}</span>
                    </div>
                    <div className="flex justify-between py-0.5 text-ink font-bold">
                      <span>{lang === 'en' ? 'Due on Delivery (COD):' : 'বাকি ক্যাশ অন ডেলিভারি (COD):'}</span>
                      <span>৳{balance.toLocaleString('en-US')}</span>
                    </div>
                  </div>
                )}

                {isWallet ? (
                <div className={`mb-2.5 flex flex-col gap-3 rounded-[14px] border bg-gradient-to-br p-3.5 min-[400px]:p-4 ${th.box}`}>
                  <div className="flex items-center justify-between gap-2 min-[400px]:gap-3">
                    <div className="flex items-center gap-2.5 min-[400px]:gap-3 min-w-0">
                      <div className="flex h-11 w-11 min-[400px]:h-[52px] min-[400px]:w-[52px] shrink-0 items-center justify-center rounded-full border border-white/80 bg-white p-1.5 shadow-xs">
                        <img
                          src={payMethod === 'bkash' ? BKASH_LOGO_SRC : NAGAD_LOGO_SRC}
                          alt={payMethod === 'bkash' ? 'bKash' : 'Nagad'}
                          width={36}
                          height={36}
                          loading="eager"
                          decoding="sync"
                          className="h-7 w-7 min-[400px]:h-9 min-[400px]:w-9 shrink-0 object-contain"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="mb-0.5 font-body text-[11px] min-[400px]:text-[11px] font-bold uppercase tracking-wide text-muted truncate">{walletName} Send Money</div>
                        <div className={`font-body text-[17px] min-[400px]:text-[19px] font-extrabold leading-none tracking-tight min-[400px]:tracking-wide ${th.accent}`}>{walletNum}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border bg-white/80 px-2.5 py-2 min-[400px]:px-4 min-[400px]:py-2 font-body text-xs font-bold transition-all ${th.pill}`}
                      onClick={copyBkash}
                      style={copyLabel !== 'Copy' ? { background: '#10B981', color: '#fff', borderColor: '#10B981' } : undefined}
                      title={copyLabel === 'Copy' ? t('কপি করুন') : t('কপি হয়েছে!')}
                    >
                      {copyLabel === 'Copy' ? (
                        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>
                      ) : (
                        <IconCheck />
                      )}
                      <span className="hidden min-[400px]:inline">{copyLabel}</span>
                    </button>
                  </div>

                  {payMethod === 'bkash' && (
                    <>
                      <button type="button" onClick={() => setQrOpen((v) => !v)} className={`mt-2 flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-dashed px-3.5 py-2.5 font-body text-[12.5px] font-bold ${th.dashed}`}>
                        <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><path d="M14 14h3v3h-3zM20 14v3M14 20h3M20 20h1" /></svg>
                        <span>{qrOpen ? t('QR কোড বন্ধ করুন') : t('QR কোড দিয়ে পেমেন্ট করুন')}</span>
                        <IconChevronDown open={qrOpen} />
                      </button>

                      <div className={`overflow-hidden transition-[max-height,opacity] duration-[400ms] ${qrOpen ? 'mt-2 max-h-[400px] opacity-100' : 'max-h-0 opacity-0'}`}>
                        <div className="flex items-start gap-3.5 rounded-[14px] border border-white/80 bg-white/90 p-3.5">
                          <img src={QR_IMAGE_URL} alt="bKash QR" width={130} height={130} loading="lazy" decoding="async" className="h-[130px] w-[130px] shrink-0 rounded-[14px] border border-border-base object-cover" />
                          <div className="pt-0.5">
                            <div className={`mb-1.5 font-body text-[12.5px] font-bold ${th.accent}`}>{t('বিকাশ অ্যাপ দিয়ে স্ক্যান করুন')}</div>
                            <div className="font-body text-[11.5px] leading-[1.85] text-ink/80">
                              {lang === 'en' ? (
                                <>1. Open the bKash app<br />2. Tap the QR Scan button<br />3. Scan this QR code<br />4. Enter amount ৳{adv}<br />5. Complete payment</>
                              ) : (
                                <>১. বিকাশ অ্যাপ খুলুন<br />২. QR স্ক্যান বাটনে ট্যাপ করুন<br />৩. এই QR টি স্ক্যান করুন<br />৪. পরিমাণ ৳{adv} দিন<br />৫. পেমেন্ট সম্পন্ন করুন</>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
                ) : (
                <div className={`mb-2.5 rounded-[14px] border bg-gradient-to-br p-3.5 min-[400px]:p-4 ${th.box}`}>
                  <div className="flex flex-col items-center gap-3.5 min-[460px]:flex-row min-[460px]:items-start">
                    <div className="flex shrink-0 flex-col items-center gap-2">
                      <img
                        src={BANK_QR_IMAGE_URL}
                        alt={t('ব্যাংক QR কোড')}
                        width={140}
                        height={140}
                        loading="eager"
                        decoding="sync"
                        className="h-[140px] w-[140px] min-[460px]:h-[124px] min-[460px]:w-[124px] shrink-0 rounded-[14px] border border-brand-light/20 bg-white p-1.5 object-contain shadow-xs"
                      />
                      <button
                        type="button"
                        onClick={saveQrImage}
                        className={`inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 font-body text-[11.5px] font-bold transition-opacity hover:opacity-85 ${th.pill}`}
                      >
                        <svg width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M4 21h16" /></svg>
                        <span>{t('QR সেভ করুন')}</span>
                      </button>
                    </div>
                    <div className="w-full min-w-0 flex-1 rounded-[14px] border border-white/95 bg-white/90 p-3">
                      <ol className="space-y-1 font-body text-[12px] leading-[1.75] text-ink/85">
                        {lang === 'en' ? (
                          <>
                            <li>1. Open your bank app</li>
                            <li>2. Go to the QR code option</li>
                            <li>3. Scan this QR, or download and upload it in the app</li>
                            <li>4. Enter the amount <strong className="font-bold text-ink">৳{adv}</strong></li>
                            <li>5. Write your mobile number in the reference</li>
                            <li>6. Complete the payment</li>
                          </>
                        ) : (
                          <>
                            <li>১. আপনার ব্যাংকের অ্যাপে ঢুকুন</li>
                            <li>২. QR কোড অপশনে যান</li>
                            <li>৩. এই QR স্ক্যান করুন, অথবা ছবিটা ডাউনলোড করে অ্যাপে আপলোড করুন</li>
                            <li>৪. টাকার অঙ্ক <strong className="font-bold text-ink">৳{adv}</strong> দিন</li>
                            <li>৫. রেফারেন্সে আপনার মোবাইল নম্বর লিখুন</li>
                            <li>৬. পেমেন্ট সম্পূর্ণ করুন</li>
                          </>
                        )}
                      </ol>
                    </div>
                  </div>
                </div>
                )}

                <div className={`mt-3 flex items-start gap-2.5 rounded-r-[14px] border-l-[3px] px-3.5 py-2.5 font-body text-xs leading-[1.6] text-ink ${th.note}`}>
                  <span className={`mt-0.5 ${th.accent}`}><IconInfo /></span>
                  <span>{t('ভুল তথ্য দিলে পেমেন্ট যাচাই সম্ভব হবে না এবং অর্ডার বাতিল হবে।')}</span>
                </div>
              </div>

              {payMethod === 'bank' && (
                <div className="mb-3.5" id="vc-f-eBank">
                  <label htmlFor="vc-in-bank" className={fieldLabelClass}>{t('ব্যাংক সিলেক্ট করুন')}</label>
                  <select
                    id="vc-in-bank"
                    value={bank}
                    onChange={(e) => { setBank(e.target.value); if (errors.eBank) setErrors((err) => ({ ...err, eBank: undefined })); }}
                    className={`w-full cursor-pointer rounded-[14px] border-[1.5px] bg-white px-3.5 py-2.5 font-body text-base outline-none ${errors.eBank ? 'border-red-400' : 'border-border-base'} ${bank ? 'text-ink' : 'text-muted'}`}
                  >
                    <option value="">{t('ব্যাংক বেছে নিন')}</option>
                    {BANKS.map((b) => (
                      <option key={b.name} value={b.name}>{lang === 'en' ? b.name : b.bn}</option>
                    ))}
                  </select>
                  {errors.eBank && <div className={fieldErrClass}><IconWarning />{errors.eBank}</div>}
                </div>
              )}

              <div className="mb-3 text-center font-body text-[12.5px] font-bold text-ink">
                {t('নিচের যেকোনো একটি দেওয়া বাধ্যতামূলক')}
              </div>

              {payMethod === 'bank' ? (<>{last4Field}{orDivider}{txnField}</>) : (<>{txnField}{orDivider}{last4Field}</>)}
                  </>
                );
              })()}

              <div className="pt-2">
                <motion.button
                  className={`${btnNextClass} flex items-center justify-center gap-2 cursor-pointer`}
                  onClick={goToStep3}
                  whileTap={{ scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                >
                  <span>{t('পরবর্তী ধাপ: নিশ্চিত করুন')}</span>
                  <IconArrowRight />
                </motion.button>
              </div>
                </>
              )}
            </motion.div>
          )}

          {step === 3 && (
            <motion.div
              key="checkout-step-3"
              custom={stepDirection}
              variants={checkoutStepVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.32, ease: [0.4, 0, 0.2, 1] }}
              className="px-6 py-4"
            >
              <div className="relative mb-4 rounded-[20px] border border-border-base bg-white p-5 shadow-xs">
                <span className="mb-3 block font-body text-[11.5px] font-bold uppercase tracking-wide text-brand-light">
                  {lang === 'en' ? 'Order Invoice' : 'অর্ডার মেমো'}
                </span>
                
                <div className="border-b border-border-base/70 pb-2 mb-2">
                  {cartItems.map((i) => (
                    <div key={i.id} className="flex items-center justify-between gap-2 py-1.5 font-body text-[13px] text-ink/85">
                      <span className="line-clamp-2 leading-snug">{i.name} × {i.qty}</span>
                      <span className="font-bold shrink-0">৳{(i.price * i.qty).toLocaleString('en-US')}</span>
                    </div>
                  ))}

                  {appliedCoupon && discountAmount > 0 && (
                    <div className="flex items-center justify-between gap-2 py-1.5 font-body text-[13px] font-bold text-emerald-600">
                      <span>{lang === 'en' ? `Coupon Discount (${appliedCoupon.code})` : `কুপন ছাড় (${appliedCoupon.code})`}</span>
                      <span>- ৳{discountAmount.toLocaleString('en-US')}</span>
                    </div>
                  )}
                </div>

                <div className="flex justify-between py-1.5 font-body text-[13px] text-ink/80">
                  <span>{lang === 'en' ? 'Subtotal' : 'সাবটোটাল'}</span>
                  <span>৳{sub.toLocaleString('en-US')}</span>
                </div>

                <div className="flex justify-between items-center py-1.5 font-body text-[13px] text-ink/80">
                  {appliedCoupon?.freeShipping ? (
                    <div className="flex items-center gap-1.5 text-emerald-700 font-bold text-[12.5px]">
                      <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white shadow-xs">
                        ✓
                      </span>
                      <span>{appliedCoupon.code} · {lang === 'en' ? 'Free Delivery Applied' : 'ফ্রি ডেলিভারি প্রযোজ্য'}</span>
                    </div>
                  ) : (
                    <span>{lang === 'en' ? 'Delivery Charge' : 'ডেলিভারি চার্জ'}</span>
                  )}

                  {appliedCoupon?.freeShipping ? (
                    <span className="font-extrabold text-emerald-600">{lang === 'en' ? 'FREE' : 'ফ্রি'}</span>
                  ) : (
                    <span>৳{effectiveShippingCost}</span>
                  )}
                </div>

                <div className="my-2.5 h-px border-t border-dashed border-border-base" />

                <div className="flex flex-col gap-2 pt-0.5 pb-1">
                  <div className="flex justify-between font-body text-[14.5px] font-extrabold text-ink">
                    <span>{lang === 'en' ? 'Total Bill' : 'সর্বমোট বিল'}</span>
                    <span>৳{total.toLocaleString('en-US')}</span>
                  </div>

                  <div className="flex items-center justify-between font-body text-[13px] font-medium text-ink/75">
                    <span>
                      {advanceInfo.isHighValue
                        ? (lang === 'en' ? 'Advance Payment (5%)' : 'এডভান্স পেমেন্ট (৫%)')
                        : (lang === 'en' ? 'Advance Payment' : 'এডভান্স পেমেন্ট')}
                    </span>
                    <span className="font-semibold text-brand-light">- ৳{advanceInfo.totalAdvance.toLocaleString('en-US')}</span>
                  </div>

                  <div className="flex items-center justify-between font-body text-[14.5px] font-bold text-ink">
                    <span>{lang === 'en' ? 'Cash on Delivery' : 'ক্যাশ অন ডেলিভারি'}</span>
                    <span className="font-extrabold text-ink">৳{balance.toLocaleString('en-US')}</span>
                  </div>
                </div>

                <div className="my-3.5 h-px bg-border-base" />

                <span className="mb-2 block font-body text-[11px] font-bold uppercase tracking-wide text-brand-light">
                  {lang === 'en' ? 'Delivery Label' : 'ডেলিভারি লেবেল'}
                </span>
                <div className="flex items-center gap-2 py-0.5 font-body text-[12.5px] leading-[1.8] text-ink/80">
                  <div className="flex w-5 shrink-0 justify-center text-brand-light"><IconUser /></div>
                  <div className="font-bold">{name}</div>
                </div>
                <div className="flex items-center gap-2 py-0.5 font-body text-[12.5px] leading-[1.8] text-ink/80">
                  <div className="flex w-5 shrink-0 justify-center text-brand-light"><IconPhone /></div>
                  <div>{phone}</div>
                </div>
                <div className="flex items-start gap-2 py-0.5 font-body text-[12.5px] leading-[1.8] text-ink/80">
                  <div className="flex w-5 shrink-0 justify-center pt-1 text-brand-light"><IconPin /></div>
                  <div className="min-w-0 break-words">{dist && dist !== 'ঢাকা' ? `${getDistrictLabel(dist, lang)}, ${addr}` : addr}</div>
                </div>
              </div>

              <div
                role="checkbox"
                aria-checked={termsChecked}
                tabIndex={0}
                className={`flex cursor-pointer items-start gap-2.5 rounded-[14px] border bg-surface-muted/70 px-3.5 py-3 transition-brand duration-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-light/50 ${shake ? 'animate-[shake_.4s]' : ''} ${termsError ? 'border-red-500 bg-red-50/50' : 'border-border-base hover:bg-surface-muted'}`}
                onClick={toggleTerms}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggleTerms(); }
                }}
              >
                <div className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded border-2 transition-brand duration-brand ${termsChecked ? 'border-brand-light bg-brand-light text-white' : 'border-border-base bg-white'}`}>
                  {termsChecked && <IconCheck />}
                </div>
                <div className="font-body text-xs leading-[1.6] text-ink">
                  {lang === 'en' ? (
                    <>
                      I have read and agree to Vangcur&apos;s{' '}
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => { e.stopPropagation(); setPolicyModalOpen(true); }}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setPolicyModalOpen(true); } }}
                        className="cursor-pointer font-bold text-brand-light underline hover:text-brand-light-hover"
                      >
                        Terms &amp; Conditions
                      </span>.
                    </>
                  ) : (
                    <>
                      আমি ভাঙচুরের সকল{' '}
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => { e.stopPropagation(); setPolicyModalOpen(true); }}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); setPolicyModalOpen(true); } }}
                        className="cursor-pointer font-bold text-brand-light underline hover:text-brand-light-hover"
                      >
                        নীতিমালা ও শর্তাবলী
                      </span>{' '}
                      পড়েছি এবং মেনে নিচ্ছি।
                    </>
                  )}
                </div>
              </div>
              {termsError && (
                <div className={`${fieldErrClass} ml-3.5 mt-1.5`}>
                  <IconWarning />{t('অর্ডার কনফার্ম করতে শর্তাবলী মেনে নেওয়া আবশ্যক')}
                </div>
              )}

              <div className="pt-3">
                <motion.button
                  className={`${btnNextClass} relative flex items-center justify-center gap-2 overflow-hidden cursor-pointer`}
                  onClick={handleConfirmClick}
                  disabled={submitting || confirmAnim !== 'idle'}
                  whileTap={confirmAnim === 'idle' && !submitting ? { scale: 0.97 } : undefined}
                  transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                >
                  <span
                    className={`pointer-events-none absolute inset-0 rounded-full bg-success transition-opacity duration-500 ease-out ${
                      confirmAnim === 'success' ? 'opacity-100' : 'opacity-0'
                    }`}
                  />

                  <span className="relative inline-flex items-center justify-center gap-2">
                    {confirmAnim === 'success' ? (
                      <>
                        <IconCheck />
                        {lang === 'en' ? 'Order Placed!' : 'অর্ডার সম্পন্ন হয়েছে!'}
                      </>
                    ) : confirmAnim === 'loading' || submitting ? (
                      <><IconSpinner /> {t('প্রক্রিয়া হচ্ছে')}</>
                    ) : (
                      t('অর্ডার কনফার্ম করুন')
                    )}
                  </span>
                </motion.button>
              </div>

              {slowSubmit && !notice && (
                <InlineNotice
                  tone="info"
                  message={lang === 'en' ? 'Please wait and do not close this page. It is taking longer than usual.' : 'অপেক্ষা করুন, পেজ বন্ধ করবেন না। স্বাভাবিকের চেয়ে বেশি সময় লাগছে।'}
                />
              )}
              {notice?.kind === 'service' && <OrderFailedPanel href={whatsAppOrderUrl} lang={lang} message={notice.message} />}
              {notice && notice.kind !== 'service' && (
                <InlineNotice message={notice.message} tone={notice.kind === 'reconnected' ? 'info' : 'warn'} />
              )}
            </motion.div>
          )}
          </AnimatePresence>
        </main>
      </div>

      {orderRescued && (
        <OrderReceivedScreen href={whatsAppOrderUrl} lang={lang} onHome={() => router.replace('/')} />
      )}

      <PreConfirmLoginModal
        isOpen={showPreConfirm}
        onClose={() => setShowPreConfirm(false)}
        onLogin={preConfirmGoLogin}
        onSkip={preConfirmSkip}
      />
      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        orderMode
        initialMode={loginInitialMode}
        onGoogle={preConfirmGoGoogle}
        googleBusy={preConfirmGoogleLoading}
        onAuthSuccess={() => {
          setShowLoginModal(false);
          submitOrderNow();
        }}
      />
      <PolicyModal
        open={policyModalOpen}
        onClose={() => setPolicyModalOpen(false)}
        onAgreeAndConfirm={policyAgreeAndConfirm}
      />
    </>
  );
}
