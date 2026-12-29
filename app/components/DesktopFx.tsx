'use client';

// শুধু মাউসওয়ালা ডিভাইসে: data-fx="magnetic" | "spotlight" | "tilt"। ফোনে কোনো লিসেনারই বসে না।
import { useEffect } from 'react';

export default function DesktopFx() {
  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    let current: HTMLElement | null = null;
    const reset = (el: HTMLElement) => {
      el.style.translate = '';
      if (el.dataset.fx === 'tilt') el.style.transform = '';
    };
    const onMove = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>('[data-fx]') ?? null;
      if (current && current !== el) reset(current);
      current = el;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      if (el.dataset.fx === 'magnetic') el.style.translate = `${(x * 8).toFixed(1)}px ${(y * 6).toFixed(1)}px`;
      else if (el.dataset.fx === 'tilt') el.style.transform = `perspective(900px) rotateX(${(-y * 4).toFixed(2)}deg) rotateY(${(x * 4).toFixed(2)}deg)`;
      else {
        el.style.setProperty('--mx', `${e.clientX - r.left}px`);
        el.style.setProperty('--my', `${e.clientY - r.top}px`);
      }
    };
    const onLeave = () => {
      if (current) reset(current);
      current = null;
    };
    document.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      onLeave();
    };
  }, []);
  return null;
}
