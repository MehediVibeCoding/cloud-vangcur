/**
 * বিজ্ঞাপন/ট্র্যাকিং প্যারামিটার (fbclid, gclid, ttclid, utm_* …) নিয়ে হেল্পার।
 *
 * কেন আছে: ফেসবুক/টিকটক/গুগল বিজ্ঞাপন থেকে ঢুকলে URL-এ লম্বা প্যারামিটার জোড়া থাকে। ট্র্যাকারগুলো
 * (Meta Pixel, GA4, GTM) পেজ লোডের সময় ওগুলো একবার পড়ে নেয় — তারপর আর দরকার নেই, কিন্তু URL-এ
 * থেকে গিয়ে দেখতে বাজে লাগে আর লিংক কপি/শেয়ারে ঝামেলা করে। CleanTrackingUrl কম্পোনেন্ট ট্র্যাকার পড়া
 * শেষ হলে এগুলো সরায়।
 *
 * ⚠️ সরানোর আগে আসল URL sessionStorage-এ রাখা হয়, কারণ InAppBrowserNotice ("ক্রোমে খুলুন") পুরো URL
 * Chrome-এ পাঠায় — না পাঠালে Chrome-এ আর বিজ্ঞাপনের অ্যাট্রিবিউশন (fbclid/gclid) থাকত না।
 */

const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'gbraid',
  'wbraid',
  'ttclid',
  'msclkid',
  'twclid',
  'igshid',
  'igsh',
]);

export const ORIGINAL_URL_KEY = 'vc_orig_url';

function isTrackingKey(key: string): boolean {
  const k = key.toLowerCase();
  return TRACKING_PARAMS.has(k) || k.startsWith('utm_');
}

/** প্যারামিটার সরানো পাথ (path + query + hash)। সরানোর মতো কিছু না থাকলে null। */
export function cleanedPath(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const keys = Array.from(new Set(Array.from(url.searchParams.keys())));
  const toRemove = keys.filter(isTrackingKey);
  if (toRemove.length === 0) return null;
  toRemove.forEach((k) => url.searchParams.delete(k));
  return `${url.pathname}${url.search}${url.hash}`;
}

/** পরিষ্কার করার আগে আসল URL মনে রাখে (শুধু একই পাথের জন্য কাজে লাগে)। */
export function rememberOriginalUrl(): void {
  try {
    window.sessionStorage.setItem(
      ORIGINAL_URL_KEY,
      JSON.stringify({ path: window.location.pathname, href: window.location.href }),
    );
  } catch {
    // sessionStorage বন্ধ থাকলে চুপচাপ উপেক্ষা
  }
}

/**
 * "ক্রোমে খুলুন" / "লিংক কপি"-র জন্য ঠিকানা: এই পেজে ঢোকার সময়কার আসল URL (ট্র্যাকিংসহ), না থাকলে বা
 * ইউজার অন্য পেজে চলে গেলে বর্তমান URL।
 */
export function getHandoffHref(): string {
  try {
    const raw = window.sessionStorage.getItem(ORIGINAL_URL_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as { path?: string; href?: string };
      if (
        saved.href &&
        saved.path === window.location.pathname &&
        new URL(saved.href).origin === window.location.origin
      ) {
        return saved.href;
      }
    }
  } catch {
    // ignore
  }
  return window.location.href;
}
