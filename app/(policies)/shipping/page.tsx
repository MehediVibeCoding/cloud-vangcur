import type { Metadata } from 'next';
import ShippingClient from './ShippingClient';
import { getServerLang } from '@/lib/i18n/getServerLang';
import { brandedTitle } from '@/lib/seoTitle';

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getServerLang();
  const title = lang === 'en' ? 'Order & Shipping Policy - Vangcur' : 'অর্ডার ও শিপিং তথ্য - Vangcur';
  const description = lang === 'en'
    ? "Learn about Vangcur's order verification process, home delivery timelines, closed-box shipping, and courier rates across Bangladesh."
    : 'Vangcur (ভাঙচুর)-এর অর্ডার ভেরিফিকেশন, হোম ডেলিভারি সময়সীমা, ক্লোজড-বক্স ডেলিভারি ও কুরিয়ার ট্র্যাকিং সংক্রান্ত পূর্ণাঙ্গ নীতিমালা।';
  return {
    title: brandedTitle(title),
    description,
    alternates: { canonical: '/shipping' },
    openGraph: {
      type: 'website',
      url: '/shipping',
      title,
      description,
      siteName: 'Vangcur',
      locale: lang === 'en' ? 'en_US' : 'bn_BD',
      images: [{ url: '/og-image-v2.jpg', width: 1200, height: 630, alt: 'Vangcur' }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/og-image-v2.jpg'] },
  };
}

export default function ShippingPage() {
  return <ShippingClient />;
}
