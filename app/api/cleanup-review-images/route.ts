import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createServiceClient } from '@/lib/supabase/serviceClient';
import { slidingWindowLimit } from '@/lib/limiter';
import { r2ReviewKeyFromUrl, r2KeyOwnedBy, deleteFromR2 } from '@/lib/r2';
import { logWarn } from '@/lib/logger';

export const dynamic = 'force-dynamic';

const MAX_URLS = 3;

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ ok: false, message: 'Login required' }, { status: 401 });
    }

    const rl = await slidingWindowLimit(`review-img-clean:u:${user.id}`, 30, 600);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, message: 'Too many attempts' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSec) } },
      );
    }

    const body = (await req.json().catch(() => null)) as { urls?: unknown } | null;
    const rawUrls = Array.isArray(body?.urls) ? (body!.urls as unknown[]) : [];
    const keys = Array.from(
      new Set(
        rawUrls
          .filter((u): u is string => typeof u === 'string')
          .slice(0, MAX_URLS)
          .map((u) => r2ReviewKeyFromUrl(u))
          .filter((k): k is string => !!k)
          // 🛡️ শুধু নিজের আপলোড করা ছবিই মোছা যাবে (অন্যের ছবি/পুরনো ফরম্যাটের key এখানে স্কিপ হয়)
          .filter((k) => r2KeyOwnedBy(k, user.id)),
      ),
    );
    if (!keys.length) return NextResponse.json({ ok: true, deleted: 0 });

    // Skip images still referenced by any review row (service client sees pending reviews too)
    const service = createServiceClient();
    const checks = await Promise.all(
      keys.map(async (key) => {
        const { data, error } = await service
          .from('product_reviews')
          .select('id')
          .like('image_url', `%${key}%`)
          .limit(1);
        if (error) {
          logWarn('[cleanup-review-images] reference check failed:', error.message);
          return null; // not sure => do not delete
        }
        return !data || data.length === 0 ? key : null;
      }),
    );
    const deletable = checks.filter((k): k is string => k !== null);

    const ok = await deleteFromR2(deletable);
    return NextResponse.json({ ok, deleted: ok ? deletable.length : 0 });
  } catch (e) {
    logWarn('[cleanup-review-images] unexpected error:', e);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
        }
