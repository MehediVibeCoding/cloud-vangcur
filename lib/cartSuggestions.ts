// কার্ট ড্রয়ারের "সাথে নিতে পারেন" — কোন প্রোডাক্ট সাজেস্ট হবে তার সব নিয়ম (UI ছাড়া, খাঁটি ফাংশন)।
import type { CartItem, Product } from '@/types';
import { MAX_ONLINE_ORDER_TOTAL } from '@/lib/checkoutData';

export const SUGGESTION_MAX = 8;
const PRICE_RATIO = 0.5; // কার্টের মোটের অর্ধেক পর্যন্ত দামের প্রোডাক্ট
const MIN_PRICE_CAP = 600; // সস্তা কার্টেও যেন কিছু দেখানো যায়

type Item = Pick<Product, 'name' | 'cat'>;

// নাম দেখে "আসলে জিনিসটা কী"। ক্রম গুরুত্বপূর্ণ: নির্দিষ্ট নিয়ম আগে।
const RULES: [string, RegExp][] = [
  ['paper', /thermal paper roll \d/i],
  ['oil', /essential oil/i],
  ['washer-battery', /battery for car wash/i],
  ['washer', /car wash spray gun/i],
  ['gas', /butane gas bottle/i],
  ['router-adapter', /router power adapter/i],
  ['router-stand', /router stand/i],
  ['ups', /\bups\b/i],
  ['printer', /thermal bluetooth printer/i],
  ['stove', /gas stove/i],
  ['kettle', /kettle/i],
  ['blender', /blender|juicer/i],
  ['gimbal', /gimbal/i],
  ['fan', /\bfan\b|air cooler/i],
  ['humidifier', /humidifier|diffuser/i],
  ['audio-adapter', /headphone adapter/i],
  ['audio', /headphone|earphone|earbud|headset|\btws\b/i],
  ['speaker', /speaker/i],
  ['powerbank', /power ?bank/i],
  ['mic-arm', /boom arm|monster arm/i],
  ['mic', /microphone/i],
  ['usbhub', /usb [\d.]+ hub|usb hub|multi-port usb/i],
  ['usb-net', /nano usb adapter/i],
  ['charger', /charger|powerport|charging adapter/i],
  ['cable', /cable/i],
  ['tracker', /tracker|airtag|mitag|litag|finder/i],
  ['battery', /coin cell|\baaa? 1\.5v|lifepo4 lithium battery/i],
  ['memory-card', /memory card|tf card/i],
  ['tripod', /tripod/i],
  ['ear-tool', /ears? cleaning/i],
  ['camera', /camera|webcam/i],
  ['lamp-holder', /lamp holder/i],
  ['clock', /\bclock\b/i],
  ['torch', /flashlight|torch/i],
  ['trimmer', /trimmer|clipper/i],
  ['lighter', /lighter/i],
  ['hairdryer', /hair ?dryer/i],
];
// এসব ক্যাটাগরির সবই মোটামুটি একই ধরনের জিনিস। বাকি (accessories ইত্যাদি মিশ্র) ক্যাটাগরিতে প্রতিটা আলাদা ধরা হয়।
const SAME_KIND_CATS: Record<string, string> = {
  waterbottle: 'bottle', tws: 'audio', headphone: 'audio', btspeaker: 'speaker', powerbank: 'powerbank',
  crystalball: 'lamp', lamp: 'lamp', light: 'lamp', rgb: 'rgb', keyboard: 'keyboard', mouse: 'mouse',
  projector: 'projector',
};

export function productKind(p: Item): string {
  const hit = RULES.find(([, re]) => re.test(p.name));
  return hit ? hit[0] : SAME_KIND_CATS[p.cat] || `own:${p.name.split(' - ')[0]}`; // রঙ আলাদা হলেও একই জিনিস
}

// কম্বো প্যাকে যা আগে থেকেই আছে, সেটা আবার সাজেস্ট হবে না
function coveredKinds(p: Item): string[] {
  const kinds = [productKind(p)];
  if (/ups.*adapter combo/i.test(p.name)) kinds.push('router-adapter');
  if (/charger.*cable combo|(charger|adapter) with .*cable/i.test(p.name)) kinds.push('charger', 'cable');
  if (/keyboard.*mouse/i.test(p.name)) kinds.push('keyboard', 'mouse');
  return kinds;
}

// যেটা কিনলে যেটা সত্যিই লাগে — সবার আগে দেখানো হয়
const COMPANIONS: Record<string, string[]> = {
  printer: ['paper'], humidifier: ['oil'], ups: ['router-adapter'], washer: ['washer-battery'], stove: ['gas'],
};
// মূল প্রোডাক্টটা কার্টে না থাকলে এগুলোর কোনো মানে হয় না
const NEEDS_HOST = new Set(['paper', 'oil', 'router-adapter', 'washer-battery', 'gas']);

// মানানসই জোড়া — দামের নিয়ম মেনে আগে বাছাই হয়
const RELATED: Record<string, string[]> = {
  powerbank: ['cable', 'charger'], charger: ['cable', 'powerbank'], cable: ['charger', 'powerbank'],
  audio: ['audio-adapter', 'powerbank', 'speaker'], ups: ['router-stand'], 'router-adapter': ['router-stand'],
  mic: ['tripod', 'mic-arm'], gimbal: ['mic', 'memory-card'], tripod: ['mic'], camera: ['memory-card'],
  mouse: ['keyboard', 'usbhub'], keyboard: ['mouse', 'usbhub'], projector: ['speaker', 'tripod'],
  tracker: ['battery'], lamp: ['lamp-holder'],
};

export function hasHost(p: Item, cart: Item[]): boolean {
  const kind = productKind(p);
  return !NEEDS_HOST.has(kind) || cart.some((c) => (COMPANIONS[productKind(c)] || []).includes(kind));
}

export function pickSuggestions(cart: CartItem[], catalog: Product[]): Product[] {
  const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const room = MAX_ONLINE_ORDER_TOTAL - subtotal; // যোগ করলে অনলাইন অর্ডারের সীমা পার হয় এমন কিছু নয়
  if (!cart.length || room <= 0) return [];

  const cap = Math.max(MIN_PRICE_CAP, subtotal * PRICE_RATIO);
  const inCart = new Set(cart.map((i) => String(i.id)));
  const owned = new Set(cart.flatMap(coveredKinds));
  const wanted = new Set(cart.flatMap((c) => COMPANIONS[productKind(c)] || []));
  const related = new Set(cart.flatMap((c) => RELATED[productKind(c)] || []));

  const pool = catalog
    .filter((p) => p.stock > 0 && p.price > 0 && p.price <= room && !inCart.has(String(p.id)) && !!p.imgs?.[0])
    .map((p) => ({ p, kind: productKind(p), kinds: coveredKinds(p) }))
    .filter(({ p, kind, kinds }) => {
      if (kinds.some((k) => owned.has(k)) || !hasHost(p, cart)) return false;
      return p.price <= (wanted.has(kind) ? Math.max(cap, 1000) : cap);
    })
    .sort((a, b) => a.p.price - b.p.price);

  const used = new Set<string>();
  const picked: typeof pool = [];
  const take = (x?: (typeof pool)[number]) => {
    if (!x || picked.length >= SUGGESTION_MAX || used.has(x.kind)) return;
    used.add(x.kind); // এক ধরনের জিনিস একটাই
    picked.push(x);
  };

  pool.filter((x) => wanted.has(x.kind)).forEach(take);
  pool.filter((x) => related.has(x.kind)).forEach(take);

  // বাকি জায়গা কম, মাঝারি আর বেশি দাম — তিন স্তর থেকে পালা করে ভরা হয়
  const bands = [0, 1, 2].map((n) => pool.filter((x) => Math.min(2, Math.floor((x.p.price / cap) * 3)) === n));
  while (picked.length < SUGGESTION_MAX && bands.some((b) => b.length)) {
    for (const band of bands) {
      while (band.length && used.has(band[0].kind)) band.shift();
      take(band.shift());
    }
  }

  return picked
    .sort((a, b) => Number(wanted.has(b.kind)) - Number(wanted.has(a.kind)) || a.p.price - b.p.price)
    .map((x) => x.p);
}
