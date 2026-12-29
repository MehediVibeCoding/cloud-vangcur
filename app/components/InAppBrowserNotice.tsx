'use client';

import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/lib/i18n/useT';
import { getHandoffHref } from '@/lib/trackingUrl';

/**
 * InAppBrowserNotice
 * ─────────────────────────────────────────────────────────────────────
 * TikTok / Messenger / Facebook / Instagram / YouTube ইত্যাদির ইন-অ্যাপ ব্রাউজারে সাইট খুললে ছোট একটা
 * পপআপ: "আপনি এখন ইন-অ্যাপ ব্রাউজারে আছেন, ক্রোমে খুলুন"। বাটনে সরাসরি ক্রোমে খোলে।
 *
 * ⚠️ TikTok-এ এই পপআপ দেখানো হয় না (ইচ্ছাকৃত): TikTok-এর ভেতর থেকে Chrome-এ খোলার ইন্টেন্ট "Action can't be completed"
 *    দেখায়, আর TikTok-এর ইউজাররা নিজেই "Open in browser" চেনে।
 *  - "ক্রোমে খুলুন"/"লিংক কপি" ট্র্যাকিংসহ আসল URL পাঠায় (lib/trackingUrl.ts), কারণ ওই পেজের URL
 *    CleanTrackingUrl পরিষ্কার করে ফেলে থাকতে পারে।
 *
 * ⚠️ নিরাপত্তা-নিয়ম:
 *  - শুধু নিশ্চিতভাবে চেনা ইন-অ্যাপ ব্রাউজারে দেখায়। সাধারণ Chrome (Android/iOS), Safari, Samsung Internet,
 *    Firefox, Edge — কোনোটাতেই দেখায় না। সন্দেহ হলে দেখায় না।
 *  - একবার বন্ধ ("পরে") করলে sessionStorage-এ চিহ্ন থাকে — ব্রাউজার/ইন-অ্যাপ ট্যাব পুরো বন্ধ না করা পর্যন্ত আর দেখায় না।
 *  - history/useHistoryModal ব্যবহার করে না, তাই ব্যাক-বাটন বা অন্য মডালের সাথে কোনো সংঘর্ষ নেই।
 */

const DISMISS_KEY = 'vc_iab_dismissed';
const SHOW_DELAY_MS = 1200;

type Platform = 'android' | 'ios';

function detectInAppBrowser(): Platform | null {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent || '';

  // TikTok-এ পপআপ নয়
  if (/musical_ly|TikTok|Bytedance|trill/i.test(ua)) return null;

  // আসল ব্রাউজারগুলো কখনোই নয়
  if (/CriOS|FxiOS|EdgiOS|OPiOS|SamsungBrowser|EdgA\/|OPR\/|Firefox\//i.test(ua)) return null;

  const isAndroid = /Android/i.test(ua);
  const isIOS = /iPhone|iPad|iPod/i.test(ua);

  // পরিচিত অ্যাপের নিজস্ব মার্কার
  const appMarker =
    /FBAN|FBAV|FB_IAB|FBIOS|FB4A|Instagram|Messenger|musical_ly|TikTok|Bytedance|Snapchat|Line\/|LinkedInApp|Twitter|Pinterest|MicroMessenger|Telegram|Viber|GSA\//i;

  if (isAndroid) {
    // "; wv)" = Android WebView (ইন-অ্যাপ ব্রাউজার, যেমন YouTube/TikTok)
    if (/;\s*wv\)/i.test(ua) || appMarker.test(ua)) return 'android';
    return null;
  }
  if (isIOS) {
    if (appMarker.test(ua)) return 'ios';
    // iOS WKWebView ইন-অ্যাপ ব্রাউজারে UA-তে "Safari/" থাকে না (আসল Safari-তে থাকে)
    if (/Mobile\//.test(ua) && !/Safari\//.test(ua)) return 'ios';
    return null;
  }
  return null;
}

function androidChromeIntent(): string {
  const href = getHandoffHref();
  const { host, pathname, search, hash } = new URL(href);
  const fallback = encodeURIComponent(href);
  return `intent://${host}${pathname}${search}${hash}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${fallback};end`;
}

function iosChromeUrl(): string {
  const { host, pathname, search, hash } = new URL(getHandoffHref());
  return `googlechromes://${host}${pathname}${search}${hash}`;
}

export default function InAppBrowserNotice() {
  const { lang } = useT();
  const en = lang === 'en';
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = sessionStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      dismissed = false;
    }
    if (dismissed) return undefined;
    const found = detectInAppBrowser();
    if (!found) return undefined;
    const timer = window.setTimeout(() => {
      setPlatform(found);
      setVisible(true);
    }, SHOW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const dismiss = useCallback(() => {
    setVisible(false);
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const openInChrome = () => {
    try {
      window.location.href = platform === 'ios' ? iosChromeUrl() : androidChromeIntent();
    } catch {
      // ignore
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(getHandoffHref());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ক্লিপবোর্ড বন্ধ থাকলে চুপচাপ উপেক্ষা
    }
  };

  if (!visible || !platform) return null;

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label={en ? 'Open in Chrome' : 'ক্রোমে খুলুন'}
      className="fixed inset-x-3 bottom-3 z-[1250] mx-auto max-w-[460px] rounded-[14px] border border-brand-light/30 bg-white p-4 font-body shadow-sh3 dark:bg-[#0F172A] dark:text-[#F8FAFC]"
    >
      <p className="text-[13.5px] font-bold leading-snug text-ink dark:text-[#F8FAFC]">
        {en
          ? 'You are viewing this site inside an app browser.'
          : 'আপনি এখন একটি অ্যাপের ভেতরের ব্রাউজারে আছেন।'}
      </p>
      <p className="mt-1 text-[12.5px] leading-snug text-slate-600 dark:text-slate-300">
        {en
          ? 'For the best experience and a safe checkout, please open this site in your default browser (Chrome).'
          : 'সবচেয়ে ভালো অভিজ্ঞতা ও নিরাপদ অর্ডারের জন্য দয়া করে আপনার ডিফল্ট ব্রাউজার ক্রোমে খুলুন।'}
      </p>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={openInChrome}
          className="flex-1 rounded-full bg-brand-light px-4 py-2.5 text-[13px] font-extrabold text-white shadow-xs transition hover:bg-brand-light-hover active:scale-[0.97]"
        >
          {en ? 'Open in Chrome' : 'ক্রোমে খুলুন'}
        </button>
        {platform === 'ios' && (
          <button
            type="button"
            onClick={copyLink}
            className="rounded-full border border-brand-light/40 px-3.5 py-2.5 text-[12.5px] font-bold text-brand-light transition active:scale-[0.97]"
          >
            {copied ? (en ? 'Copied' : 'কপি হয়েছে') : en ? 'Copy link' : 'লিংক কপি'}
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          className="rounded-full px-3 py-2.5 text-[12.5px] font-bold text-slate-500 transition hover:text-slate-700 active:scale-[0.97] dark:text-slate-300"
        >
          {en ? 'Later' : 'পরে'}
        </button>
      </div>
      {platform === 'ios' && (
        <p className="mt-2 text-[11.5px] leading-snug text-slate-500 dark:text-slate-400">
          {en
            ? 'If Chrome does not open, tap the menu (⋯ or share icon) and choose "Open in Safari", or paste the copied link in your browser.'
            : 'ক্রোম না খুললে মেনু (⋯ বা শেয়ার আইকন) থেকে "Safari-তে খুলুন" বেছে নিন, অথবা কপি করা লিংক ব্রাউজারে পেস্ট করুন।'}
        </p>
      )}
    </div>
  );
}
