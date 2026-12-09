'use client';

// ==========================================================================
// AuthEffects.tsx — সবসময়-মাউন্টেড (GlobalOverlays-এ একবার) অথ সাইড-ইফেক্ট
// ==========================================================================
// আগে এই দুটো গ্লোবাল কাজ LoginModal.tsx-এর ভেতরে ছিল, তাই LoginModal মাউন্ট না থাকলে (লেজি-মাউন্টের পর
// যেমন হবে) Google OAuth-এর পর লগইন সম্পন্ন করা ও উইশলিস্ট ক্লাউড-সিঙ্ক কাজ করত না:
//   ১. Google OAuth রিডাইরেক্টের পর লগইন সম্পন্ন (checkOAuthCallback → গেস্ট-অর্ডার মার্জ → currentUser সেট)।
//   ২. লগইন-করা অবস্থায় উইশলিস্ট বদলালে saveWishlistToSupabase।
// কোনো UI নেই।
// ==========================================================================

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { showToast } from '@/lib/toast';
import { useWishlistStore } from '@/lib/store/wishlistStore';
import { useAuthStore } from '@/lib/store/authStore';
import {
  checkOAuthCallback, syncWishlistFromSupabase, saveWishlistToSupabase, mergeGuestOrdersToUser,
  markWishlistSyncedFromServer, consumeWishlistSyncedFromServer,
} from '@/lib/authData';
import { useT } from '@/lib/i18n/useT';

// রিডাইরেক্ট শুধু সাইটের ভেতরের পথে ("/..." কিন্তু "//..." বা "/\..." নয়) — অন্য সাইটে পাঠানো ঠেকাতে
const isSafeRedirect = (p: string | null): p is string =>
  !!p && p.startsWith('/') && !p.startsWith('//') && !p.startsWith('/\\');

export default function AuthEffects() {
  const { t } = useT();
  const router = useRouter();
  const supabase = useRef(createClient()).current;
  const oauthCheckedRef = useRef(false);

  useEffect(() => {
    if (oauthCheckedRef.current) return;
    if (window.location.pathname.startsWith('/reset-password')) return;
    oauthCheckedRef.current = true;

    async function applyWishlistSync(userId: string) {
      const items = await syncWishlistFromSupabase(supabase, userId);
      if (items) {
        markWishlistSyncedFromServer();
        useWishlistStore.getState().setWishlist(items);
      } else {
        const local = useWishlistStore.getState().wishlist;
        if (local.length) saveWishlistToSupabase(supabase, userId, local);
      }
    }

    const run = async () => {
      if (window.location.pathname.startsWith('/checkout')) {
        try {
          if (sessionStorage.getItem('vc_checkout_oauth_done') === '1') {
            sessionStorage.removeItem('vc_checkout_oauth_done');
            return;
          }
        } catch {
          // ignore
        }
      }
      const safeUser = await checkOAuthCallback(supabase);
      if (!safeUser) return;
      // 🛡️ আগে গেস্ট-অর্ডার জোড়া লাগানোর কাজ সম্পূর্ণ শেষ করা হচ্ছে,
      // তারপর লগইন-স্টেট সেট করা হচ্ছে — যাতে "আমার অর্ডার" পেজ ডাটা আনার আগেই জোড়া লাগানো শেষ থাকে
      await mergeGuestOrdersToUser(supabase, safeUser.phone || '', safeUser.id || '');
      useAuthStore.getState().setCurrentUser(safeUser);
      await applyWishlistSync(safeUser.id || '');
      showToast(t('Google দিয়ে লগইন সফল হয়েছে'));

      try {
        const redirectPath = sessionStorage.getItem('vc_auth_redirect');
        if (redirectPath) sessionStorage.removeItem('vc_auth_redirect');
        if (isSafeRedirect(redirectPath) && window.location.pathname !== redirectPath) {
          router.push(redirectPath);
        }
      } catch {
        // ignore
      }
    };

    // ⚠️ /checkout-এ পেজ নিজেই (app/checkout/page.tsx) "অর্ডার কনফার্ম" অবস্থায় OAuth ফ্ল্যাগ পড়ে অটো-সাবমিট চালায়।
    // আগে LoginModal ধীরে (dynamic ssr:false) লোড হতো, তাই পেজের কাজ আগে হতো; এখন সেই ক্রম ধরে রাখতে
    // checkout-এ একটু পরে চালানো হয় (পেজ ফ্ল্যাগ নিলে এটা `null` পায়, না নিলে আগের মতোই লগইন সম্পন্ন করে)।
    const onCheckout = window.location.pathname.startsWith('/checkout');
    if (onCheckout) {
      const timer = setTimeout(() => { void run(); }, 1500);
      return () => clearTimeout(timer);
    }
    void run();
  // NOTE (audit): এই react-hooks/exhaustive-deps warning ইচ্ছা করেই ঠিক করা হয়নি — dependency আন্দাজে যোগ করলে অসীম লুপ বা অপ্রত্যাশিত রি-রান হতে পারে।
  }, [router, supabase, t]);

  useEffect(() => {
    const unsub = useWishlistStore.subscribe((state, prevState) => {
      if (state.wishlist === prevState.wishlist) return;
      if (consumeWishlistSyncedFromServer()) return;
      const user = useAuthStore.getState().currentUser;
      if (!user?.id) return;
      saveWishlistToSupabase(supabase, user.id, state.wishlist);
    });
    return unsub;
  }, [supabase]);

  return null;
}
