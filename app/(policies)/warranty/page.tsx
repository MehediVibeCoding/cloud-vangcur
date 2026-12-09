import type { Metadata } from 'next';
import WarrantyClient from './WarrantyClient';
import { getServerLang } from '@/lib/i18n/getServerLang';
import { brandedTitle } from '@/lib/seoTitle';

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getServerLang();
  const title = lang === 'en' ? 'Warranty Policy - Vangcur' : 'ওয়ারেন্টি নীতিমালা (Warranty Policy) - Vangcur';
  const description = lang === 'en'
    ? 'Vangcur warranty policy: replacement, service and official warranty with a duration that depends on the product, what is covered, claim requirements and how to claim.'
    : 'Vangcur (ভাঙচুর)-এর ওয়ারেন্টি নীতিমালা: রিপ্লেসমেন্ট, সার্ভিস ও অফিসিয়াল ওয়ারেন্টি (মেয়াদ পণ্যভেদে আলাদা), কী কভার হয়, ক্লেইমের শর্ত ও ক্লেইম করার নিয়ম।';
  return {
    title: brandedTitle(title),
    description,
    alternates: { canonical: '/warranty' },
    openGraph: {
      type: 'website',
      url: '/warranty',
      title,
      description,
      siteName: 'Vangcur',
      locale: lang === 'en' ? 'en_US' : 'bn_BD',
      images: [{ url: '/og-image-v2.jpg', width: 1200, height: 630, alt: 'Vangcur' }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/og-image-v2.jpg'] },
  };
}

export default function WarrantyPage() {
  return <WarrantyClient />;
}
