// 💳 চেকআউটের পেমেন্ট ট্যাব (বিকাশ / নগদ / ব্যাংক) — ক্লায়েন্ট ও সার্ভার দুই দিকেরই একমাত্র সংজ্ঞা।
import { validateTxnId } from '@/lib/checkoutData';

export type PaymentMethod = 'bkash' | 'nagad' | 'bank';

export const PAYMENT_METHODS: PaymentMethod[] = ['bkash', 'nagad', 'bank'];

export function parsePaymentMethod(v: unknown): PaymentMethod {
  return v === 'nagad' || v === 'bank' ? v : 'bkash';
}

// `name` = ব্যাংক SMS-এ যে নামে আসে (ডাটাবেজের bank_key() এই নাম দিয়ে মেলায়)।
// ✅ City Bank ও Islami Bank আসল SMS দেখে নিশ্চিত; বাকিগুলো সাধারণ নাম — SMS-এ অন্যভাবে এলে অটো-ম্যাচ না হয়ে
// অর্ডার পেন্ডিং থাকবে (অ্যাডমিন হাতে কনফার্ম করবে), ভুল কনফার্ম হবে না। প্রথম SMS এলে এখানে নাম ঠিক করে নিন।
export const BANKS: { name: string; bn: string }[] = [
  { name: 'Islami Bank', bn: 'ইসলামী ব্যাংক' },
  { name: 'City Bank', bn: 'সিটি ব্যাংক' },
  { name: 'Dutch-Bangla Bank', bn: 'ডাচ্-বাংলা ব্যাংক' },
  { name: 'BRAC Bank', bn: 'ব্র্যাক ব্যাংক' },
  { name: 'Eastern Bank', bn: 'ইস্টার্ন ব্যাংক' },
  { name: 'Prime Bank', bn: 'প্রাইম ব্যাংক' },
  { name: 'Bank Asia', bn: 'ব্যাংক এশিয়া' },
  { name: 'Sonali Bank', bn: 'সোনালী ব্যাংক' },
  { name: 'Janata Bank', bn: 'জনতা ব্যাংক' },
  { name: 'AB Bank', bn: 'এবি ব্যাংক' },
  { name: 'Agrani Bank', bn: 'অগ্রণী ব্যাংক' },
  { name: 'Dhaka Bank', bn: 'ঢাকা ব্যাংক' },
  { name: 'EXIM Bank', bn: 'এক্সিম ব্যাংক' },
  { name: 'Jamuna Bank', bn: 'যমুনা ব্যাংক' },
  { name: 'Mercantile Bank', bn: 'মার্কেন্টাইল ব্যাংক' },
  { name: 'Mutual Trust Bank', bn: 'মিউচুয়াল ট্রাস্ট ব্যাংক' },
  { name: 'NRB Bank', bn: 'এনআরবি ব্যাংক' },
  { name: 'One Bank', bn: 'ওয়ান ব্যাংক' },
  { name: 'Pubali Bank', bn: 'পূবালী ব্যাংক' },
  { name: 'Rupali Bank', bn: 'রূপালী ব্যাংক' },
  { name: 'Shahjalal Islami Bank', bn: 'শাহজালাল ইসলামী ব্যাংক' },
  { name: 'Social Islami Bank', bn: 'সোশ্যাল ইসলামী ব্যাংক' },
  { name: 'Southeast Bank', bn: 'সাউথইস্ট ব্যাংক' },
  { name: 'Standard Chartered', bn: 'স্ট্যান্ডার্ড চার্টার্ড' },
  { name: 'Trust Bank', bn: 'ট্রাস্ট ব্যাংক' },
  { name: 'United Commercial Bank', bn: 'ইউসিবি (ইউনাইটেড কমার্শিয়াল)' },
  { name: 'Other', bn: 'অন্য ব্যাংক' },
];

/** ক্লায়েন্ট থেকে আসা ব্যাংকের নাম তালিকার সাথে মিললে সেটাই, নাহলে খালি (সার্ভার অগ্রাহ্য করে)। */
export function normalizeBank(v: unknown): string {
  const s = String(v ?? '').trim();
  return BANKS.some((b) => b.name === s) ? s : '';
}

// মাধ্যম অনুযায়ী ট্রানজেকশন/রেফারেন্স আইডির আকার: বিকাশ ঠিক ১০; নগদ ও ব্যাংকের আকার আমাদের হাতে নেই — একটু ঢিলে।
export function validateTxnForMethod(method: PaymentMethod, txn: string): boolean {
  const s = String(txn || '').trim().toUpperCase();
  if (method === 'bkash') return validateTxnId(s);
  if (method === 'nagad') return /^[A-Z0-9]{6,14}$/.test(s);
  return /^[A-Z0-9]{6,30}$/.test(s);
}

export function paymentMethodLabel(method: string | null | undefined, lang: 'bn' | 'en' = 'bn'): string {
  if (lang === 'en') return method === 'nagad' ? 'Nagad' : method === 'bank' ? 'Bank' : 'bKash';
  return method === 'nagad' ? 'নগদ' : method === 'bank' ? 'ব্যাংক' : 'বিকাশ';
}
