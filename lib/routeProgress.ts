// [NEW, ডিসেম্বর ২০২৬] কোড থেকে router.push করার আগে ডাকলে মাথার স্কাই-ব্লু প্রগ্রেস বার চালু হয় (লিংক-ক্লিকে নিজে থেকেই হয়)।
export const ROUTE_PROGRESS_START_EVENT = 'vc:route-progress-start';
export function startRouteProgress(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(ROUTE_PROGRESS_START_EVENT));
}
