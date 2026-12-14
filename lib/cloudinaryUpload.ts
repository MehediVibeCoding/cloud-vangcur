'use client';

const CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || 'dkjzleczw';
const UPLOAD_PRESET = process.env.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET || 'vangcur_reviews';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
// ফোনের আসল ছবি ৭–২০MB হতে পারে। কম্প্রেস হয় গ্রাহকের ফোনের ব্রাউজারে (আমাদের সার্ভারের CPU লাগে না);
// সার্ভারে শুধু কম্প্রেস-হওয়া ছোট ছবি পৌঁছায় (সার্ভারের সীমা lib/uploadValidation.ts-এ)।
const MAX_INPUT_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
const MAX_OUTPUT_SIZE_BYTES = 2.8 * 1024 * 1024; // সার্ভারের ৩MB সীমার নিচে

function encodeCanvas(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b), type, quality));
}

/**
 * ব্রাউজার ক্যানভাসে ছবি ড্র করে WebP ফরম্যাটে কম্প্রেস করে, যাতে ফাইলের সাইজ ৯০% কমে যায়
 * এবং লুকানো যেকোনো ম্যালিশিয়াস কোড বা এক্সিফ/জিপিএস ট্র্যাকিং ডেটা ধ্বংস হয়ে যায়।
 */
export async function compressImageToWebp(file: File, maxDim = 1000, quality = 0.82, forceJpeg = false): Promise<Blob> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('শুধুমাত্র JPG, PNG অথবা WEBP ফরম্যাটের ছবি আপলোড করা যাবে');
  }

  if (file.size > MAX_INPUT_SIZE_BYTES) {
    throw new Error('ছবির সাইজ সর্বোচ্চ ২০ মেগাবাইট (20MB) হতে পারবে');
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = async () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;

      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('ক্যানভাস প্রসেসিং ব্যর্থ হয়েছে'));
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);

      try {
        let blob = forceJpeg ? null : await encodeCanvas(canvas, 'image/webp', quality);
        // পুরনো ব্রাউজার WebP এনকোড না পারলে চুপচাপ PNG দেয় (অনেক বড়) — তখন JPEG-এ নামি
        if (!blob || blob.type !== 'image/webp') {
          blob = await encodeCanvas(canvas, 'image/jpeg', quality);
        }
        if (!blob) {
          reject(new Error('ছবি কম্প্রেস করা যায়নি'));
          return;
        }
        if (blob.size > MAX_OUTPUT_SIZE_BYTES) {
          reject(new Error('ছবিটি কম্প্রেস করার পরও অনেক বড় থাকছে, অন্য ছবি ব্যবহার করুন'));
          return;
        }
        resolve(blob);
      } catch {
        reject(new Error('ছবি কম্প্রেস করা যায়নি'));
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('ছবিটি পড়া সম্ভব হয়নি, অনুগ্রহ করে অন্য ছবি ব্যবহার করুন'));
    };

    img.src = objectUrl;
  });
}

/**
 * সরাসরি ব্রাউজার থেকে ক্লাউডিনারিতে ছবি আপলোড করে সুরক্ষিত লিঙ্ক রিটার্ন করে।
 */
export async function uploadReviewImageToCloudinary(file: File): Promise<string> {
  const compressedBlob = await compressImageToWebp(file);

  const formData = new FormData();
  formData.append('file', compressedBlob, 'review.webp');
  formData.append('upload_preset', UPLOAD_PRESET);
  formData.append('folder', 'vangcur/reviews');

  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`;

  let res: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      body: formData,
      signal: controller.signal,
    });
  } catch (netErr) {
    // নেটওয়ার্ক/টাইমআউট/CSP ব্লক — ব্রাউজার কনসোলে আসল কারণ থাকবে
    console.error('[Review upload] Cloudinary-তে পৌঁছানো যায়নি:', netErr);
    const timedOut = netErr instanceof DOMException && (netErr.name === 'TimeoutError' || netErr.name === 'AbortError');
    throw new Error(timedOut ? 'আপলোডে অনেক সময় লাগছে (১৫ সেকেন্ড পার)' : 'নেটওয়ার্ক সমস্যা, সংযোগ যাচাই করুন');
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const errorData = await res.json().catch(() => null);
    console.error('[Review upload] Cloudinary ত্রুটি:', res.status, errorData);
    throw new Error(errorData?.error?.message || `ছবি আপলোড ব্যর্থ হয়েছে (HTTP ${res.status})`);
  }

  const data = await res.json();
  return data.secure_url;
}
