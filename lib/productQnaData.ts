import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProductQuestion, ProductQuestionAnswer } from '@/types';
import { sanitizeInput, sanitizePlainName, isReservedName } from './security';
import { QNA_NAME_MAX } from './inputLimits';
import { cutSafe } from './textCut';
import { logWarn } from './logger';
import { withTimeout } from './withTimeout';
import { containsProfanity } from './profanityFilter';

const MIN_QUESTION_LEN = 10;
const MAX_QUESTION_LEN = 100;
const MIN_ANSWER_LEN = 5;
const MAX_ANSWER_LEN = 500;

// ডাটাবেজ-ট্রিগার (vc_qna_before_insert) যে কোডগুলো ছোড়ে, সেগুলোকে গ্রাহকের বোঝার মতো বার্তায় বদলানো
const RESERVED_NAME_MESSAGE = 'এই নামটি ব্যবহার করা যাবে না। অনুগ্রহ করে আপনার নিজের নাম দিন।';
function qnaLimitMessage(err: { message?: string } | null | undefined): string | null {
  const m = String(err?.message || '');
  if (m.includes('VC_QNA_NAME_RESERVED')) return RESERVED_NAME_MESSAGE;
  if (m.includes('VC_QNA_RATE_PRODUCT')) return 'এই পণ্যে আজ আপনি সর্বোচ্চ ২টি প্রশ্ন করেছেন। আগামীকাল আবার চেষ্টা করুন।';
  if (m.includes('VC_QNA_RATE_USER')) return 'আজকের জন্য আপনি সর্বোচ্চ ৫টি প্রশ্ন করেছেন। আগামীকাল আবার চেষ্টা করুন।';
  if (m.includes('VC_QNA_RATE_IP')) return 'এই নেটওয়ার্ক থেকে আজ অনেক প্রশ্ন জমা হয়েছে। কিছুক্ষণ পরে আবার চেষ্টা করুন।';
  return null;
}

/**
 * ⚠️ শুধু UI দেখানোর জন্য (বাটন show/hide) — এটা অথোরাইজেশন চেক না।
 * আসল সুরক্ষা DB-তে: is_admin_user() RLS policy + trg_protect_profile_privilege trigger।
 */
/**
 * 🛡️ নিরাপদ সার্ভার সেশন-ভেরিফায়েড অ্যাডমিন ও মডারেটর রোল ভ্যালিডেটর
 * কোনো লোকালস্টোরেজ বা ক্লায়েন্ট ডাটায় বিশ্বাস করা হবে না।
 */
export async function checkIsUserAdmin(
  supabase: SupabaseClient,
  userId?: string | null,
): Promise<boolean> {
  try {
    // 🛡️ withTimeout: নেটওয়ার্ক/ডিভাইস দুর্বল হলে এই কলটা ঝুলে থাকতে পারে —
    // ১২ সেকেন্ডের মধ্যে রেসপন্স না এলে reject করে catch ব্লকে চলে যাবে
    const { data: { user }, error: authErr } = await withTimeout(supabase.auth.getUser());
    if (authErr || !user) return false;

    // যদি নির্দিষ্ট কোনো userId দিয়ে ভেরিফাই করতে বলা হয় এবং বর্তমান সেশন আইডির সাথে না মিলে
    if (userId && user.id !== userId) {
      return false;
    }

    // প্রোফাইল টেবিল থেকে অ্যাডমিন বা অনুমোদিত রোল যাচাই — শুধুমাত্র DB-ভিত্তিক
    // (আগে এখানে একটা হার্ডকোডেড মডারেটর-ইমেইল শর্টকাট ছিল, সরিয়ে ফেলা হয়েছে —
    // এখন সবাই একই DB role চেকের মধ্য দিয়ে যায়)
    const { data: profile, error: profileErr } = await withTimeout(
      supabase
        .from('profiles')
        .select('is_admin, role')
        .eq('id', user.id)
        .maybeSingle(),
    );

    if (profileErr || !profile) return false;

    if (profile.is_admin === true) return true;
    if (profile.role && ['admin', 'super_admin', 'moderator'].includes(profile.role)) {
      return true;
    }
    return false;
  } catch (e) {
    logWarn('[QnA] checkIsUserAdmin exception:', e);
    return false;
  }
}

export async function fetchProductQuestions(
  supabase: SupabaseClient,
  productId: number | string,
): Promise<ProductQuestion[]> {
  try {
    // 🔒 ফিক্স (C6): আগে প্রশ্ন ও উত্তর কোনোটাতেই .limit() ছিল না — S1-এর মতো বেনামি
    // স্প্যাম-ইনসার্টের সাথে মিলে প্রতি ভিজিটে পুরো তালিকা (হাজার হাজার সারি) ব্রাউজারে
    // যেতে পারত। সর্বশেষ ১৫০টা প্রশ্ন (নতুন-আগে) — উত্তর শুধু ওই প্রশ্নগুলোর জন্যই আনা
    // হয় (questionIds নিচে সীমিত তালিকা থেকেই আসে), সাথে একটা আলাদা হার্ড-ক্যাপ ১০০০।
    const { data: questions, error: qErr } = await supabase
      .from('product_questions')
      .select('id, product_id, user_id, user_name, question, created_at')
      .eq('product_id', productId)
      .order('created_at', { ascending: false })
      .limit(150);

    if (qErr || !questions || !questions.length) return [];

    const questionIds = questions.map((q) => q.id);

    const { data: answers, error: aErr } = await supabase
      .from('product_question_answers')
      .select('id, question_id, user_id, author_name, is_admin, answer, created_at')
      .in('question_id', questionIds)
      .order('created_at', { ascending: true })
      .limit(1000);

    if (aErr) {
      logWarn('[QnA] fetch answers error:', aErr);
    }

    const answersByQuestion: Record<string, ProductQuestionAnswer[]> = {};
    if (answers) {
      answers.forEach((ans) => {
        const key = String(ans.question_id);
        if (!answersByQuestion[key]) answersByQuestion[key] = [];
        answersByQuestion[key].push(ans as ProductQuestionAnswer);
      });
    }

    return questions.map((q) => ({
      ...q,
      answers: answersByQuestion[String(q.id)] || [],
    })) as ProductQuestion[];
  } catch (e) {
    logWarn('[QnA] fetchProductQuestions error:', e);
    return [];
  }
}

export interface SubmitQuestionPayload {
  productId: number | string;
  userName: string;
  question: string;
  userId?: string | null;
}

export async function submitProductQuestion(
  supabase: SupabaseClient,
  payload: SubmitQuestionPayload,
): Promise<{ ok: boolean; data?: ProductQuestion; error?: string }> {
  // নামের সর্বোচ্চ সীমা QNA_NAME_MAX (২০) — লগইন করা ইউজারের প্রোফাইল-নাম বড় হলে ছেঁটে নেওয়া হয়,
  // যাতে তাদের প্রশ্ন সীমার কারণে আটকে না যায়।
  const name = cutSafe(sanitizePlainName(payload.userName || '').trim(), QNA_NAME_MAX).trim();
  const qText = sanitizeInput(payload.question || '').trim();

  if (!name || name.length < 2) {
    return { ok: false, error: `অনুগ্রহ করে সঠিক নাম দিন (২-${QNA_NAME_MAX} অক্ষর)` };
  }

  // 🛡️ অ্যাডমিন/ব্র্যান্ড/টিম নামে প্রশ্ন করা যাবে না (DB-ট্রিগারও একই নিয়মে আটকায়)
  if (isReservedName(name)) {
    return { ok: false, error: RESERVED_NAME_MESSAGE };
  }

  if (!qText || qText.length < MIN_QUESTION_LEN || qText.length > MAX_QUESTION_LEN) {
    return { ok: false, error: `প্রশ্নটি কমপক্ষে ${MIN_QUESTION_LEN} এবং সর্বোচ্চ ${MAX_QUESTION_LEN} অক্ষরের হতে হবে` };
  }

  if (containsProfanity(qText)) {
    return { ok: false, error: 'অনুগ্রহ করে অশ্লীল বা অনুপযুক্ত শব্দ ব্যবহার করবেন না।' };
  }

  try {
    const { data: { user } } = await withTimeout(supabase.auth.getUser());
    const liveUserId = user?.id || null;

    const { data, error } = await withTimeout(
      supabase
        .from('product_questions')
        .insert({
          product_id: payload.productId,
          user_id: liveUserId,
          user_name: name,
          question: qText,
        })
        .select('id, product_id, user_id, user_name, question, created_at')
        .single(),
    );

    if (error || !data) {
      logWarn('[QnA] submitProductQuestion error:', error);
      return { ok: false, error: qnaLimitMessage(error) || 'প্রশ্ন জমা দেওয়া যায়নি। আবার চেষ্টা করুন।' };
    }

    return { ok: true, data: { ...data, answers: [] } as ProductQuestion };
  } catch (e) {
    logWarn('[QnA] submitProductQuestion exception:', e);
    return { ok: false, error: 'নেটওয়ার্ক সমস্যা। আবার চেষ্টা করুন।' };
  }
}

export interface SubmitAnswerPayload {
  questionId: number | string;
  answer: string;
  authorName: string;
  userId?: string | null;
  // isAdmin: ক্লায়েন্ট থেকে নেওয়া হয় না (spoofing) — রোল সবসময় checkIsUserAdmin() দিয়ে সার্ভার-সেশন থেকে নির্ধারিত হয়।
}

export async function submitProductAnswer(
  supabase: SupabaseClient,
  payload: SubmitAnswerPayload,
): Promise<{ ok: boolean; data?: ProductQuestionAnswer; error?: string }> {
  const aText = sanitizeInput(payload.answer || '').trim();
  const name = sanitizePlainName(payload.authorName || '').trim();

  if (!aText || aText.length < MIN_ANSWER_LEN || aText.length > MAX_ANSWER_LEN) {
    return { ok: false, error: `উত্তরটি কমপক্ষে ${MIN_ANSWER_LEN} এবং সর্বোচ্চ ${MAX_ANSWER_LEN} অক্ষরের হতে হবে` };
  }

  if (containsProfanity(aText)) {
    return { ok: false, error: 'অনুগ্রহ করে অশ্লীল বা অনুপযুক্ত শব্দ ব্যবহার করবেন না।' };
  }

  try {
    const { data: { user } } = await withTimeout(supabase.auth.getUser());
    const liveUserId = user?.id || null;

    // 🛡️ স্পুফিং রোধ: শুধুমাত্র প্রকৃত সার্ভার সেশন-ভেরিফায়েড মডারেটর/অ্যাডমিনই "is_admin: true" পেতে পারবে
    let isPrivilegedAdminOrMod = false;
    if (liveUserId) {
      isPrivilegedAdminOrMod = await checkIsUserAdmin(supabase, liveUserId);
    }

    // অ্যাডমিন ছাড়া অন্য কেউ "Vangcur টিম" ব্র্যান্ড নেম স্পুফ করতে পারবে না
    const finalAuthorName = isPrivilegedAdminOrMod
      ? 'Vangcur টিম'
      : (() => { const safe = cutSafe(name, QNA_NAME_MAX).trim(); return safe.length >= 2 && !isReservedName(safe) ? safe : 'কাস্টমার'; })();

    const { data, error } = await withTimeout(
      supabase
        .from('product_question_answers')
        .insert({
          question_id: payload.questionId,
          user_id: liveUserId,
          author_name: finalAuthorName,
          is_admin: isPrivilegedAdminOrMod,
          answer: aText,
        })
        .select('id, question_id, user_id, author_name, is_admin, answer, created_at')
        .single(),
    );

    if (error || !data) {
      logWarn('[QnA] submitProductAnswer error:', error);
      return { ok: false, error: 'উত্তর জমা দেওয়া যায়নি বা অনুমতি নেই।' };
    }

    return { ok: true, data: data as ProductQuestionAnswer };
  } catch (e) {
    logWarn('[QnA] submitProductAnswer exception:', e);
    return { ok: false, error: 'নেটওয়ার্ক সমস্যা। আবার চেষ্টা করুন।' };
  }
}
