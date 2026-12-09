import type { Metadata } from 'next';
import TermsClient from './TermsClient';
import { getServerLang } from '@/lib/i18n/getServerLang';
import { brandedTitle } from '@/lib/seoTitle';

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getServerLang();
  const title = lang === 'en' ? 'Terms & Conditions - Vangcur' : 'শর্তাবলী (Terms & Conditions) - Vangcur';
  const description = lang === 'en'
    ? "Read Vangcur's order, delivery, unboxing video, warranty, and usage terms before shopping with us."
    : 'Vangcur (ভাঙচুর) থেকে কেনাকাটার আগে আমাদের অর্ডার, ডেলিভারি, আনবক্সিং ভিডিও, ওয়ারেন্টি ও ব্যবহারের শর্তাবলী পড়ে নিন।';
  return {
    title: brandedTitle(title),
    description,
    alternates: { canonical: '/terms' },
    openGraph: {
      type: 'website',
      url: '/terms',
      title,
      description,
      siteName: 'Vangcur',
      locale: lang === 'en' ? 'en_US' : 'bn_BD',
      images: [{ url: '/og-image-v2.jpg', width: 1200, height: 630, alt: 'Vangcur' }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/og-image-v2.jpg'] },
  };
}

export default function TermsPage() {
  return <TermsClient />;
}
