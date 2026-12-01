import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// timeoutMs দিলে প্রতিটা DB কল ওই সময়ের পর বাতিল হয় (error ফেরত আসে) — ডাটাবেজ ঝুলে গেলেও কলার আটকে থাকে না।
export function createServiceClient(opts: { timeoutMs?: number } = {}): SupabaseClient {
  const { timeoutMs } = opts;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Supabase service role misconfigured');
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    ...(timeoutMs
      ? {
          global: {
            fetch: (input: RequestInfo | URL, init?: RequestInit) =>
              fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(timeoutMs) }),
          },
        }
      : {}),
  });
}
