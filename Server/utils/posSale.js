const db = require('../config/db');
const ZONE_FEES = { pickup: 0, cbd: 100, environs: 350, county: 400 };
const PICKUP_LOCATION = 'The Plug Walk Studio \u2014 Nairobi CBD (Moi Avenue)';
const fail = (msg) => { const e = new Error(msg); e.status = 400; return e; };
exports.buildPosSale = async (user, body) => {
  const { items, customer_name, contact_phone, delivery_zone, county, notes } = body;
  const name = String(customer_name || '').trim().slice(0, 100);
  if (!name) throw fail('Customer name is required');
  const contact = String(contact_phone || '').trim();
  if (!/^(\+?254|0)[17]\d{8}$/.test(contact.replace(/\s/g, ''))) throw fail('Enter a valid customer phone number');
  const zone = delivery_zone || 'pickup';
  if (!(zone in ZONE_FEES)) throw fail('Invalid delivery method');
  if (zone !== 'pickup' && !String(county || '').trim()) throw fail('Select the delivery county');
  if (!Array.isArray(items) || !items.length || items.length > 25) throw fail('Add between 1 and 25 items');
  const cp = await db.query(
    `SELECT coupon_code FROM salespersons WHERE user_id = $1 AND status = 'active' LIMIT 1`,
    [user.id]
  );
  const coupon = cp.rows[0]?.coupon_code || null;
  if (!coupon && user.role === 'staff') throw fail('You have no active coupon code. Ask the admin.');
  const lines = [];
  const seen = new Set();
  let subtotal = 0;
  for (const [index, item] of items.entries()) {
    const productId = Number(item.product_id);
    const variantId = item.variant_id ? Number(item.variant_id) : null;
    const quantity  = Number(item.quantity);
    const key = `${productId}-${variantId}`;
    if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 1 || seen.has(key)) throw fail('Invalid item in sale');
    seen.add(key);
    const pr = await db.query(
      `SELECT id, name, image_url, category, stock,
              CASE WHEN sale_price IS NOT NULL AND sale_price < price
                    AND (sale_ends_at IS NULL OR sale_ends_at > NOW())
                   THEN sale_price ELSE price END AS effective_price
       FROM products WHERE id = $1 AND deleted_at IS NULL`,
      [productId]
    );
    const p = pr.rows[0];
    if (!p) throw fail('A product is no longer available');
    const vr = await db.query('SELECT id, color, size, stock FROM product_variants WHERE product_id = $1', [productId]);
    const variant = vr.rows.find(v => Number(v.id) === variantId) || null;
    if (vr.rows.length && !variant) throw fail(`Choose a colour/size for ${p.name}`);
    const stock = Number(variant ? variant.stock : p.stock);
    if (quantity > stock) throw fail(`Only ${stock} left of ${p.name}`);
    subtotal += Number(p.effective_price) * quantity;
    lines.push({
      id: index + 1, product_id: p.id, name: p.name, price: p.effective_price,
      image_url: p.image_url, category: p.category, quantity,
      selected_color: variant?.color || null, selected_size: variant?.size || null,
    });
  }
  const deliveryFee = ZONE_FEES[zone];
  return {
    coupon, lines, zone, deliveryFee, customerName: name,
    amount: Math.ceil(subtotal + deliveryFee),
    shipping: {
      firstName: name, phone: contact,
      county: zone === 'pickup' ? '' : String(county).trim(),
      pickupLocation: zone === 'pickup' ? PICKUP_LOCATION : '',
      additionalInfo: String(notes || '').trim().slice(0, 300),
    },
  };
};
exports.ZONE_FEES = ZONE_FEES;
exports.posMeta = (sale, extra) => JSON.stringify({
  pos_sale: true, pos_items: sale.lines, delivery_zone: sale.zone, delivery_fee: sale.deliveryFee,
  shipping: sale.shipping, affiliate_code: sale.coupon, ...extra,
});