import type { SupabaseClient } from '@supabase/supabase-js';
import { checkOrderServiceUp } from '@/lib/checkoutData';

/**
 * কাস্টমারের ইন্টারনেট সমস্যা আর আমাদের সার্ভিস সমস্যা আলাদা করা।
 *  - offline     : ফোনে ইন্টারনেটই নেই (navigator.onLine বা আমাদের সাইটেও পৌঁছানো যাচ্ছে না)
 *  - unreachable : ফোন "অনলাইন" বলছে, কিন্তু আমাদের সাইটে পৌঁছানো যাচ্ছে না (ধীর/অস্থির নেট, অথবা আমাদের পুরো সাইট বন্ধ —
 *                  দুটো আলাদা করা যায় না, তাই বারবার হলে WhatsApp-ও দেখানো হয়)
 *  - service_down: সাইটে পৌঁছানো যাচ্ছে, কিন্তু ডাটাবেজ/সার্ভিস সাড়া দিচ্ছে না (আমাদের সমস্যা)
 */
export type NetVerdict = 'up' | 'offline' | 'unreachable' | 'service_down';

/** আমাদের নিজের সাইটে ছোট একটা অনুরোধ — উত্তর এলে true */
export async function probeOwnOrigin(timeoutMs = 8000): Promise<boolean> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    const res = await fetch(`/api/build-id?probe=${Date.now()}`, {
      cache: 'no-store',
      signal: controller?.signal,
    });
    return res.status < 500;
  } catch {
    return false;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function browserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/** ব্যর্থতার ধরন চেনা (ইন্টারনেট ঠিক থাকলে 'service_down') */
export async function classifyFailure(): Promise<Exclude<NetVerdict, 'up'>> {
  if (browserOffline()) return 'offline';
  return (await probeOwnOrigin()) ? 'service_down' : 'unreachable';
}

/** ধাপ ২-এর যাচাই: সব ঠিক থাকলে 'up', নাহলে ব্যর্থতার ধরন */
export async function checkOrderPath(supabase: SupabaseClient): Promise<NetVerdict> {
  if (browserOffline()) return 'offline';
  if (await checkOrderServiceUp(supabase)) return 'up';
  return classifyFailure();
}
