// 🧹 env-মান ছাঁটা (index.js ব্যবহার করে; আলাদা ফাইল যাতে Node-এ `cloudflare:workers` ছাড়া টেস্ট করা যায়)

// 🧹 সিক্রেট/ভ্যারের মান থেকে বাড়তি ফাঁকা জায়গা ও চারপাশের উদ্ধৃতিচিহ্ন ছাঁটে (`KEY="মান"` ধাঁচে .env পেস্ট করলে উদ্ধৃতিচিহ্নসহ সংরক্ষিত হয়ে
// সিগনেচার/সিক্রেট মিলত না — ২০২৬-১১-২৯: order-email 401 ও Recovery Hub bad_signature)। বাইন্ডিং-অবজেক্ট (MAIN_WORKER) অপরিবর্তিত।
export function cleanValue(s) {
  let v = String(s).trim();
  if (v.length >= 2 && ((v[0] === '"' && v[v.length - 1] === '"') || (v[0] === "'" && v[v.length - 1] === "'"))) v = v.slice(1, -1).trim();
  return v;
}
const cleaned = new WeakMap();
export function cleanEnv(env) {
  let out = cleaned.get(env);
  if (!out) {
    out = {};
    for (const k of Object.keys(env)) out[k] = typeof env[k] === 'string' ? cleanValue(env[k]) : env[k];
    cleaned.set(env, out);
  }
  return out;
}
