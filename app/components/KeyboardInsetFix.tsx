'use client';

import { useEffect } from 'react';

// কিবোর্ড উঠলে পপআপের নিচের ঘর যেন চাপা না পড়ে: `--vc-kb` = কিবোর্ড যতটা জায়গা ঢেকেছে।
// বাকি কাজ globals.css-এর `.vc-kb-overlay` / `.vc-kb-sheet` নিয়মে।
const HOSTS = '.vc-kb-overlay, .vc-kb-sheet';
const IN_APP = /;\s*wv\)|FBAN|FBAV|FB_IAB|Instagram|musical_ly|TikTok|Bytedance/i;

function isTextField(el: Element | null): el is HTMLElement {
  if (el instanceof HTMLTextAreaElement) return true;
  return el instanceof HTMLInputElement && !['checkbox', 'radio', 'file', 'button', 'submit', 'range'].includes(el.type);
}

export default function KeyboardInsetFix() {
  useEffect(() => {
    const vv = window.visualViewport;
    const root = document.documentElement;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let baseHeight = window.innerHeight;
    let guessed = 0;

    const reset = () => {
      guessed = 0;
      root.classList.remove('vc-kb-open');
      root.style.removeProperty('--vc-kb');
    };

    const update = (allowGuess: boolean) => {
      const el = document.activeElement;
      if (!isTextField(el) || !el.closest(HOSTS)) {
        reset();
        baseHeight = window.innerHeight;
        return;
      }
      let kb = vv ? Math.max(0, window.innerHeight - vv.height - vv.offsetTop) : 0;
      const resized = baseHeight - window.innerHeight > 120;
      // কিছু ইন-অ্যাপ ব্রাউজার কিবোর্ডের উচ্চতা জানায়ই না — তখন আনুমানিক ৪৫% ধরা হয়
      if (kb >= 80) {
        guessed = 0;
      } else if (!resized && allowGuess && touch && IN_APP.test(navigator.userAgent)) {
        guessed = kb = Math.round(window.innerHeight * 0.45);
      } else {
        kb = resized ? 0 : guessed;
      }
      if (kb) {
        root.style.setProperty('--vc-kb', `${Math.round(kb)}px`);
        root.classList.add('vc-kb-open');
      } else {
        reset();
      }
      if (kb || resized) requestAnimationFrame(() => el.scrollIntoView({ block: 'center' }));
    };

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => update(true), 350);
    };
    const onViewport = () => update(false);

    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', schedule);
    vv?.addEventListener('resize', onViewport);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('focusin', schedule);
      document.removeEventListener('focusout', schedule);
      vv?.removeEventListener('resize', onViewport);
      reset();
    };
  }, []);

  return null;
}
