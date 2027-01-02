import { slidingWindowLimit, getClientIp } from '@/lib/limiter';
import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from '@/lib/supabase/middleware';
import { STATIC_ORIGIN } from '@/lib/staticUrl';
import { productsPath } from '@/lib/productsPath';

// INTENTIONAL: এই ফাইল `proxy.ts`-এ মাইগ্রেট করবেন না। Next 16 "middleware deprecated" warning দেয়, কিন্তু
// `proxy.ts` Node.js রানটাইমে চলে, আর @opennextjs/cloudflare-এ সেটা experimental/অসমর্থিত (Cloudflare Workers-এ
// হোস্টিং)। warning উপেক্ষা করাই ঠিক; OpenNext সমর্থন দিলে তখন মাইগ্রেট করা যাবে।

// 🛡️ ক্ষতিকর বট ও ভালনারেবিলিটি স্ক্যানার পাথ (সার্ভার ছোঁয়ার আগেই Edge-এ ব্লক)
const MALICIOUS_PROBE_REGEX = /\/(?:\.env|\.git|wp-admin|wp-login|xmlrpc|phpmyadmin|\.aws|eval-stdin|composer\.(?:json|lock)|package-lock\.json)/i;

// 🧹 জাঙ্ক-পাথ ফিল্টার (২০২৬-১১): `app/[...segments]` ক্যাচ-অল প্রতিটা অচেনা পাথে Supabase-এ গাইড-পেজ
// খোঁজে, তারপর ৪০৪ দেয় — আর সেই ৪০৪ ফলাফলও ISR ক্যাশে (Workers KV) লেখা হয় + নিজেকে HEAD পাঠিয়ে
// রিভ্যালিডেশন চলে। ভালনারেবিলিটি স্ক্যানার প্রতিদিন কয়েকশো আলাদা পাথ (/admin, /api/config,
// /settings...) ছুঁড়ে এভাবে KV-র দৈনিক লেখার কোটা (Free: ১,০০০/দিন) ও ১ GB স্টোরেজ ভরে ফেলছিল, ফলে
// আসল পেজ ক্যাশে বসতে পারত না। এই ফিল্টার সেই পাথগুলো পেজ-রেন্ডার, DB ও ক্যাশ ছোঁয়ার আগেই ৪০৪ দেয়।
//
// নিয়ম: পাথ হয় (ক) পরিচিত আসল রুট, নয়তো (খ) গাইড-পেজের আকৃতির — [prefix/]slug, যেখানে slug ছোট হাতের
// অক্ষর/সংখ্যা + অন্তত একটা হাইফেন (যেমন neon-light-bangladesh-guide), prefix ছোট হাতের অক্ষর/সংখ্যা/হাইফেন
// (compare, install, ideas, app-remote...)। নতুন গাইড-টেমপ্লেট/prefix যোগ করলে এই ফাইলে হাত দিতে হবে না।
// ⚠️ নতুন কোনো টপ-লেভেল রুট (app/xyz) যোগ করলে নিচের KNOWN_ROUTE_ROOTS-এ নামটা যোগ করতে হবে;
// নতুন /api/xyz রুট যোগ করলে KNOWN_API_ROOTS-এ।
const KNOWN_ROUTE_ROOTS = new Set([
  'account',
  'category',
  'checkout',
  'collection',
  'offers',
  'product',
  'products',
  'reset-password',
  'search',
  'track-order',
  'refund-policy',
  'privacy-policy',
  'shipping',
  'warranty',
  'terms',
  'guide',
  '_next',
  'cdn-cgi',
]);
const KNOWN_API_ROOTS = new Set([
  'bkash-unmatched-alert',
  'bkash-webhook',
  'build-id',
  'device-id',
  'cleanup-review-images',
  'game-score',
  'indexnow',
  'invoice',
  'lead',
  'live-products',
  'meta-capi',
  'order-email',
  'revalidate-catalog',
  'revalidate-guide',
  'search-index',
  'sla-alert',
  'upload-review-image',
  'verify-turnstile',
]);
// শুধু স্ট্যাটিক ফাইলের ফোল্ডার (public/) — ফাইল থাকলে ASSETS সরাসরি দেয়, Worker-এ পৌঁছায় না; পৌঁছালে মানে ফাইল নেই
const STATIC_ONLY_ROOTS = new Set(['.well-known', 'games', 'fonts', 'brands', 'email']);
const KNOWN_ROOT_FILES = new Set(['/robots.txt', '/sitemap.xml', '/manifest.webmanifest', '/llms.txt']);
const INDEXNOW_KEY_FILE_REGEX = /^\/[a-f0-9]{32}\.txt$/i;
const PRODUCT_SLUG_REGEX = /\d{1,18}$/; // ≤১৮ ডিজিট = lib/productData.ts-এর idFromSlug-এর সাথে মিল (bigint ওভারফ্লো ঠেকাতে)
const GUIDE_SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)+$/;
const GUIDE_PREFIX_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// দেখতে গাইড-স্লাগের মতো হলেও স্ক্যানারের চেনা প্রোব (/admin/api-tokens, /settings/api-keys, /server-status, /wp-json...)।
// ⚠️ এই দুটো হিউরিস্টিক: ভবিষ্যতে কোনো গাইডের prefix/স্লাগ ঠিক এই শব্দে শুরু করলে এখানে ছাড় দিতে হবে।
const JUNK_PREFIX_REGEX = /^(?:admin|administrator|settings|config|dashboard|debug|internal|private|backup|console|manager|swagger|graphql|actuator|litellm|flowise|nacos|jenkins|v\d+)$/;
const JUNK_SLUG_REGEX = /^(?:api|wp|server|admin|secret|credential|token|backup|config)-/;

function isJunkPath(pathname: string): boolean {
  if (pathname === '/') return false;
  if (KNOWN_ROOT_FILES.has(pathname) || INDEXNOW_KEY_FILE_REGEX.test(pathname)) return false;
  const segs = pathname.split('/').filter(Boolean);
  if (segs.length === 0) return false;
  const root = segs[0] ?? '';
  const second = segs[1] ?? '';
  if (root === 'api') return !(second !== '' && KNOWN_API_ROOTS.has(second));
  if (STATIC_ONLY_ROOTS.has(root)) return true;
  // 🛡️ প্রোডাক্ট URL (২০২৬-১১): আসল আকৃতি শুধু /product/<slug>, যেখানে slug শেষে আইডি-সংখ্যা (`নাম-৫` বা `5`)।
  // শেষে সংখ্যা নেই, বা বাড়তি সেগমেন্ট থাকলে (/product/foo, /product/a/b) পেজ-রেন্ডার/DB/ISR-ক্যাশ ছোঁয়ার আগেই ৪০৪ —
  // নইলে প্রতিটা আজেবাজে URL একটা করে ৪০৪ রেন্ডার ও ক্যাশ-এন্ট্রি বানাত। (শেষে সংখ্যাওয়ালা ভুল-নামের URL এখানে ছাড়
  // পায়; সেগুলো page.tsx-এ আসল স্লাগে ৩০৮ রিডাইরেক্ট হয়, কারণ আসল নাম জানতে ডাটাবেজ লাগে।)
  if (root === 'product') return segs.length !== 2 || second.length > 200 || !PRODUCT_SLUG_REGEX.test(second);
  if (KNOWN_ROUTE_ROOTS.has(root)) return false;
  if (segs.length === 1) return !GUIDE_SLUG_REGEX.test(root) || JUNK_SLUG_REGEX.test(root);
  if (segs.length === 2) {
    const slug = second;
    return !(GUIDE_PREFIX_REGEX.test(root) && GUIDE_SLUG_REGEX.test(slug)) || JUNK_PREFIX_REGEX.test(root) || JUNK_SLUG_REGEX.test(slug);
  }
  return true;
}

// 🌐 পরিচিত সার্চ-ইঞ্জিন/ক্রলার — এদের শুধু "পেজ" রেট-লিমিট থেকে ছাড় দেওয়া হয়
const KNOWN_SEARCH_BOT_UA_REGEX = /googlebot|bingbot|applebot|duckduckbot|yandexbot|baiduspider|slurp/i;

const AUTH_REFRESH_PATH_PREFIXES = ['/checkout', '/account', '/api/'];

// 🔒 ফিক্স (H4): আগে প্রতিটা /api/* রিকোয়েস্টেই Upstash Redis-এ একটা sliding-window চেক
// (রিড+রাইট) হতো — এমনকি এই নিচের রুটগুলোতেও, যেগুলো পাবলিক না, নিজস্ব সিক্রেট-কি/ওয়েবহুক-
// সিগনেচার দিয়ে আগে থেকেই সুরক্ষিত (শুধু bKash, Cloudflare cron, Supabase DB webhook কল করে)।
// এগুলোতে Redis-কল এখন স্কিপ — বাকি এজ-মেমরি রেট-লিমিট (checkEdgeRateLimit) তবুও চলে,
// তাই পুরোপুরি খোলা থাকছে না, শুধু প্রতি কলে Redis-খরচ বাদ যাচ্ছে।
const INTERNAL_SECRET_PROTECTED_API_PATHS = [
  '/api/bkash-webhook',
  '/api/bkash-unmatched-alert',
  '/api/revalidate-catalog',
  '/api/revalidate-guide',
  '/api/sla-alert',
  '/api/indexnow',
  '/api/order-email',
];

// 🆕 পাবলিক, সেশন-নিরপেক্ষ, ক্যাশ-করা ডেটার API — এগুলো লগইন/কুকি ব্যবহার করে না, তাই লগইন-করা
// ইউজারের প্রতিটি কলে Supabase Auth-এ `getUser()` রাউন্ড-ট্রিপ (updateSession) অযথা। রেট-লিমিট
// (Redis + এজ-মেমরি) আগের মতোই প্রযোজ্য — শুধু সেশন-রিফ্রেশ স্কিপ।
const SESSIONLESS_PUBLIC_API_PATHS = ['/api/live-products', '/api/search-index', '/api/device-id', '/api/build-id'];

// 🛡️ রিকোয়েস্ট-সেভিং (২০২৬-১১): /api/lead লগইন/কুকি ব্যবহার করে না (নিজের Redis রেট-লিমিট আছে) — তবু আগে প্রতি কলে
// Supabase Auth-এ `getUser()` রাউন্ড-ট্রিপ হতো (wall-time ১–২ সেকেন্ড)। শুধু সেশন-রিফ্রেশ স্কিপ; রেট-লিমিট আগের মতোই
// (Redis, middleware-এ — isPublicCachedApi-তে নয়, তাই এজ-মেমরির বদলে আগের পথেই থাকছে)।
const SESSIONLESS_WRITE_API_PATHS = ['/api/lead'];

function needsAuthRefresh(pathname: string): boolean {
  if (SESSIONLESS_PUBLIC_API_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return false;
  }
  if (SESSIONLESS_WRITE_API_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return false;
  }
  if (INTERNAL_SECRET_PROTECTED_API_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return false;
  }
  return AUTH_REFRESH_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(prefix)
  );
}

// 🛡️ এজ মেমোরি রেট লিমিট কনফিগ
const RATE_LIMIT_WINDOW_MS = 10 * 1000; // ১০ সেকেন্ডের উইন্ডো
const MAX_API_REQUESTS = 30;            // API রুটে ১০ সেকেন্ডে সর্বোচ্চ ৩০টি রিকোয়েস্ট
const MAX_PAGE_REQUESTS = 240;          // সাধারণ পেজে ১০ সেকেন্ডে সর্বোচ্চ ২৪০টি রিকোয়েস্ট (বাংলাদেশে মোবাইল অপারেটরের শেয়ার্ড IP-তে বৈধ ইউজার যেন ভুলে ব্লক না হয়)

const edgeRequestTracker = new Map<string, { count: number; resetAt: number }>();

function checkEdgeRateLimit(ip: string, isApiRoute: boolean): boolean {
  const now = Date.now();
  const limit = isApiRoute ? MAX_API_REQUESTS : MAX_PAGE_REQUESTS;
  const key = `${ip}:${isApiRoute ? 'api' : 'page'}`;

  // মেমোরি নিয়মিত পরিষ্কার রাখা
  if (edgeRequestTracker.size > 8000) {
    for (const [k, v] of edgeRequestTracker.entries()) {
      if (now > v.resetAt) edgeRequestTracker.delete(k);
    }
  }

  const record = edgeRequestTracker.get(key);

  if (!record || now > record.resetAt) {
    edgeRequestTracker.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }

  if (record.count >= limit) {
    return false;
  }

  record.count += 1;
  return true;
}

// পুরনো /products?cat=X&page=N লিংক → আসল পাথে স্থায়ী রিডাইরেক্ট (অন্য প্যারামিটার, যেমন utm/fbclid, থেকে যায়)।
// আগে এখানে রিরাইট হতো; তাতে Next.js-এর রাউটার পরের পেজের গঠন ভুল অনুমান করে ফাঁকা পেজ দেখাতে পারত।
const PRODUCTS_CAT_REGEX = /^[\p{L}\p{N}_ -]{1,60}$/u;
const PRODUCTS_PAGE_REGEX = /^\d{1,4}$/;
// বৈধ আকৃতি: [/category/<id>][/page/<২-৯৯৯৯>] — বাকি সব রেন্ডার/ক্যাশ ছোঁয়ার আগেই ৪০৪
const PRODUCTS_PATH_REGEX = /^\/products(\/category\/[^/]{1,200})?(\/page\/([2-9]|[1-9]\d{1,3}))?$/;

function legacyProductsUrl(request: NextRequest): URL | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null;
  const sp = request.nextUrl.searchParams;
  const catRaw = sp.get('cat');
  const pageRaw = sp.get('page');
  if (catRaw === null && pageRaw === null) return null;
  const cat = catRaw && PRODUCTS_CAT_REGEX.test(catRaw) ? catRaw : 'all';
  const page = pageRaw && PRODUCTS_PAGE_REGEX.test(pageRaw) ? Number(pageRaw) : 1;
  const url = new URL(request.url);
  url.pathname = productsPath(page, cat);
  url.searchParams.delete('cat');
  url.searchParams.delete('page');
  return url;
}

export async function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // ১. ক্ষতিকর বট স্ক্যানার ড্রপ
  if (MALICIOUS_PROBE_REGEX.test(pathname)) {
    return new NextResponse('Not Found', { status: 404 });
  }

  // ১ক. জাঙ্ক-পাথ (স্ক্যানারের আজেবাজে URL): পেজ-রেন্ডার/DB/ISR-ক্যাশ ছোঁয়ার আগেই ৪০৪ (ওপরের ব্যাখ্যা দেখুন)
  if (isJunkPath(pathname)) {
    return new NextResponse('Not Found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' },
    });
  }

  // ১খ. /products/...: /page/1 ও /category/all মূল ঠিকানায় যায়, ভুল আকৃতি ৪০৪
  if (pathname.startsWith('/products/')) {
    const clean = pathname.replace(/\/page\/1$/, '').replace(/\/category\/all(?=\/|$)/, '');
    if (clean !== pathname) {
      const url = new URL(request.url);
      url.pathname = clean;
      return NextResponse.redirect(url, 308);
    }
    if (!PRODUCTS_PATH_REGEX.test(pathname)) {
      return new NextResponse('Not Found', { status: 404, headers: { 'X-Robots-Tag': 'noindex' } });
    }
  }

  // ২. ক্লায়েন্ট আইপি এক্সট্র্যাক্ট (শেয়ার্ড ফাংশন, C5 ফিক্স) ও এজ রেট লিমিট যাচাই
  const clientIp = getClientIp(request.headers);
  const isApiRoute = pathname.startsWith('/api/');

  const userAgent = request.headers.get('user-agent') || '';
  const isKnownSearchBot = KNOWN_SEARCH_BOT_UA_REGEX.test(userAgent);
  const isReadMethod = request.method === 'GET' || request.method === 'HEAD';
  const shouldSkipRateLimit = isKnownSearchBot && !isApiRoute && isReadMethod && pathname !== '/search';

  // 🆕 পাবলিক, ক্যাশ-করা, শুধু-পড়ার API (/api/live-products, /api/search-index): Redis লাগবে না —
  // ইন-মেমরি লিমিটই যথেষ্ট (নিচে দেখুন)।
  const isPublicCachedApi =
    isApiRoute && SESSIONLESS_PUBLIC_API_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const isInternalSecretProtectedApi =
    isApiRoute && INTERNAL_SECRET_PROTECTED_API_PATHS.some((p) => pathname.startsWith(p));

  if (!shouldSkipRateLimit) {
    let blocked = false;
    let retryAfter = 10;
    if (isApiRoute && !isInternalSecretProtectedApi && !isPublicCachedApi) {
      const rl = await slidingWindowLimit(`mw:api:${clientIp}`, MAX_API_REQUESTS, RATE_LIMIT_WINDOW_MS / 1000);
      blocked = !rl.allowed;
      retryAfter = rl.retryAfterSec || 10;
    } else if (isInternalSecretProtectedApi || isPublicCachedApi) {
      // সিক্রেট-সুরক্ষিত internal রুট (H4) এবং পাবলিক ক্যাশ-করা শুধু-পড়ার API — ইন-মেমরি লিমিটই যথেষ্ট, Redis খরচ লাগবে না
      blocked = !checkEdgeRateLimit(clientIp, true);
    } else {
      // 🛡️ রিকোয়েস্ট-সেভিং (২০২৬-১০): আগে প্রতিটা পেজ/প্রিফেচ রিকোয়েস্টে Upstash Redis-এ একটা
      // নেটওয়ার্ক-কল হতো — প্রতি পেজ-ভিউতে বাড়তি দেরি + Upstash কোটা খরচ। পেজগুলো ISR-ক্যাশড ও
      // সস্তা; আর Worker-এর ভেতরের এই চেক রিকোয়েস্ট-কোটা বাঁচায়ও না (ব্লক হলেও Worker চলেছে ধরা হয়)।
      // তাই পেজে শুধু ইন-মেমরি লিমিট (Redis ব্যর্থ হলে আগেও এটাই ফলব্যাক ছিল)। আসল বট-ঠেকানো
      // Cloudflare ড্যাশবোর্ডের Rate Limiting রুল দিয়ে হয় — Worker-এর আগেই কাজ করে। Redis শুধু
      // লেখা/সংবেদনশীল /api/* রুটে থাকলো।
      blocked = !checkEdgeRateLimit(clientIp, false);
    }
    if (blocked) {
      return new NextResponse('Too many requests. Please slow down.', {
        status: 429,
        headers: {
          'Retry-After': String(retryAfter),
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }
  }

  // ৩. Supabase সেশন আপডেট
  const legacy = pathname === '/products' ? legacyProductsUrl(request) : null;
  let response: NextResponse;
  if (legacy) {
    response = NextResponse.redirect(legacy, 308);
  } else {
    response = needsAuthRefresh(pathname)
      ? await updateSession(request)
      : NextResponse.next({ request });
  }

  // ৪. সার্বিক সাইট সিকিউরিটি ও ক্লিকজ্যাকিং প্রোটেকশন হেডার
  response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');

  // 🛡️ HSTS
  response.headers.set(
    'Strict-Transport-Security',
    'max-age=63072000; includeSubDomains; preload'
  );

  // 🛡️ Content-Security-Policy (Cloudflare Insights + GA4 + Meta Pixel + Microsoft Clarity অনুমোদিত)
  // 🚀 static.vangcur.com (lib/staticUrl.ts): JS/CSS চাঙ্ক, ফন্ট ও ছবি এখান থেকে আসে — না যোগ করলে ব্রাউজার ব্লক করবে
  const so = STATIC_ORIGIN ? ` ${STATIC_ORIGIN}` : '';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${so} https://www.googletagmanager.com https://challenges.cloudflare.com https://static.cloudflareinsights.com https://connect.facebook.net https://www.clarity.ms https://scripts.clarity.ms`,
    `style-src 'self' 'unsafe-inline'${so} https://fonts.googleapis.com`,
    `img-src 'self' data: blob:${so} https://img.vangcur.com https://www.googletagmanager.com https://www.google-analytics.com https://*.google-analytics.com https://www.google.com https://www.facebook.com https://*.clarity.ms https://c.bing.com`,
    `font-src 'self'${so} https://fonts.gstatic.com data:`,
    `connect-src 'self'${so} https://*.supabase.co wss://*.supabase.co https://challenges.cloudflare.com https://static.cloudflareinsights.com https://www.googletagmanager.com https://api.open-meteo.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://stats.g.doubleclick.net https://www.google.com https://www.facebook.com https://connect.facebook.net https://*.clarity.ms https://c.bing.com`,
    "frame-src 'self' https://challenges.cloudflare.com https://www.googletagmanager.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    'upgrade-insecure-requests',
  ].join('; ');
  response.headers.set('Content-Security-Policy', csp);

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
