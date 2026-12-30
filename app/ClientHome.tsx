'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Navbar from './components/layout/Navbar';
import HeroSlider from './components/home/HeroSlider';
import TrustStrip from './components/home/TrustStrip';
import Categories from './components/home/Categories';
import ProductGrid from './components/home/ProductGrid';
import CustomerGallery from './components/home/CustomerGallery';
import FAQ from './components/home/FAQ';
import ProductNotice from './components/home/ProductNotice';
import CategoryShowcase from './components/home/CategoryShowcase';
import SpotlightSection from './components/home/SpotlightSection';
import BrandMarquee from './components/home/BrandMarquee';
import About from './components/home/About';
import Footer from './components/layout/Footer';
import { useCartStore, cartCount } from '@/lib/store/cartStore';
import { useWishlistStore } from '@/lib/store/wishlistStore';
import { useAuthStore } from '@/lib/store/authStore';
import { OPEN_CART_EVENT, OPEN_WISHLIST_EVENT, OPEN_TRACK_ORDER_EVENT } from '@/lib/uiEvents';
import type { Product, Category } from '@/types';
import type { HeroCard } from '@/lib/heroSliderData';
import type { ShowcaseConfig } from '@/lib/showcaseData';

const LoginModal = dynamic(() => import('./components/auth/LoginModal'));

interface ClientHomeProps {
  initialProducts: Product[];
  initialCategories?: Category[];
  initialHeroCards?: HeroCard[];
  initialCategory?: string;
  initialHasMore?: boolean;
  initialTotal?: number;
  /** শুধু হোম পেজ (app/page.tsx) পাঠায় — না এলে (যেমন /category/[slug]) শোকেস সেকশন দেখায় না */
  initialShowcase?: ShowcaseConfig;
  initialGallery?: { id: number | string; image_url?: string | null; like_count?: number | string | null; created_at?: string }[] | null;
}

export default function ClientHome({
  initialProducts,
  initialCategories,
  initialHeroCards,
  initialCategory,
  initialHasMore,
  initialTotal,
  initialShowcase,
  initialGallery,
}: ClientHomeProps) {
  const cartQty = useCartStore((s) => cartCount(s.cart));
  const wishQty = useWishlistStore((s) => s.wishlist.length);
  const currentUser = useAuthStore((s) => s.currentUser);
  const [loginOpen, setLoginOpen] = useState(false);

  // 🎬 হোমের এন্ট্রি অ্যানিমেশন (হিরো কার্ড, ট্রাস্ট স্ট্রিপ, ScrollReveal সেকশন) চলবে শুধু যখন হোম ডকুমেন্টের প্রথম লোডেই
  // সার্ভারের HTML থেকে হাইড্রেট হচ্ছে। অ্যাকাউন্ট/চেকআউট/কালেকশন/সার্চ/প্রোডাক্ট ইত্যাদি থেকে ক্লায়েন্ট-নেভিগেশনে (ব্যাক বা
  // লিংক) হোম আবার মাউন্ট হলে <html>-এ data-skip-home-anim বসাই — HeroSlider/TrustStrip-এর CSS ও ScrollReveal এটা দেখে
  // অ্যানিমেশন বাদ দেয়। রেন্ডারের সময়েই বসাই (DOM ঢোকার আগে), নইলে অ্যানিমেশন শুরু হয়ে যেত। অ্যাট্রিবিউটটা ডকুমেন্টের
  // বাকি সময় থাকে; পুরো রিলোড = নতুন ডকুমেন্ট, তখন আবার প্রথম-লোডের মতো অ্যানিমেশন চলে।
  // প্রথম-লোড চেনার উপায়: সার্ভারের আঁকা #catCardsGrid আগে থেকেই DOM-এ আছে এবং এই ডকুমেন্টে হোম আগে বুট হয়নি।
  // (বুট-চিহ্ন বসে effect-এ, রেন্ডারে নয় — তাই dev StrictMode-এর দ্বিতীয় রেন্ডারেও একই সিদ্ধান্ত হয়।)
  useState(() => {
    if (typeof document === 'undefined') return null;
    const booted = (window as unknown as { __vcHomeBooted?: boolean }).__vcHomeBooted === true;
    const landing = !booted && document.getElementById('catCardsGrid') !== null;
    if (!landing) document.documentElement.setAttribute('data-skip-home-anim', '');
    return null;
  });
  useEffect(() => {
    (window as unknown as { __vcHomeBooted?: boolean }).__vcHomeBooted = true;
  }, []);

  useEffect(() => {
    try {
      sessionStorage.removeItem('vc_quick_order_items');
      localStorage.removeItem('vc_quick_order_items');
    } catch {
      // ignore
    }
  }, []);

  return (
    <>
      <Navbar
        cartCount={cartQty}
        wishCount={wishQty}
        currentUser={currentUser}
        onCartClick={() => window.dispatchEvent(new CustomEvent(OPEN_CART_EVENT))}
        onWishClick={() => window.dispatchEvent(new CustomEvent(OPEN_WISHLIST_EVENT))}
        onTrackClick={() => window.dispatchEvent(new CustomEvent(OPEN_TRACK_ORDER_EVENT))}
        onLoginClick={() => setLoginOpen(true)}
      />
      <HeroSlider initialCards={initialHeroCards} />
      <TrustStrip />
      <Categories initialCategories={initialCategories} />
      <ProductGrid initialProducts={initialProducts} initialCategories={initialCategories} initialCategory={initialCategory} initialHasMore={initialHasMore} initialTotal={initialTotal} />
      <ProductNotice />
      {initialShowcase?.enabled && (
        <>
          <CategoryShowcase heading={initialShowcase.heading} cards={initialShowcase.cards} />
          <SpotlightSection items={initialShowcase.spotlights} />
        </>
      )}
      <BrandMarquee />
      <CustomerGallery initialReviews={initialGallery} />
      <FAQ />
      <About />
      <Footer />
      {loginOpen && <LoginModal isOpen={loginOpen} onClose={() => setLoginOpen(false)} />}
    </>
  );
}
