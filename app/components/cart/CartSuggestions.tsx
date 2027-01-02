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
const COMPACT_ROOM = 140; // ছোট (পাশাপাশি) কার্ডের জন্য লাগে
const roundBtn = 'h-6 w-6 items-center justify-center rounded-full border border-white/60 bg-white/80 text-ink/60 shadow-sh1 transition-brand hover:text-brand-light active:scale-95';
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
  const railRef = useRef<HTMLDivElement>(null);
  const cartSig = useRef(''); // যে কার্টের জন্য তালিকা বানানো হয়েছিল
  const addCount = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [list, setList] = useState<Product[] | null>(null);
  const [adding, setAdding] = useState<string[]>([]);
  const [gone, setGone] = useState<string[]>([]);
  const [off, setOff] = useState(false);
  const [compact, setCompact] = useState(false); // কম উচ্চতার স্ক্রিনে পাশাপাশি ছোট কার্ড
  const [edge, setEdge] = useState({ start: true, end: false });

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // প্রতিবার ড্রয়ার খুললে একবারই সিদ্ধান্ত; খোলা অবস্থায় তালিকা আর অদলবদল হয় না।
  // বন্ধ করলে তালিকা মনে থাকে, তাই একই কার্টে আবার খুললে সাথে সাথে দেখা যায়।
  const decided = useRef(false);
  useEffect(() => {
    if (!isOpen) {
      linesAtOpen.current = null;
      decided.current = false;
      setGone([]);
      setAdding([]);
      return undefined;
    }
    if (linesAtOpen.current === null) linesAtOpen.current = cart.length;
    if (decided.current || !catalog.length) return undefined;

    // আইটেমগুলো বসার পর মাপা হয়
    const timer = setTimeout(() => {
      decided.current = true;
      const slot = slotRef.current;
      const body = slot?.parentElement;
      if (!slot || !body || (linesAtOpen.current ?? 0) > 2 || isOff() || slot.clientWidth < MIN_WIDTH) {
        setList(null);
        return;
      }
      // সাজেশনের ওপরের অংশ বাদ দিয়ে ড্রয়ারে যতটা জায়গা বাকি
      const room = body.clientHeight - (slot.offsetTop - body.offsetTop) - 14;
      const fitsCards = room >= (slot.clientWidth - 56) / 2 + 134;
      // বড় স্ক্রিনে জায়গা কম হলেও ছোট কার্ড দেখানো হয় (ড্রয়ার স্ক্রল করা যায়); ফোনে জায়গা না থাকলে লুকানো
      if (!fitsCards && room < COMPACT_ROOM && window.innerWidth < 640) {
        setList(null);
        return;
      }
      setCompact(!fitsCards);
      const sig = cart.map((i) => `${i.id}:${i.qty}`).join(',');
      if (sig === cartSig.current && list) return;
      cartSig.current = sig;
      const picks = pickSuggestions(cart, catalog);
      setList(picks.length >= 2 ? picks : null);
    }, 150);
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

  const syncEdges = () => {
    const el = railRef.current;
    if (!el) return;
    const start = el.scrollLeft <= 4;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setEdge((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  };
  useEffect(syncEdges, [visible.length, compact, isOpen]);

  const slide = (dir: 1 | -1) => {
    const el = railRef.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.75, behavior: 'smooth' });
  };

  const arrow = (dir: 1 | -1, disabled: boolean) => (
    <button
      type="button"
      onClick={() => slide(dir)}
      disabled={disabled}
      className={`${roundBtn} hidden sm:flex disabled:opacity-35`}
      aria-label={dir < 0 ? (lang === 'en' ? 'Previous' : 'আগেরগুলো') : (lang === 'en' ? 'Next' : 'পরেরগুলো')}
    >
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={dir < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} />
      </svg>
    </button>
  );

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
            <div className="flex items-center gap-1.5">
              {!(edge.start && edge.end) && arrow(-1, edge.start)}
              {!(edge.start && edge.end) && arrow(1, edge.end)}
              <button
                type="button"
                onClick={turnOff}
                className={`${roundBtn} hit-44 flex`}
                aria-label={lang === 'en' ? 'Hide suggestions' : 'সাজেশন বন্ধ করুন'}
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
          </div>

          {/* দুইটা পুরো কার্ড + তৃতীয়টার উঁকি; ডেস্কটপে ওপরের তীর দিয়ে সরানো যায় */}
          <div
            ref={railRef}
            onScroll={syncEdges}
            className="no-scrollbar -mx-6 flex snap-x snap-mandatory scroll-px-6 gap-2.5 overflow-x-auto overscroll-x-contain px-6 pb-2 pt-0.5"
          >
            <AnimatePresence mode="popLayout">
              {visible.map((p, idx) => {
                const done = adding.includes(String(p.id));
                return (
                  <motion.article
                    key={p.id}
                    layout="position"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
                    transition={{ delay: Math.min(idx, 4) * 0.05, duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className={`flex shrink-0 snap-start rounded-2xl border border-white/60 bg-gradient-to-br from-white/75 to-white/35 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,.9),0_2px_10px_rgba(68,167,252,.14)] dark:border-brand-dark-border dark:from-brand-dark-card dark:to-brand-dark-surface ${compact ? 'items-center gap-2' : 'flex-col'}`}
                    style={{ width: compact ? '72%' : 'calc((100% - 56px) / 2)' }}
                  >
                    <img
                      src={optimizeCloudinaryUrl(p.imgs[0], 240)}
                      alt={p.name}
                      className={`rounded-xl bg-surface-muted object-cover object-top ${compact ? 'h-16 w-16 shrink-0' : 'aspect-square w-full'}`}
                      loading="lazy"
                      decoding="async"
                    />
                    <div className="min-w-0 flex-1">
                      <div className={`line-clamp-2 h-[2.7em] px-1 font-body font-semibold leading-[1.35] text-ink ${compact ? 'text-[12px]' : 'mt-1.5 text-[12px]'}`}>
                        {p.name}
                      </div>
                      <div className="mt-1 flex items-center justify-between pb-0.5 pl-1 pr-0.5">
                        <span className="font-body text-[13.5px] font-extrabold text-ink">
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
