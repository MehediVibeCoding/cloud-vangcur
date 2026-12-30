'use client';

import { motion, useReducedMotion } from 'motion/react';
import { useState, type ReactNode } from 'react';

interface ScrollRevealProps {
  children: ReactNode;
  delay?: number;
  className?: string;
}

export default function ScrollReveal({ children, delay = 0, className = '' }: ScrollRevealProps) {
  const shouldReduceMotion = useReducedMotion();
  // হোম একবার দেখা হয়ে গেলে (ClientHome আনমাউটের সময় <html>-এ data-skip-home-anim বসে) ব্যাক/অন্য পেজ থেকে ফিরে
  // আসায় হোম আবার মাউন্ট হলে এন্ট্রি অ্যানিমেশন ফের চলবে না। প্রথম মাউন্টে মান একবারই পড়া হয় (SSR/হাইড্রেশনে সবসময় false —
  // নতুন ডকুমেন্টে অ্যাট্রিবিউট থাকে না), তাই হাইড্রেশন মিসম্যাচ নেই।
  const [skipEntry] = useState(
    () => typeof document !== 'undefined' && document.documentElement.hasAttribute('data-skip-home-anim'),
  );
  if (shouldReduceMotion || skipEntry) return <div className={className}>{children}</div>;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-20px' }}
      transition={{ duration: 0.38, delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
