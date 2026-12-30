// হোম পেজের ওয়েলকাম ইন্ট্রো কখন দেখাবে তার নিয়ম। <head>-এ ইনলাইন চলে, যেন প্রথম পেইন্টের আগেই ঠিক হয়ে যায়।
// অ্যানিমেশনের কোড (public/intro/vc-intro.js) শুধু দেখানোর দিনেই নামে।
//  - প্রথমবার হোম পেজে, তারপর টানা ৩০ দিন সাইটে না এলে আবার (প্রতি পেজ লোডে তারিখ হালনাগাদ হয়)
//  - প্রোডাক্ট/অন্য পেজে কখনো না; বট, reduced-motion, data-saver ও 2g-তে না
//  - পরীক্ষার জন্য: /?intro=1
import { staticUrl } from './staticUrl';

// static.vangcur.com থেকে আসে (scripts/prepare-static.mjs-এর তালিকায় আছে)। অ্যানিমেশন বদলালে ?v= বাড়ান।
const INTRO_SRC = JSON.stringify(`${staticUrl('/intro/vc-intro.js')}?v=2`);

export const INTRO_GATE_SCRIPT = String.raw`(function(){try{
var d=document.documentElement,force=/[?&]intro=1(&|$)/.test(location.search);
var now=Date.now(),last=+localStorage.getItem('vc_seen_at')||0;
localStorage.setItem('vc_seen_at',String(now));
if(!force){
if(location.pathname!=='/'||(last&&now-last<30*864e5))return;
if(navigator.webdriver||/bot|crawl|spider|lighthouse|speed|headless/i.test(navigator.userAgent))return;
if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
var c=navigator.connection;if(c&&(c.saveData||/2g/.test(c.effectiveType)))return;
if(document.visibilityState==='hidden')return;
}
window.__vcIntroAt=now;d.classList.add('vc-intro');
var off=function(){d.classList.remove('vc-intro','vc-intro-run')};
var s=document.createElement('script');s.src=${INTRO_SRC};s.async=true;s.onerror=off;document.head.appendChild(s);
setTimeout(off,12000);
}catch(e){}})();`;
