'use client';

import { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { lockBody, unlockBody } from '@/lib/bodyScrollLock';
import useHistoryModal from '@/lib/useHistoryModal';
import { useT } from '@/lib/i18n/useT';

interface PreConfirmLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLogin: () => void;
  onSkip: () => void;
}

const lineIcon = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

// সুবিধার লেখা: কোনো ছাড় বা ফ্রি ডেলিভারি যেন প্রতিশ্রুতি মনে না হয় (অফার থাকলে, শর্ত অনুযায়ী)।
const PERKS = [
  {
    key: 'track',
    icon: (
      <svg width="18" height="18" {...lineIcon}>
        <path d="M3 7h11v9H3zM14 10h4l3 3v3h-7" />
        <circle cx="7" cy="17.5" r="1.6" />
        <circle cx="17" cy="17.5" r="1.6" />
      </svg>
    ),
    bn: ['লাইভ অর্ডার ট্র্যাকিং ও মেমো', 'যেকোনো ডিভাইস থেকে অর্ডার ট্র্যাক ও মেমো সংরক্ষণ।'],
    en: ['Live order tracking and invoices', 'Track your order from any device and keep your invoices.'],
  },
  {
    key: 'offer',
    icon: (
      <svg width="18" height="18" {...lineIcon}>
        <path d="M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4z" />
        <path d="M14 8v1.5M14 11.5v1M14 14.5V16" />
      </svg>
    ),
    bn: ['অফার ও কুপন ছাড়', 'কোনো কুপন ছাড় বা ফ্রি ডেলিভারি অফার চালু থাকলে, শর্ত অনুযায়ী নিতে পারবেন।'],
    en: ['Offers and coupons', 'When a coupon or free delivery offer is running, you can use it subject to its terms.'],
  },
  {
    key: 'support',
    icon: (
      <svg width="18" height="18" {...lineIcon}>
        <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
        <path d="M4 14h3v5H6a2 2 0 0 1-2-2zM20 14h-3v5h1a2 2 0 0 0 2-2z" />
      </svg>
    ),
    bn: ['ভাষা পরিবর্তন ও দ্রুত সাপোর্ট', 'বাংলা/English মোড পরিবর্তন ও দ্রুত কাস্টমার কেয়ার সহায়তা।'],
    en: ['Language switch and quick support', 'Switch between Bangla and English and get quick customer care.'],
  },
];

export default function PreConfirmLoginModal({
  isOpen, onClose, onLogin, onSkip,
}: PreConfirmLoginModalProps) {
  const { lang } = useT();

  useHistoryModal(isOpen, onClose, 'pre-confirm-login-modal');

  useEffect(() => {
    if (!isOpen) return undefined;
    lockBody();
    return () => unlockBody();
  }, [isOpen]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[1200] flex items-center justify-center p-5">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.18 } }}
            transition={{ duration: 0.22, ease: [0.4, 0, 0.2, 1] }}
            className="fixed inset-0 bg-ink/55 backdrop-blur-[3px]"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 8, transition: { duration: 0.2, ease: [0.4, 0, 1, 1] } }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label={lang === 'en' ? 'Log in to secure your order and information' : 'আপনার তথ্য ও অর্ডার সুরক্ষার জন্য লগইন করুন'}
            className="sleek-scrollbar relative z-10 flex max-h-[calc(100dvh-1.5rem)] w-full max-w-[400px] flex-col overflow-y-auto overflow-x-hidden rounded-[28px] bg-white text-center shadow-sh3"
          >
            <div className="shrink-0 bg-gradient-to-br from-info to-brand-light px-6 pb-6 pt-6 [@media(max-height:760px)]:pb-5 [@media(max-height:760px)]:pt-5">
              <div className="mx-auto inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-body text-[11px] font-bold text-white ring-1 ring-white/30">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-300 animate-pulse" />
                <span>{lang === 'en' ? 'Currently Not Logged In' : 'আপনি এই মুহূর্তে আনলগইন অবস্থায় আছেন'}</span>
              </div>

              <h3 className="mt-3.5 text-balance font-body text-[19px] font-bold leading-snug text-white">
                {lang === 'en' ? 'To keep your order and information safe' : 'আপনার তথ্য ও অর্ডার সুরক্ষার জন্য'}
              </h3>

              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 500, damping: 25 }}
                onClick={onLogin}
                className="shimmer-sheen mt-3.5 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-white font-body text-[16px] font-extrabold text-info shadow-sh2"
              >
                <svg width="18" height="18" {...lineIcon} strokeWidth={2}>
                  <circle cx="12" cy="8" r="4" />
                  <path d="M5 20a7 7 0 0 1 14 0" />
                </svg>
                {lang === 'en' ? 'Log in' : 'লগইন করুন'}
              </motion.button>
            </div>

            <p className="shrink-0 text-balance px-7 pb-1 pt-5 font-body text-[12.5px] font-bold leading-relaxed text-muted [@media(max-height:760px)]:pt-4">
              {lang === 'en'
                ? 'Logging in or creating an account makes these easier:'
                : 'লগইন বা সাইন-আপ করলে কেনাকাটায় আপনার জন্য যা যা সহজ হবে'}
            </p>

            <ul className="shrink-0 divide-y divide-border-base px-6 text-left">
              {PERKS.map((perk) => {
                const [title, text] = lang === 'en' ? perk.en : perk.bn;
                return (
                  <li key={perk.key} className="flex items-start gap-3 py-3 [@media(max-height:760px)]:py-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-bg text-info">
                      {perk.icon}
                    </span>
                    <div className="min-w-0 flex-1 font-body">
                      <p className="text-[13.5px] font-bold leading-snug text-ink">{title}</p>
                      <p className="mt-0.5 text-[12px] leading-[1.55] text-muted">{text}</p>
                    </div>
                  </li>
                );
              })}
            </ul>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={onSkip}
              className="mx-6 mb-5 mt-3 min-h-[44px] shrink-0 rounded-full border border-border-base bg-white px-3 py-2 font-body text-[13px] font-bold text-ink/75 transition-colors hover:border-brand-light hover:bg-white hover:text-ink"
            >
              {lang === 'en' ? 'Skip & Place Order Directly →' : 'পরে করব, সরাসরি অর্ডার সম্পন্ন করুন →'}
            </motion.button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
