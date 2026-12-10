// Server-side price list. The browser's prices are never trusted: order totals are
// recomputed from this list and compared against what PayPal actually captured.
// Keep this in sync with the menu in index.html when prices or items change.
export const CATALOG = {
  'babka': { name: 'Babka', price: 22 },
  'challah': { name: 'Challah', price: 22 },
  'bagels': { name: 'Bagels', price: 26 },
  'bialys': { name: 'Bialys', price: 26 },
  'rugelach': { name: 'Rugelach', price: 10 },
  'almond-thumbprint-cookies': { name: 'Almond Thumbprint Cookies', price: 14 },
  'mandelbrot': { name: 'Mandelbrot', price: 10 },
  'macarons': { name: 'Macarons', price: 12 },
  'coffee-cake': { name: 'Coffee Cake', price: 30 },
  'salt-sticks': { name: 'Hungarian Salt Sticks', price: 26 },
  'babka-bites': { name: 'Babka Bites', price: 12 },
  'potato-baker': { name: 'Baking Pouch', price: 20 }
};

export const DELIVERY_FEE = 10;
export const MAX_QTY_PER_ITEM = 100;

// Items with a required choice carry it in the cart id:
// Baking Pouch colour, e.g. "potato-baker-light-blue"; bagel type, e.g. "bagels-half-onion-half-plain".
// The only choices the menu offers (must match the <select class="product-option"> lists in menu.html).
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
export const PRODUCT_OPTIONS = {
  'potato-baker': ['Red', 'Orange', 'Yellow', 'Green', 'Light Blue', 'Dark Blue', 'Indigo', 'Violet', 'Cyan', 'Magenta', 'Black', 'Brown'],
  'bagels': ['Multiseeded', 'Plain', 'Salt', 'Onion', 'Half Multiseeded / Half Plain', 'Half Multiseeded / Half Onion',
             'Half Salt / Half Plain', 'Half Onion / Half Salt', 'Half Onion / Half Plain']
};
const OPTION_IDS = new Set(Object.entries(PRODUCT_OPTIONS).flatMap(([base, opts]) => opts.map(o => `${base}-${slug(o)}`)));

export function lookupProduct(id){
  const key = String(id || '').toLowerCase();
  if (OPTION_IDS.has(key)) return CATALOG[key.startsWith('bagels-') ? 'bagels' : 'potato-baker'];
  // Plain 'bagels' (no type) is still accepted for baskets saved before the type moved to the menu.
  if (CATALOG[key] && key !== 'potato-baker') return CATALOG[key];
  return null;
}

// Returns { items, subtotal, deliveryFee, total, problems } using catalog prices only.
export function priceOrder(rawItems, method){
  const problems = [];
  const items = [];
  for (const raw of Array.isArray(rawItems) ? rawItems : []) {
    const product = lookupProduct(raw?.id);
    const qty = Number.parseInt(raw?.quantity ?? raw?.qty, 10);
    if (!product) { problems.push(`unknown item "${String(raw?.id || raw?.name || '').slice(0, 60)}"`); continue; }
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY_PER_ITEM) { problems.push(`bad quantity for ${product.name}`); continue; }
    items.push({
      id: String(raw.id).slice(0, 80),
      // Keep the choice from the cart name (e.g. "Bagels (Plain)"), otherwise use the catalog name.
      name: String(raw.name || product.name).slice(0, 120),
      price: product.price,
      quantity: qty
    });
  }
  if (!items.length) problems.push('no valid items');
  const subtotal = items.reduce((sum, it) => sum + it.price * it.quantity, 0);
  const deliveryFee = String(method || '').toLowerCase() === 'delivery' ? DELIVERY_FEE : 0;
  return { items, subtotal, deliveryFee, total: subtotal + deliveryFee, problems };
}
