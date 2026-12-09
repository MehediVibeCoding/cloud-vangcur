import 'server-only';
import { timingSafeEqual } from 'node:crypto';

export function secretsMatch(provided: string | null | undefined, expected: string | null | undefined): boolean {
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Supabase Database Webhook থেকে আসা রিকোয়েস্টের `x-webhook-secret` হেডার যাচাই।
// সিক্রেট শুধু এনভায়রনমেন্ট ভেরিয়েবল (WEBHOOK_SECRET) থেকে — কোডে কিছু রাখা হয়নি (রিপো পাবলিক)।
export function isValidWebhookRequest(req: Request): boolean {
  return secretsMatch(req.headers.get('x-webhook-secret'), process.env.WEBHOOK_SECRET);
}
