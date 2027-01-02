import type { Metadata } from 'next';
import { ProductsListing, productsMetadata } from '@/app/products/productsListing';
import { decodeSegment } from '@/lib/productsPath';

export const revalidate = 86400;

// বিল্ডে প্রি-রেন্ডার নেই; প্রথম ভিজিটে বানিয়ে ক্যাশ হয় (on-demand ISR)
export async function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ cat: string; page: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { cat, page } = await params;
  return productsMetadata(decodeSegment(cat), page);
}

export default async function Page({ params }: Props) {
  const { cat, page } = await params;
  return <ProductsListing cat={decodeSegment(cat)} page={page} />;
}
