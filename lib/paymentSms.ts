// বিকাশের "টাকা এসেছে" SMS পড়ার একমাত্র জায়গা — app/api/bkash-webhook এবং workers/api দুটোই এটা ব্যবহার করে।
// মেসেজের শুরু থেকে মেলানো হয়, যাতে প্রেরকের লেখা রেফারেন্স দিয়ে অন্য ধরনের মেসেজ সাজানো না যায়।

export type BkashSms = {
  provider: 'bkash' | 'nagad';
  kind: 'wallet' | 'cash_in' | 'ibanking' | 'npsb' | 'nagad';
  amount: number;
  trxId: string | null;
  senderNumber: string; // ব্যাংকের টাকায় ফাঁকা (ডাটাবেজ কলাম NOT NULL)
  senderLast4: string; // ব্যাংকের টাকায় ফাঁকা — বিকাশ নাম্বারের last4-এর সাথে গুলিয়ে না যায়
  bankName: string | null;
  accountLast4: string | null; // শুধু NPSB — ব্যাংক-ম্যাচিংয়ে কাস্টমারের দেওয়া শেষ ৪ ডিজিটের সাথে মেলে
};

const AMT = '([\\d,]+(?:\\.\\d+)?)';
const WALLET = new RegExp(`^You have received\\s+Tk\\s*${AMT}\\s+from\\s+(01\\d{9})(?!\\d)`, 'i');
const CASH_IN = new RegExp(`^Cash In\\s+Tk\\s*${AMT}\\s+from\\s+(01\\d{9})\\s+successful`, 'i');
const IBANKING = new RegExp(`^You have received deposit from iBanking of\\s+Tk\\s*${AMT}\\s+from\\s+([^.]{2,60}?)\\.\\s`, 'i');
const NPSB = new RegExp(`^You have received\\s+Tk\\s*${AMT}\\s+from\\s+(.{2,60}?)\\s+A/C\\s+[\\dXx*]*?(\\d{4})\\s+through\\s+NPSB`, 'i');

function readTrxId(text: string): string | null {
  // আসল TrxID-র ঠিক পরেই তারিখ থাকে; রেফারেন্সে লেখা নকল "TrxID ..." আগে থাকলেও ধরা হবে না
  const m = text.match(/TrxID\s*:?\s*([A-Z0-9]{8,14})\s+at\s+\d{2}\/\d{2}\/\d{4}/i)
    ?? text.match(/TrxID\s*:?\s*([A-Z0-9]{8,14})/i);
  return m ? m[1].toUpperCase() : null;
}

export function parseBkashSms(raw: string): BkashSms | null {
  const text = raw.trim();
  const trxId = readTrxId(text);
  const base = { provider: 'bkash' as const, trxId, senderNumber: '', senderLast4: '', bankName: null, accountLast4: null };
  let m: RegExpMatchArray | null;
  let sms: BkashSms;

  if ((m = text.match(WALLET))) {
    sms = { ...base, kind: 'wallet', amount: toAmount(m[1]), senderNumber: m[2], senderLast4: m[2].slice(-4) };
  } else if ((m = text.match(CASH_IN))) {
    sms = { ...base, kind: 'cash_in', amount: toAmount(m[1]), senderNumber: m[2], senderLast4: m[2].slice(-4) };
  } else if ((m = text.match(IBANKING))) {
    sms = { ...base, kind: 'ibanking', amount: toAmount(m[1]), bankName: m[2].trim() };
  } else if ((m = text.match(NPSB))) {
    sms = { ...base, kind: 'npsb', amount: toAmount(m[1]), bankName: m[2].trim(), accountLast4: m[3] };
  } else {
    return null;
  }

  // TrxID ছাড়া শুধু সাধারণ Send Money নেওয়া হয় (আগের আচরণ); বাকিগুলোতে ডুপ্লিকেট আটকানোর উপায় থাকে না
  if (!trxId && sms.kind !== 'wallet') return null;
  if (!Number.isFinite(sms.amount) || sms.amount <= 0) return null;
  return sms;
}

function toAmount(v: string): number {
  return parseFloat(v.replace(/,/g, ''));
}

// ── নগদ ──
// ⚠️ ফরম্যাট এখনো আসল SMS দিয়ে যাচাই হয়নি (GitHub-এর SMS-পড়া প্রজেক্টের নমুনা থেকে):
//   Money Received. Amount: Tk 500.00 Sender: 01XXXXXXXXX Ref: N/A TxnID: 73KD9QWE Balance: Tk ...
// আসল SMS অন্যরকম হলে এটা শুধু "চিনবে না" (inbox-এ কিছু ঢুকবে না) — ভুল কনফার্ম হবে না; তখন নগদের অর্ডার হাতে কনফার্ম হবে।
const NAGAD = new RegExp(`^Money Received\\.?\\s*Amount:\\s*Tk\\s*${AMT}\\s*Sender:\\s*(01\\d{9})`, 'i');

export function parseNagadSms(raw: string): BkashSms | null {
  const text = raw.trim().replace(/\s+/g, ' ');
  const m = text.match(NAGAD);
  const t = text.match(/TxnID\s*:?\s*([A-Z0-9]{6,14})/i);
  if (!m || !t) return null;
  const amount = toAmount(m[1]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return {
    provider: 'nagad', kind: 'nagad', amount, trxId: t[1].toUpperCase(),
    senderNumber: m[2], senderLast4: m[2].slice(-4), bankName: null, accountLast4: null,
  };
}

/** ফরওয়ার্ডারের `from` (প্রেরকের নাম) দেখে সঠিক পার্সার বাছে। */
export function parsePaymentSms(from: string, raw: string): BkashSms | null {
  const f = from.toLowerCase();
  if (f.includes('bkash')) return parseBkashSms(raw);
  if (f.includes('nagad')) return parseNagadSms(raw);
  return null;
}
