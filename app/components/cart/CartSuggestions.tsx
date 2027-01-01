'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import type { CartItem, Product } from '@/types';
import { useCartStore } from '@/lib/store/cartStore';
import { optimizeCloudinaryUrl } from '@/lib/cloudinaryUrl';
import { trackAddToCart } from '@/lib/analytics';
import { showToast } from '@/lib/toast';
import { useT } from '@/lib/i18n/useT';
import { MAX_ONLINE_ORDER_TOTAL } from '@/lib/checkoutData';
import { pickSuggestions, hasHost } from '@/lib/cartSuggestions';

const OFF_KEY = 'vc_cart_sugg_off';
const MAX_ADDS = 4;
const MIN_WIDTH = 300; // ড্রয়ারের ভেতরের প্রস্থ — ৩২০px-এর ছোট ফোন বাদ
const isOff = () => {
  try { return sessionStorage.getItem(OFF_KEY) === '1'; } catch { return false; }
};

interface Props {
  isOpen: boolean;
  cart: CartItem[];
  catalog: Product[];
}

export default function CartSuggestions({ isOpen, cart, catalog }: Props) {
  const { t, lang } = useT();
  // এই কম্পোনেন্টের root-ই ফাঁকা জায়গাটা (flex-1) — এর উচ্চতা মেপে ঠিক হয় প্যানেল ধরবে কি না
  const slotRef = useRef<HTMLDivElement>(null);
  const linesAtOpen = useRef<number | null>(null);
  const addCount = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [list, setList] = useState<Product[] | null>(null);
  const [adding, setAdding] = useState<string[]>([]);
  const [gone, setGone] = useState<string[]>([]);
  const [off, setOff] = useState(false);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // প্রতিবার ড্রয়ার খুললে একবারই সিদ্ধান্ত; খোলা অবস্থায় তালিকা আর অদলবদল হয় না
  useEffect(() => {
    if (!isOpen) {
      linesAtOpen.current = null;
      setList(null);
      setGone([]);
      setAdding([]);
      return;
    }
    if (linesAtOpen.current === null) linesAtOpen.current = cart.length;
    if (list || !catalog.length || linesAtOpen.current > 2 || isOff()) return;

    // ড্রয়ারের স্লাইড ও আইটেম অ্যানিমেশন বসার পর মাপা হয়
    const timer = setTimeout(() => {
      const slot = slotRef.current;
      if (!slot || slot.clientWidth < MIN_WIDTH) return;
      const cardWidth = (slot.clientWidth - 26) / 2;
      if (slot.clientHeight < cardWidth + 130) return; // ছোট স্ক্রিন বা লম্বা লিস্ট
      const picks = pickSuggestions(cart, catalog);
      if (picks.length >= 2) setList(picks);
    }, 380);
    return () => clearTimeout(timer);
  }, [isOpen, cart, catalog, list]);

  const inCart = new Set(cart.map((i) => String(i.id)));
  const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const visible = (off || !list ? [] : list).filter((p) => {
    const id = String(p.id);
    if (gone.includes(id)) return false;
    if (adding.includes(id)) return true; // ✓ দেখানো শেষ না হওয়া পর্যন্ত থাকবে
    return !inCart.has(id) && subtotal + p.price <= MAX_ONLINE_ORDER_TOTAL && hasHost(p, cart);
  });

  const turnOff = () => {
    setOff(true);
    try { sessionStorage.setItem(OFF_KEY, '1'); } catch { /* ignore */ }
  };

  const add = (p: Product) => {
    const id = String(p.id);
    if (adding.includes(id)) return;
    const res = useCartStore.getState().addToCart(catalog, p.id, 1);
    if (!res.ok) {
      showToast(t('একটি সমস্যা হয়েছে, আবার চেষ্টা করুন'), 'error');
      return;
    }
    trackAddToCart({ item_id: p.id, item_name: p.name, price: p.price, item_category: p.cat });
    addCount.current += 1;
    const last = addCount.current >= MAX_ADDS;
    setAdding((a) => [...a, id]);
    timers.current.push(setTimeout(() => {
      setGone((g) => [...g, id]);
      if (last) turnOff();
    }, 700));
  };

  return (
    <div ref={slotRef} className="flex flex-1 flex-col justify-end">
      {visible.length > 0 && (
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
          className="pt-5"
          aria-label={lang === 'en' ? 'Add with your order' : 'সাথে নিতে পারেন'}
        >
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="font-body text-[14.5px] font-extrabold text-ink">
              {lang === 'en' ? 'Add with your order' : 'সাথে নিতে পারেন'}
            </h3>
            <button
              type="button"
              onClick={turnOff}
              className="hit-44 flex h-6 w-6 items-center justify-center rounded-full border border-white/60 bg-white/80 text-ink/50 shadow-sh1 transition-brand hover:text-ink active:scale-95"
              aria-label={lang === 'en' ? 'Hide suggestions' : 'সাজেশন বন্ধ করুন'}
            >
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>

          {/* দুইটা পুরো কার্ড + তৃতীয়টার ~৩০px উঁকি */}
          <div className="no-scrollbar -mx-6 flex snap-x snap-mandatory scroll-px-6 gap-2.5 overflow-x-auto overscroll-x-contain px-6 pb-2 pt-0.5">
            <AnimatePresence mode="popLayout" initial={false}>
              {visible.map((p) => {
                const done = adding.includes(String(p.id));
                return (
                  <motion.article
                    key={p.id}
                    layout="position"
                    exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
                    className="flex shrink-0 snap-start flex-col rounded-2xl border border-white/80 bg-white p-1.5 shadow-sh1"
                    style={{ width: 'calc((100% - 26px) / 2)' }}
                  >
                    <img
                      src={optimizeCloudinaryUrl(p.imgs[0], 240)}
                      alt={p.name}
                      className="aspect-square w-full rounded-[10px] bg-surface-muted object-cover object-top"
                      loading="lazy"
                      decoding="async"
                    />
                    <div className="mt-2 line-clamp-2 h-[2.7em] px-1 font-body text-[12.5px] font-semibold leading-[1.35] text-ink">
                      {p.name}
                    </div>
                    <div className="mt-1.5 flex items-center justify-between pb-0.5 pl-1">
                      <span className="font-body text-[14px] font-extrabold text-ink">
                        ৳{p.price.toLocaleString('en-US')}
                      </span>
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.85 }}
                        onClick={() => add(p)}
                        disabled={done}
                        className={`hit-44 flex h-7 w-7 items-center justify-center rounded-full text-white shadow-sh1 transition-colors ${done ? 'bg-success' : 'bg-brand-light hover:bg-brand-light-hover'}`}
                        aria-label={`${lang === 'en' ? 'Add to cart' : 'কার্টে যোগ করুন'}: ${p.name}`}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d={done ? 'M4.5 12.5 9.5 17.5 19.5 6' : 'M12 5v14M5 12h14'} />
                        </svg>
                      </motion.button>
                    </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </div>
        </motion.section>
      )}
    </div>
  );
}
