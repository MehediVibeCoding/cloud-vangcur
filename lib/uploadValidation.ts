// সার্ভার-সাইড ফাইল ভ্যালিডেশন।
// ক্লায়েন্ট থেকে file.type পাঠানো স্পুফ করা সম্ভব, তাই ফাইলের আসল বাইট পড়ে নিশ্চিত হওয়া হয়।
//
// 🛡️ নকশা: ব্রাউজার (গ্রাহকের ফোন) আসল ছবি (২০MB পর্যন্ত) ক্যানভাসে এঁকে ছোট WebP বানায় —
// এতে ছবির ভেতরের লুকানো যেকোনো ডেটা (zip/স্ক্রিপ্ট/EXIF) ধ্বংস হয়, আর CPU খরচ হয় গ্রাহকের ফোনে।
// সার্ভার কোনো ছবি ডিকোড/প্রসেস করে না; শুধু এখানকার সস্তা কাঠামো-যাচাই (শুরু+শেষের কয়েক বাইট) চালায়।
// তাই কেউ ব্রাউজার এড়িয়ে সরাসরি API ডাকলেও: জিপ/PDF/SVG/স্ক্রিপ্ট, বা ছবির শেষে জোড়া লুকানো ডেটা (polyglot) ঢুকতে পারে না।

export const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

// ব্রাউজারে কম্প্রেসের পর ছবি সাধারণত ১০০–৪০০KB; ৩MB মানে অনেক বেশি জায়গা রেখেও ছোট রাখা।
export const MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
export const MIN_UPLOAD_BYTES = 100;

export interface UploadValidationResult {
  ok: boolean;
  message?: string;
  ext?: string;
}

async function readBytes(file: File, start: number, end: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

/**
 * শুরুর স্বাক্ষর + শেষের স্বাক্ষর মিলিয়ে দেখে ফাইলটা সত্যিই ঘোষিত ফরম্যাটের একটা "সম্পূর্ণ" ছবি কিনা।
 *  - JPEG: FF D8 FF দিয়ে শুরু, FF D9 দিয়ে শেষ
 *  - PNG: আট বাইটের স্বাক্ষর দিয়ে শুরু, IEND চাঙ্ক (CRC সহ) দিয়ে ঠিক শেষ
 *  - WebP: RIFF…WEBP, RIFF-এর ঘোষিত দৈর্ঘ্য ফাইলের আসল সাইজের সাথে হুবহু মেলা,
 *    আর EXIF/XMP/ICC মেটাডেটা-ফ্ল্যাগ বন্ধ থাকা
 * শেষে কিছু জোড়া থাকলে (zip ইত্যাদি) শেষ-বাইট মিলবে না, ফলে বাতিল।
 */
export async function verifyImageMagicBytes(file: File, mime: string): Promise<boolean> {
  try {
    const size = file.size;
    if (size < MIN_UPLOAD_BYTES) return false;
    const head = await readBytes(file, 0, 32);
    const tail = await readBytes(file, size - 12, size);

    if (mime === 'image/jpeg') {
      return (
        head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff &&
        tail[10] === 0xff && tail[11] === 0xd9
      );
    }
    if (mime === 'image/png') {
      const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
      const iend = [0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82];
      return sig.every((b, i) => head[i] === b) && iend.every((b, i) => tail[i] === b);
    }
    if (mime === 'image/webp') {
      const str = (i: number) => String.fromCharCode(head[i]);
      const riff = str(0) + str(1) + str(2) + str(3);
      const webp = str(8) + str(9) + str(10) + str(11);
      if (riff !== 'RIFF' || webp !== 'WEBP') return false;
      const riffSize = (head[4] | (head[5] << 8) | (head[6] << 16) | (head[7] << 24)) >>> 0;
      if (riffSize + 8 !== size) return false;
      const chunk = str(12) + str(13) + str(14) + str(15);
      // EXIF(0x08)/XMP(0x04) মেটাডেটা বন্ধ থাকতে হবে। ICC প্রোফাইল (0x20) অনুমোদিত — কিছু ফোনের ব্রাউজার
      // ক্যানভাস-এনকোড করা WebP-তে রঙের প্রোফাইল জুড়ে দেয়, আগে সেটাকেই ভুল করে আসল ছবি বাতিল করা হতো।
      // শেষে জোড়া-ডেটার সুরক্ষা (RIFF দৈর্ঘ্য == ফাইলের সাইজ) আগের মতোই বহাল।
      if (chunk === 'VP8X' && (head[20] & (0x08 | 0x04)) !== 0) return false;
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export const MAGIC_BYTE_MISMATCH_MESSAGE =
  'ফাইলের ভেতরের ডাটা ঘোষিত ফরম্যাটের সাথে মেলেনি — আসল JPG/PNG/WebP ছবি আপলোড করুন';

export async function validateImageUpload(file: File): Promise<UploadValidationResult> {
  if (!file || file.size === 0) {
    return { ok: false, message: 'কোনো ফাইল পাওয়া যায়নি' };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return { ok: false, message: 'ছবি কম্প্রেস হয়ে আসার পরও অনেক বড় — অন্য ছবি দিয়ে চেষ্টা করুন' };
  }
  const ext = ALLOWED_IMAGE_MIME[file.type];
  if (!ext) {
    return { ok: false, message: 'শুধুমাত্র JPG, PNG বা WebP ছবি আপলোড করা যাবে' };
  }
  const magicOk = await verifyImageMagicBytes(file, file.type);
  if (!magicOk) {
    return { ok: false, message: MAGIC_BYTE_MISMATCH_MESSAGE };
  }
  return { ok: true, ext };
}
