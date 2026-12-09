// Usage: node scripts/diagPush.js <push_subscriptions.id>
require('dotenv').config();
require('../utils/webPush'); // configures VAPID on the shared web-push instance
const webpush = require('web-push');
const pool = require('../config/db');
(async () => {
  const id = Number(process.argv[2]);
  if (!id) { console.error('Pass a subscription id: node scripts/diagPush.js 796'); process.exit(1); }
  const { rows } = await pool.query('SELECT subscription FROM push_subscriptions WHERE id = $1', [id]);
  if (!rows.length) { console.error('No such subscription'); process.exit(1); }
  const sub = rows[0].subscription;
  console.log('Endpoint host:', new URL(sub.endpoint).host);
  try {
    const r = await webpush.sendNotification(
      sub,
      JSON.stringify({ title: 'Diag push', body: 'Android test', url: 'https://plugwalk.co/#/notifications' }),
      { TTL: 3600, urgency: 'high' }
    );
    console.log('ACCEPTED by push service. status:', r.statusCode);
  } catch (err) {
    console.log('REJECTED. status:', err.statusCode, '| body:', err.body);
  }
  process.exit(0);
})();