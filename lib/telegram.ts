// [REPLACE] ফাইলের পাথ: lib/telegram.ts
import 'server-only';
import { logWarn } from './logger';

interface TelegramOrderNotification {
  orderNum: string;
  name: string;
  phone: string;
  district: string;
  address: string;
  email?: string;
  items: { name: string; qty: number; price: number }[];
  total: number;
  advancePaid?: number;
  shippingCost: number;
  paymentTxn?: string;
  paymentLast4?: string;
  /** পেমেন্টের মাধ্যম: bkash / nagad / bank (না দিলে বিকাশ ধরা হয়) */
  paymentMethod?: string;
  paymentBank?: string;
  // অর্ডার ট্রাস্ট স্কোর (lib/riskEngine.ts) — হিসাব না পেলে বা সময়মতো না এলে undefined, তখন মেসেজে এই লাইন থাকে না
  risk?: { level: 'green' | 'yellow' | 'red'; score: number; reasons: string[] } | null;
  /** পুনঃচেষ্টার মেসেজে ওপরে বাড়তি লাইন (সাধারণ টেক্সট, escape হয়ে যায়) */
  delayedNote?: string;
}

// parse_mode 'HTML'-এ পাঠানোর আগে সব ডাইনামিক (কাস্টমার-সরবরাহিত) স্ট্রিং এটা দিয়ে escape হয়
// (নিচের `const e = escapeTelegramHtml` শুধু সংক্ষিপ্ত অ্যালিয়াস)। সংখ্যা মান (দাম/পরিমাণ) escape ছাড়াই
// ঠিক — সেগুলো কাস্টমারের লেখা স্ট্রিং না।
function escapeTelegramHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** true = Telegram মেসেজটা গ্রহণ করেছে */
export async function sendTelegramOrderNotification(order: TelegramOrderNotification): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (!token || !chatId) {
    return false;
  }

  const e = escapeTelegramHtml;

  const itemLines = order.items.map(
    (i, idx) => `${idx + 1}. <b>${e(i.name.slice(0, 70))}</b> × ${i.qty} — ৳${(i.price * i.qty).toLocaleString('en-US')}`,
  );

  const paymentInfo = order.paymentTxn
    ? `TxnID: <code>${e(order.paymentTxn)}</code>`
    : order.paymentLast4
    ? `Last 4 digits: <code>${e(order.paymentLast4)}</code>`
    : 'N/A';

  const methodLine = order.paymentMethod === 'bank'
    ? `ব্যাংক${order.paymentBank ? ` — ${e(order.paymentBank)}` : ''}`
    : order.paymentMethod === 'nagad' ? 'নগদ' : 'বিকাশ';

  const advance = Number(order.advancePaid ?? 200);
  const dueCod = Math.max(0, (order.total || 0) - advance);

  // 🧾 ক্লিন, প্রফেশনাল টেক্সট ফরম্যাট — কোনো ইমোজি ছাড়া, শুধু বোল্ড লেবেল,
  // কোড-ব্লক (ফোন/TxnID) ও ডিভাইডার লাইন দিয়ে সাজানো, যাতে মেসেজটা পরিষ্কার
  // ও প্রফেশনাল দেখায়।
  const DIVIDER = '─────────────────────';

  // ট্রাস্ট: High (সবুজ) / Medium (হলুদ) / Low (লাল) — Medium/Low হলে সবচেয়ে বড় কারণ ১–২টা
  const RISK_LABEL = { green: 'High', yellow: 'Medium', red: 'Low' } as const;
  const riskText = order.risk
    ? `<b>ট্রাস্ট:</b> ${RISK_LABEL[order.risk.level]} (${order.risk.score}/100)\n` +
      (order.risk.level !== 'green' ? order.risk.reasons.map((r) => `• ${e(r)}\n`).join('') : '')
    : '';

  const buildMsg = (itemsBlock: string): string =>
    `<b>নতুন অর্ডার এসেছে</b>\n` +
    `${order.delayedNote ? `<b>${e(order.delayedNote.slice(0, 200))}</b>\n` : ''}` +
    `${DIVIDER}\n` +
    `<b>অর্ডার নং:</b> ${e(order.orderNum)}\n` +
    `${riskText}` +
    `<b>কাস্টমার:</b> ${e(order.name.slice(0, 60))}\n` +
    `<b>ফোন:</b> <code>${e(order.phone)}</code>\n` +
    `<b>ঠিকানা:</b> ${order.district ? `${e(order.district)}, ` : ''}${e(order.address.slice(0, 250))}\n` +
    `${order.email ? `<b>ইমেইল:</b> ${e(order.email.slice(0, 120))}\n` : ''}` +
    `${DIVIDER}\n` +
    `<b>পণ্যসমূহ:</b>\n${itemsBlock}\n` +
    `${DIVIDER}\n` +
    `<b>শিপিং চার্জ:</b> ৳${order.shippingCost.toLocaleString('en-US')}\n` +
    `<b>সর্বমোট বিল:</b> ৳${order.total.toLocaleString('en-US')}\n` +
    `<b>পেমেন্ট:</b> ${methodLine}\n` +
    `<b>প্রদত্ত তথ্য:</b> ${paymentInfo}\n` +
    `<b>অগ্রিম প্রদেয়:</b> ৳${advance.toLocaleString('en-US')}\n` +
    `<b>বাকি বিল (COD):</b> ৳${dueCod.toLocaleString('en-US')}\n` +
    `${DIVIDER}`;

  let shown = itemLines.length;
  let message = buildMsg(itemLines.join('\n'));
  while (message.length > 4000 && shown > 0) {
    shown -= 1;
    const dropped = itemLines.length - shown;
    const head = itemLines.slice(0, shown);
    head.push(`<i>...এবং আরও ${dropped}টি পণ্য</i>`);
    message = buildMsg(head.join('\n'));
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: message,
        parse_mode: 'HTML',
      }),
      signal: AbortSignal.timeout(5000),
    });

    // 🛡️ ফিক্স: আগে res.ok চেক না করায় Telegram ৪xx/৫xx দিলেও কোথাও লগ হতো
    // না — অর্ডার হয়ে যেত কিন্তু কেউ জানত না। token/chatId কখনো লগ হয় না।
    if (!res.ok) {
      let detail = '';
      try { detail = (await res.text()).slice(0, 300); } catch { /* ignore */ }
      logWarn('[Telegram] sendMessage failed:', res.status, detail, '| order:', order.orderNum);
    }
    return res.ok;
  } catch (err) {
    logWarn('[Telegram] Failed to send order notification:', err, '| order:', order.orderNum);
    return false;
  }
}

// 🛟 লাইফবোট: অর্ডার ডাটাবেজে সেভ করা না গেলে পুরো অর্ডার সরাসরি অ্যাডমিনকে। সাধারণ টেক্সট (parse_mode ছাড়া),
// তাই কাস্টমারের লেখা কোনো অক্ষরে মেসেজ প্রত্যাখ্যাত হয় না। একবার ব্যর্থ হলে আরেকবার চেষ্টা।
export async function sendTelegramLifeboat(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: text.slice(0, 4000) }),
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) return true;
      logWarn('[Telegram] lifeboat sendMessage failed:', res.status, '| attempt:', attempt);
    } catch (err) {
      logWarn('[Telegram] lifeboat error:', err, '| attempt:', attempt);
    }
  }
  return false;
}

// ✅ বিকাশ পেমেন্ট অটো-ভেরিফাই হয়ে অর্ডার কনফার্ম হলে ছোট একটা অ্যালার্ট।
// (নতুন অর্ডারের মূল নোটিফিকেশন checkout.ts আগেই পাঠায় — এটা শুধু অটো-কনফার্মের খবর,
// তাই দ্বিতীয়বার পুরো অর্ডারের বিবরণ পাঠানো হয় না।)
export interface TelegramAutoConfirm {
  orderNum: string;
  name: string;
  phone: string;
  method: 'auto_trxid' | 'auto_last4' | 'auto_bank';
  receivedAmount: number;
  advanceRequired: number;
  overpaid: number;
  sender: string;
  trxId?: string | null;
  total: number;
}

export async function sendTelegramPaymentAutoConfirm(info: TelegramAutoConfirm): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return;

  const e = escapeTelegramHtml;
  const tag = info.method === 'auto_trxid' ? 'Tnx Confirm' : info.method === 'auto_bank' ? 'Bank Confirm' : 'LD Confirm';
  const dueCod = Math.max(0, (info.total || 0) - info.advanceRequired);
  const fmt = (n: number) => `৳${Number(n || 0).toLocaleString('en-US')}`;

  const message = `<b>অটো কনফার্ম (${e(tag)})</b>\n` +
    `<b>অর্ডার নং:</b> ${e(info.orderNum)}\n` +
    `<b>কাস্টমার:</b> ${e(info.name)} (<code>${e(info.phone)}</code>)\n` +
    `<b>প্রেরক:</b> <code>${e(info.sender)}</code>\n` +
    `${info.trxId ? `<b>TrxID:</b> <code>${e(info.trxId)}</code>\n` : ''}` +
    `<b>পেয়েছি:</b> ${fmt(info.receivedAmount)} (প্রয়োজন ${fmt(info.advanceRequired)})\n` +
    `${info.overpaid > 0 ? `<b>এক্সট্রা পাঠিয়েছে:</b> ${fmt(info.overpaid)}\n` : ''}` +
    `<b>বাকি (COD):</b> ${fmt(dueCod)}`;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: 'HTML' }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) logWarn('[Telegram] auto-confirm sendMessage failed:', res.status, '| order:', info.orderNum);
  } catch (err) {
    logWarn('[Telegram] auto-confirm notification error:', err, '| order:', info.orderNum);
  }
}

// ⏱️ ৫ মিনিটের বেশি পেন্ডিং থাকা অর্ডারের জরুরি SLA অ্যালার্ট (ডাটাবেজ ক্রন → /api/sla-alert)।
export interface TelegramSlaAlert {
  orderNum: string;
  name: string;
  phone: string;
  paymentTxn?: string | null;
  paymentLast4?: string | null;
  paymentMethod?: string | null;
  paymentBank?: string | null;
  advance: number;
  waitedMinutes: number;
}

export async function sendTelegramSlaAlert(info: TelegramSlaAlert): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;

  const e = escapeTelegramHtml;
  const payment = info.paymentTxn
    ? `TxnID: <code>${e(info.paymentTxn)}</code>`
    : info.paymentLast4
    ? `Last 4 digits: <code>${e(info.paymentLast4)}</code>`
    : 'N/A';

  const message = `<b>জরুরি মনোযোগ প্রয়োজন!</b>\n` +
    `<b>অর্ডার নং:</b> ${e(info.orderNum)}\n` +
    `<b>কাস্টমার:</b> ${e(info.name)} (<code>${e(info.phone)}</code>)\n` +
    `কাস্টমার গত ${info.waitedMinutes} মিনিট ধরে পেমেন্ট ভেরিফিকেশনের জন্য অপেক্ষা করছেন!\n` +
    `<b>পেমেন্ট:</b> ${info.paymentMethod === 'bank' ? `ব্যাংক${info.paymentBank ? ` — ${e(info.paymentBank)}` : ''}` : info.paymentMethod === 'nagad' ? 'নগদ' : 'বিকাশ'}\n` +
    `<b>প্রদত্ত তথ্য:</b> ${payment}\n` +
    `<b>টাকার অংক:</b> ৳${Number(info.advance || 0).toLocaleString('en-US')}\n` +
    `অনুগ্রহ করে দ্রুত অ্যাডমিন প্যানেল চেক করে অর্ডারটি কনফার্ম বা রিজেক্ট করুন।`;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: 'HTML' }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      logWarn('[Telegram] SLA alert failed:', res.status, '| order:', info.orderNum);
      return false;
    }
    return true;
  } catch (err) {
    logWarn('[Telegram] SLA alert error:', err, '| order:', info.orderNum);
    return false;
  }
}

interface TelegramUnmatchedBkash {
  provider?: string | null;
  trxId: string | null;
  senderNumber: string | null;
  senderLast4: string | null;
  amount: number;
  waitedMinutes: number;
}

// বিকাশে টাকা এসেছে কিন্তু ২ ঘণ্টা পরও কোনো অর্ডারের সাথে মেলেনি — অ্যাডমিনকে একবার জানানো।
export async function sendTelegramUnmatchedBkashAlert(info: TelegramUnmatchedBkash): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;

  const e = escapeTelegramHtml;
  const hours = Math.floor(info.waitedMinutes / 60);
  const mins = info.waitedMinutes % 60;
  const waited = hours > 0 ? `${hours} ঘণ্টা ${mins} মিনিট` : `${mins} মিনিট`;

  const message = `<b>⚠️ মিলছে না এমন ${info.provider === 'nagad' ? 'নগদ' : 'বিকাশ'} পেমেন্ট!</b>\n` +
    `<b>TrxID:</b> <code>${e(info.trxId || 'N/A')}</code>\n` +
    `<b>প্রেরক:</b> <code>${e(info.senderNumber || (info.senderLast4 ? `****${info.senderLast4}` : 'N/A'))}</code>\n` +
    `<b>টাকার অংক:</b> ৳${Number(info.amount || 0).toLocaleString('en-US')}\n` +
    `টাকা এসেছে ${waited} আগে, কিন্তু এই ট্রানজেকশনের জন্য কোনো অর্ডার খুঁজে পাওয়া যায়নি।\n` +
    `অনুগ্রহ করে দ্রুত অ্যাডমিন প্যানেলের লেনদেন পেজ চেক করুন বা ম্যানুয়ালি ব্যবস্থা নিন।`;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: 'HTML' }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      logWarn('[Telegram] unmatched bKash alert failed:', res.status, '| trx:', info.trxId);
      return false;
    }
    return true;
  } catch (err) {
    logWarn('[Telegram] unmatched bKash alert error:', err, '| trx:', info.trxId);
    return false;
  }
}
