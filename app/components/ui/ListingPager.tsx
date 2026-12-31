'use client';

// ফাইলের পাথ: app/components/ui/ListingPager.tsx
// [NEW, ডিসেম্বর ২০২৬] সার্চ রেজাল্ট (/search) ও প্রোডাক্ট লিস্ট (/products)-এর পেজ-নম্বর — একই প্রিমিয়াম ডিজাইন, একটাই কম্পোনেন্ট।
// ডিজাইন: আমাদের কার্ড/ইনপুটের মাপের মাঝারি কোণ (১৪px — পুরো-গোলও না, চ্যাপ্টাও না), হালকা ফ্রস্টেড ট্রে,
// সক্রিয় পেজে ব্র্যান্ড-গ্রেডিয়েন্ট + নরম ছায়া + অল্প উঁচু ভাব, প্রেসে ছোট চাপ (vc-press)।
// দুই মোড:
//   • href দিলে → <Link> (SEO-র জন্য /products — আসল URL, ক্রল-যোগ্য)
//   • onChange দিলে → <button> (সার্চ — ফলাফল ব্রাউজারে ইন-মেমোরি, নেটওয়ার্ক ছাড়াই বদলায়)
// প্রিফেচ: শুধু লিংক-মোডে, আর শুধু পেজ-নম্বর বারটা পর্দার কাছাকাছি এলে *পরের* পেজ (N+1) একবার প্রিফেচ হয়।
// N+1 দেখা শেষে নতুন পেজে বারটা আবার কাছে এলে তখন N+2 — আগেভাগে সব পেজ নয়।

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import { useT } from '@/lib/i18n/useT';

function ChevronLeftIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18l6-6-6-6" />
    </svg>
  );
}

// অনেক পেজ হলে (…) দিয়ে সংক্ষিপ্ত — সবসময় প্রথম/শেষ/বর্তমান ও তার আশেপাশের দুটো
export function getPageNumbers(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set<number>([1, total, current, current - 1, current + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: (number | 'ellipsis')[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push('ellipsis');
    out.push(p);
  });
  return out;
}

// সরু ফোনেও (≤৪০০px) এক সারিতে ধরার জন্য বাটন একটু ছোট
const base = 'vc-press flex h-10 min-w-10 items-center justify-center rounded-[14px] px-2.5 font-body text-[13.5px] font-extrabold no-underline max-[400px]:h-[34px] max-[400px]:min-w-[34px] max-[400px]:px-1.5 max-[400px]:text-[12.5px]';
const idle = `${base} cursor-pointer border border-transparent bg-transparent text-ink hover:border-border-base hover:bg-white hover:text-brand-light`;
const arrow = `${base} cursor-pointer border border-border-base/80 bg-white text-ink shadow-2xs hover:border-brand-light hover:text-brand-light`;
const off = `${base} cursor-not-allowed border border-transparent bg-transparent text-muted/40`;
const on = `${base} -translate-y-px bg-gradient-to-br from-info to-brand-light text-white shadow-[0_6px_16px_rgba(0,88,199,.28)]`;

interface Props {
  page: number;
  totalPages: number;
  /** লিংক-মোড: পেজ নম্বর থেকে href */
  hrefFor?: (page: number) => string;
  /** বাটন-মোড: ইন-মেমোরি পেজ বদল */
  onChange?: (page: number) => void;
  className?: string;
  /** লিংক-মোডে ক্লিকের আগে ডাকে */
  onLinkClick?: (page: number, e: React.MouseEvent) => void;
}

export default function ListingPager({ page, totalPages, hrefFor, onChange, className = '', onLinkClick }: Props) {
  const { lang } = useT();
  const router = useRouter();
  const navRef = useRef<HTMLElement>(null);
  const en = lang === 'en';

  // পরের পেজ প্রিফেচ — শুধু বারটা স্ক্রিনের ~৪০০px কাছে এলে, প্রতি (পেজ) একবার
  const nextHref = hrefFor && page < totalPages ? hrefFor(page + 1) : null;
  useEffect(() => {
    const el = navRef.current;
    if (!el || !nextHref || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        try { router.prefetch(nextHref, { kind: PrefetchKind.FULL }); } catch { /* প্রিফেচ ব্যর্থ হলে কিছু ভাঙে না */ }
      },
      { rootMargin: '400px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [nextHref, router]);

  if (totalPages <= 1) return null;
  const nums = getPageNumbers(page, totalPages);

  const item = (p: number, content: React.ReactNode, cls: string, label: string) => {
    if (hrefFor) return <Link prefetch={false} key={label} href={hrefFor(p)} onClick={(e) => onLinkClick?.(p, e)} className={cls} aria-label={label}>{content}</Link>;
    return <button type="button" key={label} className={cls} onClick={() => onChange?.(p)} aria-label={label}>{content}</button>;
  };

  const prevLabel = en ? 'Previous page' : 'আগের পেজ';
  const nextLabel = en ? 'Next page' : 'পরের পেজ';

  return (
    <nav ref={navRef} aria-label="Pagination" className={`mt-9 flex justify-center ${className}`}>
      <div className="inline-flex max-w-full items-center gap-1 rounded-[20px] border border-white/70 bg-white/75 p-1.5 shadow-sh1 backdrop-blur-[10px] max-[400px]:gap-0.5 max-[400px]:p-1">
        {page > 1
          ? item(page - 1, <ChevronLeftIcon />, arrow, prevLabel)
          : <span role="link" aria-disabled="true" aria-label={prevLabel} className={off}><ChevronLeftIcon /></span>}

        {nums.map((p, i) =>
          p === 'ellipsis' ? (
            <span key={`e${i}`} aria-hidden="true" className="flex h-10 min-w-5 items-center justify-center text-[13px] font-bold text-muted max-[400px]:h-[34px] max-[400px]:min-w-4">…</span>
          ) : p === page ? (
            <span key={p} className={on} aria-current="page">{p}</span>
          ) : (
            item(p, p, idle, en ? `Page ${p}` : `পেজ ${p}`)
          ),
        )}

        {page < totalPages
          ? item(page + 1, <ChevronRightIcon />, arrow, nextLabel)
          : <span role="link" aria-disabled="true" aria-label={nextLabel} className={off}><ChevronRightIcon /></span>}
      </div>
    </nav>
  );
}
