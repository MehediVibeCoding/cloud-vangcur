import type { Metadata } from 'next';
import PrivacyPolicyClient from './PrivacyPolicyClient';
import { getServerLang } from '@/lib/i18n/getServerLang';
import { brandedTitle } from '@/lib/seoTitle';

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getServerLang();
  const title = lang === 'en' ? 'Privacy Policy - Vangcur' : 'প্রাইভেসি পলিসি - Vangcur';
  const description = lang === 'en'
    ? 'Learn what information Vangcur collects, how we use it, and how we keep it safe.'
    : 'Vangcur (ভাঙচুর) আপনার কী তথ্য সংগ্রহ করে, কীভাবে ব্যবহার করে এবং কীভাবে সুরক্ষিত রাখে তা জানুন।';
  return {
    title: brandedTitle(title),
    description,
    alternates: { canonical: '/privacy-policy' },
    openGraph: {
      type: 'website',
      url: '/privacy-policy',
      title,
      description,
      siteName: 'Vangcur',
      locale: lang === 'en' ? 'en_US' : 'bn_BD',
      images: [{ url: '/og-image-v2.jpg', width: 1200, height: 630, alt: 'Vangcur' }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/og-image-v2.jpg'] },
  };
}

export default function PrivacyPolicyPage() {
  return <PrivacyPolicyClient />;
}
