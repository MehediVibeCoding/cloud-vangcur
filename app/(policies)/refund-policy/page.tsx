import type { Metadata } from 'next';
import RefundPolicyClient from './RefundPolicyClient';
import { getServerLang } from '@/lib/i18n/getServerLang';
import { brandedTitle } from '@/lib/seoTitle';

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getServerLang();
  const title = lang === 'en' ? 'Return & Refund Policy - Vangcur' : 'রিটার্ন ও রিফান্ড পলিসি - Vangcur';
  const description = lang === 'en'
    ? "Vangcur's full policy on product returns, exchanges, replacements, and refunds."
    : 'Vangcur (ভাঙচুর)-এর প্রোডাক্ট রিটার্ন, এক্সচেঞ্জ, রিপ্লেসমেন্ট ও রিফান্ড সংক্রান্ত পূর্ণাঙ্গ নীতিমালা।';
  return {
    title: brandedTitle(title),
    description,
    alternates: { canonical: '/refund-policy' },
    openGraph: {
      type: 'website',
      url: '/refund-policy',
      title,
      description,
      siteName: 'Vangcur',
      locale: lang === 'en' ? 'en_US' : 'bn_BD',
      images: [{ url: '/og-image-v2.jpg', width: 1200, height: 630, alt: 'Vangcur' }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/og-image-v2.jpg'] },
  };
}

export default function RefundPolicyPage() {
  return <RefundPolicyClient />;
}
