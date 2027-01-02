// GitHub পাথ: app/products/loading.tsx — নতুন ফাইল (ব্যাচ ২)।
// আগে /products রুটে নিজস্ব loading.tsx ছিল না, তাই Next রুটের app/loading.tsx (হোম স্কেলেটন: Hero + TrustStrip + Categories) দেখাত।
// এখন আসল /products পেজের কাঠামো হুবহু: আসল Navbar ("ফিরে যান" ভ্যারিয়েন্ট) → হেডিং → ২-কলাম কার্ড গ্রিড।
import SkeletonNavbar from '@/app/components/ui/SkeletonNavbar';
import ProductsGridSkeleton from '@/app/components/ui/ProductsGridSkeleton';

export default function ProductsLoading() {
  return (
    // ব্যাকগ্রাউন্ড ProductsPageClient-এর সাথে হুবহু এক (সাইটের ট্রাই-কালার ক্যানভাসের ওপর আধা-স্বচ্ছ)
    <div className="relative flex min-h-screen flex-col justify-between bg-gradient-to-b from-brand-bg/35 via-[#DCEBFD]/45 to-white">
      <div className="relative z-10">
        <SkeletonNavbar showHomeButton />

        <main className="mx-auto mb-11 mt-4 max-w-[1300px] px-5" aria-busy="true">
          {/* হেডিং — আসল h1-এর বাঁ-বর্ডার সহ; লেখা ক্যাটাগরি-ভেদে বদলায় তাই বারটা স্কেলেটন */}
          <div className="mb-5 border-l-[3px] border-brand-light pl-3">
            <div className="h-7 w-40 animate-pulse rounded-md bg-brand-bg/60" />
          </div>

          <ProductsGridSkeleton />
        </main>
      </div>
    </div>
  );
}
