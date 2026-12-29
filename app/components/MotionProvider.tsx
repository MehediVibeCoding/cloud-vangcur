'use client';

// ফোনে "Reduce motion" চালু থাকলে motion/react-এর সব JS অ্যানিমেশনও কমে যাবে
import { MotionConfig } from 'motion/react';
import type { ReactNode } from 'react';

export default function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
