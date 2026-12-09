// Usage: node scripts/testUserPush.js <userId>
require('dotenv').config();
const { sendPush } = require('../utils/webPush');
(async () => {
  const userId = Number(process.argv[2]);
  if (!userId) { console.error('Pass a user id: node scripts/testUserPush.js 95'); process.exit(1); }
  await sendPush(userId, { type: 'order_confirmed', title: 'Test push', body: 'If this shows on your phone, push works.' });
  console.log('sendPush finished for user', userId);
  process.exit(0);
})();