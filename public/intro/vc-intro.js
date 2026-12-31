/* Vangcur ওয়েলকাম ইন্ট্রো। lib/introGate.ts শুধু দেখানোর দিনেই এই ফাইল নামায়।
   অ্যানিমেশন বদলালে lib/introGate.ts-এর ?v= নম্বর বাড়াতে হবে।

   পারফরম্যান্স: সব নড়াচড়া শুধু transform আর opacity (Web Animations API)। এগুলো ব্রাউজার GPU-তে চালায়,
   তাই পেছনে পেজ লোড/হাইড্রেশনের ভারী JS চললেও ইন্ট্রো আটকায় না। প্রতি ফ্রেমে কোনো আঁকাআঁকি বা JS নেই,
   ছায়া একবারই আঁকা হয়।
   সময়: নিচের d হলো দৃশ্য-সময় (সেকেন্ড), ১.৯ থেকে শুরু; d=৫.১-এ ০.৬ সে. থামে (পান্ডা হাত নাড়ে), d=৫.৪-এ লোগো কোণায় যায়। */
(function(){
const root=document.documentElement;
const off=()=>root.classList.remove('vc-intro','vc-intro-run');
// ধীর নেটে দেরিতে এলে আর দেখাবে না, পেজ আটকে রাখার মানে নেই
if(!root.classList.contains('vc-intro')||Date.now()-(window.__vcIntroAt||0)>4000){off();return}
let o;
try{
if(!Element.prototype.animate||!window.Path2D)throw 0;
const D={"V": "M2684,0 C2560,0 2420,80 2256,216 C1980,480 1540,1200 1056,1960 C1044,1968 1000,1976 1000,1888 C1000,1700 1392,980 1392,696 C1392,420 1200,288 920,288 C460,288 0,680 0,1092 C0,1300 140,1392 304,1392 C416,1392 504,1352 528,1316 C534,1308 492,1288 444,1268 C392,1232 376,1152 376,1044 C376,784 624,448 920,448 C1044,448 1084,544 1080,680 C1072,960 688,1544 688,1872 C688,2076 800,2192 952,2192 C1136,2192 1280,2032 1480,1748 C1824,1248 2280,504 2560,284 C2672,196 2796,176 2896,260 C2916,272 2924,228 2920,180 C2912,72 2816,0 2684,0 Z", "a": "M2328,996L2256,1012 2184,1044 2120,1092 2064,1160 2024,1232 2000,1312 2000,1480 2024,1548 2064,1624 2120,1692 2192,1740 2276,1768 2360,1776 2440,1768 2512,1740 2576,1692 2620,1640 2616,1760 2876,1744 2880,1032 2872,1008 2628,1016 2624,1112 2576,1068 2512,1028 2448,1004 2336,996ZM2472,1212L2528,1240 2576,1284 2608,1336 2616,1376 2600,1440 2568,1492 2520,1532 2468,1552 2380,1560 2328,1532 2284,1496 2260,1440 2248,1372 2264,1308 2296,1260 2344,1224 2424,1208Z", "n": "M3480,996L3404,1016 3340,1056 3292,1104 3280,1112 3280,1008 3032,1016 3032,1760 3280,1760 3284,1384 3296,1312 3328,1260 3372,1232 3440,1216 3496,1228 3536,1260 3560,1312 3568,1760 3816,1760 3808,1268 3784,1160 3748,1104 3696,1052 3624,1016 3556,992Z", "g": "M4256,1004L4184,1028 4120,1068 4064,1124 4020,1184 3984,1264 3968,1388 3984,1520 4016,1600 4064,1668 4128,1720 4212,1760 4320,1776 4412,1760 4488,1724 4548,1680 4588,1624 4584,1728 4560,1804 4520,1868 4464,1924 4392,1956 4284,1976 4180,1960 4104,1928 4040,1892 3996,1856 3976,1888 3996,1944 4032,2004 4084,2056 4152,2104 4236,2136 4376,2152 4480,2144 4560,2116 4624,2080 4684,2032 4736,1968 4776,1896 4808,1812 4832,1696 4832,1008 4596,1016 4592,1112 4544,1068 4488,1028 4424,1004ZM4408,1204L4472,1224 4520,1260 4556,1304 4568,1380 4552,1464 4520,1508 4472,1540 4416,1556 4348,1552 4288,1528 4244,1488 4216,1428 4208,1384 4224,1304 4256,1260 4304,1224 4368,1204Z", "c": "M5344,996L5248,1016 5168,1056 5100,1112 5044,1176 5004,1256 4980,1376 4992,1488 5024,1568 5072,1644 5136,1700 5216,1748 5324,1776 5448,1780 5540,1760 5612,1728 5676,1680 5732,1616 5772,1552 5748,1528 5668,1504 5592,1476 5544,1496 5496,1540 5412,1560 5320,1540 5268,1504 5236,1440 5232,1328 5264,1272 5312,1232 5396,1208 5472,1224 5524,1264 5560,1296 5632,1272 5704,1244 5764,1224 5756,1184 5712,1124 5648,1064 5576,1020 5464,992Z", "p7": "M6664,1004L6460,1016 6456,1392 6416,1500 6368,1540 6296,1552 6232,1536 6188,1504 6168,1440 6160,1016 5904,1016 5924,1560 6016,1708 6128,1760 6328,1768 6320,1808 6280,1868 6240,1920 6204,1968 6192,1972 6168,1956 6112,1956 6056,1988 5984,2052 5912,2108 5840,2156 5808,2140 5840,2024 5820,1984 5744,1956 5664,1960 5592,2020 5528,2060 5456,2116 5432,2124 5448,2036 5416,1992 5336,1952 5264,1980 5200,2044 5160,2096 5168,2196 5212,2216 5272,2180 5332,2128 5364,2096 5352,2184 5312,2248 5256,2304 5208,2364 5192,2360 5192,2392 5160,2456 5120,2532 5100,2604 5112,2688 5160,2712 5216,2684 5264,2608 5312,2516 5360,2392 5408,2232 5464,2176 5544,2112 5540,2176 5588,2224 5648,2196 5704,2144 5744,2104 5756,2192 5824,2212 5904,2176 5956,2136 5976,2192 6024,2216 6088,2188 6148,2128 6220,2048 6196,2136 6168,2228 6204,2272 6236,2232 6272,2092 6320,1964 6376,1836 6428,1728 6460,1656 6464,1760 6716,1752 6720,1016ZM5728,2012L5700,2064 5652,2120 5612,2160 5624,2104 5664,2048 5704,2016ZM6152,2012L6116,2080 6068,2128 6032,2152 6044,2096 6088,2044 6128,2016ZM5352,2024L5316,2072 5272,2116 5232,2144 5248,2088 5292,2040 5320,2020ZM5312,2328L5276,2432 5228,2544 5184,2616 5164,2640 5176,2540 5216,2456 5264,2380 5304,2328Z", "p15": "M7304,1004L7232,1036 7168,1084 7136,1112 7136,1008 6880,1016 6876,1720 6880,1764 7136,1760 7160,1712 7256,1716 7232,1776 7204,1872 7168,1960 7112,2020 7056,2060 6996,2104 6976,2096 6944,2140 6880,2168 6840,2168 6840,2124 6896,2104 6952,2072 6984,2032 6972,1976 6924,1952 6864,1972 6800,2028 6744,2060 6720,2064 6704,2072 6664,2116 6640,2136 6656,2032 6624,1984 6552,1952 6480,1972 6424,2020 6380,2080 6360,2148 6392,2204 6456,2196 6516,2152 6564,2104 6552,2188 6508,2248 6452,2312 6396,2384 6344,2476 6304,2616 6328,2692 6392,2700 6448,2640 6496,2552 6548,2432 6596,2280 6640,2196 6712,2140 6764,2104 6780,2192 6832,2228 6904,2220 6972,2184 7048,2132 7116,2080 7140,2056 7124,2140 7104,2232 7080,2396 7088,2460 7136,2448 7156,2280 7196,2104 7248,1940 7300,1792 7328,1712 7528,1720 7652,1760 7720,1788 7732,1744 7672,1708 7552,1672 7352,1656 7376,1584 7408,1500 7380,1472 7332,1520 7296,1612 7280,1656 7136,1664 7144,1384 7180,1288 7232,1240 7340,1216 7448,1240 7472,1076 7456,1004ZM6552,2020L6512,2076 6456,2128 6424,2148 6448,2088 6492,2040 6528,2012ZM6512,2332L6472,2448 6416,2564 6368,2636 6364,2592 6404,2480 6456,2396 6504,2328Z", "s": "M7368,1932L7336,1952 7328,1992 7344,2048 7368,2092 7340,2128 7300,2176 7288,2212 7312,2272 7376,2276 7424,2252 7452,2208 7488,2160 7496,2136 7456,2136 7448,2108 7488,2084 7552,2060 7576,2028 7560,2000 7500,2024 7428,2056 7396,2024 7384,1996 7404,1976 7440,1980 7444,1960 7424,1932Z"};
const CU='M730 118H845V222H809V204L794 222H730Z',CR='M850 118H940V182H925L897 206L893 224H850Z',CG='M-20-20H990V380H-20ZM730 118H845V222H809V204L794 222H730ZM850 118H940V182H925L897 206L893 224H850Z';
const PANDA='<path d="M10.5 30 Q5.5 34.5 7.2 40.5" stroke="#1E293B" stroke-width="5" stroke-linecap="round" fill="none" /><circle cx="7.2" cy="41" r="3.3" fill="#1E293B" /><ellipse cx="20" cy="35.5" rx="10.5" ry="10" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.5" /><ellipse cx="14" cy="44.5" rx="4.2" ry="3" fill="#1E293B" /><ellipse cx="26" cy="44.5" rx="4.2" ry="3" fill="#1E293B" /><circle cx="9.5" cy="5.5" r="4.6" fill="#1E293B" /><circle cx="30.5" cy="5.5" r="4.6" fill="#1E293B" /><circle cx="9.5" cy="5.5" r="2.1" fill="#475569" opacity="0.6" /><circle cx="30.5" cy="5.5" r="2.1" fill="#475569" opacity="0.6" /><ellipse cx="20" cy="15" rx="12" ry="10.5" fill="#FFFFFF" stroke="#0F172A" stroke-width="1.5" /><ellipse cx="13.5" cy="14.5" rx="4.1" ry="5" transform="rotate(-15 13.5 14.5)" fill="#1E293B" /><ellipse cx="26.5" cy="14.5" rx="4.1" ry="5" transform="rotate(15 26.5 14.5)" fill="#1E293B" /><circle cx="14" cy="14" r="1.7" fill="#FFFFFF" /><circle cx="26" cy="14" r="1.7" fill="#FFFFFF" /><circle cx="14.5" cy="13.6" r="0.6" fill="#38BDF8" /><circle cx="25.5" cy="13.6" r="0.6" fill="#38BDF8" /><ellipse cx="9" cy="19" rx="2.3" ry="1.4" fill="#FDA4AF" opacity="0.9" /><ellipse cx="31" cy="19" rx="2.3" ry="1.4" fill="#FDA4AF" opacity="0.9" /><ellipse cx="20" cy="17.8" rx="2" ry="1.3" fill="#1E293B" /><path d="M17.5 19.8 Q20 21.6 22.5 19.8" stroke="#1E293B" stroke-width="1.3" stroke-linecap="round" fill="none" />',ARM='<path d="M29.5 30 Q36.5 25.5 34 15.5" stroke="#1E293B" stroke-width="5" stroke-linecap="round" fill="none" /><circle cx="34" cy="15" r="3.4" fill="#1E293B" />';
// গ্যাজেট আইকন (24x24): [সাদা-নীল ভরাট অংশ, শুধু রেখা]। ক্রম: হেডফোন, ঘড়ি, ইয়ারবাড, পাওয়ার ব্যাংক, স্পিকার,
// ফ্যান, মাউস, গেমপ্যাড, বাল্ব, চার্জার, ক্যামেরা, ক্রিস্টাল ল্যাম্প, ফোন, কিবোর্ড
const ICONS=[["M5 13.5h1.6a1.4 1.4 0 011.4 1.4v4.2a1.4 1.4 0 01-1.4 1.4H5.6A2.6 2.6 0 013 17.900v-2.400a2 2 0 012-2zM19 13.500h-1.600a1.400 1.400 0 00-1.400 1.400v4.200a1.400 1.400 0 001.400 1.400h1a2.600 2.600 0 002.600-2.600v-2.400a2 2 0 00-2-2z","M3.500 14.500V12a8.500 8.500 0 0117 0v2.500"],["M9 6.500h6a2.500 2.500 0 012.500 2.500v6a2.500 2.500 0 01-2.500 2.500H9A2.500 2.500 0 016.500 15V9A2.500 2.500 0 019 6.500z","M8.800 6.500l.6-4h5.200l.6 4M8.800 17.500l.6 4h5.200l.6-4M12 9.500V12l1.800 1.200M19.500 10.500v3"],["M7 3.500a3.800 3.800 0 013.800 3.800V19a1.600 1.600 0 01-3.200 0v-8a3.800 3.800 0 01-.6-7.500zM17 3.500a3.800 3.800 0 00-3.800 3.800V19a1.600 1.600 0 003.200 0v-8a3.800 3.800 0 00.6-7.500z","M7.200 6.300v1.800M16.800 6.300v1.800"],["M8.500 2.500h7A2.500 2.500 0 0118 5v14a2.500 2.500 0 01-2.500 2.500h-7A2.500 2.500 0 016 19V5a2.500 2.500 0 012.500-2.500z","M12.800 7.500L9.800 12.500h4.400l-3 5"],["M8 2.500h8A2.500 2.500 0 0118.500 5v14a2.500 2.500 0 01-2.500 2.500H8A2.500 2.500 0 015.500 19V5A2.500 2.500 0 018 2.500z","M12 11a3.600 3.600 0 100 7.200 3.600 3.600 0 000-7.200zM12 5.800a1.100 1.100 0 100 2.200 1.100 1.100 0 000-2.200z"],["M12 2a7.500 7.500 0 100 15 7.500 7.500 0 000-15z","M12 9.500c-1.600-1.400-1.400-4.800.800-4.800s2.200 3-.8 4.800zm0 0c2-.7 5.100.800 4 2.700s-3.600.300-4-2.700zm0 0c-.4 2.100-3.300 4-4.400 2.100s1.400-3.400 4.400-2.100zM12 17v4.500M8 21.500h8"],["M12 2.500a6 6 0 016 6v7a6 6 0 01-12 0v-7a6 6 0 016-6z","M12 2.500V9M6 10h12"],["M7.500 6.500h9a5 5 0 014.900 4l.9 4.800a2.600 2.600 0 01-4.500 2.200L15.600 15.500H8.400l-2.200 2a2.600 2.600 0 01-4.500-2.200l.9-4.800a5 5 0 014.9-4z","M7.500 9.200v3.600M5.700 11h3.600M15.800 10h.01M18 12h.01"],["M12 2.500a6.500 6.500 0 00-4 11.6c.8.700 1.200 1.500 1.200 2.400h5.600c0-.900.400-1.700 1.200-2.400a6.500 6.500 0 00-4-11.6z","M9.5 19h5M10.5 21.500h3M10 9.500l2 2 2-2M12 11.500v5"],["M8 8.500h8a1.500 1.500 0 011.500 1.500v4a5.500 5.500 0 01-11 0v-4A1.500 1.500 0 018 8.500z","M9.500 8.500V3M14.500 8.500V3M12 19.500v2.500M12.700 11l-2 3h2.600l-2 3"],["M5 7h2.500L9 4.500h6L16.500 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9a2 2 0 012-2z","M12 9.800a3.700 3.700 0 100 7.400 3.700 3.700 0 000-7.400z"],["M12 2.500a7 7 0 110 14 7 7 0 010-14zM7 18h10l1.500 3.500h-13z","M9 7a3.600 3.600 0 013-1.800"],["M9 2.500h6A2.500 2.500 0 0117.500 5v14a2.500 2.500 0 01-2.500 2.500H9A2.500 2.500 0 016.500 19V5A2.500 2.500 0 019 2.500z","M10.5 5h3M11 18.500h2"],["M4.500 6h15A2.500 2.500 0 0122 8.500v7a2.500 2.500 0 01-2.500 2.500h-15A2.500 2.500 0 012 15.500v-7A2.500 2.500 0 014.500 6z","M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8"]];
// V-এর মাঝরেখা বরাবর সমান দূরত্বে জায়গা (লোগো-একক), তাই কোনো গ্যাজেট অন্যটার গায়ে লাগে না
const VPTS=[[61,164],[34,156],[26,128],[34,100],[51,75],[74,57],[102,47],[132,48],[150,71],[151,100],[143,129],[132,157],[120,184],[110,212],[108,242],[128,256],[151,239],[168,215],[185,190],[201,165],[218,140],[234,115],[251,91],[269,67],[288,44],[310,24],[338,14],[362,29]];

const W=innerWidth,H=innerHeight,S=Math.min(W*.76,540)/967,ax=(W-967*S)/2,ay=(H-345*S)/2;
const VX=182.25,VY=136.75,VW=364.5,VH=273.5; // V-এর কেন্দ্র ও মাপ
const Z=Math.max(1.6,Math.min(.78*W,460,.6*H*VW/VH)/(VW*S)); // শুরুতে V কত বড় থাকবে
const cl=v=>Math.max(0,Math.min(1,v)),seg=(t,a,b)=>cl((t-a)/(b-a)),eo=k=>1-(1-k)**3,io=k=>k<.5?4*k*k*k:1-(2-2*k)**3/2,back=k=>1+2.7*(k-1)**3+1.7*(k-1)**2;
const n=v=>Math.round(v*1000)/1000;

// ---- সময়রেখা ----
const R0=1.9,R1=6,DUR=(R1-R0)*1000;
const dAt=r=>r<5.1?r:Math.max(5.1,r-.6),rAt=d=>d<=5.1?d:d+.6;
const anims=[];
// a..b: যে দৃশ্য-সময়ে কিছু বদলায়; তার বাইরে শুরুর/শেষের অবস্থাই থাকে
function tween(el,a,b,fn){
  const k=[],put=r=>{const f=fn(dAt(r),r);f.offset=cl((r-R0)/(R1-R0));k.push(f)};
  const from=Math.max(R0,rAt(a)),to=Math.min(R1,rAt(b));
  put(R0);if(from>R0){put(from);}for(let r=from+.001;r<to;r+=1/40)put(r);put(to);put(R1);
  anims.push(el.animate(k,{duration:DUR,fill:'both'}));
}
const box=(parent,css,html)=>{const e=document.createElement('div');e.style.cssText='position:absolute;'+css;if(html)e.innerHTML=html;parent.appendChild(e);return e};
const svg=(vb,w,h,inner,extra)=>'<svg viewBox="'+vb+'" width="'+n(w)+'" height="'+n(h)+'" aria-hidden="true" style="display:block;overflow:visible;max-width:none" '+(extra||'')+'>'+inner+'</svg>';
const icon=(i,size)=>svg('0 0 24 24',size,size,'<path d="'+ICONS[i][0]+'" fill="url(#vci-f)"/><path d="'+ICONS[i][1]+'"/>','fill="none" stroke="url(#vci-s)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"');

o=document.createElement('div');o.id='vc-intro';
o.style.cssText='position:fixed;inset:0;z-index:2147483001;overflow:hidden;contain:layout paint;cursor:pointer;touch-action:none;-webkit-tap-highlight-color:transparent;user-select:none';
const grad=(id,x1,y1,x2,y2,a,b)=>'<linearGradient id="'+id+'" gradientUnits="userSpaceOnUse" x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'"><stop offset="0" stop-color="'+a+'"/><stop offset="1" stop-color="'+b+'"/></linearGradient>';
box(o,'width:0;height:0',svg('0 0 1 1',0,0,'<defs>'+grad('vci-s',4,2,20,22,'#6CC0FF','#2489F0')+grad('vci-f',5,3,19,21,'#FFFFFF','#C6E4FF')
  +'<clipPath id="vci-cu"><path d="'+CU+'"/></clipPath><clipPath id="vci-cr"><path d="'+CR+'"/></clipPath><clipPath id="vci-cg"><path d="'+CG+'" clip-rule="evenodd"/></clipPath></defs>'));

// ---- ব্যাকগ্রাউন্ড: আগের মতোই গ্রেডিয়েন্ট, সাথে ওপরে-নিচে খুব হালকা গ্যাজেট আইকন (পপআপের স্টাইলে) ----
const bg=box(o,'inset:0;background:radial-gradient(circle '+Math.round(Math.max(W,H)*.75)+'px at 50% 47%,#fff 0,#e3f0fe 45%,#c3defc 100%)');
const deco=box(bg,'inset:0'),ds=W<768?1:1.35;
[[5,5,0,44,-14],[33,12,1,26,10],[58,4,9,30,-8],[80,11,10,42,13],[14,21,2,28,16],[88,24,6,28,-12],
 [7,76,4,34,10],[24,89,7,46,-13],[47,79,8,26,7],[68,91,12,30,-9],[84,76,3,40,13],[50,95,5,24,-10]].forEach(([x,y,i,z,a])=>
  box(deco,'left:'+x+'%;top:'+y+'%;width:'+z*ds+'px;height:'+z*ds+'px;color:#2f95f0;opacity:.11;transform:rotate('+a+'deg)',
    svg('0 0 24 24',z*ds,z*ds,'<path d="'+ICONS[i][0]+'"/><path d="'+ICONS[i][1]+'"/>','fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"')));
deco.animate([{opacity:0},{opacity:1}],{duration:500,fill:'both'});

// ---- লোগো (এই পুরো বাক্সটাই শেষে কোণায় যায়) ----
const flyer=box(o,'left:'+n(ax)+'px;top:'+n(ay)+'px;width:'+n(967*S)+'px;height:'+n(345*S)+'px;transform-origin:0 0');

// ছায়া: একবার ক্যানভাসে এঁকে রাখা (প্রতি ফ্রেমে shadowBlur সবচেয়ে ভারী খরচ ছিল)
function shadow(w,h,sc,draw){
  const m=40,off2=4000,cv=document.createElement('canvas'),x=cv.getContext('2d');if(!x)throw 0;
  cv.width=Math.ceil(w*sc+m*2);cv.height=Math.ceil(h*sc+m*2);
  cv.style.cssText='position:absolute;left:'+-m+'px;top:'+-m+'px;width:'+cv.width+'px;height:'+cv.height+'px;max-width:none';
  x.shadowColor='rgba(30,100,180,.28)';x.shadowBlur=16;x.shadowOffsetX=off2;x.shadowOffsetY=8;
  x.translate(m-off2,m);x.scale(sc,sc);
  const fill=(k,clip)=>{x.save();if(clip)x.clip(new Path2D(clip),'evenodd');x.scale(.125,.125);x.fill(new Path2D(D[k]),'evenodd');x.restore()};
  draw(fill);return cv;
}
const sh=box(flyer,'left:0;top:0');
sh.appendChild(shadow(967,345,S,f=>{['V','a','n','g','c','s'].forEach(k=>f(k));f('p7',CU);f('p15',CR);f('p7',CG);f('p15',CG)}));
tween(sh,3.75,4.45,d=>({opacity:seg(d,3.75,4.45)}));
const vsh=box(flyer,'left:0;top:0;width:'+n(VW*S*Z)+'px;height:'+n(VH*S*Z)+'px;transform-origin:0 0');
vsh.appendChild(shadow(VW,VH,S*Z,f=>f('V')));

// পান্ডা (কার্টে যোগ করলে যে ওঠে, হুবহু সেটাই), অক্ষরের পেছন থেকে উঁকি দেয়
const pwin=box(flyer,'left:0;top:'+n(-500*S)+'px;width:'+n(1100*S)+'px;height:'+n(630*S)+'px;overflow:hidden');
const pw=132*S,ph=165*S;
const panda=box(pwin,'left:'+n(826*S)+'px;top:'+n(485*S)+'px;width:'+n(pw)+'px;height:'+n(ph)+'px;transform-origin:50% 100%');
box(panda,'left:0;top:0',svg('0 0 40 50',pw,ph,PANDA,'fill="none"'));
const arm=box(panda,'left:0;top:0;width:'+n(pw)+'px;height:'+n(ph)+'px;transform-origin:73.75% 60%',svg('0 0 40 50',pw,ph,ARM,'fill="none"'));
const wave=r=>seg(r,4.75,4.9)*(1-seg(r,5.55,5.7));
tween(panda,4.5,5.36,(d,r)=>{const rise=back(seg(d,4.5,4.8))*(1-io(seg(d,5.14,5.36)));
  return{opacity:rise>.01?1:0,transform:'translateY('+n((1-rise)*150*S)+'px) rotate('+n(Math.sin((r-4.75)*8)*.13*wave(r))+'rad) scale('+n(.3+.7*Math.max(0,Math.min(rise,1.1)))+')'}});
tween(arm,4.5,5.36,(d,r)=>({transform:'rotate('+n(Math.sin((r-4.75)*15)*.38*wave(r))+'rad)'}));

// অক্ষর
const part=(k,clip)=>{const p='<path d="'+D[k]+'" transform="scale(.125)" fill-rule="evenodd"/>';return clip?'<g clip-path="url(#'+clip+')">'+p+'</g>':p};
const word=(inner,color)=>svg('0 0 967 345',967*S,345*S,inner,'fill="'+(color||'#44A7FC')+'"');
const letters=box(flyer,'left:0;top:0');
[['a'],['n'],['g'],['c'],['p7','vci-cu'],['p15','vci-cr']].forEach(([k,c],i)=>{
  const e=box(letters,'left:0;top:0',word(part(k,c))),a=3.68+i*.065,b=a+.42;
  tween(e,a,b,d=>{const u=seg(d,a,b);return{opacity:cl(u*2.2),transform:'translateX('+n((back(u)-1)*90*S)+'px)'}});
});
// "gadgets" অংশ বাম থেকে ডানে খুলে আসে
const gwin=box(letters,'left:'+n(620*S)+'px;top:'+n(150*S)+'px;width:'+n(370*S)+'px;height:'+n(230*S)+'px;overflow:hidden');
const gin=box(gwin,'left:'+n(-620*S)+'px;top:'+n(-150*S)+'px',word(part('p7','vci-cg')+part('p15','vci-cg')+part('s')));
const gd=d=>io(seg(d,4.1,4.55)),gshift=d=>n(370*S*(1-gd(d)));
tween(gwin,4.1,4.55,d=>({opacity:gd(d)>0?1:0,transform:'translateX(-'+gshift(d)+'px)'}));
tween(gin,4.1,4.55,d=>({transform:'translateX('+gshift(d)+'px)'}));

// বড় V: গ্যাজেটগুলো মিলে তৈরি হওয়ার পর ফুটে ওঠে, তারপর ছোট হয়ে নিজের জায়গায় বসে
const vee=box(letters,'left:0;top:0;width:'+n(VW*S*Z)+'px;height:'+n(VH*S*Z)+'px;transform-origin:0 0',
  svg('0 0 '+VW+' '+VH,VW*S*Z,VH*S*Z,part('V'),'fill="#44A7FC"'));
const slide=d=>io(seg(d,3.5,3.92));
const center=sl=>({x:483+(VX-483)*sl,y:172+(VY-172)*sl,z:Z-(Z-1)*sl});
const veeAt=d=>{const c=center(slide(d));return'translate('+n(S*(c.x-c.z*VX))+'px,'+n(S*(c.y-c.z*VY))+'px) scale('+n(c.z/Z)+')'};
const veeIn=d=>io(seg(d,3.25,3.47));
tween(vee,3.25,3.92,d=>({opacity:veeIn(d),transform:veeAt(d)}));
tween(vsh,3.25,3.95,d=>({opacity:veeIn(d)*(1-seg(d,3.5,3.95)),transform:veeAt(d)}));

// লোগোর ওপর দিয়ে আলোর ঝলক
const T=.2327,bw=143*S; // ঝলকের হেলানো ও প্রস্থ
const swin=box(flyer,'left:0;top:0;width:'+n(bw)+'px;height:'+n(345*S)+'px;overflow:hidden;transform-origin:0 0;-webkit-mask-image:linear-gradient(90deg,transparent,#000,transparent);mask-image:linear-gradient(90deg,transparent,#000,transparent)');
const sin=box(swin,'left:0;top:0;width:'+n(967*S)+'px;height:'+n(345*S)+'px;transform-origin:0 0',
  word(part('V')+part('a')+part('n')+part('g')+part('c')+part('p7','vci-cu')+part('p15','vci-cr')+part('p7','vci-cg')+part('p15','vci-cg')+part('s'),'#e6f6ff'));
const sx=d=>n((.08+seg(d,4.45,5.05)*.84)*1020*S-bw/2),sk=n(Math.atan(T)*180/Math.PI);
tween(swin,4.45,5.05,d=>{const v=seg(d,4.45,5.05);return{opacity:v>0&&v<1?1:0,transform:'translateX('+sx(d)+'px) skewX(-'+sk+'deg)'}});
tween(sin,4.45,5.05,d=>({transform:'skewX('+sk+'deg) translateX('+-sx(d)+'px)'}));

// V ফুটে ওঠার সময়ের বৃত্ত
const rmax=.7*VW*S*Z;
const ring=box(flyer,'left:'+n(483*S-rmax)+'px;top:'+n(172*S-rmax)+'px;width:'+n(rmax*2)+'px;height:'+n(rmax*2)+'px;border:'+n(16*S)+'px solid #44A7FC;border-radius:50%;box-sizing:border-box');
tween(ring,3.27,3.77,d=>{const f=seg(d,3.27,3.77);return{opacity:f>0&&f<1?n((1-f)*.55):0,transform:'scale('+n(.28+eo(f)*.72)+')'}});

// ---- গ্যাজেট: চারদিক থেকে উড়ে এসে V বানায় ----
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
const N=VPTS.length,TOTAL=N+16; // ১৬টা বাড়তি শুধু চারপাশে ভাসে, V বানানোর আগে মিলিয়ে যায়
for(let i=0;i<TOTAL;i++){
  // প্রথম ১২টা বড় (কাছের), বাকিগুলো ছোট; সোনালি কোণে ছড়ানো যেন এক জায়গায় জট না বাঁধে
  const idx=(i*13)%TOTAL,inV=idx<N,big=i<12;
  const a=i*2.4,r=big?190+i*24:330+rnd()*480,px=Math.cos(a)*r,py=Math.sin(a)*r*1.35;
  const delay=rnd()*.25,tilt=rnd()-.5,type=(inV?idx*5:i*3)%ICONS.length;
  const from=(big?150:92)*S,to=inV?25*S*Z:from*.6,size=Math.max(from,to);
  const tx=inV?483+Z*(VPTS[idx][0]-VX):483+px*.45,ty=inV?172+Z*(VPTS[idx][1]-VY):172+py*.45;
  const el=box(flyer,'left:'+n(-size/2)+'px;top:'+n(-size/2)+'px;width:'+n(size)+'px;height:'+n(size)+'px',icon(type,size));
  const b0=1.9+delay*.6,k0=2.2+delay*.6,end=inV?3.5:2.95;
  tween(el,b0,end,d=>{
    const born=back(seg(d,b0,b0+.3)),k=io(seg(d,k0,k0+.58)),turn=k*(1-k)*2.4,c=Math.cos(turn),s=Math.sin(turn);
    const ox=(px-(inV?0:px*.45))*(1-k),oy=(py-(inV?0:py*.45)+Math.sin(d*4+i)*19*(inV?1-k:1))*(inV?1-k:1-k*.9);
    const X=S*(tx+ox*c-oy*s),Y=S*(ty+ox*s+oy*c);
    const fade=inV?1-seg(d,3.28,3.5):1-seg(d,2.5,2.95);
    return{opacity:born>0?n(fade):0,transform:'translate('+n(X)+'px,'+n(Y)+'px) rotate('+n(tilt*(1-k))+'rad) scale('+n(Math.max(0,born)*(from+(to-from)*k)/size)+')'};
  });
}

// ---- শেষ অংশ: হেডারের আসল লোগোর ওপর গিয়ে বসা (কোনো গ্লো বা লাফ নেই) ----
const logoEl=()=>[...document.querySelectorAll('[data-vc-logo]')].find(e=>e.getBoundingClientRect().width>0);
// ওড়ার সময় আসল লোগো লুকানো থাকে। ক্লাস আগেই সরানো হয়, যাতে ডেস্কটপে স্ক্রলবার ফিরে লেআউট স্থির হওয়ার পর জায়গা মাপা যায়
const hold=document.createElement('style');hold.textContent='[data-vc-logo]{visibility:hidden!important}';
let done=false,flying=false,landing=false,guard;
function finish(){
  if(done)return;done=true;clearTimeout(guard);
  removeEventListener('resize',onResize);removeEventListener('keydown',onKey);
  hold.remove();off();o.remove();
}
// পৌঁছানোর পর আসল লোগো ঠিক নিচে দেখা দেয় আর ওপরের কপি ১৬০ms-এ মিলিয়ে যায়, তাই জোড়া লাগা চোখে পড়ে না
function land(){
  if(done||landing)return;landing=true;
  hold.remove();o.style.pointerEvents='none';
  o.animate([{opacity:1},{opacity:0}],{duration:160,fill:'forwards'}).onfinish=finish;
}
function fly(){
  if(done||flying)return;flying=true;
  try{
    anims.forEach(a=>a.finish());
    document.head.appendChild(hold);off();
    const e=logoEl(),r=e?e.getBoundingClientRect():{left:W/2-56,top:14,width:112,height:40};
    if(e){ // উড়বে হেডারের লোগোরই কপি, তাই মিশে যাওয়াটা চোখে ধরা পড়ে না
      const c=e.cloneNode(true);
      ['data-vc-logo','aria-label','role','class'].forEach(k=>c.removeAttribute(k));c.setAttribute('aria-hidden','true');
      c.style.cssText='position:absolute;left:0;top:0;width:'+n(967*S)+'px;height:'+n(341*S)+'px;max-width:none;display:block;color:'+getComputedStyle(e).color;
      flyer.appendChild(c);letters.style.display='none';
    }
    const hs=Math.min(r.width/967,r.height/341),dx=r.left+(r.width-967*hs)/2-ax,dy=r.top+(r.height-341*hs)/2-ay,k=[];
    for(let i=0;i<=24;i++){const q=io(i/24);k.push({transform:'translate('+n(dx*q)+'px,'+n(dy*q)+'px) scale('+(1+(hs/S-1)*q).toFixed(5)+')'})}
    bg.animate([{opacity:1},{opacity:0}],{duration:500,fill:'forwards'});
    sh.animate([{opacity:1},{opacity:0}],{duration:500,fill:'forwards'});
    flyer.animate(k,{duration:680,fill:'forwards'}).onfinish=land;
  }catch(err){finish()}
}
const onKey=e=>{if(e.key==='Escape')fly()};
const onResize=()=>{if(innerWidth!==W)finish()}; // ফোন ঘোরালে মাপ বদলায়, তাই সরাসরি শেষ
root.appendChild(o);
addEventListener('resize',onResize);addEventListener('keydown',onKey);o.addEventListener('click',fly);
o.animate([{opacity:1},{opacity:1}],{duration:DUR}).onfinish=fly;
root.classList.add('vc-intro-run');
guard=setTimeout(finish,9000);
}catch(e){if(o)o.remove();off()}
})();
