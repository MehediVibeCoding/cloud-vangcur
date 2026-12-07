// ==========================================================================
// SeoIntro.tsx — নতুন ফাইল
// ==========================================================================
// উদ্দেশ্য: হোমপেজে ভিজুয়ালি দৃশ্যমান কোনো পরিবর্তন না করেই (ডিজাইন অপরিবর্তিত),
// সাইটের উদ্দেশ্য/ব্র্যান্ড বর্ণনা একটি স্ক্রিন-রিডার-অনলি ("sr-only") ব্লক হিসেবে
// যোগ করা, যাতে সার্চ ইঞ্জিন / Google OAuth branding-verification বটের মতো
// নন-জাভাস্ক্রিপ্ট ক্রলারও সাইটের উদ্দেশ্য স্পষ্টভাবে পড়তে পারে।
//
// — এটি একটি সাধারণ Server Component (উপরে কোনো 'use client' নেই, কোনো hook
//   বা async ডেটা-ফেচ নেই) — তাই এটি পেজ রিকোয়েস্টের একদম প্রথম, সিঙ্ক্রোনাস
//   রেন্ডারের অংশ হিসেবে সবসময় চলে আসে, Supabase ফেচ/Suspense-এর জন্য অপেক্ষা
//   করতে হয় না।
// — "sr-only" একটি স্ট্যান্ডার্ড, ওয়াইডলি-ইউজড Tailwind/accessibility ক্লাস —
//   এটি কন্টেন্টকে ভিজুয়ালি সম্পূর্ণ লুকিয়ে রাখে (0px সাইজ, কিন্তু DOM-এ
//   বিদ্যমান), স্ক্রিন-রিডার ও ক্রলারদের কাছে পুরোপুরি পাঠযোগ্য থাকে। এটা
//   cloaking না — এই টেক্সট সবসময়, সবার (বট হোক বা মানুষ) জন্য ঠিক একইভাবে
//   DOM-এ থাকে, শুধু চোখে দেখা যায় না (ঠিক নেভবারের আইকনগুলোর aria-label-এর
//   মতোই, বহু বড় ওয়েবসাইটই এই টেকনিক ব্যবহার করে)।
// — টেক্সটটি app/components/home/About.tsx থেকে নেওয়া (যেটা ভিজুয়ালি হোমপেজে
//   আগে থেকেই আছে), শুধু ডুপ্লিকেট না করে বরং নিশ্চিত করা হলো এটা পেজ-লোডের
//   একদম শুরুতেই, কোনো client-side hook/stream ছাড়াই চলে আসে।
// ==========================================================================

export default function SeoIntro() {
  return (
    <div className="sr-only">
      <h1>Vangcur (ভাঙচুর) — আপনার বিশ্বস্ত গ্যাজেট ও লাইফস্টাইল শপ</h1>
      <p>
        Vangcur (ভাঙচুর) বাংলাদেশের অন্যতম উদ্ভাবনী ও আধুনিক গ্যাজেট এবং
        লাইফস্টাইল ই-কমার্স ব্র্যান্ড। আমরা নতুন প্রজন্মের রুচি ও দৈনন্দিন
        প্রযুক্তিগত চাহিদাকে প্রাধান্য দিয়ে সেরা মানের ট্রেন্ডি RGB ও নিয়ন
        লাইট, ডেকোরেটিভ ক্রিস্টাল ল্যাম্প, প্রিমিয়াম TWS ইয়ারবাডস, স্মার্ট
        ওয়াচ, রিচার্জেবল ফ্যান এবং ইউনিক লাইফস্টাইল ইলেকট্রনিক্স গ্যাজেট
        সরবরাহ করে থাকি।
      </p>
      <p>
        Vangcur is one of Bangladesh&apos;s leading innovative gadget and
        lifestyle e-commerce brands. Catering to modern lifestyle tech and
        everyday creative needs, we bring you the finest collection of
        trending RGB &amp; neon lights, ambient crystal lamps, premium TWS
        earbuds, smartwatches, portable cooling fans, and unique utility
        gadgets.
      </p>
      <p>
        আমাদের প্রতিটি পণ্য নিজস্ব কোয়ালিটি চেকের মাধ্যমে শতভাগ গুণগত মান
        নিশ্চিত করে গ্রাহকের কাছে পৌঁছানো হয়। দেশের স্বনামধন্য কুরিয়ার
        পার্টনারের মাধ্যমে ঢাকা সিটি সহ সমগ্র বাংলাদেশের ৬৪টি জেলাতেই রয়েছে
        আমাদের দ্রুত হোম ডেলিভারি সুবিধা। প্রতিটি অর্ডারে জেনুইন রিপ্লেসমেন্ট
        ওয়ারেন্টি এবং সার্বক্ষণিক কাস্টমার সাপোর্ট প্রদান করে একটি নিরাপদ,
        স্বচ্ছ ও প্রিমিয়াম কেনাকাটার অভিজ্ঞতা দেওয়াই আমাদের মূল অঙ্গীকার।
      </p>
      <p>
        Every product undergoes strict quality inspections to ensure
        uncompromised quality before reaching your doorstep. Partnered with
        top logistics providers, we offer fast and reliable home delivery
        across all 64 districts of Bangladesh, backed by genuine replacement
        warranties and dedicated customer support to ensure a secure,
        transparent, and seamless shopping experience.
      </p>
      <p>
        ২০২৩ সাল থেকে শুরু হওয়া আমাদের পথচলায় এখন পর্যন্ত ৩,০০০+ হ্যাপি
        কাস্টমার Vangcur-এর উপর আস্থা রেখেছেন।
      </p>
      <p>
        Since 2023, over 3,000 happy customers have trusted Vangcur for their
        gadgets and lifestyle needs.
      </p>
    </div>
  );
}
