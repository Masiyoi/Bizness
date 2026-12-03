const express = require('express');
const db      = require('../config/db');
const router = express.Router();
// GET /api/admin/subscribers
// Mounted behind auth + adminOnly in server.js
router.get('/', async (req, res) => {
  try {
    const { rows } = await db.query('SELECT * FROM subscribers ORDER BY 1 DESC');
    res.json(rows.map(r => ({
      id:         r.id,
      email:      r.email,
      full_name:  r.full_name ?? r.name ?? null,
      created_at: r.created_at ?? r.subscribed_at ?? null,
    })));
  } catch (err) {
    console.error('getSubscribers error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
});
module.exports = router;