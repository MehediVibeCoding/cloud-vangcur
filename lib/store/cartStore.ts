import { create } from 'zustand';
import type { CartItem, Product } from '@/types';
import { MAX_QTY_PER_PRODUCT } from '@/lib/cartLimits';
import { subscribeTabSync, notifyTabSync } from '@/lib/crossTabSync';

const CART_KEY = 'vc_cart';
const CART_CHANNEL = 'vc-cart-sync';

// localStorage-এ আগে থেকে সেভ হওয়া কার্ট যাচাই: অবৈধ/নষ্ট এন্ট্রি (অবজেক্ট নয়, id নেই, qty NaN/অসংখ্যা/≤০) বাদ;
// দশমিক পরিমাণ নিচের পূর্ণসংখ্যায়; আর পরিমাণ সবসময় ১ থেকে MAX_QTY_PER_PRODUCT-এর মধ্যে।
function clampCart(cart: CartItem[]): CartItem[] {
  if (!Array.isArray(cart)) return [];
  const out: CartItem[] = [];
  for (const raw of cart as unknown[]) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as CartItem;
    if (item.id === undefined || item.id === null || item.id === '') continue;
    const qtyNum = typeof item.qty === 'number' ? item.qty : Number(item.qty);
    if (!Number.isFinite(qtyNum)) continue;
    const priceNum = typeof item.price === 'number' ? item.price : Number(item.price);
    if (!Number.isFinite(priceNum) || priceNum < 0) continue;
    const qty = Math.min(MAX_QTY_PER_PRODUCT, Math.floor(qtyNum));
    if (qty < 1) continue;
    out.push(qty === item.qty && priceNum === item.price ? item : { ...item, qty, price: priceNum });
  }
  return out;
}

function loadCart(): CartItem[] {
  if (typeof window === 'undefined') return [];
  try {
    return clampCart(JSON.parse(localStorage.getItem(CART_KEY) || '[]'));
  } catch {
    return [];
  }
}

function persist(cart: CartItem[]): void {
  if (pendingCart && pendingCart !== cart) {
    // নতুন সরাসরি সেভ এলে পুরনো অপেক্ষমাণ সেভ বাতিল
    pendingCart = null;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  }
  try {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
  } catch {
    // storage unavailable, ignore
  }
  // 🔄 অন্য খোলা ট্যাবকে জানানো — persistDebounced-এর ফ্লাশও শেষমেশ এখানেই আসে, তাই একটাই জায়গা যথেষ্ট
  notifyTabSync(CART_CHANNEL);
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingCart: CartItem[] | null = null;

function flushPendingCart(): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (pendingCart) {
    const c = pendingCart;
    pendingCart = null;
    persist(c);
  }
}

function persistDebounced(cart: CartItem[]): void {
  pendingCart = cart;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flushPendingCart, 300);
}

// ট্যাব বন্ধ/অ্যাপ বদল/পেজ ছাড়ার মুহূর্তে অপেক্ষমাণ ৩০০ms-এর সেভ সাথে সাথে লিখে ফেলা —
// নইলে পরিমাণ বদলে দ্রুত বেরিয়ে গেলে পুরনো পরিমাণ লোকাল স্টোরেজে থেকে যেত।
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushPendingCart);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushPendingCart();
  });
}

interface AddResult {
  ok: boolean;
  reason?: 'stock' | 'limit';
  // কিছু যোগ হয়েছে কিন্তু সীমার কারণে চাওয়া পরিমাণের কম
  capped?: boolean;
}

interface QtyResult {
  ok: boolean;
  reason?: 'stock' | 'limit';
  maxStock?: number;
}

interface CartState {
  cart: CartItem[];
  addedTick: number;
  hydrated: boolean;
  hydrate: () => void;
  setCart: (cart: CartItem[]) => void;
  addToCart: (prods: Product[], id: number | string, qty: number) => AddResult;
  updateQty: (prods: Product[], id: number | string, delta: number) => QtyResult;
  removeItem: (id: number | string) => void;
  clearCart: () => void;
}

export const useCartStore = create<CartState>((set, get) => ({
  cart: [],
  addedTick: 0,
  hydrated: false,

  hydrate: () => {
    if (get().hydrated) return;
    set({ cart: loadCart(), hydrated: true });
    // 🔄 অন্য ট্যাবে কার্ট বদলালে (অ্যাড/রিমুভ/কোয়ান্টিটি) এই ট্যাবও সাথে সাথে মিলে যাবে
    subscribeTabSync(CART_CHANNEL, CART_KEY, () => {
      set({ cart: loadCart() });
    });
  },

  setCart: (cart) => {
    const safe = clampCart(cart);
    persist(safe);
    set({ cart: safe });
  },

  addToCart: (prods, id, qty) => {
    if (!Number.isFinite(qty) || qty < 1) return { ok: false };
    const cart = [...get().cart];
    const p = prods.find((x) => String(x.id) === String(id));
    if (!p) return { ok: false };
    const currentQty = cart.find((x) => String(x.id) === String(id))?.qty || 0;
    const availableStock = p.stock - currentQty;
    if (availableStock <= 0) return { ok: false, reason: 'stock' };
    const limitRoom = MAX_QTY_PER_PRODUCT - currentQty;
    if (limitRoom <= 0) return { ok: false, reason: 'limit' };
    const safeQty = Math.floor(qty);
    const addQty = Math.min(safeQty, availableStock, limitRoom);
    const capped = addQty < safeQty && limitRoom <= availableStock;
    const existingIdx = cart.findIndex((x) => String(x.id) === String(id));
    if (existingIdx !== -1) {
      const ex = cart[existingIdx];
      cart[existingIdx] = { ...ex, qty: ex.qty + addQty };
    } else {
      cart.push({ id: p.id, name: p.name, emoji: p.imgs[0], price: p.price, qty: addQty, cat: p.cat });
    }
    persist(cart);
    set((s) => ({ cart, addedTick: s.addedTick + 1 }));
    return capped ? { ok: true, capped: true } : { ok: true };
  },

  updateQty: (prods, id, delta) => {
    let cart = [...get().cart];
    const idx = cart.findIndex((x) => String(x.id) === String(id));
    if (idx !== -1) {
      const i = cart[idx];
      if (delta > 0) {
        const prod = prods.find((p) => String(p.id) === String(id));
        const maxStock = prod ? prod.stock : 9999;
        if (i.qty >= maxStock) return { ok: false, reason: 'stock', maxStock };
        if (i.qty >= MAX_QTY_PER_PRODUCT) return { ok: false, reason: 'limit' };
      }
      const nextQty = i.qty + delta;
      if (nextQty <= 0) cart = cart.filter((x) => String(x.id) !== String(id));
      else cart[idx] = { ...i, qty: nextQty };
    }
    persistDebounced(cart);
    set({ cart });
    return { ok: true };
  },

  removeItem: (id) => {
    const cart = get().cart.filter((x) => String(x.id) !== String(id));
    persistDebounced(cart);
    set({ cart });
  },

  clearCart: () => {
    persist([]);
    set({ cart: [] });
  },
}));

export function cartCount(cart: CartItem[]): number {
  return cart.reduce((s, i) => s + i.qty, 0);
}

export function cartTotal(cart: CartItem[]): number {
  return cart.reduce((s, i) => s + i.price * i.qty, 0);
}
