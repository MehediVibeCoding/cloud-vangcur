import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { preload, preconnect } from 'react-dom';
import './globals.css';
import { dmSans, hindSiliguri } from './fonts';
import GlobalOverlays from './components/GlobalOverlays';
import InAppBrowserNotice from './components/InAppBrowserNotice';
import KeyboardInsetFix from './components/KeyboardInsetFix';
import CleanTrackingUrl from './components/CleanTrackingUrl';
import BlankPageGuard from './components/BlankPageGuard';
import StaleTabReload from './components/StaleTabReload';
import StaleSessionReload from './components/StaleSessionReload';
import ProductNavOverlay from './components/ProductNavOverlay';
import Analytics from './components/Analytics';
import RegisterSW from './components/RegisterSW';
import { getServerLang } from '@/lib/i18n/getServerLang';
import { STATIC_ORIGIN, staticUrl } from '@/lib/staticUrl';
import MotionProvider from '@/app/components/MotionProvider';
import DialogFocusTrap from '@/app/components/DialogFocusTrap';
import DesktopFx from '@/app/components/DesktopFx';
import { INTRO_GATE_SCRIPT } from '@/lib/introGate';

const SITE_URL = 'https://vangcur.com';

// 📱 ইন-অ্যাপ ব্রাউজারের (TikTok/Facebook/Messenger … Android WebView) ফন্ট-স্কেল ঠিক করার স্ক্রিপ্ট।
// সমস্যা: Android WebView ফোনের Settings → Font size অনুযায়ী সব লেখা বড়/ছোট করে দেয় (CSS text-size-adjust
// এটা আটকায় না), Chrome করে না। ফলে TikTok-এ লেখা Chrome-এর চেয়ে বড় দেখাত।
// সমাধান: শুরুতেই (প্রথম পেইন্টের আগে) একটা অদৃশ্য লেখা মেপে দেখি WebView কতটা বড়/ছোট করছে, তারপর
// `--text-scale` (= ১ ÷ অনুপাত) বসাই। postcss-font-scale.js build-এ সব font-size কে `calc(মান * var(--text-scale, 1))`
// করে রেখেছে, তাই শুধু লেখা Chrome-এর মাপে ফিরে আসে — padding/gap/ছবি/বাটন একটুও বদলায় না।
//  - শুধু Android ইন-অ্যাপ ব্রাউজারে চলে। Chrome/Samsung Internet/Safari-তে কিছুই করে না (ইউজারের নিজের
//    ফন্ট পছন্দ নষ্ট না করতে)। অনুপাত ১-এর কাছাকাছি (±৩%) হলেও কিছু করে না।
//  - মাপ নেয় আসল রেন্ডার করা চওড়া (getBoundingClientRect) বনাম canvas.measureText (canvas WebView-এর
//    text-zoom-এ প্রভাবিত হয় না) — computed font-size-এর ওপর ভরসা করে না।
//  - বসানোর পর rem পথে আবার মেপে যাচাই করে (একবার সংশোধন)। তাও না মিললে ফিক্স তুলে নেয় → সাইট আগের মতোই।
//  - যেকোনো গোলমালে (try/catch) চুপচাপ কিছু না করে ফিরে যায়।
const WEBVIEW_TEXT_SCALE_SCRIPT = String.raw`(function(){try{
var ua=navigator.userAgent||'';
if(!/Android/i.test(ua))return;
if(!(/;\s*wv\)/i.test(ua)||/FBAN|FBAV|FB_IAB|FB4A|Instagram|Messenger|musical_ly|TikTok|Bytedance|Snapchat|Line\/|LinkedInApp|Twitter|Pinterest|MicroMessenger|Telegram|Viber|GSA\//i.test(ua)))return;
var root=document.documentElement;
var ctx=document.createElement('canvas').getContext('2d');
if(!ctx)return;
var TXT='mmmmmmmmmmmmmmmm';
ctx.font='100px sans-serif';
var base=ctx.measureText(TXT).width;
if(!base)return;
function probe(size){
var p=document.createElement('span');
p.setAttribute('aria-hidden','true');
p.style.cssText='position:absolute;left:-9999px;top:0;visibility:hidden;white-space:nowrap;font-family:sans-serif;font-weight:400;font-style:normal;letter-spacing:0;font-kerning:none;line-height:1;font-size:'+size+';';
p.textContent=TXT;
root.appendChild(p);
var w=p.getBoundingClientRect().width;
root.removeChild(p);
return w/base;
}
function clamp(v){return Math.min(Math.max(v,0.5),1.2);}
var z=probe('100px');
if(!isFinite(z)||z<=0||Math.abs(z-1)<0.03)return;
var s=clamp(1/z);
root.style.setProperty('--text-scale',String(s));
var q=probe('calc(6.25rem * var(--text-scale, 1))');
if(isFinite(q)&&q>0&&Math.abs(q-1)>0.03){
s=clamp(s/q);
root.style.setProperty('--text-scale',String(s));
q=probe('calc(6.25rem * var(--text-scale, 1))');
}
if(!isFinite(q)||Math.abs(q-1)>0.1){root.style.removeProperty('--text-scale');return;}
root.setAttribute('data-text-scale',s.toFixed(3));
}catch(e){}})();`;

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getServerLang();
  const title = 'Vangcur';
  const description = lang === 'en'
    ? 'Vangcur — Gadgets, RGB Lights, Crystal Items & Accessories'
    : 'ভাঙচুর — গ্যাজেট, RGB লাইট, ক্রিস্টাল আইটেম ও অ্যাক্সেসরিজ';

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: title,
      template: '%s | Vangcur',
    },
    description,
    manifest: '/manifest.webmanifest',
    icons: {
      icon: '/icon-192.png',
      shortcut: '/icon-192.png',
      apple: '/apple-touch-icon.png',
    },
    openGraph: {
      type: 'website',
      url: SITE_URL,
      title,
      description,
      siteName: 'Vangcur',
      images: [{ url: '/og-image-v2.jpg', width: 1200, height: 630, alt: 'Vangcur' }],
      locale: lang === 'en' ? 'en_US' : 'bn_BD',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: ['/og-image-v2.jpg'],
    },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  minimumScale: 1,
  userScalable: true,
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const lang = await getServerLang();
  // বাংলা সংখ্যার (০-৯) ফন্ট নিজের সার্ভারে (৩.৮ KB) — আগে Google Fonts থেকে দুই ধাপে আসত
  // (preconnect → css → woff2) এবং JS দিয়ে দেরিতে সক্রিয় হতো। এখন @font-face (globals.css) আর এই
  // preload একসাথে: ডিজিট প্রথম পেইন্টেই সঠিক ফন্টে আসে। `preload()` (react-dom) <head> এর শুরুতে
  // একটাই লিংক বসায়; JSX এ <link rel="preload"> লিখলে React সেটা দুবার (hoist + জায়গামতো) দেয়।
  // 🚀 স্ট্যাটিক ফাইল আলাদা হোস্টে (lib/staticUrl.ts): ব্রাউজার যেন HTML পড়তেই সংযোগ খুলে রাখে। দুটো লাগে —
  // ফন্ট CORS-মোডে আসে (আলাদা সংযোগ-পুল), স্ক্রিপ্ট/CSS/ছবি সাধারণ মোডে। হোস্ট না থাকলে (dev) কিছুই বসে না।
  if (STATIC_ORIGIN) {
    preconnect(STATIC_ORIGIN);
    preconnect(STATIC_ORIGIN, { crossOrigin: 'anonymous' });
  }
  // ⚠️ CSS (static হোস্ট) ঠিক এই ঠিকানা থেকেই ফন্ট আনে; preload অন্য হোস্টে গেলে ফন্ট দুবার নামে ও preload নষ্ট হয়।
  preload(staticUrl('/fonts/noto-sans-bengali-digits-v1.woff2'), {
    as: 'font',
    type: 'font/woff2',
    crossOrigin: 'anonymous',
  });
  const rawGtmId = process.env.NEXT_PUBLIC_GTM_ID;
  const gtmId = rawGtmId && /^GTM-[A-Za-z0-9]{4,12}$/.test(rawGtmId) ? rawGtmId : null;
  let supabaseOrigin: string | null = null;
  try {
    supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL
      ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
      : null;
  } catch {
    supabaseOrigin = null;
  }

  return (
    <html
      lang={lang}
      suppressHydrationWarning
      className={`${dmSans.variable} ${hindSiliguri.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: WEBVIEW_TEXT_SCALE_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: INTRO_GATE_SCRIPT }} />
        <Script
          id="theme-flicker-guard"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var k='vc_theme',t=null;var u=null;try{u=window.localStorage.getItem('vc_user');}catch(e){}if(u&&u!=='null'){var m=document.cookie.match(new RegExp('(?:^|; )'+k+'=([^;]*)'));if(m)t=decodeURIComponent(m[1]);if(t!=='dark'&&t!=='light'){try{t=window.localStorage.getItem(k);}catch(e){}}}if(t==='dark'){document.documentElement.classList.add('dark');document.documentElement.style.colorScheme='dark';}else{document.documentElement.style.colorScheme='light';}}catch(e){}})();`,
          }}
        />
        {/* 🐢 পারফরম্যান্স ফিক্স (audit): PageSpeed নিজেই এই preconnect suggest করেছিল
            (~310ms LCP savings) — About/Footer সেকশনের Realtime সাবস্ক্রিপশন ও
            বিভিন্ন ক্লায়েন্ট কম্পোনেন্ট সরাসরি ব্রাউজার থেকে Supabase-এ কানেক্ট করে,
            এতদিন তার জন্য আলাদা preconnect ছিল না। */}
        {supabaseOrigin && (
          <>
            <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" />
            <link rel="dns-prefetch" href={supabaseOrigin} />
          </>
        )}
        {/* 🐢 পারফরম্যান্স ফিক্স (PageSpeed অডিট): GTM (gtm.js, 176.8 KiB — সবচেয়ে বড়
            একক স্ক্রিপ্ট) আগে এখানে afterInteractive দিয়ে সরাসরি লোড হতো, কোনো
            deferral ছাড়াই। এখন এটা GA4/Clarity/Meta Pixel-এর মতোই Analytics.tsx-এ
            সরিয়ে একই idle/interaction-deferred loader ব্যবহার করে — dataLayer আগে
            থেকেই lib/analytics.ts-এর pushToDataLayer() নিজে window.dataLayer = []
            দিয়ে initialize করে, তাই GTM দেরিতে লোড হলেও আগে পুশ করা ইভেন্টগুলো
            হারায় না (GTM লোড হওয়ার সময় বিদ্যমান dataLayer array প্রসেস করে —
            standard lazy-GTM প্যাটার্ন)। */}
      </head>
      <body className="min-h-screen bg-white font-body text-ink antialiased [font-size:1rem] dark:bg-[#0B111E] dark:text-[#F8FAFC]">
        {gtmId && (
          <noscript>
            <iframe
              title="GTM"
              src={`https://www.googletagmanager.com/ns.html?id=${gtmId}`}
              height="0"
              width="0"
              style={{ display: 'none', visibility: 'hidden' }}
            />
          </noscript>
        )}
        <div
          aria-hidden="true"
          className="fixed inset-0 -z-10 bg-gradient-to-b from-brand-bg via-[#DCEBFD] to-white dark:from-[#090D16] dark:via-[#0F172A] dark:to-[#0B0F19]"
        />
        <MotionProvider>
        {children}
        <Analytics />
        <StaleTabReload />
        <BlankPageGuard />
        <StaleSessionReload />
        <ProductNavOverlay />
        <GlobalOverlays />
        <InAppBrowserNotice />
        <KeyboardInsetFix />
        <CleanTrackingUrl />
        <RegisterSW />
        <DialogFocusTrap />
        <DesktopFx />
        </MotionProvider>
      </body>
    </html>
  );
}
