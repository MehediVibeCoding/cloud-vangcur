-- 💳 পেমেন্ট ট্যাব (বিকাশ / নগদ / ব্যাংক) + ব্যাংক-পেমেন্ট ম্যাচিং
-- ⚠️ প্রথমে এই মাইগ্রেশন চালাতে হবে, তারপর কোড deploy। (পুরনো কোডের সাথেও এটা নিরাপদ: সব নতুন কলামের ডিফল্ট আছে।)

-- ── ১) orders: পেমেন্টের মাধ্যম ও ব্যাংকের নাম ──
alter table public.orders
  add column if not exists payment_method text not null default 'bkash',
  add column if not exists payment_bank text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_payment_method_chk') then
    alter table public.orders add constraint orders_payment_method_chk
      check (payment_method in ('bkash', 'nagad', 'bank'));
  end if;
end $$;

-- নতুন কনফার্ম-ধরন: auto_bank (ব্যাংক: অঙ্ক + ব্যাংকের নাম + সময়)
alter table public.orders drop constraint if exists orders_verification_method_chk;
alter table public.orders add constraint orders_verification_method_chk
  check (verification_method is null or verification_method in ('auto_trxid', 'auto_last4', 'auto_bank', 'manual'));

-- ── ২) bkash_inbox: কোন সেবা, কোন ধরনের SMS, ব্যাংকের নাম ও অ্যাকাউন্টের শেষ ৪ ডিজিট ──
alter table public.bkash_inbox
  add column if not exists provider text not null default 'bkash',
  add column if not exists kind text,
  add column if not exists bank_name text,
  add column if not exists account_last4 text;

create index if not exists idx_bkash_inbox_bank_unused
  on public.bkash_inbox (created_at desc)
  where is_used = false and kind in ('npsb', 'ibanking');

-- ── ৩) ব্যাংকের নাম তুলনার জন্য: "City Bank" / "Islami Bank Bangladesh Limited" → "city" / "islami" ──
create or replace function public.bank_key(p text) returns text
language sql immutable
as $$
  select regexp_replace(
           regexp_replace(lower(coalesce(p, '')), '\m(bank|limited|ltd|plc|bangladesh|bd|the)\M', ' ', 'g'),
           '[^a-z0-9]+', '', 'g');
$$;

-- ── ৪) অর্ডার তৈরির অ্যাটমিক ফাংশনে নতুন দুই কলাম (পুরনো কোড মাধ্যম না পাঠালে 'bkash') ──
create or replace function public.create_order_atomic(p_items jsonb, p_order jsonb)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $function$
DECLARE
  v_id uuid;
BEGIN
  PERFORM public.decrement_product_stock(p_items, 'checkout_atomic', NULL);

  INSERT INTO public.orders (
    order_num, created_at, customer_name, customer_phone, customer_district,
    customer_address, customer_email, items, shipping, shipping_cost, subtotal,
    total, discount_amount, coupon_code, advance_paid, payment_txn, payment_last4,
    fingerprint_id, client_ip, idempotency_key, status, user_id,
    payment_method, payment_bank
  )
  SELECT
    p_order->>'order_num',
    COALESCE((p_order->>'created_at')::timestamptz, now()),
    p_order->>'customer_name',
    p_order->>'customer_phone',
    p_order->>'customer_district',
    p_order->>'customer_address',
    p_order->>'customer_email',
    p_order->'items',
    p_order->>'shipping',
    (p_order->>'shipping_cost')::integer,
    (p_order->>'subtotal')::integer,
    (p_order->>'total')::integer,
    (p_order->>'discount_amount')::numeric,
    p_order->>'coupon_code',
    (p_order->>'advance_paid')::numeric,
    p_order->>'payment_txn',
    p_order->>'payment_last4',
    p_order->>'fingerprint_id',
    p_order->>'client_ip',
    p_order->>'idempotency_key',
    'pending',
    (p_order->>'user_id')::uuid,
    COALESCE(NULLIF(p_order->>'payment_method', ''), 'bkash'),
    NULLIF(p_order->>'payment_bank', '')
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

-- ── ৫) ব্যাংক-পেমেন্ট ম্যাচিং: অঙ্ক + ব্যাংকের নাম + সময় (±৩০ মিনিট) ──
-- অটো-কনফার্ম শুধু তখনই, যখন ঠিক একটা টাকা আর ঠিক একটা অর্ডার মেলে। সন্দেহ হলে মেলে না →
-- অর্ডার পেন্ডিং থাকে, SLA অ্যালার্ট (৫ মিনিট) ও অমিল-টাকার অ্যালার্ট (২ ঘণ্টা) Telegram-এ জানায়, অ্যাডমিন হাতে কনফার্ম করে।
create or replace function public.match_bank_payment(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_order public.orders%rowtype;
  v_inbox public.bkash_inbox%rowtype;
  v_method text := null;
  v_txn text;
  v_last4 text;
  v_key text;
  v_cands int := 0;
  v_rivals int := 0;
  v_over numeric := 0;
  v_win constant interval := interval '30 minutes';
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('success', false, 'reason', 'order_not_found');
  end if;
  if v_order.status is distinct from 'pending' or v_order.payment_verified then
    return jsonb_build_object('success', false, 'reason', 'not_pending');
  end if;
  if coalesce(v_order.advance_paid, 0) <= 0 then
    return jsonb_build_object('success', false, 'reason', 'no_advance');
  end if;
  if v_order.payment_method is distinct from 'bank' then
    return jsonb_build_object('success', false, 'reason', 'not_bank_order');
  end if;

  v_txn := upper(btrim(coalesce(v_order.payment_txn, '')));
  v_last4 := btrim(coalesce(v_order.payment_last4, ''));
  v_key := public.bank_key(v_order.payment_bank);

  -- ক) কাস্টমার বিকাশের নিজের TrxID দিয়ে থাকলে (ইউনিক, সরাসরি মিলবে)
  if v_txn <> '' then
    select * into v_inbox from public.bkash_inbox
     where trx_id = v_txn and is_used = false and provider = 'bkash'
       and amount >= v_order.advance_paid
       and created_at >= now() - interval '48 hours'
     for update;
    if found then v_method := 'auto_trxid'; end if;
  end if;

  -- খ) অঙ্ক + ব্যাংকের নাম + সময়
  if v_method is null and v_key <> '' then
    select count(*) into v_cands from public.bkash_inbox i
     where i.provider = 'bkash' and i.kind in ('npsb', 'ibanking') and i.is_used = false
       and i.amount >= v_order.advance_paid
       and i.created_at between v_order.created_at - v_win and v_order.created_at + v_win
       and public.bank_key(i.bank_name) = v_key
       -- অ্যাকাউন্টের শেষ ৪ ডিজিট দুই দিকেই থাকলে অবশ্যই মিলতে হবে (iBanking SMS-এ থাকে না)
       and (v_last4 !~ '^\d{4}$' or i.account_last4 is null or i.account_last4 = v_last4);

    if v_cands = 1 then
      select * into v_inbox from public.bkash_inbox i
       where i.provider = 'bkash' and i.kind in ('npsb', 'ibanking') and i.is_used = false
         and i.amount >= v_order.advance_paid
         and i.created_at between v_order.created_at - v_win and v_order.created_at + v_win
         and public.bank_key(i.bank_name) = v_key
         and (v_last4 !~ '^\d{4}$' or i.account_last4 is null or i.account_last4 = v_last4)
       for update;

      if found then
        -- একই টাকার দাবিদার অন্য পেন্ডিং ব্যাংক-অর্ডার আছে কি?
        select count(*) into v_rivals from public.orders o
         where o.id <> v_order.id and o.status = 'pending' and o.payment_verified = false
           and o.payment_method = 'bank'
           and public.bank_key(o.payment_bank) = v_key
           and coalesce(o.advance_paid, 0) <= v_inbox.amount
           and o.created_at between v_inbox.created_at - v_win and v_inbox.created_at + v_win
           and (btrim(coalesce(o.payment_last4, '')) !~ '^\d{4}$'
                or v_inbox.account_last4 is null
                or btrim(o.payment_last4) = v_inbox.account_last4);
        if v_rivals = 0 then v_method := 'auto_bank'; end if;
      end if;
    end if;
  end if;

  if v_method is null then
    return jsonb_build_object('success', false, 'reason', 'no_match');
  end if;

  v_over := greatest(0, v_inbox.amount - v_order.advance_paid);

  update public.bkash_inbox
     set is_used = true, used_order_id = v_order.id, matched_at = now()
   where id = v_inbox.id;

  update public.orders o
     set status = 'confirmed',
         payment_verified = true,
         verification_method = v_method,
         verified_sender = coalesce(nullif(v_inbox.sender_number, ''),
                                    v_inbox.bank_name || coalesce(' (••' || v_inbox.account_last4 || ')', '')),
         overpaid_amount = v_over,
         payment_txn = case
           when o.payment_txn is null and v_inbox.trx_id is not null
                and not exists (select 1 from public.orders o2 where o2.payment_txn = v_inbox.trx_id)
           then v_inbox.trx_id else o.payment_txn end
   where o.id = v_order.id;

  return jsonb_build_object(
    'success', true, 'method', v_method, 'overpaid', v_over,
    'sender', coalesce(nullif(v_inbox.sender_number, ''), v_inbox.bank_name),
    'trx_id', v_inbox.trx_id, 'amount', v_inbox.amount
  );
end;
$function$;

-- ── ৬) বিদ্যমান ম্যাচিং ফাংশন: ব্যাংক-অর্ডার নতুন ফাংশনে যাবে; বিকাশ/নগদ নিজ নিজ সেবার SMS-এই মিলবে ──
create or replace function public.match_bkash_payment(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_order public.orders%rowtype;
  v_inbox public.bkash_inbox%rowtype;
  v_method text := null;
  v_txn text;
  v_last4 text;
  v_cands int;
  v_other int;
  v_other_txn int;
  v_over numeric := 0;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('success', false, 'reason', 'order_not_found');
  end if;
  if v_order.status is distinct from 'pending' or v_order.payment_verified then
    return jsonb_build_object('success', false, 'reason', 'not_pending');
  end if;
  if coalesce(v_order.advance_paid, 0) <= 0 then
    return jsonb_build_object('success', false, 'reason', 'no_advance');
  end if;
  if v_order.created_at < now() - interval '10 hours' then
    return jsonb_build_object('success', false, 'reason', 'order_too_old');
  end if;

  -- 🏦 ব্যাংক ট্যাবের অর্ডার: আলাদা নিয়ম (অঙ্ক + ব্যাংকের নাম + সময়)
  if v_order.payment_method = 'bank' then
    return public.match_bank_payment(p_order_id);
  end if;

  v_txn := upper(btrim(coalesce(v_order.payment_txn, '')));
  v_last4 := btrim(coalesce(v_order.payment_last4, ''));

  if v_txn <> '' then
    select * into v_inbox from public.bkash_inbox
     where trx_id = v_txn and is_used = false
       and provider = v_order.payment_method
       and amount >= v_order.advance_paid
       and created_at >= now() - interval '48 hours'
     for update;
    if found then v_method := 'auto_trxid'; end if;
  end if;

  if v_method is null and v_last4 ~ '^\d{4}$'
     and v_order.created_at >= now() - interval '6 hours' then
    select count(*) into v_cands from public.bkash_inbox
     where sender_last4 = v_last4 and is_used = false
       and provider = v_order.payment_method
       and amount >= v_order.advance_paid
       and created_at >= now() - interval '6 hours';
    -- অন্য পেন্ডিং অর্ডার যেটা একই last4 দিয়েছে (একই মাধ্যমে)
    select count(*) into v_other from public.orders
     where id <> v_order.id and status = 'pending' and payment_verified = false
       and payment_method = v_order.payment_method
       and payment_last4 = v_last4 and created_at >= now() - interval '6 hours';
    -- অন্য পেন্ডিং অর্ডার যেটা TrxID দিয়েছে এবং সেই TrxID-র inbox sender-এর শেষ ৪ ডিজিট একই
    select count(*) into v_other_txn from public.orders o2
      join public.bkash_inbox i on i.trx_id = upper(btrim(coalesce(o2.payment_txn, '')))
     where o2.id <> v_order.id and o2.status = 'pending' and o2.payment_verified = false
       and o2.payment_method = v_order.payment_method
       and o2.created_at >= now() - interval '6 hours'
       and i.provider = v_order.payment_method
       and i.sender_last4 = v_last4 and i.is_used = false;
    if v_cands = 1 and v_other = 0 and v_other_txn = 0 then
      select * into v_inbox from public.bkash_inbox
       where sender_last4 = v_last4 and is_used = false
         and provider = v_order.payment_method
         and amount >= v_order.advance_paid
         and created_at >= now() - interval '6 hours'
       for update;
      if found then v_method := 'auto_last4'; end if;
    end if;
  end if;

  if v_method is null then
    return jsonb_build_object('success', false, 'reason', 'no_match');
  end if;

  v_over := greatest(0, v_inbox.amount - v_order.advance_paid);

  update public.bkash_inbox
     set is_used = true, used_order_id = v_order.id, matched_at = now()
   where id = v_inbox.id;

  update public.orders o
     set status = 'confirmed',
         payment_verified = true,
         verification_method = v_method,
         verified_sender = coalesce(nullif(v_inbox.sender_number, ''), v_inbox.bank_name),
         overpaid_amount = v_over,
         payment_txn = case
           when o.payment_txn is null and v_inbox.trx_id is not null
                and not exists (select 1 from public.orders o2 where o2.payment_txn = v_inbox.trx_id)
           then v_inbox.trx_id else o.payment_txn end
   where o.id = v_order.id;

  return jsonb_build_object(
    'success', true, 'method', v_method, 'overpaid', v_over,
    'sender', coalesce(nullif(v_inbox.sender_number, ''), v_inbox.bank_name),
    'trx_id', v_inbox.trx_id, 'amount', v_inbox.amount
  );
end;
$function$;

-- ── ৭) অমিল-টাকার অ্যালার্টে ব্যাংকের টাকার জন্য প্রেরকের জায়গায় ব্যাংকের নাম দেখাবে (ফাংশনের আকার একই) ──
create or replace function public.claim_unmatched_bkash_payments()
returns table(id bigint, trx_id text, sender_number text, sender_last4 text, amount numeric, created_at timestamp with time zone)
language sql
security definer
set search_path to 'public'
as $function$
  update public.bkash_inbox b
     set unmatched_alerted_at = now()
   where b.is_used = false
     and b.unmatched_alerted_at is null
     and b.created_at < now() - interval '2 hours'
     and b.created_at > now() - interval '48 hours'
     and not exists (
       select 1 from public.orders o
        where upper(btrim(coalesce(o.payment_txn, ''))) = upper(btrim(coalesce(b.trx_id, '')))
          and coalesce(b.trx_id, '') <> ''
     )
  returning b.id, b.trx_id,
            coalesce(nullif(b.sender_number, ''), b.bank_name, 'ব্যাংক') as sender_number,
            b.sender_last4, b.amount, b.created_at;
$function$;

-- নতুন ফাংশনগুলো শুধু সার্ভার (service_role) ডাকতে পারবে — ব্রাউজার থেকে নয়
revoke all on function public.match_bank_payment(uuid) from public, anon, authenticated;
grant execute on function public.match_bank_payment(uuid) to service_role;
