import 'server-only';
import { slidingWindowLimit } from '@/lib/limiter';
import { sendTelegramLifeboat } from '@/lib/telegram';
import { logError } from '@/lib/logger';

/**
 * 🛟 লাইফবোট — createOrder-এ ডাটাবেজ/নেটওয়ার্ক ব্যর্থ হলে অর্ডারটা যেন হারিয়ে না যায়।
 * ডাটাবেজের ওপর কোনো নির্ভরতা নেই। স্টক কমে না, অর্ডার অ্যাডমিন প্যানেলে ওঠে না — ম্যানুয়ালি তুলতে হয়।
 */
export interface LifeboatOrder {
  stage: string; // কোন ধাপে ব্যর্থ
  maybeSaved: boolean; // সেভের কল পাঠানো হয়েছিল, ফল নিশ্চিত নয়
  name: string;
  phone: string;
  district: string;
  address: string;
  email: string;
  shipping: string;
  items: { id: string; qty: number; name?: string; price?: number }[];
  pricesVerified: boolean;
  shippingCost?: number;
  discount?: number;
  total?: number;
  advance?: number;
  couponCode?: string;
  txn?: string;
  last4?: string;
  paymentMethod?: string;
  paymentBank?: string;
  idempotencyKey?: string;
  voucherNote?: boolean; // কুপন/ভাউচার রিজার্ভ হয়ে থাকতে পারে
  ip: string;
}

const money = (n: number) => `৳${Math.round(n).toLocaleString('en-US')}`;

export function formatLifeboatMessage(o: LifeboatOrder): string {
  const unverified = o.pricesVerified ? '' : ' (যাচাই হয়নি — কাস্টমারের ব্রাউজারের হিসাব)';
  const itemLines = o.items.map((i, idx) => {
    const label = (i.name || '').slice(0, 60) || 'নাম পাওয়া যায়নি';
    const price = typeof i.price === 'number' ? ` — ${money(i.price * i.qty)}` : '';
    return `${idx + 1}. ${label} [ID ${i.id.slice(0, 20)}] × ${i.qty}${price}`;
  });
  const lines = [
    '🛟 লাইফবোট অর্ডার — ডাটাবেজে সেভ নিশ্চিত হয়নি!',
    o.maybeSaved
      ? '⚠️ অর্ডারটা হয়তো সেভ হয়ে গেছে: ম্যানুয়ালি তোলার আগে অ্যাডমিন প্যানেল চেক করুন।'
      : 'স্টক কমানো হয়নি। অর্ডারটা ম্যানুয়ালি তুলুন।',
    `ব্যর্থ ধাপ: ${o.stage}`,
    `সময়: ${new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' })}`,
    '',
    `কাস্টমার: ${o.name}`,
    `ফোন: ${o.phone}`,
    `ঠিকানা: ${o.district}, ${o.address}`,
    o.email ? `ইমেইল: ${o.email}` : '',
    `শিপিং: ${o.shipping}`,
    '',
    `পেমেন্টের মাধ্যম: ${o.paymentMethod === 'bank' ? `ব্যাংক${o.paymentBank ? ` (${o.paymentBank})` : ''}` : o.paymentMethod === 'nagad' ? 'নগদ' : 'বিকাশ'}`,
    `TrxID: ${o.txn || 'দেওয়া হয়নি'}`,
    `শেষ ৪ ডিজিট: ${o.last4 || 'দেওয়া হয়নি'}`,
    '',
    `পণ্য${unverified}:`,
    ...itemLines,
    '',
    typeof o.shippingCost === 'number' ? `ডেলিভারি চার্জ: ${money(o.shippingCost)}` : '',
    o.discount ? `ছাড়: ${money(o.discount)}` : '',
    o.couponCode ? `কুপন কোড: ${o.couponCode}` : '',
    typeof o.total === 'number' ? `সর্বমোট${unverified}: ${money(o.total)}` : '',
    typeof o.advance === 'number' ? `অগ্রিম প্রযোজ্য: ${money(o.advance)}` : '',
    o.voucherNote ? 'নোট: কুপন/ভাউচারের ব্যবহার রিজার্ভ হয়ে থাকতে পারে, যাচাই করুন।' : '',
    o.idempotencyKey ? `রেফারেন্স: ${o.idempotencyKey.slice(0, 13)}` : '',
  ];
  // পরপর ফাঁকা লাইন একটায় নামানো
  return lines.filter((l, i) => l !== '' || lines[i - 1] !== '').join('\n');
}

/** true = অ্যাডমিনের কাছে পৌঁছেছে। কখনো throw করে না। */
export async function sendLifeboatOrder(order: LifeboatOrder): Promise<boolean> {
  try {
    // স্প্যাম-ঢাল (DB ছাড়া): প্রতি IP/ফোনে ১০ মিনিটে ৫টা, সব মিলিয়ে ১০ মিনিটে ৬০টা।
    const limits = await Promise.all([
      slidingWindowLimit(`lifeboat:ip:${order.ip || 'unknown'}`, 5, 600),
      slidingWindowLimit(`lifeboat:phone:${order.phone}`, 5, 600),
    ]);
    if (limits.some((l) => !l.allowed)) return false;
    if (!(await slidingWindowLimit('lifeboat:all', 60, 600)).allowed) return false;

    const delivered = await sendTelegramLifeboat(formatLifeboatMessage(order));
    // Telegram-ও ব্যর্থ হলে শেষ ভরসা Worker লগ (ব্যক্তিগত তথ্য ছাড়া)
    if (!delivered) logError('[lifeboat] delivery failed at stage:', order.stage);
    return delivered;
  } catch (e) {
    logError('[lifeboat] unexpected error:', e);
    return false;
  }
}
