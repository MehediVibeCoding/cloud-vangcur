import type { Metadata } from 'next';
import GuideClient from './GuideClient';
import { getServerLang } from '@/lib/i18n/getServerLang';
import { brandedTitle } from '@/lib/seoTitle';

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getServerLang();
  const title = lang === 'en' ? 'User Guide & How to Order - Vangcur' : 'ইউজার গাইড ও অর্ডার সহায়িকা - Vangcur';
  const description = lang === 'en'
    ? 'Complete architecture and step-by-step user guide on how to search products, apply coupons, place orders, verify bKash or Nagad payments, track deliveries, and submit reviews on Vangcur.'
    : 'Vangcur (ভাঙচুর) ওয়েবসাইট ব্যবহারের পূর্ণাঙ্গ নির্দেশিকা — কীভাবে পণ্য খুঁজবেন, কুপন ব্যবহার করবেন, ৩-ধাপে অর্ডার করবেন, বিকাশ বা নগদ পেমেন্ট নিশ্চিত করবেন, পার্সেল ট্র্যাক করবেন এবং রিভিউ প্রদান করবেন।';
  return {
    title: brandedTitle(title),
    description,
    alternates: { canonical: '/guide' },
    openGraph: {
      type: 'website',
      url: '/guide',
      title,
      description,
      siteName: 'Vangcur',
      locale: lang === 'en' ? 'en_US' : 'bn_BD',
      images: [{ url: '/og-image-v2.jpg', width: 1200, height: 630, alt: 'Vangcur' }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/og-image-v2.jpg'] },
  };
}

export default function GuidePage() {
  return <GuideClient />;
}
