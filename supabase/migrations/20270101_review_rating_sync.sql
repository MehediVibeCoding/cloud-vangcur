-- কার্ডের রেটিং (custom_products.rating) = অনুমোদিত রিভিউয়ের গড়; রিভিউ না থাকলে ৪.৫ (সাজানো ডিফল্ট)।

-- ১) রেটিং যে-ই লিখুক (নতুন প্রোডাক্ট, অ্যাডমিন সেভ, সিঙ্ক), মান সবসময় রিভিউ থেকে হিসাব হয়
create or replace function public.set_product_rating_from_reviews()
returns trigger language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  select coalesce(round(avg(r.rating), 1), 4.5) into new.rating
    from public.product_reviews r
   where r.product_id = new.id and r.is_approved and not coalesce(r.is_rejected, false);
  return new;
end;
$$;

drop trigger if exists trg_product_rating_compute on public.custom_products;
create trigger trg_product_rating_compute
  before insert or update of rating on public.custom_products
  for each row execute function public.set_product_rating_from_reviews();

-- ২) অনুমোদিত রিভিউ যোগ/বাতিল/এডিট/ডিলিট হলে রেটিং আবার হিসাব + সাইটের ক্যাশ মোছা
create or replace function public.sync_product_rating_on_review()
returns trigger language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare
  was_live boolean := false;
  is_live boolean := false;
  pid bigint;
  secret text;
begin
  if tg_op <> 'INSERT' then
    was_live := coalesce(old.is_approved, false) and not coalesce(old.is_rejected, false);
    pid := old.product_id;
  end if;
  if tg_op <> 'DELETE' then
    is_live := coalesce(new.is_approved, false) and not coalesce(new.is_rejected, false);
    pid := new.product_id;
  end if;
  if not (was_live or is_live) then
    return null; -- অনুমোদন-বাকি রিভিউ রেটিং বদলায় না
  end if;

  update public.custom_products set rating = rating where id = pid;

  begin
    select decrypted_secret into secret from vault.decrypted_secrets where name = 'vangcur_webhook_secret';
    perform net.http_post(
      url := 'https://vangcur.com/api/revalidate-catalog',
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-webhook-secret', secret),
      body := jsonb_build_object('productId', pid::text, 'changeType', 'display'),
      timeout_milliseconds := 5000
    );
  exception when others then
    null; -- ক্যাশ মোছা ব্যর্থ হলেও রিভিউ সেভ আটকাবে না
  end;
  return null;
end;
$$;

drop trigger if exists trg_sync_product_rating on public.product_reviews;
create trigger trg_sync_product_rating
  after insert or delete or update of rating, is_approved, is_rejected, product_id on public.product_reviews
  for each row execute function public.sync_product_rating_on_review();

-- ৩) বিদ্যমান সব প্রোডাক্ট একবার মিলিয়ে নেওয়া
update public.custom_products set rating = rating;
