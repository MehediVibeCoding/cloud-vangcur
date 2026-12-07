import DOMPurify from 'dompurify';

// ─────────────────────────────────────────────────────────────────────────────
// সার্ভার-সাইড (SSR / Cloudflare Workers) SVG স্যানিটাইজার — jsdom ছাড়া, পিউর TS, কঠোর allowlist।
// নীতি: allowlist-এর বাইরের যেকোনো ট্যাগ/অ্যাট্রিবিউট ফেলে দেওয়া হয় (deny-list নয়)।
//   • ট্যাগ: svg, g, path, circle, rect, polygon, polyline, line, ellipse, defs,
//            linearGradient, radialGradient, stop, title
//   • script / style / foreignObject / iframe / object / embed / template ইত্যাদির কনটেন্টসহ বাদ
//   • সব on*, javascript:/vbscript:/data:, বহিঃস্থ url(...), animate/set/use/image ইত্যাদি বাদ
//   • `style` অ্যাট্রিবিউট: শুধু নিরাপদ প্রপার্টির (display, width, height…) ঘোষণা টিকে থাকে — মেম্বারশিপ
//     ক্রাউন ও অ্যাকাউন্ট সিনারি SVG-র `display:block` / `width:100%` যাতে SSR-এ অক্ষত থাকে।
// ─────────────────────────────────────────────────────────────────────────────

const ALLOWED_TAGS: Record<string, string> = {
  svg: 'svg',
  g: 'g',
  path: 'path',
  circle: 'circle',
  rect: 'rect',
  polygon: 'polygon',
  polyline: 'polyline',
  line: 'line',
  ellipse: 'ellipse',
  defs: 'defs',
  lineargradient: 'linearGradient',
  radialgradient: 'radialGradient',
  stop: 'stop',
  title: 'title',
};

/** এই ট্যাগগুলোর ভেতরের কনটেন্টসহ পুরোটা বাদ যাবে। */
const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'foreignobject', 'iframe', 'object', 'embed', 'noscript',
  'template', 'textarea', 'xmp', 'plaintext', 'noembed', 'noframes',
]);

const ALLOWED_ATTRS: Record<string, string> = {
  id: 'id', class: 'class', xmlns: 'xmlns', viewbox: 'viewBox', width: 'width', height: 'height',
  preserveaspectratio: 'preserveAspectRatio', role: 'role', focusable: 'focusable',
  'aria-hidden': 'aria-hidden', 'aria-label': 'aria-label',
  fill: 'fill', 'fill-opacity': 'fill-opacity', 'fill-rule': 'fill-rule', 'clip-rule': 'clip-rule',
  stroke: 'stroke', 'stroke-width': 'stroke-width', 'stroke-linecap': 'stroke-linecap',
  'stroke-linejoin': 'stroke-linejoin', 'stroke-dasharray': 'stroke-dasharray',
  'stroke-dashoffset': 'stroke-dashoffset', 'stroke-opacity': 'stroke-opacity',
  'stroke-miterlimit': 'stroke-miterlimit', opacity: 'opacity',
  d: 'd', cx: 'cx', cy: 'cy', r: 'r', rx: 'rx', ry: 'ry', x: 'x', y: 'y',
  x1: 'x1', y1: 'y1', x2: 'x2', y2: 'y2', fx: 'fx', fy: 'fy', points: 'points', transform: 'transform',
  offset: 'offset', 'stop-color': 'stop-color', 'stop-opacity': 'stop-opacity',
  gradientunits: 'gradientUnits', gradienttransform: 'gradientTransform', spreadmethod: 'spreadMethod',
  style: 'style',
};

const ALLOWED_STYLE_PROPS = new Set([
  'display', 'width', 'height', 'max-width', 'max-height', 'opacity', 'fill', 'stroke', 'stroke-width',
  'color', 'overflow', 'vertical-align', 'transform', 'transform-origin', 'flex-shrink',
]);

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', tab: '\t', newline: '\n',
  lpar: '(', rpar: ')', sol: '/', num: '#', semi: ';', comma: ',', period: '.', excl: '!',
};

/** HTML entity ডিকোড (নিউমেরিক সেমিকোলন ছাড়াও, ব্রাউজারের মতো) — ছদ্মবেশী `java&#x73;cript:` ধরার জন্য। */
function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z][a-z0-9]*);?/gi, (m, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '';
      try { return String.fromCodePoint(code); } catch { return ''; }
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named !== undefined ? named : m;
  });
}

function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** অ্যাট্রিবিউট/স্টাইল মান নিরাপদ কি না (ডিকোডেড মানের ওপর)। */
function isSafeValue(decoded: string): boolean {
  const compact = decoded.replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, '').toLowerCase();
  if (/javascript:|vbscript:|livescript:|data:|expression\(|@import|<|\\|&#/.test(compact)) return false;
  // url(...) শুধু অভ্যন্তরীণ ফ্র্যাগমেন্ট (#id) হলে চলবে
  const urlCount = (compact.match(/url\(/g) || []).length;
  if (urlCount > 0) {
    const okCount = (compact.match(/url\((['"]?)#[\w.:-]+\1\)/g) || []).length;
    if (okCount !== urlCount) return false;
  }
  return true;
}

function sanitizeStyle(decoded: string): string {
  const out: string[] = [];
  for (const decl of decoded.split(';')) {
    const idx = decl.indexOf(':');
    if (idx < 1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const value = decl.slice(idx + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop) || !value || !isSafeValue(value)) continue;
    out.push(`${prop}:${value}`);
  }
  return out.join(';');
}

const ATTR_RE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function buildAttrs(rawAttrs: string): string {
  let out = '';
  const seen = new Set<string>();
  ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR_RE.exec(rawAttrs)) !== null) {
    const canonical = ALLOWED_ATTRS[m[1].toLowerCase()];
    if (!canonical || seen.has(canonical)) continue;
    const decoded = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
    let value: string;
    if (canonical === 'style') {
      value = sanitizeStyle(decoded);
      if (!value) continue;
    } else {
      if (!isSafeValue(decoded)) continue;
      if ((canonical === 'id' || canonical === 'class') && !/^[A-Za-z0-9_:. -]*$/.test(decoded)) continue;
      value = decoded;
    }
    seen.add(canonical);
    out += ` ${canonical}="${escapeAttr(value)}"`;
  }
  return out;
}

const TAG_RE = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[!?][^>]*>|<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;

/** পিউর-TS allowlist SVG স্যানিটাইজার (সার্ভারে ব্যবহৃত; ইউনিট-যাচাইয়ের জন্য এক্সপোর্টেড)। */
export function sanitizeSvgAllowlist(html: string): string {
  let out = '';
  let last = 0;
  let skipName = '';
  let skipDepth = 0;
  TAG_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TAG_RE.exec(html)) !== null) {
    const text = html.slice(last, m.index);
    last = TAG_RE.lastIndex;
    if (!skipName && text) out += escapeText(decodeEntities(text));

    const isClose = m[1] === '/';
    const name = (m[2] || '').toLowerCase();
    if (!name) continue; // মন্তব্য / CDATA / doctype / processing-instruction — বাদ
    const selfClosing = /\/\s*$/.test(m[3] || '');

    if (skipName) {
      if (name === skipName) {
        if (isClose) {
          skipDepth -= 1;
          if (skipDepth <= 0) { skipName = ''; skipDepth = 0; }
        } else if (!selfClosing) {
          skipDepth += 1;
        }
      }
      continue;
    }

    if (DROP_WITH_CONTENT.has(name)) {
      if (!isClose && !selfClosing) { skipName = name; skipDepth = 1; }
      continue;
    }

    const canonicalTag = ALLOWED_TAGS[name];
    if (!canonicalTag) continue; // অনুমোদিত নয় — শুধু ট্যাগ বাদ (ভেতরের নিরাপদ চাইল্ড আলাদাভাবে যাচাই হবে)

    if (isClose) {
      out += `</${canonicalTag}>`;
    } else {
      out += `<${canonicalTag}${buildAttrs(m[3] || '')}${selfClosing ? '/' : ''}>`;
    }
  }
  if (!skipName) {
    const tail = html.slice(last);
    // অসম্পূর্ণ ট্যাগের (`<` দিয়ে শুরু) অবশিষ্টাংশ এস্কেপ হয়ে টেক্সট হিসেবে যায়
    if (tail) out += escapeText(decodeEntities(tail));
  }
  return out;
}

export function sanitizeSvgHtml(html?: string | null): string {
  if (!html) return '';

  // সার্ভার-সাইড: jsdom ছাড়া (Workers-এ চলে না) পিউর-TS কঠোর allowlist স্যানিটাইজার।
  // INTENTIONAL: ইনপুট শুধু অ্যাডমিন-লেখা কনটেন্ট (গেস্ট/কাস্টমার এখানে SVG দিতে পারে না);
  // ব্রাউজারে হাইড্রেশনের সময় নিচের DOMPurify পুরো স্যানিটাইজ করে। কাস্টমার-ইনপুটে এটা ব্যবহার করবেন না।
  if (typeof window === 'undefined') {
    return sanitizeSvgAllowlist(html);
  }

  // ক্লায়েন্ট ব্রাউজারে সম্পূর্ণ DOMPurify দিয়ে স্যানিটাইজেশন
  return DOMPurify.sanitize(html, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ['svg', 'path', 'circle', 'rect', 'polygon', 'line', 'g', 'defs', 'linearGradient', 'radialGradient', 'stop', 'ellipse'],
  });
}

export { sanitizeHref } from './security';
