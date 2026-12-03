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

module.exports = router;