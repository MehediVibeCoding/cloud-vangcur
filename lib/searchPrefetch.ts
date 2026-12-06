// ফাইলের পাথ: lib/searchPrefetch.ts
// /search প্রিফেচ — ব্রাউজার-সেশনে মাত্র একবার (হোভার/ফোকাস/টাইপ যতবারই হোক)।
// /search এখন স্থির খোলস (সার্ভারে সার্চ চলে না), তাই প্রিফেচ সস্তা; তবু প্রতি কী-স্ট্রোকে নয়, একবারই যথেষ্ট।
// 🛡️ রিকোয়েস্ট-সেভিং: একই সেশনে বারবার একই রুট প্রিফেচ করে অকারণ রিকোয়েস্ট বাড়ানো হয় না।

const KEY = 'vc_search_prefetched';
let done = false;

export function prefetchSearchOnce(router: { prefetch: (href: string) => void }): void {
  if (done) return;
  try {
    if (sessionStorage.getItem(KEY) === '1') {
      done = true;
      return;
    }
  } catch {
    /* sessionStorage বন্ধ থাকলে মডিউল-ফ্ল্যাগই ভরসা */
  }
  done = true;
  try {
    sessionStorage.setItem(KEY, '1');
  } catch {
    /* উপেক্ষা */
  }
  try {
    router.prefetch('/search');
  } catch {
    /* প্রিফেচ ব্যর্থ হলে সাইটের কিছু ভাঙে না */
  }
}
