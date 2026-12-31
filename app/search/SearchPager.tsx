'use client';

// ফাইলের পাথ: app/search/SearchPager.tsx
// সার্চ রেজাল্টের নাম্বার পেজিনেশন — /products-এর সাথে একই প্রিমিয়াম ডিজাইন (app/components/ui/ListingPager.tsx)।
// সার্চ ফলাফল ব্রাউজারে ইন-মেমোরি থাকে, তাই এখানে Link নয়, বাটন: ক্লিকে সাথে সাথে পেজ বদলায় (নেটওয়ার্ক ছাড়া)।

import ListingPager from '@/app/components/ui/ListingPager';

export default function SearchPager({
  page, totalPages, onChange,
}: { page: number; totalPages: number; onChange: (p: number) => void }) {
  return <ListingPager page={page} totalPages={totalPages} onChange={onChange} />;
}
