// Sends a sample review-request email so you can check it without placing an order.
// Usage (from the Server folder):  node scripts/testReviewEmail.js you@example.com
require('dotenv').config();
const db = require('../config/db');
const { sendOrderReviewEmail } = require('../services/orderEmail');

(async () => {
  const to = process.argv[2];
  if (!to || !to.includes('@')) {
    console.log('Usage: node scripts/testReviewEmail.js you@example.com');
    process.exit(1);
  }
  let items = [];
  try {
    const { rows } = await db.query(
      'SELECT name, image_url FROM products WHERE image_url IS NOT NULL ORDER BY created_at DESC LIMIT 2'
    );
    items = rows.map((r, i) => ({
      name: r.name,
      image_url: r.image_url,
      quantity: i + 1,
      selected_color: i ? 'Black' : null,
      selected_size: i ? 'M' : null,
    }));
  } catch (e) {
    console.log('Could not load products:', e.message);
  }
  if (!items.length) items = [{ name: 'Sample product', image_url: '', quantity: 1 }];
  await sendOrderReviewEmail({ userId: null, email: to, name: 'Test', orderNumber: 'PW-TEST1', items });
  console.log('Done. Check the inbox (and the Resend dashboard logs if nothing arrives).');
  process.exit(0);
})();
