'use client';

import { useState } from 'react';
import Link from 'next/link';
import LoginModal from '@/app/components/auth/LazyLoginModal';
import Navbar from '@/app/components/layout/Navbar';
import Footer from '@/app/components/layout/Footer';
import ProgressiveProductGrid from '@/app/components/product/ProgressiveProductGrid';
import ListingPager from '@/app/components/ui/ListingPager';
import { useCartStore, cartCount } from '@/lib/store/cartStore';
import { useWishlistStore } from '@/lib/store/wishlistStore';
import { useAuthStore } from '@/lib/store/authStore';
import { OPEN_CART_EVENT, OPEN_WISHLIST_EVENT, OPEN_TRACK_ORDER_EVENT } from '@/lib/uiEvents';
import { usePageLadder } from '@/lib/usePageLadder';
import { useT } from '@/lib/i18n/useT';
import type { Product } from '@/types';
import { useCatalog } from '@/lib/useCatalog';
import { prodInCat } from '@/lib/productData';
import ListingFilter from '@/app/components/filter/ListingFilter';
import FilteredProducts from '@/app/components/filter/FilteredProducts';
import { isFiltering, useListingEntry } from '@/lib/store/listingFilterStore';
import type { ProductsListPaging } from '@/lib/productData';


function EmptyBoxIcon() {
  return (
    <svg aria-hidden="true" width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 8.5 12 4l9 4.5-9 4.5-9-4.5Z" />
      <path d="M3 8.5v7L12 20l9-4.5v-7" />
      <path d="M12 13v7" />
    </svg>
  );
}

function buildHref(page: number, activeCat: string): string {
  const qs = new URLSearchParams();
  if (activeCat !== 'all') qs.set('cat', activeCat);
  if (page > 1) qs.set('page', String(page));
  const q = qs.toString();
  return `/products${q ? `?${q}` : ''}`;
}

interface ProductsPageClientProps {
  products: Product[];
  paging: ProductsListPaging;
  activeCat: string;
  categoryName?: string;
}

export default function ProductsPageClient({ products, paging, activeCat, categoryName }: ProductsPageClientProps) {
  const { t, lang } = useT();
  const cartQty = useCartStore((s) => cartCount(s.cart));
  const wishQty = useWishlistStore((s) => s.wishlist.length);
  const currentUser = useAuthStore((s) => s.currentUser);
  const [loginOpen, setLoginOpen] = useState(false);

  const { page, totalPages } = paging;
  const filtering = isFiltering(useListingEntry(activeCat).filters);
  const [filterOpen, setFilterOpen] = useState(false);
  const catalog = useCatalog(filtering || filterOpen);
  const scope = catalog && (activeCat === 'all' ? catalog : catalog.filter((p) => prodInCat(p, activeCat)));
  const hrefFor = (p: number) => buildHref(p, activeCat);
  const { onPageClick, onBack, loading } = usePageLadder(page, hrefFor);
  const heading = categoryName
    ? (lang === 'en' ? <>{categoryName} <span className="text-brand-light">Products</span></> : <>{categoryName} <span className="text-brand-light">সমূহ</span></>)
    : (lang === 'en' ? <>All <span className="text-brand-light">Products</span></> : <>{t('সকল')} <span className="text-brand-light">{t('প্রোডাক্ট')}</span></>);

  return (
    <div className="relative min-h-screen bg-gradient-to-b from-brand-bg/35 via-[#DCEBFD]/45 to-white flex flex-col justify-between">
      <div className="relative z-10">
        <Navbar
          showHomeButton
          onBackButton={onBack}
          cartCount={cartQty}
          wishCount={wishQty}
          currentUser={currentUser}
          onCartClick={() => window.dispatchEvent(new CustomEvent(OPEN_CART_EVENT))}
          onWishClick={() => window.dispatchEvent(new CustomEvent(OPEN_WISHLIST_EVENT))}
          onTrackClick={() => window.dispatchEvent(new CustomEvent(OPEN_TRACK_ORDER_EVENT))}
          onLoginClick={() => setLoginOpen(true)}
        />

        <main aria-busy={loading} className={`mx-auto mb-11 mt-4 max-w-[1300px] px-5 ${loading ? 'opacity-40' : ''}`}>
          <div className="mb-5 flex items-center justify-between gap-2">
            <h1 className="border-l-[3px] border-brand-light pl-3 font-body text-xl font-bold text-ink">
              {heading}
            </h1>
            <ListingFilter storeKey={activeCat} items={scope} onOpenChange={setFilterOpen} />
          </div>

          {filtering ? (
            <FilteredProducts storeKey={activeCat} items={scope} />
          ) : products.length === 0 ? (
            <div className="flex flex-col items-center gap-3.5 px-5 py-[60px] text-center">
              <div className="flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br from-brand-bg/50 to-surface-muted text-brand-light/60">
                <EmptyBoxIcon />
              </div>
              <p className="text-sm text-muted">{t('এই ক্যাটাগরিতে এখন কোনো পণ্য নেই')}</p>
              <Link prefetch={false}
                href="/"
                className="inline-flex items-center gap-2 rounded-full border-none bg-gradient-to-r from-info to-brand-light px-7 py-3 font-body text-sm font-bold text-white shadow-sh2 transition-brand duration-brand hover:brightness-[1.03] no-underline"
              >
                {lang === 'en' ? 'Back to Home' : 'হোমে ফিরে যান'}
              </Link>
            </div>
          ) : (
            <>
              <ProgressiveProductGrid products={products} />

              <ListingPager page={page} totalPages={totalPages} hrefFor={hrefFor} onLinkClick={onPageClick} />
            </>
          )}
        </main>
      </div>

      <Footer />

      <LoginModal isOpen={loginOpen} onClose={() => setLoginOpen(false)} />
    </div>
  );
}
