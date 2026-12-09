// Sends a sample "Order confirmed" summary email so you can check it without placing an order.
// Usage (from the Server folder):  node scripts/testConfirmationEmail.js you@example.com
require('dotenv').config();
const db = require('../config/db');
const { sendOrderConfirmationEmail } = require('../services/orderEmail');

(async () => {
  const to = process.argv[2];
  if (!to || !to.includes('@')) {
    console.log('Usage: node scripts/testConfirmationEmail.js you@example.com');
    process.exit(1);
  }
  let items = [];
  try {
    const { rows } = await db.query(
      'SELECT name, image_url, price FROM products WHERE image_url IS NOT NULL ORDER BY created_at DESC LIMIT 2'
    );
    items = rows.map((r, i) => ({
      name: r.name,
      image_url: r.image_url,
      price: Number(r.price),
      quantity: i + 1,
      selected_color: i ? 'Black' : null,
      selected_size: i ? 'M' : null,
    }));
  } catch (e) {
    console.log('Could not load products:', e.message);
  }
  if (!items.length) items = [{ name: 'Sample product', image_url: '', price: 3500, quantity: 1 }];

  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
  const discountAmount = Math.round(subtotal * 0.1);
  const deliveryFee = 100;
  await sendOrderConfirmationEmail({
    userId: null,
    email: to,
    name: 'Test',
    orderNumber: 'PW-TEST1',
    items,
    discountAmount,
    discountType: 'first_order',
    deliveryFee,
    deliveryZone: 'cbd',
    total: subtotal - discountAmount + deliveryFee,
    shipping: { firstName: 'Test Customer', phone: '0712345678', county: 'Nairobi', additionalInfo: 'Call when you arrive' },
    paymentLabel: 'M-Pesa',
    receipt: 'TEST123ABC',
  });
  console.log('Done. Check the inbox (and the Resend dashboard logs if nothing arrives).');
  process.exit(0);
})();
