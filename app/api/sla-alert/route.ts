import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/serviceClient';
import { sendTelegramSlaAlert } from '@/lib/telegram';
import { retryUnsentOrderNotifications } from '@/lib/telegramRetry';
import { logWarn, logError } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface SlaOrderRow {
  id: string;
  order_num: string;
  customer_name: string | null;
  customer_phone: string | null;
  payment_txn: string | null;
  payment_last4: string | null;
  advance_paid: number | string | null;
  created_at: string;
}

// ডাটাবেজের pg_cron প্রতি মিনিটে ডাকে। সিক্রেট ভল্টে রাখা এবং ডাটাবেজ ফাংশন দিয়ে যাচাই হয় —
// কোডে বা এনভায়রনমেন্টে কোনো সিক্রেট রাখতে হয় না।
export async function POST(req: NextRequest) {
  const provided = req.headers.get('x-sla-secret');
  if (!provided) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const supabase = createServiceClient();

    const { data: valid, error: verifyErr } = await supabase.rpc('verify_sla_secret', { p_secret: provided });
    if (verifyErr || valid !== true) {
      return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
    }

    // আগে না-যাওয়া নতুন-অর্ডার মেসেজ (যেকোনো স্ট্যাটাস) — এতে ব্যর্থতা SLA অ্যালার্ট আটকায় না
    const retried = await retryUnsentOrderNotifications(supabase);

    // ৫ মিনিট পার হওয়া পেন্ডিং অর্ডারগুলো atomically "alerted" চিহ্নিত করে ফেরত আসে — প্রতিটা অর্ডারে একবারই।
    const { data, error } = await supabase.rpc('claim_sla_alert_orders');
    if (error) {
      logError('[sla-alert] claim rpc failed:', error.message);
      return NextResponse.json({ ok: false }, { status: 500 });
    }

    const rows = (Array.isArray(data) ? data : []) as SlaOrderRow[];

    // পেমেন্টের মাধ্যম/ব্যাংকের নাম আলাদা কোয়েরিতে (claim ফাংশনের আকার না বদলে); ব্যর্থ হলে অ্যালার্ট আগের মতোই যাবে
    const methodById = new Map<string, { payment_method: string | null; payment_bank: string | null }>();
    if (rows.length > 0) {
      const { data: extra, error: extraErr } = await supabase
        .from('orders').select('id, payment_method, payment_bank').in('id', rows.map((r) => r.id));
      if (extraErr) logWarn('[sla-alert] payment method lookup failed:', extraErr.message);
      for (const x of (extra ?? []) as { id: string; payment_method: string | null; payment_bank: string | null }[]) {
        methodById.set(String(x.id), x);
      }
    }
    const results = await Promise.all(
      rows.map(async (row) => {
        const waitedMinutes = Math.max(5, Math.floor((Date.now() - new Date(row.created_at).getTime()) / 60000));
        const ok = await sendTelegramSlaAlert({
          orderNum: String(row.order_num),
          name: String(row.customer_name ?? ''),
          phone: String(row.customer_phone ?? ''),
          paymentTxn: row.payment_txn,
          paymentLast4: row.payment_last4,
          paymentMethod: methodById.get(String(row.id))?.payment_method ?? null,
          paymentBank: methodById.get(String(row.id))?.payment_bank ?? null,
          advance: Number(row.advance_paid) || 0,
          waitedMinutes,
        });
        return { id: row.id, ok };
      }),
    );
    const sent = results.filter((r) => r.ok).length;
    const failedIds = results.filter((r) => !r.ok).map((r) => r.id);

    // টেলিগ্রামে না গেলে পরের মিনিটে আবার চেষ্টার জন্য চিহ্ন তুলে নেওয়া হয়
    if (failedIds.length > 0) {
      const { error: resetErr } = await supabase
        .from('orders')
        .update({ sla_alerted_at: null })
        .in('id', failedIds)
        .eq('status', 'pending');
      if (resetErr) logWarn('[sla-alert] could not reset alert flag:', resetErr.message);
    }

    return NextResponse.json({ ok: true, claimed: rows.length, sent, retried });
  } catch (err) {
    logError('[sla-alert] unexpected error:', err);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
