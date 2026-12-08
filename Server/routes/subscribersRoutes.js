const express = require('express');
const router = express.Router();
const auth = require('../middleware/auth');
const adminOnly = require('../middleware/adminOnly');
const { sendSubscriberWelcomeEmail } = require('../services/subscriberEmail');
const rateLimit = require('express-rate-limit');

// Public endpoint that triggers an outgoing email, so cap it per IP
const subscribeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,   // 1 hour
  limit: 10,                  // max signup attempts per IP per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { msg: 'Too many signup attempts. Please try again later.' },
});
const db = require('../config/db'); // adjust to your db import

// POST /api/subscribers
router.post('/', subscribeLimiter, async (req, res) => {
  const { email } = req.body;

  if (!email || !email.includes('@')) {
    return res.status(400).json({ msg: 'Please enter a valid email address.' });
  }

  try {
    // Check if already subscribed
    const existing = await db.query(
      'SELECT id FROM subscribers WHERE email = $1', [email]
    );
    if (existing.rows.length > 0) {
      return res.status(409).json({ msg: 'You are already subscribed!' });
    }

    await db.query(
      'INSERT INTO subscribers (email, subscribed_at) VALUES ($1, NOW())',
      [email]
    );

    // Fire-and-forget welcome email; a failure must never block the signup
    sendSubscriberWelcomeEmail(email).catch(err =>
      console.error('Subscriber welcome email error:', err.message));

    res.status(201).json({ msg: 'Welcome to the Plug Walk Studio exclusive club! 🎉' });
  } catch (err) {
    console.error('Subscriber error:', err);
    res.status(500).json({ msg: 'Something went wrong. Please try again.' });
  }
});

// GET /api/subscribers — admin only, to view all subscribers
router.get('/', auth, adminOnly, async (req, res) => {
  try {
    const result = await db.query(
      'SELECT id, email, subscribed_at FROM subscribers ORDER BY subscribed_at DESC'
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ msg: 'Failed to fetch subscribers.' });
  }
});

// GET|POST /api/subscribers/unsubscribe?token=...
// Link in every campaign email. POST is the one-click List-Unsubscribe-Post variant.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const unsubPage = (msg) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Plug Walk</title></head>
<body style="margin:0;background:#eaf6fc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
<div style="max-width:480px;margin:15vh auto;background:#fff;border:1px solid #d4ecf8;padding:40px 32px;text-align:center;">
<div style="font-size:14px;font-weight:600;letter-spacing:6px;text-transform:uppercase;color:#2b9ac9;margin-bottom:18px;">Plug Walk</div>
<p style="margin:0 0 24px;font-size:16px;line-height:1.6;color:#0b2a3c;">${msg}</p>
<a href="https://plugwalk.co" style="font-size:12px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#2b9ac9;text-decoration:none;">Back to store</a>
</div></body></html>`;

const handleUnsubscribe = async (req, res) => {
  const token = String(req.query.token || '');
  if (!UUID_RE.test(token)) {
    return res.status(400).send(unsubPage('This unsubscribe link is not valid.'));
  }
  try {
    await db.query(
      'UPDATE subscribers SET unsubscribed_at = NOW() WHERE unsubscribe_token = $1 AND unsubscribed_at IS NULL',
      [token]
    );
    res.send(unsubPage("You've been unsubscribed. You won't get any more emails from Plug Walk."));
  } catch (err) {
    console.error('Unsubscribe error:', err.message);
    res.status(500).send(unsubPage('Something went wrong. Please try again later.'));
  }
};
router.get('/unsubscribe', handleUnsubscribe);
router.post('/unsubscribe', handleUnsubscribe);

module.exports = router;