'use client';

// চেকআউটের ব্যর্থতা-অবস্থা: WhatsApp বাটন, সার্ভিস-বন্ধ প্যানেল ও "অর্ডার গৃহীত" স্ক্রিন।

type Lang = 'bn' | 'en';

export function WhatsAppOrderButton({ href, lang }: { href: string; lang: Lang }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex w-full items-center justify-center gap-2 rounded-full bg-[#25D366] py-[13.5px] font-body text-[15px] font-bold text-white shadow-sh2 transition-[filter] duration-brand hover:brightness-[1.03] active:scale-[0.97]"
    >
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.6-5.2A8.5 8.5 0 1 1 21 11.5Z" />
      </svg>
      {lang === 'en' ? 'Send order on WhatsApp' : 'WhatsApp-এ অর্ডার পাঠান'}
    </a>
  );
}

export function ServiceDownPanel({ href, lang, onRetry }: { href: string; lang: Lang; onRetry: () => void }) {
  return (
    <div role="alert" className="mb-4 rounded-[20px] border border-amber-300/80 bg-amber-50 p-5 text-center shadow-xs">
      <h4 className="font-body text-[15.5px] font-bold text-ink">
        {lang === 'en' ? 'Temporary problem — please order on WhatsApp' : 'সাময়িক সমস্যা, WhatsApp-এ অর্ডার করুন'}
      </h4>
      <p className="mb-4 mt-2 font-body text-[12.5px] leading-[1.7] text-ink/80">
        {lang === 'en'
          ? 'Online payment is unavailable right now, so please do not send any money yet. Your details and products are already written in the message. Just press send and we will help you complete the order.'
          : 'এই মুহূর্তে অনলাইন পেমেন্ট নেওয়া যাচ্ছে না, তাই এখন কোনো টাকা পাঠাবেন না। আপনার তথ্য ও পণ্য মেসেজে লেখা আছে — শুধু Send চাপুন, আমরা অর্ডারটি সম্পন্ন করে দেব।'}
      </p>
      <WhatsAppOrderButton href={href} lang={lang} />
      <button type="button" onClick={onRetry} className="mt-3 cursor-pointer font-body text-[12.5px] font-bold text-brand-light hover:text-brand-light-hover">
        {lang === 'en' ? 'Try again' : 'আবার চেষ্টা করুন'}
      </button>
    </div>
  );
}

/** কাস্টমারের নেট সমস্যা / সংযোগ-অনিশ্চয়তা: href দিলে (বারবার ব্যর্থ হলে) WhatsApp বাটনও আসে */
export function ConnectionPanel({
  lang,
  title,
  body,
  onRetry,
  href,
}: {
  lang: Lang;
  title: string;
  body: string;
  onRetry?: () => void;
  href?: string;
}) {
  return (
    <div role="alert" className="mb-4 rounded-[20px] border border-amber-300/80 bg-amber-50 p-5 text-center shadow-xs">
      <h4 className="font-body text-[15px] font-bold text-ink">{title}</h4>
      <p className="mb-3 mt-2 font-body text-[12.5px] leading-[1.7] text-ink/80">{body}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="cursor-pointer font-body text-[13px] font-bold text-brand-light hover:text-brand-light-hover">
          {lang === 'en' ? 'Try again' : 'আবার চেষ্টা করুন'}
        </button>
      )}
      {href && (
        <div className="mt-3">
          <WhatsAppOrderButton href={href} lang={lang} />
        </div>
      )}
    </div>
  );
}

/** শুধু বার্তা (WhatsApp ছাড়া) — স্টক শেষ/ভুল তথ্য/ধীর নেট ইত্যাদির জন্য */
export function InlineNotice({ message, tone = 'warn' }: { message: string; tone?: 'warn' | 'info' }) {
  return (
    <p
      role="alert"
      className={`mt-3 rounded-[16px] border px-4 py-3 text-center font-body text-[12.5px] font-bold leading-[1.6] text-ink ${
        tone === 'info' ? 'border-sky-200 bg-sky-50' : 'border-amber-300/80 bg-amber-50'
      }`}
    >
      {message}
    </p>
  );
}

export function OrderFailedPanel({ href, lang, message }: { href: string; lang: Lang; message: string }) {
  return (
    <div role="alert" className="mt-3 rounded-[20px] border border-amber-300/80 bg-amber-50 p-4 text-center shadow-xs">
      <p className="font-body text-[13px] font-bold leading-[1.6] text-ink">{message}</p>
      <p className="mb-3 mt-1 font-body text-[12px] leading-[1.6] text-ink/80">
        {lang === 'en'
          ? 'You can send this order to us on WhatsApp. If you already paid, do not pay again.'
          : 'অর্ডারটি WhatsApp-এ আমাদের পাঠাতে পারেন। টাকা পাঠিয়ে থাকলে আবার পাঠাবেন না।'}
      </p>
      <WhatsAppOrderButton href={href} lang={lang} />
    </div>
  );
}

export function OrderReceivedScreen({ href, lang, onHome }: { href: string; lang: Lang; onHome: () => void }) {
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-white px-6 py-10">
      <div className="w-full max-w-[400px] text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m5 12.5 4.5 4.5L19 7.5" />
          </svg>
        </div>
        <h3 className="font-body text-[19px] font-bold text-ink">
          {lang === 'en' ? 'Order received, we will call you' : 'অর্ডার গৃহীত, আমরা কল করব'}
        </h3>
        <p className="mb-6 mt-2 font-body text-[13px] leading-[1.7] text-ink/80">
          {lang === 'en'
            ? 'There is no need to order or pay again. To reach us sooner, you can also send the order on WhatsApp.'
            : 'আবার অর্ডার করা বা টাকা পাঠানোর দরকার নেই। দ্রুত যোগাযোগ চাইলে অর্ডারটি WhatsApp-এও পাঠাতে পারেন।'}
        </p>
        <WhatsAppOrderButton href={href} lang={lang} />
        <button type="button" onClick={onHome} className="mt-4 cursor-pointer font-body text-[13px] font-bold text-brand-light hover:text-brand-light-hover">
          {lang === 'en' ? 'Back to home' : 'হোমে ফিরে যান'}
        </button>
      </div>
    </div>
  );
}
