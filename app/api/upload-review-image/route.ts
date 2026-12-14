// কাস্টমার রিভিউ ছবি আপলোড — ব্রাউজারে কম্প্রেস হওয়া ছবি এই সার্ভার রুট হয়ে R2-এর 'reviews/' prefix-এ যায়।
//
// নিরাপত্তা ও রিসোর্স (খরচের ক্রমে সাজানো — সস্তা চেক আগে):
//  (০) Content-Length/Content-Type আগেই দেখা — বড় বা অদ্ভুত রিকোয়েস্ট Supabase/KV ডাকার আগেই ফেরত,
//  (১) লগইন করা ইউজার ছাড়া আপলোড নয়, (২) IP + user id দিয়ে রেট-লিমিট,
//  (৩) MIME + শুরু/শেষ বাইট কাঠামো-যাচাই (lib/uploadValidation.ts), (৪) সাইজ ক্যাপ।
// সার্ভারে কোনো ছবি ডিকোড/প্রসেস হয় না — তাই CPU প্রায় শূন্য।

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { slidingWindowLimit } from '@/lib/limiter';
import { validateImageUpload, MAX_UPLOAD_BYTES, MAGIC_BYTE_MISMATCH_MESSAGE } from '@/lib/uploadValidation';
import { uploadToR2 } from '@/lib/r2';
import { logWarn } from '@/lib/logger';

export const dynamic = 'force-dynamic';

// ফাইল + multipart ওভারহেডের জন্য সামান্য বাড়তি জায়গা
const MAX_BODY_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;

export async function POST(req: NextRequest) {
  try {
    // ০. আকার/ধরন আগেই — body পড়া বা কোনো নেটওয়ার্ক কলের আগে
    const contentType = req.headers.get('content-type') || '';
    if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
      return NextResponse.json({ ok: false, message: 'অবৈধ অনুরোধ' }, { status: 415 });
    }
    const declaredLen = Number(req.headers.get('content-length'));
    if (!Number.isFinite(declaredLen) || declaredLen <= 0) {
      return NextResponse.json({ ok: false, message: 'অবৈধ অনুরোধ' }, { status: 411 });
    }
    if (declaredLen > MAX_BODY_BYTES) {
      return NextResponse.json({ ok: false, message: 'ফাইল অনেক বড়' }, { status: 413 });
    }

    // ১. লগইন যাচাই — কুকি থেকে সেশন পড়ে, ক্লায়েন্টের পাঠানো userId বিশ্বাস করা হয় না
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ ok: false, message: 'লগইন করা প্রয়োজন' }, { status: 401 });
    }

    // ২. রেট লিমিট — প্রতি ইউজারে ১০ মিনিটে সর্বোচ্চ ১৫টা ছবি (IP বদলালেও বাইপাস নয়)
    const rl = await slidingWindowLimit(`review-img:u:${user.id}`, 15, 600);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, message: 'অনেকবার চেষ্টা হয়েছে, কিছুক্ষণ পর আবার চেষ্টা করুন' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } }
      );
    }

    // ৩. ফাইল বের করা
    const formData = await req.formData().catch(() => null);
    const file = formData?.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, message: 'কোনো ফাইল পাওয়া যায়নি' }, { status: 400 });
    }

    // ৪. MIME + কাঠামো + সাইজ যাচাই
    const validated = await validateImageUpload(file);
    if (!validated.ok) {
      // code: ক্লায়েন্ট সিগনেচার-মিসম্যাচে JPEG-এ আবার কম্প্রেস করে একবার চেষ্টা করতে পারে
      const code = validated.message === MAGIC_BYTE_MISMATCH_MESSAGE ? 'bad_signature' : undefined;
      return NextResponse.json({ ok: false, message: validated.message, code }, { status: 400 });
    }

    // ৫. R2-তে আপলোড, 'reviews' prefix দিয়ে
    const result = await uploadToR2(file, 'reviews', validated.ext!, user.id);
    if (!result.ok) {
      logWarn('[upload-review-image] R2 upload failed:', result.message);
      return NextResponse.json({ ok: false, message: 'ছবি আপলোড ব্যর্থ হয়েছে' }, { status: 500 });
    }

    return NextResponse.json({ ok: true, url: result.url });
  } catch (e) {
    logWarn('[upload-review-image] unexpected error:', e);
    return NextResponse.json({ ok: false, message: 'সার্ভার এরর, আবার চেষ্টা করুন' }, { status: 500 });
  }
}
