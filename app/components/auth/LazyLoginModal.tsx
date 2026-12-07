'use client';

// ==========================================================================
// LazyLoginModal.tsx — LoginModal-এর লেজি-মাউন্ট র‍্যাপার
// ==========================================================================
// প্রথমবার `isOpen` true হওয়ার আগে LoginModal-এর কোড (~৪৩ KB) লোডই হয় না। একবার খোলার পর মাউন্ট থাকে,
// তাই বন্ধ হওয়ার exit-অ্যানিমেশন আগের মতোই চলে। Props হুবহু LoginModal-এর মতো।
//
// ⚠️ Google OAuth callback ও উইশলিস্ট ক্লাউড-সিঙ্ক আর LoginModal-এ নেই — সেগুলো AuthEffects.tsx-এ
// (GlobalOverlays-এ সবসময় মাউন্টেড), তাই মডাল মাউন্ট না থাকলেও সব পেজে কাজ করে।
// ==========================================================================

import { useState } from 'react';
import dynamic from 'next/dynamic';
import type { LoginModalProps } from './LoginModal';

const LoginModal = dynamic(() => import('./LoginModal'));

export default function LazyLoginModal(props: LoginModalProps) {
  const [everOpened, setEverOpened] = useState(props.isOpen);
  if (props.isOpen && !everOpened) setEverOpened(true);
  if (!everOpened) return null;
  return <LoginModal {...props} />;
}
