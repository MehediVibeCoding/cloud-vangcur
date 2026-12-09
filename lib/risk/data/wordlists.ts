// বাংলাদেশি ই-কমার্সের বাস্তব প্যাটার্নের ভিত্তিতে তৈরি শব্দতালিকা।
// সবগুলো merchant কনফিগ থেকে overrideযোগ্য (যোগ/বাদ দেওয়া যায়) — এখানে শুধু ডিফল্ট।

/** ঠিকানায় থাকলে বোঝা যায় এটা একটা "খোঁজা-যায়-এমন" ঠিকানা — গ্রাম, শহর ও প্রাতিষ্ঠানিক */
export const LANDMARK_WORDS: string[] = [
  // গ্রাম/মফস্বল
  'গ্রাম', 'পাড়া', 'পূর্বপাড়া', 'পশ্চিমপাড়া', 'উত্তরপাড়া', 'দক্ষিণপাড়া', 'মধ্যপাড়া',
  'চক', 'চর', 'বিল', 'ডাঙ্গা', 'হাওর', 'বস্তি', 'পল্লী',
  'ডাকঘর', 'পোস্ট', 'পোষ্ট', 'ইউনিয়ন', 'ওয়ার্ড',
  'ঘাট', 'খেয়াঘাট', 'সাঁকো', 'বাঁধ', 'বেরিবাঁধ', 'মাঠ', 'ঈদগাহ', 'দীঘি', 'খালপাড়',
  'বটতলা', 'আমতলা', 'কদমতলা', 'তেঁতুলতলা',
  'মোড়', 'তিনরাস্তা', 'চৌরাস্তা', 'পাঁচমাথা', 'বাজার', 'হাট', 'স্ট্যান্ড',
  // শহর/উপশহর
  'বাড়ি', 'বাসা', 'রোড', 'রাস্তা', 'লেন', 'গলি', 'সড়ক', 'এভিনিউ',
  'ফ্ল্যাট', 'তলা', 'বিল্ডিং', 'ভবন', 'হাউজ', 'প্লট', 'হোল্ডিং', 'ব্লক', 'সেক্টর', 'ফেজ', 'মহল্লা',
  'হাউজিং', 'আবাসিক', 'কলোনি', 'কোয়ার্টার',
  // প্রাতিষ্ঠানিক
  'স্কুল', 'বিদ্যালয়', 'কলেজ', 'মাদ্রাসা', 'বিশ্ববিদ্যালয়', 'ভার্সিটি',
  'মসজিদ', 'মন্দির', 'গির্জা', 'মাজার',
  'মার্কেট', 'প্লাজা', 'কমপ্লেক্স', 'হাসপাতাল', 'ক্লিনিক', 'ফার্মেসি', 'ব্যাংক',
  'থানা', 'ফাঁড়ি', 'পাম্প', 'মিল', 'কারখানা', 'ফ্যাক্টরি',
  // Banglish / ইংরেজি
  'vill', 'village', 'gram', 'post', 'po', 'dakghor', 'upazila', 'thana', 'ps', 'dist', 'district',
  'para', 'bazar', 'bazaar', 'hat', 'mor', 'moor', 'stand', 'ghat', 'char',
  'house', 'road', 'rd', 'lane', 'goli', 'block', 'blk', 'sector', 'sec', 'flat', 'floor',
  'holding', 'plot', 'building', 'bhaban', 'tower', 'plaza', 'market', 'mkt', 'complex',
  'school', 'college', 'madrasa', 'mosque', 'masjid', 'hospital', 'pump', 'station',
];

/** ঠিকানায় থাকলে বোঝা যায় কাস্টমার বাসায় ডেলিভারি নেবে না, ব্রাঞ্চে নিজে যাবে — রিটার্নের ঝুঁকি বাড়ে */
export const COURIER_BRANCH_PHRASES: string[] = [
  'কুরিয়ার অফিস', 'কুরিয়ার থেকে নিব', 'অফিস থেকে নিব', 'ব্রাঞ্চ থেকে নিব', 'শাখা থেকে নিব',
  'স্টেডফাস্ট', 'সুন্দরবন কুরিয়ার', 'এস এ পরিবহন', 'করতোয়া',
  'steadfast branch', 'courier office', 'from branch', 'pickup from', 'self pickup',
];

/** নাম বা ঠিকানায় লেখা থাকলে বোঝা যায় এটা টেস্ট/ফাজলামি অর্ডার, আসল তথ্য না */
export const PRANK_TEST_WORDS: string[] = [
  'টেস্ট', 'চেক করছি', 'এমনি দেখলাম', 'ফাজলামি',
  'test', 'testing', 'trial', 'fake', 'dekhi', 'hudai', 'just checking',
];

/** কাস্টমার আসলে নিতে চায় না এমন ইঙ্গিত — ঠিকানা/নাম ফিল্ডে এলে সতর্কতা */
export const REFUSAL_WORDS: string[] = [
  'টাকা নাই', 'পাঠাবেন না', 'পাঠাইয়েন না', 'অর্ডার বাতিল', 'বাতিল করেন',
  'নিব না', 'কিনব না', 'কিনবো না', 'দরকার নাই', 'ভুলে হয়েছে', 'ভুল অর্ডার',
  'cancel', "don't send", 'dont send', 'kinbona', 'kinbo na', 'kenbona', 'bhul order',
];

/** কাস্টমার নিজের আসল নাম না লিখে সম্পর্কবাচক/জেনেরিক শব্দ লিখলে */
export const GENERIC_NAME_WORDS: string[] = [
  'ভাই', 'আপু', 'ক্রেতা', 'গ্রাহক', 'মালিক', 'স্যার', 'নাম বলব না',
  'customer', 'buyer', 'guest', 'sir', 'boss', 'mr x', 'unknown', 'anonymous', 'test user', 'n/a', 'na',
];

/** গালিগালাজ/অশ্লীল শব্দ — নাম বা ঠিকানায় এলে সরাসরি সন্দেহজনক (প্রাংক/হ্যারাসমেন্ট অর্ডারের লক্ষণ) */
export const PROFANITY_WORDS: string[] = [
  'মাগি', 'চুদা', 'চোদা', 'খানকি', 'মাদারচোদ', 'বাল', 'কুত্তা', 'হারামি', 'বেশ্যা',
  'chuda', 'khanki', 'madarchod', 'harami', 'bessha',
];

/** ট্রানজেকশন আইডির ঘরে এই ধরনের লেখা থাকলে সেটা আসল আইডি না, ফাঁকিবাজি */
export const FAKE_TXN_WORDS: string[] = [
  'দিছি', 'দিবো', 'দিলাম', 'পাঠাইসি', 'কালকে দিব', 'পরে দিব', 'কল দেন', 'ফোন দেন',
  'dici', 'disi', 'dibo', 'dilam', 'paid', 'done', 'ok', 'yes', 'pathaisi', 'send', 'sent',
  'kalke', 'pore dibo', 'call den', 'phone den', 'bkash', 'nogod', 'rocket', 'cash', 'cod',
  'full paid', 'already paid', 'payment done', 'korini', 'kori nai',
];

/** স্পষ্ট ডামি সংখ্যা সিরিজ — ট্রানজেকশন আইডি বা এরকম ঘরে এলে সন্দেহজনক */
export const FAKE_TXN_NUMBER_SERIES: string[] = [
  '123456', '12345678', '1234567890', '000000', '00000000', '111111', '999999', '112233', '123123',
];

/** পরিচিত, বহুল-ব্যবহৃত ডামি মোবাইল নম্বর (সবগুলো ০১[৩-৯] ফরম্যাটে স্বাভাবিকীকরণের পর তুলনা হয়) */
export const DUMMY_PHONE_NUMBERS: string[] = [
  '01700000000', '01800000000', '01900000000', '01600000000', '01500000000', '01300000000', '01400000000',
  '01712345678', '01812345678', '01912345678', '01612345678', '01798765432', '01898765432',
  '01711122233', '01711223344', '01711111111', '01822222222', '01933333333',
];

/** টেক্সটে (ঠিকানা/নাম) নিচের তালিকার কোনো phrase সাবস্ট্রিং হিসেবে আছে কিনা — বাংলা ও ইংরেজি উভয় মেলায় */
export function containsAny(normalizedLowerText: string, phrases: string[]): string | null {
  for (const p of phrases) {
    if (normalizedLowerText.includes(p.toLowerCase())) return p;
  }
  return null;
}

/** পুরো শব্দ বা বাক্যাংশ খোঁজে (বাংলা ও ইংরেজি উভয় অক্ষরের সীমানায়) */
export function containsWholePhrase(normalizedLowerText: string, phrases: string[]): string | null {
  const normalized = normalizedLowerText.normalize('NFC').replace(/[^a-z0-9\u0980-\u09FF]+/g, ' ').trim();
  if (!normalized) return null;
  const padded = ` ${normalized} `;
  for (const p of phrases) {
    const clean = p.normalize('NFC').toLowerCase().replace(/[^a-z0-9\u0980-\u09FF]+/g, ' ').trim();
    if (clean && padded.includes(` ${clean} `)) return p;
  }
  return null;
}
