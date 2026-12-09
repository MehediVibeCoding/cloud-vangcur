export const MIN_SCORE = 3;

export interface PasswordStrength {
  score: number;
  label: string;
  color: string;
  ok: boolean;
  minLenOk: boolean;
  hint: string;
  warning?: string;
}

const LABELS = ['খুবই দুর্বল', 'দুর্বল', 'মোটামুটি', 'ভালো', 'শক্তিশালী'];
const COLORS = ['#DC2626', '#F59E0B', '#F59E0B', '#16A34A', '#15803D'];

function buildHint(password: string, score: number): string {
  if (password.length < 8) return 'কমপক্ষে ৮ অক্ষর ব্যবহার করুন';
  if (score >= MIN_SCORE) return 'চমৎকার! এটি একটি শক্তিশালী পাসওয়ার্ড';
  if (new Set(password).size < 4 || /^\d+$/.test(password) || /(.)\1{4,}/.test(password)) {
    return 'অক্ষর ও সংখ্যা মিলিয়ে ভিন্ন ভিন্ন অক্ষর ব্যবহার করুন';
  }
  if (!/[0-9]/.test(password)) return 'একটি সংখ্যা যোগ করুন (যেমন: 7, 42)';
  if (!/[^A-Za-z0-9]/.test(password)) return 'একটি চিহ্ন যোগ করুন (যেমন: _ @ # !)';
  if (!/[A-Z]/.test(password) && /[a-z]/.test(password)) return 'একটি বড় হাতের ইংরেজি অক্ষর যোগ করুন (A-Z)';
  return 'আরেকটু ভিন্ন ও দীর্ঘ কিছু ব্যবহার করুন';
}

function calculateScore(pass: string): number {
  if (!pass) return 0;
  let score = 0;
  if (pass.length >= 8) score++;
  if (pass.length >= 12) score++;
  if (/[0-9]/.test(pass)) score++;
  if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score++;
  if (/[^A-Za-z0-9]/.test(pass)) score++;
  const capped = Math.min(4, score);
  if (new Set(pass).size < 4 || /^\d+$/.test(pass) || /(.)\1{4,}/.test(pass)) {
    return Math.min(1, capped);
  }
  return capped;
}

export async function checkPasswordStrength(password: string): Promise<PasswordStrength> {
  const minLenOk = password.length >= 8;
  if (!password) {
    return { score: 0, label: '', color: '#E5E7EB', ok: false, minLenOk: false, hint: '' };
  }
  const score = calculateScore(password);
  return {
    score,
    label: LABELS[score],
    color: COLORS[score],
    ok: minLenOk && score >= MIN_SCORE,
    minLenOk,
    hint: buildHint(password, score),
    warning: '',
  };
}
