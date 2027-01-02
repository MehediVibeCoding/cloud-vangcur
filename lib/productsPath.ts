// /products-এর আসল পেজ-পাথ: /products, /products/page/2, /products/category/<id>, /products/category/<id>/page/2
export function productsPath(page: number, cat = 'all'): string {
  const base = cat === 'all' ? '/products' : `/products/category/${encodeURIComponent(cat)}`;
  return page > 1 ? `${base}/page/${page}` : base;
}

export function decodeSegment(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}
