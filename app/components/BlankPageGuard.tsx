'use client';

// পাহারাদার: /products-এ পেজের জায়গা ফাঁকা (কোনো <main>/<h1> নেই) হয়ে গেলে স্কেলেটন দেখায়,
// কয়েক সেকেন্ডেও কনটেন্ট না এলে পেজ রিফ্রেশ করে। একই ঠিকানায় ১ মিনিটে একবারের বেশি নিজে রিফ্রেশ করে না।
// সাধারণ সময়ে কোনো রিকোয়েস্ট পাঠায় না।
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import SkeletonNavbar from '@/app/components/ui/SkeletonNavbar';
import ProductsGridSkeleton from '@/app/components/ui/ProductsGridSkeleton';

const CHECK_MS = 300;
const SHOW_AFTER_MS = 600;
const RELOAD_AFTER_MS = 4000;
const KEY = 'vc_blank_reload';

function canAutoReload(): boolean {
  try {
    const [href, at] = (sessionStorage.getItem(KEY) || '').split('|');
    if (href === window.location.href && Date.now() - Number(at) < 60000) return false;
    sessionStorage.setItem(KEY, `${window.location.href}|${Date.now()}`);
    return true;
  } catch {
    return false; // মনে রাখা না গেলে রিফ্রেশ-চক্রের ঝুঁকি নেওয়া হয় না
  }
}

export default function BlankPageGuard() {
  const pathname = usePathname();
  const [state, setState] = useState<'ok' | 'blank' | 'stuck'>('ok');

  useEffect(() => {
    setState('ok');
    if (pathname !== '/products' && !pathname.startsWith('/products/')) return undefined;
    let since = 0;
    let tried = false;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden' || document.querySelector('main, h1')) {
        since = 0;
        tried = false;
        setState('ok');
        return;
      }
      if (!since) since = Date.now();
      const blankFor = Date.now() - since;
      if (blankFor >= RELOAD_AFTER_MS && !tried) {
        tried = true;
        if (navigator.onLine !== false && canAutoReload()) window.location.reload();
        else setState('stuck');
      } else if (blankFor >= SHOW_AFTER_MS && !tried) {
        setState('blank');
      }
    }, CHECK_MS);
    return () => window.clearInterval(id);
  }, [pathname]);

  if (state === 'ok') return null;
  return (
    <div className="fixed inset-0 z-[900] overflow-y-auto bg-gradient-to-b from-brand-bg via-[#DCEBFD] to-white">
      <SkeletonNavbar showHomeButton />
      <div className="mx-auto mt-4 max-w-[1300px] px-5">
        {state === 'stuck' && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mx-auto mb-4 block rounded-full bg-brand-light px-7 py-3 font-body text-sm font-bold text-white"
          >
            আবার লোড করুন
          </button>
        )}
        <ProductsGridSkeleton />
      </div>
    </div>
  );
}
