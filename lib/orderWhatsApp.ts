import { SUPPORT_WA_LINK } from '@/lib/siteContact';

/** চেকআউট ব্যর্থ হলে কাস্টমার যে অর্ডার-মেসেজ WhatsApp-এ পাঠান — পুরোটাই ব্রাউজারে বানানো, কোনো সার্ভার লাগে না। */
export interface WhatsAppOrder {
  name: string;
  phone: string;
  district: string;
  address: string;
  email?: string;
  shippingLabel?: string;
  items: { name: string; qty: number; price: number }[];
  subtotal: number;
  discount: number;
  couponCode?: string;
  shippingCost: number;
  total: number;
  advance: number;
  txn?: string;
  last4?: string;
}

const money = (n: number) => `৳${Number(n || 0).toLocaleString('en-US')}`;

export function buildWhatsAppOrderUrl(o: WhatsAppOrder, lang: 'bn' | 'en'): string {
  const l = (bn: string, en: string) => (lang === 'en' ? en : bn);
  const paid = !!(o.txn || o.last4);
  const lines = [
    l('আসসালামু আলাইকুম, আমি এই অর্ডারটি করতে চাই:', 'Hello, I want to place this order:'),
    '',
    ...o.items.map((i, idx) => `${idx + 1}. ${i.name.slice(0, 60)} × ${i.qty} — ${money(i.price * i.qty)}`),
    '',
    `${l('সাবটোটাল', 'Subtotal')}: ${money(o.subtotal)}`,
    o.discount > 0 ? `${l('ছাড়', 'Discount')}: ${money(o.discount)}` : null,
    o.couponCode ? `${l('কুপন', 'Coupon')}: ${o.couponCode}` : null,
    `${l('ডেলিভারি চার্জ', 'Delivery charge')}: ${money(o.shippingCost)}`,
    `${l('সর্বমোট', 'Total')}: ${money(o.total)}`,
    `${l('অগ্রিম', 'Advance')}: ${money(o.advance)}`,
    '',
    `${l('নাম', 'Name')}: ${o.name}`,
    `${l('ফোন', 'Phone')}: ${o.phone}`,
    `${l('ঠিকানা', 'Address')}: ${[o.district, o.address].filter(Boolean).join(', ')}`,
    o.email ? `${l('ইমেইল', 'Email')}: ${o.email}` : null,
    o.shippingLabel ? `${l('শিপিং', 'Shipping')}: ${o.shippingLabel}` : null,
    '',
    o.txn ? `TrxID: ${o.txn}` : null,
    o.last4 ? `${l('পেমেন্ট নম্বরের শেষ ৪ ডিজিট', 'Last 4 digits of payment number')}: ${o.last4}` : null,
    !paid && o.advance > 0 ? l('অগ্রিম এখনো পাঠাইনি।', 'I have not sent the advance yet.') : null,
  ];
  const text = lines.filter((line): line is string => line !== null).join('\n');
  return `${SUPPORT_WA_LINK}?text=${encodeURIComponent(text)}`;
}
