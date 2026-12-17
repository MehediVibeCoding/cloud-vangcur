// বিকাশের "টাকা এসেছে" SMS পড়ার একমাত্র জায়গা — app/api/bkash-webhook এবং workers/api দুটোই এটা ব্যবহার করে।
// মেসেজের শুরু থেকে মেলানো হয়, যাতে প্রেরকের লেখা রেফারেন্স দিয়ে অন্য ধরনের মেসেজ সাজানো না যায়।

export type BkashSms = {
  kind: 'wallet' | 'cash_in' | 'ibanking' | 'npsb';
  amount: number;
  trxId: string | null;
  senderNumber: string; // ব্যাংকের টাকায় ফাঁকা (ডাটাবেজ কলাম NOT NULL)
  senderLast4: string; // ব্যাংকের টাকায় ফাঁকা — বিকাশ নাম্বারের last4-এর সাথে গুলিয়ে না যায়
  bankName: string | null;
  accountLast4: string | null; // শুধু NPSB; ব্যাংক-ম্যাচিং ধাপে লাগবে (এখন raw_sms-এ থেকে যায়)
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
  const base = { trxId, senderNumber: '', senderLast4: '', bankName: null, accountLast4: null };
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
