// বাংলা লেখা কাটার নিরাপদ হেল্পার।
// বাংলা অক্ষর আসলে টুকরো টুকরো এককের (অক্ষর + কার-চিহ্ন + হসন্ত/যুক্তাক্ষর) সমষ্টি। সরাসরি `.slice(0, N)` করলে
// কার-চিহ্ন বা যুক্তাক্ষরের মাঝখানে কেটে ভাঙা চিহ্ন দেখা যেত। এখানকার দুটো ফাংশন সেটা এড়ায়।

type SegmenterCtor = new (locale?: string, options?: { granularity: 'grapheme' }) => {
  segment(input: string): Iterable<{ segment: string }>;
};

/** প্রথম n টা চোখে-দেখা অক্ষর (grapheme)। Intl.Segmenter না থাকলে (পুরনো ফোন) কার-চিহ্নসহ অক্ষর ধরে কাটে। */
export function firstGraphemes(value: string, n: number): string {
  if (!value || n <= 0) return '';
  const Seg = (Intl as unknown as { Segmenter?: SegmenterCtor }).Segmenter;
  let parts: string[];
  if (Seg) {
    parts = Array.from(new Seg('bn', { granularity: 'grapheme' }).segment(value), (s) => s.segment);
  } else {
    parts = value.match(/\P{M}\p{M}*/gu) || Array.from(value);
  }
  return parts.slice(0, n).join('');
}

/** সর্বোচ্চ maxUnits কোড-ইউনিটে কাটে, কিন্তু কোনো অক্ষর/কার-চিহ্ন/যুক্তাক্ষর অর্ধেক কাটে না (আস্ত অক্ষর বাদ যায়)। */
export function cutSafe(value: string, maxUnits: number): string {
  if (!value || value.length <= maxUnits) return value || '';
  let end = Math.max(0, maxUnits);
  while (end > 0) {
    const next = value[end] || '';
    const prev = value[end - 1] || '';
    if (/\p{M}/u.test(next) || /[\u09CD\u200C\u200D]/.test(prev)) {
      end -= 1;
      continue;
    }
    break;
  }
  return value.slice(0, end);
}
