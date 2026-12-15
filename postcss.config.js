module.exports = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
    // ইন-অ্যাপ ব্রাউজারের ফন্ট-স্কেল ফিক্স (দেখুন postcss-font-scale.js ও app/layout.tsx)
    [require.resolve('./postcss-font-scale.js')]: {},
  },
};
