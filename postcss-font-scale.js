/**
 * Build-time PostCSS প্লাগইন — ইন-অ্যাপ ব্রাউজারের (Android WebView) ফন্ট-স্কেল ঠিক করার জন্য।
 *
 * সব `font-size` মানকে `calc(<মান> * var(--text-scale, 1))` দিয়ে মুড়ে দেয়। `--text-scale`-এর ডিফল্ট ১,
 * তাই সাধারণ ব্রাউজারে কিছুই বদলায় না। শুধু যখন app/layout.tsx-এর স্ক্রিপ্ট দেখে যে WebView লেখা
 * বড়/ছোট করছে, তখনই সেই স্ক্রিপ্ট `--text-scale` বসায় (যেমন ১.১৫ গুণ বড় হলে ০.৮৭)।
 *
 * কী বদলায় না (ইচ্ছাকৃত):
 *  - `html` / `:root`-এর font-size — নাহলে rem-এ লেখা সব padding/gap/width বদলে লেআউট ভেঙে যেত।
 *  - %, em, ex, ch, lh ইত্যাদি আপেক্ষিক মান — এগুলো আগেই প্যারেন্টের (স্কেলড) সাইজ থেকে আসে, আবার
 *    গুণ করলে দ্বিগুণ স্কেল হতো।
 *  - কীওয়ার্ড (inherit, small, large …) এবং @font-face।
 */
const KEYWORDS = new Set([
  'inherit', 'initial', 'unset', 'revert', 'revert-layer', 'smaller', 'larger',
  'xx-small', 'x-small', 'small', 'medium', 'large', 'x-large', 'xx-large', 'xxx-large',
]);

const RELATIVE_UNIT = /(?:\d|\.)\s*(?:%|(?:em|ex|ch|cap|ic|lh)(?![a-z]))/i;
const ROOT_SELECTOR = /^(?:html|:root)(?:[.:#[].*)?$/i;

/** @type {import('postcss').PluginCreator<void>} */
const plugin = () => ({
  postcssPlugin: 'postcss-font-scale',
  OnceExit(root) {
    root.walkDecls((decl) => {
      if (decl.prop.toLowerCase() !== 'font-size') return;

      const rule = decl.parent;
      if (!rule) return;

      // @font-face-এর ভেতরে নয় (decl-এর প্যারেন্টই at-rule)
      if (rule.type === 'atrule' && /font-face/i.test(rule.name)) return;

      // html / :root নয়
      if (rule.type === 'rule' && Array.isArray(rule.selectors)) {
        if (rule.selectors.some((s) => ROOT_SELECTOR.test(s.trim()))) return;
      }

      const value = decl.value.trim();
      if (!value || value.includes('--text-scale')) return;
      if (/^0(?:[a-z]+)?$/i.test(value)) return;
      if (KEYWORDS.has(value.toLowerCase())) return;
      if (RELATIVE_UNIT.test(value)) return;

      const simple = /^[+-]?(?:\d+\.?\d*|\.\d+)[a-z]+$/i.test(value);
      decl.value = simple
        ? `calc(${value} * var(--text-scale, 1))`
        : `calc((${value}) * var(--text-scale, 1))`;
    });
  },
});

plugin.postcss = true;
module.exports = plugin;
