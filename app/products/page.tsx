import type { Metadata } from 'next';
import { ProductsListing, productsMetadata } from './productsListing';

// ⚡ স্ট্যাটিক (ISR)। পেজ/ক্যাটাগরির আলাদা আসল রুট আছে (lib/productsPath.ts)।
export const revalidate = 86400;

export async function generateMetadata(): Promise<Metadata> {
  return productsMetadata(undefined, undefined);
}

export default async function ProductsPage() {
  return <ProductsListing />;
}
