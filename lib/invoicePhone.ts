// ইনভয়েস পেজে গেস্ট অর্ডার খুলতে অর্ডার আইডির সাথে ফোনও লাগে (get_guest_order)।
// আগে ফোনটা পেজের URL-এ (?phone=...) যেত — ফলে GA4 / Meta Pixel / Clarity-র মতো টুল URL-সহ ফোন দেখতে পেত।
// এখন ফোনটা শুধু এই ট্যাবের sessionStorage-এ থাকে: URL-এ যায় না, কোনো ট্র্যাকার পড়ে না,
// ট্যাব বন্ধ হলে মুছে যায়। ইনভয়েস পেজ নিজে ফোনটা পড়ে সার্ভার-API-তে fetch-এর মাধ্যমে পাঠায়।

const KEY_PREFIX = 'vc_inv_phone:';

export function stashInvoicePhone(orderId: string | number, phone?: string | null): void {
  if (typeof window === 'undefined') return;
  const p = String(phone || '').trim();
  if (!p) return;
  try {
    sessionStorage.setItem(KEY_PREFIX + String(orderId), p);
  } catch {
    /* স্টোরেজ বন্ধ থাকলে নীরবে বাদ: ইনভয়েস পেজ অন্য ফলব্যাকে চলবে */
  }
}

export function readInvoicePhone(orderId: string | number): string {
  if (typeof window === 'undefined') return '';
  try {
    return sessionStorage.getItem(KEY_PREFIX + String(orderId)) || '';
  } catch {
    return '';
  }
}
