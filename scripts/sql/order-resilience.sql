-- অর্ডার যেন নীরবে না হারায় (ডিসেম্বর ২০২৬): Telegram পুনঃচেষ্টা + স্টক ডেডলক ফিক্স।
-- Supabase-এ apply করা। শুধু যোগ/ফাংশন-বদল — কোনো ডেটা মোছে না।

-- ১. কলাম। telegram_sent_at = নতুন-অর্ডার মেসেজ সফল হওয়ার সময়; telegram_claimed_at = পুনঃচেষ্টার সাময়িক লিজ।
do $do$
begin
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'orders' and column_name = 'telegram_sent_at'
  ) then
    alter table public.orders add column telegram_sent_at timestamptz;
    -- আগের অর্ডারগুলো "পাঠানো হয়েছে" ধরা হয়, যাতে পুরনো অর্ডার আবার না যায় (শুধু প্রথমবার)।
    update public.orders set telegram_sent_at = created_at;
  end if;
end $do$;
alter table public.orders add column if not exists telegram_claimed_at timestamptz;

create index if not exists orders_telegram_unsent_idx
  on public.orders (created_at) where telegram_sent_at is null;

-- ২. যেসব অর্ডারের মেসেজ যায়নি (যেকোনো স্ট্যাটাস, অটো-কনফার্ম সহ)। সফল হলে অ্যাপ telegram_sent_at বসায়;
--    ব্যর্থ হলে ৪ মিনিট পর লিজ শেষ হয়ে আবার আসে। ৭ দিন পর আর চেষ্টা হয় না।
create or replace function public.claim_telegram_retry_orders(p_limit integer default 5)
returns setof public.orders
language sql security definer set search_path to 'public'
as $function$
  update public.orders o
     set telegram_claimed_at = now()
   where o.id in (
     select id from public.orders
      where telegram_sent_at is null
        and created_at < now() - interval '2 minutes'
        and created_at > now() - interval '7 days'
        and (telegram_claimed_at is null or telegram_claimed_at < now() - interval '4 minutes')
      order by created_at
      limit greatest(1, least(coalesce(p_limit, 5), 20))
      for update skip locked
   )
  returning o.*;
$function$;
revoke all on function public.claim_telegram_retry_orders(integer) from public, anon, authenticated;
grant execute on function public.claim_telegram_retry_orders(integer) to service_role;

-- ৩. ডেডলক ফিক্স: পণ্যের সারি সবসময় আইডি-ক্রমে লক হয় (বাকি যুক্তি অপরিবর্তিত)।
create or replace function public.decrement_product_stock(p_items jsonb, p_reason text default 'checkout_or_unspecified'::text, p_changed_by text default null::text)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $function$
DECLARE
  v_item jsonb;
  v_id text;
  v_qty_text text;
  v_qty integer;
  v_updated integer;
  v_failed jsonb := '[]'::jsonb;
BEGIN
  FOR v_item IN SELECT e.value FROM jsonb_array_elements(p_items) AS e ORDER BY e.value->>'id'
  LOOP
    v_id := v_item->>'id';
    v_qty_text := v_item->>'qty';

    IF v_id IS NULL OR v_qty_text IS NULL OR v_qty_text !~ '^-?[0-9]+$' THEN
      v_failed := v_failed || jsonb_build_object('id', COALESCE(v_id, 'unknown'));
      CONTINUE;
    END IF;

    v_qty := v_qty_text::integer;

    IF v_qty <= 0 THEN
      v_failed := v_failed || jsonb_build_object('id', v_id);
      CONTINUE;
    END IF;

    UPDATE public.custom_products
    SET stock = stock - v_qty
    WHERE id::text = v_id AND stock >= v_qty;

    GET DIAGNOSTICS v_updated = ROW_COUNT;

    IF v_updated = 0 THEN
      v_failed := v_failed || jsonb_build_object('id', v_id);
    ELSE
      INSERT INTO public.stock_logs (product_id, change_qty, reason, changed_by)
      VALUES (v_id::bigint, -v_qty, p_reason, p_changed_by);
    END IF;
  END LOOP;

  IF jsonb_array_length(v_failed) > 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK:%', v_failed::text;
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$function$;

create or replace function public.restore_product_stock(p_items jsonb, p_reason text default 'order_status_restore'::text, p_changed_by text default null::text)
returns jsonb
language plpgsql security definer set search_path to 'public'
as $function$
DECLARE
  v_item jsonb;
  v_id text;
  v_qty_text text;
  v_qty integer;
BEGIN
  FOR v_item IN SELECT e.value FROM jsonb_array_elements(p_items) AS e ORDER BY e.value->>'id'
  LOOP
    v_id := v_item->>'id';
    v_qty_text := v_item->>'qty';

    IF v_id IS NULL OR v_qty_text IS NULL OR v_qty_text !~ '^-?[0-9]+$' THEN
      CONTINUE;
    END IF;

    v_qty := v_qty_text::integer;

    IF v_qty <= 0 THEN
      CONTINUE;
    END IF;

    UPDATE public.custom_products
    SET stock = stock + v_qty
    WHERE id::text = v_id;

    IF FOUND THEN
      INSERT INTO public.stock_logs (product_id, change_qty, reason, changed_by)
      VALUES (v_id::bigint, v_qty, p_reason, p_changed_by);
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true);
END;
$function$;

-- অটো-ক্যান্সেল এক ট্রানজেকশনে একাধিক অর্ডারের স্টক ফেরায়, তাই শুরুতেই সব পণ্য-সারি একই ক্রমে লক করে।
create or replace function public.auto_cancel_stale_pending_orders()
returns integer
language plpgsql security definer set search_path to 'public'
as $function$
declare
  r record;
  n integer := 0;
  v_ids uuid[];
begin
  select coalesce(array_agg(s.id), '{}') into v_ids from (
    select id from public.orders
     where status = 'pending' and created_at < now() - interval '48 hours'
     for update skip locked
  ) s;

  perform 1 from public.custom_products p
   where p.id::text in (
     select e->>'id'
       from public.orders o,
            jsonb_array_elements(case when jsonb_typeof(o.items) = 'array' then o.items else '[]'::jsonb end) e
      where o.id = any(v_ids)
   )
   order by p.id::text
   for no key update;

  for r in select id, items from public.orders where id = any(v_ids)
  loop
    update public.orders set status = 'cancelled' where id = r.id and status = 'pending';
    if found then
      perform public.restore_product_stock(
        coalesce((
          select jsonb_agg(jsonb_build_object('id', e->>'id', 'qty', e->>'qty'))
            from jsonb_array_elements(case when jsonb_typeof(r.items) = 'array' then r.items else '[]'::jsonb end) e
        ), '[]'::jsonb)
      );
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$function$;

-- ৪. ক্রন (প্রতি ৫ মিনিট): SLA অর্ডার অথবা না-যাওয়া Telegram মেসেজ থাকলে /api/sla-alert ডাকে।
create or replace function public.trigger_sla_alert()
returns void
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_secret text;
begin
  if not exists (
    select 1 from public.orders
     where status = 'pending' and sla_alerted_at is null
       and created_at < now() - interval '5 minutes'
       and created_at > now() - interval '48 hours'
  ) and not exists (
    select 1 from public.orders
     where telegram_sent_at is null
       and created_at < now() - interval '2 minutes'
       and created_at > now() - interval '7 days'
  ) then
    return;
  end if;

  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'sla_cron_secret';
  if v_secret is null then
    return;
  end if;

  perform net.http_post(
    url := 'https://vangcur.com/api/sla-alert',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sla-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 8000
  );
end;
$function$;
