'use client';

import { useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { usePathname } from 'next/navigation';

// 📊 GA4 + Microsoft Clarity + Meta Pixel লোডার।
// - প্রতিটা ট্র্যাকার শুধু তখনই লোড হয় যখন তার NEXT_PUBLIC_* আইডি সেট করা আছে।
// - সব স্ক্রিপ্ট `afterInteractive` — পেজ রেন্ডার আটকায় না।
// - SPA নেভিগেশনে GA4 (Enhanced Measurement) ও Meta Pixel নিজেই pushState ধরে PageView পাঠায়,
//   Clarity-ও নিজে হ্যান্ডেল করে — তাই এখানে আলাদা রাউট-ট্র্যাকিং কোড নেই (ডাবল গণনা এড়াতে)।
// - মালিকের নিজের ভিজিট বাদ দিতে: ব্রাউজারে একবার `https://vangcur.com/?notrack=1` খুলুন
//   (আবার চালু করতে `?notrack=0`)। তখন কোনো ট্র্যাকার লোড হবে না।

const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
const CLARITY_ID = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID;
const PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID;
const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID;

const NO_TRACK_KEY = 'vc_notrack'; // lib/analytics.ts-এর সাথে একই কী

// আইডি স্ক্রিপ্ট স্ট্রিংয়ে বসানোর আগে সেফ ফরম্যাট যাচাই
const safeGa = GA_ID && /^[A-Za-z0-9-]{4,30}$/.test(GA_ID) ? GA_ID : null;
const safeClarity = CLARITY_ID && /^[a-z0-9]{4,20}$/i.test(CLARITY_ID) ? CLARITY_ID : null;
const safePixel = PIXEL_ID && /^\d{6,20}$/.test(PIXEL_ID) ? PIXEL_ID : null;
// 🔒 পারফরম্যান্স ফিক্স: GTM আগে app/layout.tsx-এ afterInteractive দিয়ে সরাসরি
// লোড হতো (treemap-এ সবচেয়ে বড় একক ফাইল, 176.8 KiB) — এখন এখানে বাকি
// ট্র্যাকারদের মতোই deferred, তাই প্রথম পেইন্ট/LCP-এর সাথে প্রতিযোগিতা করে না।
const safeGtm = GTM_ID && /^GTM-[A-Za-z0-9]{4,12}$/.test(GTM_ID) ? GTM_ID : null;

// 🐢 প্রথম লোডে ট্র্যাকাররা হিরো ইমেজ/ফন্টের সাথে ব্যান্ডউইথ ও মেইন-থ্রেড ভাগ করে নেয় বলে
// LCP দেরি করে। তাই এগুলো তখনই লোড হয় যখন ইউজার প্রথম ইন্টারঅ্যাক্ট করে (স্ক্রল/ট্যাপ/মুভ),
// অথবা পেজ আইডল হয়ে যায়, অথবা একটা ছোট টাইমআউট পার হয় — যেটা আগে ঘটে।
// INTENTIONAL: LCP/INP-র জন্য ট্র্যাকার দেরিতে লোড হয় (১–২ সেকেন্ডে বাউন্স করা ভিজিটর মিস হওয়ার ট্রেড-অফ জেনেই)।
const TRACKER_IDLE_DELAY_MS = 3500;

// 🔒 ব্যক্তিগত তথ্যের পেজ (ইনভয়েস, অর্ডার স্ট্যাটাস, আমার অ্যাকাউন্ট/অর্ডার, অর্ডার ট্র্যাক, পাসওয়ার্ড রিসেট):
// এখানে নাম/ফোন/ঠিকানা/টোকেন পর্দায় বা URL-এ থাকতে পারে। তাই এই পেজগুলোতে ট্র্যাকার থামানো থাকে,
// এসব পেজ ছাড়ার পর আবার চালু হয়। (Purchase ইভেন্ট শুধু /checkout পেজ থেকে যায় — সেটা এখানে পড়ে না।)
const PRIVATE_PATHS = ['/checkout/invoice', '/checkout/status', '/checkout/success', '/account', '/track-order', '/reset-password'];

function isPrivatePath(p: string | null): boolean {
  if (!p) return false;
  return PRIVATE_PATHS.some((x) => p === x || p.startsWith(`${x}/`));
}

// window-এ ট্র্যাকারের ফাংশনগুলো (থাকতেও পারে, না-ও পারে) — টাইপ-নিরাপদ ভাবে ব্যবহারের জন্য
type TrackerWindow = {
  fbq?: (...args: unknown[]) => void;
  gtag?: (...args: unknown[]) => void;
  clarity?: (...args: unknown[]) => void;
  dataLayer?: unknown[];
  [key: string]: unknown;
};

function updateGtmConsent(w: TrackerWindow, state: 'granted' | 'denied'): void {
  if (!safeGtm) return;
  const consent = {
    analytics_storage: state,
    ad_storage: state,
    ad_user_data: state,
    ad_personalization: state,
  };
  if (typeof w.gtag === 'function') w.gtag('consent', 'update', consent);
  w.dataLayer = Array.isArray(w.dataLayer) ? w.dataLayer : [];
  w.dataLayer.push({ event: 'vc_consent_update', ...consent });
}

function pauseTrackers(): void {
  const w = window as unknown as TrackerWindow;
  try { if (safeGa) w[`ga-disable-${safeGa}`] = true; } catch { /* ignore */ }
  try { w.fbq?.('consent', 'revoke'); } catch { /* ignore */ }
  try { w.clarity?.('stop'); } catch { /* ignore */ }
  try { updateGtmConsent(w, 'denied'); } catch { /* ignore */ }
}

function resumeTrackers(): void {
  const w = window as unknown as TrackerWindow;
  try { if (safeGa) w[`ga-disable-${safeGa}`] = false; } catch { /* ignore */ }
  try { w.fbq?.('consent', 'grant'); } catch { /* ignore */ }
  try { w.clarity?.('start'); } catch { /* ignore */ }
  try { updateGtmConsent(w, 'granted'); } catch { /* ignore */ }
  // ব্যক্তিগত পেজ থেকে বেরিয়ে আসা পেজের PageView বন্ধ থাকা অবস্থায় হারিয়ে গিয়েছিল — এখন একবার পাঠানো হচ্ছে
  try { w.gtag?.('event', 'page_view'); } catch { /* ignore */ }
  try { w.fbq?.('track', 'PageView'); } catch { /* ignore */ }
}

export default function Analytics() {
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const pathname = usePathname();
  const blocked = isPrivatePath(pathname);
  const loadedRef = useRef(false);
  const wasBlockedRef = useRef(false);

  useEffect(() => {
    if (enabled && ready && !blocked) loadedRef.current = true;
  }, [enabled, ready, blocked]);

  useEffect(() => {
    if (blocked) {
      wasBlockedRef.current = true;
      pauseTrackers();
    } else if (wasBlockedRef.current) {
      wasBlockedRef.current = false;
      resumeTrackers();
    }
  }, [blocked]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const flag = params.get('notrack');
      if (flag === '1') window.localStorage.setItem(NO_TRACK_KEY, '1');
      if (flag === '0') window.localStorage.removeItem(NO_TRACK_KEY);
      setEnabled(window.localStorage.getItem(NO_TRACK_KEY) !== '1');
    } catch {
      setEnabled(true);
    }
  }, []);

  useEffect(() => {
    if (!enabled || ready) return;

    let settled = false;
    const markReady = () => {
      if (settled) return;
      settled = true;
      setReady(true);
    };

    const interactionEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'touchstart',
      'keydown',
      'scroll',
      'mousemove',
    ];
    interactionEvents.forEach((evt) =>
      window.addEventListener(evt, markReady, { once: true, passive: true })
    );

    const win = window as typeof window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const idleId = win.requestIdleCallback
      ? win.requestIdleCallback(markReady, { timeout: TRACKER_IDLE_DELAY_MS })
      : null;
    const timeoutId = window.setTimeout(markReady, TRACKER_IDLE_DELAY_MS);

    return () => {
      interactionEvents.forEach((evt) => window.removeEventListener(evt, markReady));
      window.clearTimeout(timeoutId);
      if (idleId !== null && win.cancelIdleCallback) win.cancelIdleCallback(idleId);
    };
  }, [enabled, ready]);

  if (!enabled || !ready) return null;
  // ব্যক্তিগত পেজে সরাসরি ঢুকলে (এখনো কিছু লোড হয়নি) ট্র্যাকার লোডই করা হয় না
  if (blocked && !loadedRef.current) return null;

  return (
    <>
      {safeGtm && (
        <Script
          id="gtm-script"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${safeGtm}');`,
          }}
        />
      )}

      {safeGa && (
        <>
          <Script src={`https://www.googletagmanager.com/gtag/js?id=${safeGa}`} strategy="afterInteractive" />
          <Script
            id="ga4-init"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${safeGa}');`,
            }}
          />
        </>
      )}

      {safeClarity && (
        <Script
          id="clarity-init"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${safeClarity}");`,
          }}
        />
      )}

      {safePixel && (
        <Script
          id="meta-pixel-init"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${safePixel}');fbq('track','PageView');`,
          }}
        />
      )}
    </>
  );
}
