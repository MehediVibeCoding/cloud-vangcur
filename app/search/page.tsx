import type { Metadata } from 'next';
import { Suspense } from 'react';
import SearchClient from './SearchClient';
import SearchSkeleton from './SearchSkeleton';

// ⚡ স্থির খোলস (ডিসেম্বর ২০২৬): এই পেজ আর `searchParams` পড়ে না, ক্যাটালগও আনে না, সার্চও চালায় না।
// ফলে Next.js এটাকে স্ট্যাটিক (ISR) পেজ হিসেবে বানায় — সব শব্দের জন্য একই HTML, Worker-এ কোনো রেন্ডার/মেলানো নেই।
//
// আগে: প্রতিটা `/search?q=...` ল্যান্ডিংয়ে Worker সব প্রোডাক্টের ওপর `searchProducts` (বড় টেক্সট জোড়া +
// বানান-ভুলের হিসাব) চালাত। এটা ক্যাশ হতো না (প্রতি শব্দ আলাদা URL), আর খরচ প্রোডাক্ট সংখ্যার সাথে বাড়ত —
// ভিজিটর-চাপে Cloudflare Free-এর ১০ ms CPU সীমায় ঠেকে Error 1102 হচ্ছিল (লোড টেস্ট, ৫ ডিসেম্বর ২০২৬)।
//
// এখন: SearchClient (ব্রাউজার) URL-এর `?q=` পড়ে, CDN-ক্যাশ-করা হালকা ইনডেক্স (`/api/search-index`,
// s-maxage=3600) এনে ব্রাউজারেই `searchProducts` চালায়। সার্চ-ফিল্টার, পেজিং ও নতুন শব্দের খোঁজ আগে থেকেই
// ব্রাউজারে চলত — বদলেছে শুধু প্রথম ল্যান্ডিং।
//
// খেসারত (জেনেই): প্রথম ল্যান্ডিংয়ে ইনডেক্স আসা পর্যন্ত স্কেলেটন দেখায় (আগে প্রথম HTML-এই প্রোডাক্ট থাকত)।
// সার্চ-ফলাফল পেজ `noindex`, তাই SEO-তে ক্ষতি নেই।
export const revalidate = 86400;

// সব শব্দের জন্য একই টাইটেল (আগে প্রতি শব্দে আলাদা ছিল, যা `searchParams` পড়ার কারণ ছিল)।
// সার্ভারে ভাষা সবসময় বাংলা (lib/i18n/getServerLang.ts), তাই আগের বাংলা টাইটেলই থাকছে।
export const metadata: Metadata = {
  title: 'সার্চ ফলাফল - Vangcur',
  robots: { index: false, follow: true },
};

export default function SearchPage() {
  return (
    // fallback = স্ট্যাটিক HTML-এ যা দেখা যায় (SearchClient হাইড্রেট না হওয়া পর্যন্ত)। কার্ড ৬টা ও কাউন্ট-লাইন নেই —
    // ঠিক SearchClient-এর নিজের ResultsSkeleton-এর মতো, যাতে হাইড্রেশনের পর লাফ না দেয়।
    <Suspense fallback={<SearchSkeleton hasQuery chipWidths={[]} showCount={false} cardCount={6} />}>
      {/* initialQuery খালি রাখায় SearchClient-এর `needIndex` শর্ত (query !== initialQuery) ?q= থাকলেই সত্য হয়
          এবং ইনডেক্স আনা শুরু হয়; ?q= না থাকলে "কিছু লিখে সার্চ করুন" দেখায়। */}
      <SearchClient initialQuery="" initialResults={[]} initialTotal={0} />
    </Suspense>
  );
}
