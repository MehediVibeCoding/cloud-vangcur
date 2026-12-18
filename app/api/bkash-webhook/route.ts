import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/serviceClient';
import { sendTelegramPaymentAutoConfirm } from '@/lib/telegram';
import { logWarn, logError } from '@/lib/logger';
import { secretsMatch } from '@/lib/webhookAuth';
import { parsePaymentSms } from '@/lib/paymentSms';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// এর বেশি টাকার মেসেজ ব্যক্তিগত লেনদেন ধরে পুরোপুরি উপেক্ষা করা হয় (ডাটাবেজেও ঢোকে না)।
const MAX_AMOUNT = Number(process.env.BKASH_MAX_AMOUNT) || 6000;
// TrxID ইউনিক (একবারই হয়) তাই বেশি সময়; শেষ ৪ ডিজিট দিয়ে ম্যাচিং-এ ভুলের ঝুঁকি বেশি তাই কম সময়।
// (ডাটাবেজের match_bkash_payment ফাংশনের উইন্ডোর সাথে মিল রাখা হয়েছে)
const TRXID_WINDOW_MS = 10 * 60 * 60 * 1000;
const LAST4_WINDOW_MS = 6 * 60 * 60 * 1000;
// ব্যাংকের টাকা: অঙ্ক + ব্যাংকের নাম + সময় — অর্ডার আর টাকার সময়ের ফারাক সর্বোচ্চ ৩০ মিনিট (DB-র match_bank_payment-এর সাথে মিল)
const BANK_WINDOW_MS = 30 * 60 * 1000;

// INTENTIONAL: পেমেন্ট ম্যাচিংয়ের আসল সুরক্ষা DB-তে — `match_bkash_payment` ফাংশন (TrxID ইউনিক, শেষ-৪-ডিজিট
// পথে একই last4-এর অন্য পেন্ডিং অর্ডার বা TrxID-সংঘর্ষ থাকলে স্বয়ংক্রিয় ম্যাচ হয় না, অ্যাডমিন দেখে)।
// এই রুট শুধু সিক্রেট যাচাই করে inbox-এ লেখে ও ফাংশন ডাকে।
export async function POST(req: NextRequest) {
  if (!secretsMatch(req.headers.get('x-bkash-secret'), process.env.BKASH_WEBHOOK_SECRET)) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return NextResponse.json({ ok: false, error: 'Bad request' }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Bad request' }, { status: 400 });
  }

  const rawText = String(body.text ?? '').trim().slice(0, 1000);
  const fromSender = String(body.from ?? '').trim();

  const sms = parsePaymentSms(fromSender, rawText);
  if (!sms || sms.amount > MAX_AMOUNT) {
    return NextResponse.json({ ok: true, ignored: true });
  }
  const { amount, senderNumber, senderLast4, trxId } = sms;

  try {
    const supabase = createServiceClient();

    const { error: insertErr } = await supabase.from('bkash_inbox').insert({
      trx_id: trxId,
      sender_number: senderNumber,
      sender_last4: senderLast4,
      amount,
      raw_sms: rawText,
      is_used: false,
      provider: sms.provider,
      kind: sms.kind,
      bank_name: sms.bankName,
      account_last4: sms.accountLast4,
    });

    if (insertErr) {
      // একই TrxID আবার এলে (ফোন রিট্রাই) নিরাপদে বাদ। অন্য কোনো এরর হলে 500 দিই,
      // যাতে SMS ফরওয়ার্ডার অ্যাপ পরে আবার পাঠায় (মেসেজ হারায় না)।
      if (insertErr.code === '23505') return NextResponse.json({ ok: true, duplicate: true });
      logError('[bkash-webhook] inbox insert failed:', insertErr.message);
      return NextResponse.json({ ok: false }, { status: 500 });
    }

    // রিভার্স ম্যাচিং: TrxID মিললে গত ১০ ঘণ্টার, শেষ ৪ ডিজিট মিললে গত ৬ ঘণ্টার, ব্যাংকের টাকায় গত ৩০ মিনিটের পেন্ডিং অর্ডার
    const sinceTrx = new Date(Date.now() - TRXID_WINDOW_MS).toISOString();
    const sinceLast4 = new Date(Date.now() - LAST4_WINDOW_MS).toISOString();
    const cols = 'id, order_num, customer_name, customer_phone, total, advance_paid, created_at';
    const candidates: Record<string, unknown>[] = [];

    const isBankSms = sms.kind === 'npsb' || sms.kind === 'ibanking';
    if (trxId) {
      let q = supabase
        .from('orders').select(cols)
        .eq('status', 'pending').eq('payment_verified', false)
        .ilike('payment_txn', trxId).gte('created_at', sinceTrx);
      if (sms.provider === 'nagad') q = q.eq('payment_method', 'nagad');
      const { data, error: txnErr } = await q;
      if (txnErr) logWarn('[bkash-webhook] txn lookup error:', txnErr.message);
      if (data) candidates.push(...data);
    }
    // ওয়ালেটের টাকায় ফোন নাম্বার থাকে — শেষ ৪ ডিজিট দিয়ে নিজের মাধ্যমের অর্ডার খোঁজা হয়
    if (senderLast4) {
      const { data: byLast4, error: last4Err } = await supabase
        .from('orders').select(cols)
        .eq('status', 'pending').eq('payment_verified', false)
        .eq('payment_method', sms.provider)
        .eq('payment_last4', senderLast4).gte('created_at', sinceLast4);
      if (last4Err) logWarn('[bkash-webhook] last4 lookup error:', last4Err.message);
      if (byLast4) candidates.push(...byLast4);
    }
    // ব্যাংকের টাকায় নাম্বার নেই — গত ৩০ মিনিটের পেন্ডিং ব্যাংক-অর্ডার; আসল মেলানো (ব্যাংকের নাম/অঙ্ক/একজনই দাবিদার) DB করে
    if (isBankSms) {
      const sinceBank = new Date(Date.now() - BANK_WINDOW_MS).toISOString();
      const { data: byBank, error: bankErr } = await supabase
        .from('orders').select(cols)
        .eq('status', 'pending').eq('payment_verified', false)
        .eq('payment_method', 'bank').gte('created_at', sinceBank);
      if (bankErr) logWarn('[bkash-webhook] bank lookup error:', bankErr.message);
      if (byBank) candidates.push(...byBank);
    }

    const seen = new Set<string>();
    const ordered = candidates
      .filter((o) => (seen.has(String(o.id)) ? false : (seen.add(String(o.id)), true)))
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));

    for (const order of ordered) {
      const { data: res, error } = await supabase.rpc('match_bkash_payment', { p_order_id: order.id });
      if (error) {
        logWarn('[bkash-webhook] match rpc error:', error.message);
        continue;
      }
      if (res?.success) {
        await sendTelegramPaymentAutoConfirm({
          orderNum: String(order.order_num),
          name: String(order.customer_name ?? ''),
          phone: String(order.customer_phone ?? ''),
          method: res.method,
          receivedAmount: Number(res.amount) || amount,
          advanceRequired: Number(order.advance_paid) || 0,
          overpaid: Number(res.overpaid) || 0,
          sender: String(res.sender || senderNumber || sms.bankName || 'ব্যাংক'),
          trxId: res.trx_id ?? trxId,
          total: Number(order.total) || 0,
        });
        break; // একটা পেমেন্ট শুধু একটা অর্ডারে লাগে
      }
    }

    return NextResponse.json({ ok: true, recorded: true });
  } catch (err) {
    logError('[bkash-webhook] unexpected error:', err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
