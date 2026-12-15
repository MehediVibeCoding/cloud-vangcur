'use client';

import { useEffect } from 'react';
import { cleanedPath, rememberOriginalUrl } from '@/lib/trackingUrl';

/**
 * CleanTrackingUrl
 * ─────────────────────────────────────────────────────────────────────
 * বিজ্ঞাপন থেকে আসা লম্বা URL (?fbclid=…&utm_…) ট্র্যাকাররা পড়ে নেওয়ার পর পরিষ্কার করে দেয়।
 * পেজ রিলোড হয় না (history.replaceState), ফোনও হ্যাং হয় না।
 *
 * ⚠️ সময় গুরুত্বপূর্ণ: Meta Pixel/GA4 পেজ লোডের সময় URL থেকে fbclid/gclid পড়ে কুকিতে রাখে।
 * ট্র্যাকার স্ক্রিপ্ট লোড হওয়ার আগে URL পরিষ্কার করলে অ্যাট্রিবিউশন হারিয়ে যায়। তাই:
 *  - যেসব ট্র্যাকারের আইডি সেট করা আছে, তাদের স্ক্রিপ্ট নেটওয়ার্কে এসে পৌঁছানো পর্যন্ত অপেক্ষা করি
 *    (performance resource timing দিয়ে দেখি), তারপর আরও ১.৫ সেকেন্ড (init হওয়ার সময়)।
 *  - স্ক্রিপ্ট না এলে (অ্যাডব্লক/ধীর নেটওয়ার্ক) সর্বোচ্চ ২০ সেকেন্ড পর পরিষ্কার করি — ব্লক হওয়া ট্র্যাকার
 *    এমনিতেও কিছু পড়ত না।
 *  - মালিকের notrack মোডে বা ব্যক্তিগত পেজে ট্র্যাকার লোডই হয় না, তাই অপেক্ষা ছাড়াই (৩ সেকেন্ড পর) পরিষ্কার।
 *
 * ⚠️ GA4 Enhanced Measurement history-change ধরে বাড়তি page_view পাঠাতে পারে — তাই replaceState-এর
 * মুহূর্তে GA ~০.৮ সেকেন্ডের জন্য থামিয়ে রাখি (আগের মান ফিরিয়ে দিই)।
 */

const MIN_WAIT_MS = 3000;
const MAX_WAIT_MS = 20000;
const POLL_MS = 500;
const AFTER_LOAD_MS = 1500;
const GA_RESUME_MS = 800;
const NO_TRACK_KEY = 'vc_notrack'; // Analytics.tsx / lib/analytics.ts-এর সাথে একই কী

const PRIVATE_PATHS = ['/checkout/invoice', '/checkout/status', '/checkout/success', '/account', '/track-order', '/reset-password'];

function expectedTrackerScripts(): string[] {
  const list: string[] = [];
  if (process.env.NEXT_PUBLIC_META_PIXEL_ID) list.push('fbevents.js');
  if (process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID) list.push('/gtag/js');
  if (process.env.NEXT_PUBLIC_GTM_ID) list.push('/gtm.js');
  return list;
}

function trackersNotExpected(): boolean {
  try {
    if (window.localStorage.getItem(NO_TRACK_KEY) === '1') return true;
  } catch {
    // ignore
  }
  const p = window.location.pathname;
  return PRIVATE_PATHS.some((x) => p === x || p.startsWith(`${x}/`));
}

function scriptLoaded(fragment: string): boolean {
  try {
    return performance.getEntriesByType('resource').some((e) => e.name.includes(fragment));
  } catch {
    return true;
  }
}

function replaceUrlQuietly(next: string): void {
  const w = window as unknown as Record<string, unknown>;
  const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  const gaKey = gaId ? `ga-disable-${gaId}` : null;
  const had = gaKey ? Object.prototype.hasOwnProperty.call(w, gaKey) : false;
  const prev = gaKey ? w[gaKey] : undefined;
  try {
    if (gaKey) w[gaKey] = true;
    window.history.replaceState(window.history.state, '', next);
  } catch {
    // ignore
  } finally {
    if (gaKey) {
      window.setTimeout(() => {
        if (had) w[gaKey] = prev;
        else delete w[gaKey];
      }, GA_RESUME_MS);
    }
  }
}

export default function CleanTrackingUrl() {
  useEffect(() => {
    if (!cleanedPath(window.location.href)) return undefined;
    rememberOriginalUrl();

    const startedAt = Date.now();
    let timer = 0;
    let finishing = false;

    const finish = () => {
      timer = window.setTimeout(() => {
        // এর মধ্যে ইউজার অন্য পেজে গিয়ে থাকলে বা প্যারামিটার আর না থাকলে কিছু করার নেই
        const next = cleanedPath(window.location.href);
        if (next) replaceUrlQuietly(next);
      }, AFTER_LOAD_MS);
    };

    const tick = () => {
      if (finishing) return;
      const elapsed = Date.now() - startedAt;
      if (elapsed >= MIN_WAIT_MS) {
        const none = trackersNotExpected();
        const allLoaded = expectedTrackerScripts().every(scriptLoaded);
        if (none || allLoaded || elapsed >= MAX_WAIT_MS) {
          finishing = true;
          finish();
          return;
        }
      }
      timer = window.setTimeout(tick, POLL_MS);
    };

    timer = window.setTimeout(tick, POLL_MS);
    return () => window.clearTimeout(timer);
  }, []);

  return null;
}
