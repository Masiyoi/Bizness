const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
require('dotenv').config();
const helmet = require('helmet');
const cron = require('node-cron');

// Routes
const productRoutes = require('./routes/productRoutes');
const feedRoutes = require('./routes/feedRoutes');
const authRoutes = require('./routes/authRoutes');
const cartRoutes = require('./routes/cartRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const adminRoutes = require('./routes/adminRoutes');
const orderRoutes = require('./routes/orderRoutes');
const wishlistRoutes = require('./routes/wishlistRoutes');
const reviewRoutes = require('./routes/reviewRoutes');
const chatRoutes = require('./routes/chatRoutes');
const reviewMediaRoutes = require('./routes/reviewMediaRoutes');
const subscribersRoutes = require('./routes/subscribersRoutes');
const adminSubscribersRoutes = require('./routes/adminSubscribersRoutes');
const campaignRoutes = require('./routes/campaignRoutes');
const instagramRoutes = require('./routes/instagramRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const discountRoutes = require('./routes/discountRoutes');
const membersRoutes = require('./routes/membersRoutes');
const usersRoutes = require('./routes/usersRoutes');
const affiliateRoutes = require('./routes/affiliateRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const pushRoutes = require('./routes/pushRoutes');

// Middleware
const auth = require('./middleware/auth');
const adminOnly = require('./middleware/adminOnly');

// Controllers
const { awardBirthdayBonuses, generateMonthlyGoldCodes } = require('./controllers/membersController');
const { processAutoDeliveries } = require('./utils/deliveryAutomation');
const { sendDueReviewEmails } = require('./utils/reviewEmailJob');

const app = express();

// â”€â”€ Middleware â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// Define allowed origins for CORS
const allowedOrigins = [
  'https://plugwalk.co',
  'https://www.plugwalk.co',
  'https://plugwalk.vercel.app',
  'http://localhost:5173',
  'https://bizness.onrender.com',
];

// Webhook paths (server-to-server, skip CORS)
// These are called by payment providers and don't have browser CORS headers
const webhookPaths = [
  '/api/payments/callback',
  '/api/payments/pesapal/ipn',
  '/api/payments/payhero/callback',
];

// CORS middleware with webhook bypass
app.use((req, res, next) => {
  if (webhookPaths.includes(req.path)) return next();

  return cors({
    origin: function (origin, callback) {
      if (!origin) return callback(null, true); // allow curl/Postman/REST clients
      if (allowedOrigins.includes(origin)) return callback(null, true);
      if (origin.endsWith('.app.github.dev')) return callback(null, true); // GitHub Codespaces
      callback(new Error('CORS blocked: ' + origin));
    },
    credentials: true,
  })(req, res, next);
});

// Security & parsing
app.use(express.json({ limit: '10kb' })); // payload limit prevents oversized attacks
app.use(cookieParser());
app.use(helmet({
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // allows Google auth popup
}));
app.set('trust proxy', 1);

// â”€â”€ API Routes â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// Public routes (no auth required)
app.use('/api/products', productRoutes);
app.use('/feeds', feedRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/wishlist', wishlistRoutes);
app.use('/api/reviews', reviewRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/reviews/media', reviewMediaRoutes);
app.use('/api/subscribers', subscribersRoutes);
app.use('/api/instagram', instagramRoutes);
app.use('/api/discount', discountRoutes);
app.use('/api/image-likes', require('./routes/imageLikesRoutes'));
app.use('/api', require('./routes/galleryRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));

// Protected routes (auth required)
app.use('/api/orders', orderRoutes);
app.use('/api/members', membersRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/affiliate', affiliateRoutes);
app.use('/api/push', pushRoutes);

// Admin-only routes
app.use('/api', adminRoutes);
app.use('/api/admin/subscribers', auth, adminOnly, adminSubscribersRoutes);
app.use('/api/admin/campaigns', auth, adminOnly, campaignRoutes);
app.use('/api/admin', auth, adminOnly, analyticsRoutes);

// Categories (public)
app.use('/api', categoryRoutes);

// â”€â”€ Scheduled Jobs â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Birthday Bonus Cron Job
 * Runs daily at 07:00 Africa/Nairobi
 * Awards 50 club points to members whose birthday is today
 * Uses birthday_bonus_year guard to prevent double-awarding
 */
cron.schedule(
  '0 7 * * *',
  async () => {
    try {
      const { awarded } = await awardBirthdayBonuses();
      console.log(`[CRON] Birthday bonus: awarded ${awarded} member(s)`);
    } catch (err) {
      console.error('[CRON] Birthday bonus error:', err.message);
    }
  },
  { timezone: 'Africa/Nairobi' }
);
cron.schedule(
  '5 0 1 * *',
  async () => {
    try {
      const { processed, created } = await generateMonthlyGoldCodes();
      console.log('[CRON] Gold codes: ' + created + '/' + processed + ' member(s)');
    } catch (err) {
      console.error('[CRON] Gold codes error:', err.message);
    }
  },
  { timezone: 'Africa/Nairobi' }
);
/**
 * Gold Discount Codes Cron Job
 * Runs once a month, 00:05 on the 1st, Africa/Nairobi.
 * Generates each Gold-tier club member's 10% code for the new month
 * (gold_discount_codes table -- idempotent per user/month).
 */
cron.schedule(
  '5 0 1 * *',
  async () => {
    try {
      const { processed, created } = await generateMonthlyGoldCodes();
      console.log(`[CRON] Gold codes: ${created}/${processed} member(s)`);
    } catch (err) {
      console.error('[CRON] Gold codes error:', err.message);
    }
  },
  { timezone: 'Africa/Nairobi' }
);
/**
 * Auto-Delivery Cron Job
 * Runs every 5 minutes. Flips orders whose auto_deliver_at has passed
 * (set based on delivery_zone: cbd=1h, environs=2h, county=24h;
 * pickup orders are marked Delivered instantly at order creation)
 * to Delivered. Skips cancelled orders and any order an admin already
 * manually updated (which clears auto_deliver_at).
 */
cron.schedule('*/5 * * * *', async () => {
  try {
    const count = await processAutoDeliveries();
    if (count > 0) console.log(`[CRON] Auto-delivery: marked ${count} order(s) delivered`);
  } catch (err) {
    console.error('[CRON] Auto-delivery error:', err.message);
  }
});

/**
 * Review-request Email Cron Job
 * Runs every 15 minutes. Emails customers asking them to review their purchase once the
 * order is 48 hours old (see utils/reviewEmailJob.js). State is kept in the orders table,
 * so restarts and redeploys can't lose or duplicate emails.
 */
cron.schedule('*/15 * * * *', async () => {
  try {
    const sent = await sendDueReviewEmails();
    if (sent > 0) console.log(`[CRON] Review emails: sent ${sent}`);
  } catch (err) {
    console.error('[CRON] Review emails error:', err.message);
  }
});

// â”€â”€ Error Handling â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

// 404 handler
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

// Global error handler
app.use((err, req, res, next) => {
  console.error('[ERROR]', err.message);
  res.status(err.status || 500).json({
    message: err.message || 'Internal server error',
  });
});

// â”€â”€ Server Start â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`âœ“ Server running on port ${PORT}`);
  console.log(`âœ“ Environment: ${process.env.NODE_ENV || 'development'}`);
});

module.exports = app;
