import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendTelegramOrderNotification } from '@/lib/telegram';
import { logWarn } from '@/lib/logger';

interface UnsentOrderRow {
  id: string;
  order_num: string;
  status: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_district: string | null;
  customer_address: string | null;
  customer_email: string | null;
  items: unknown;
  total: number | string | null;
  advance_paid: number | string | null;
  shipping_cost: number | string | null;
  payment_txn: string | null;
  payment_last4: string | null;
  payment_method?: string | null;
  payment_bank?: string | null;
  payment_verified: boolean | null;
}

function parseItems(val: unknown): { name: string; qty: number; price: number }[] {
  let arr: unknown = val;
  if (typeof val === 'string') {
    try { arr = JSON.parse(val); } catch { arr = []; }
  }
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, 30).map((i) => ({
    name: String(i?.name ?? ''),
    qty: Number(i?.qty) || 0,
    price: Number(i?.price) || 0,
  }));
}

/**
 * যেসব অর্ডারের Telegram মেসেজ যায়নি সেগুলো আবার পাঠায় (প্রতি কলে সর্বোচ্চ ৫টা; ডাটাবেজ লিজ দেয়, তাই
 * একই সাথে দুইবার যায় না)। সফল হলেই telegram_sent_at বসে। কখনো throw করে না।
 */
export async function retryUnsentOrderNotifications(supabase: SupabaseClient): Promise<number> {
  try {
    const { data, error } = await supabase.rpc('claim_telegram_retry_orders', { p_limit: 5 });
    if (error) {
      logWarn('[telegram-retry] claim rpc failed:', error.message);
      return 0;
    }
    const rows = (Array.isArray(data) ? data : []) as UnsentOrderRow[];
    const results = await Promise.all(
      rows.map(async (row) => {
        const ok = await sendTelegramOrderNotification({
          orderNum: String(row.order_num),
          name: String(row.customer_name ?? ''),
          phone: String(row.customer_phone ?? ''),
          district: String(row.customer_district ?? ''),
          address: String(row.customer_address ?? ''),
          email: row.customer_email || undefined,
          items: parseItems(row.items),
          total: Number(row.total) || 0,
          advancePaid: Number(row.advance_paid) || 0,
          shippingCost: Number(row.shipping_cost) || 0,
          paymentTxn: row.payment_txn || undefined,
          paymentLast4: row.payment_last4 || undefined,
          paymentMethod: row.payment_method || undefined,
          paymentBank: row.payment_bank || undefined,
          delayedNote: `বিলম্বে পাঠানো হলো · বর্তমান স্ট্যাটাস: ${row.status || 'pending'}${row.payment_verified ? ' (পেমেন্ট ভেরিফাইড)' : ''}`,
        });
        if (!ok) return false;
        const { error: markErr } = await supabase
          .from('orders')
          .update({ telegram_sent_at: new Date().toISOString() })
          .eq('id', row.id);
        if (markErr) logWarn('[telegram-retry] mark sent failed:', markErr.message);
        return true;
      }),
    );
    return results.filter(Boolean).length;
  } catch (err) {
    logWarn('[telegram-retry] unexpected error:', err);
    return 0;
  }
}
