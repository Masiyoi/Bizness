// Server/routes/homeVideoRoutes.js
const express = require('express');
const cloudinary = require('cloudinary').v2;
const db = require('../config/db');
const auth = require('../middleware/auth');
const adminOnly = require('../middleware/adminOnly');

const router = express.Router();
const clean = v => (typeof v === 'string' && v.trim() ? v.trim() : null);

// GET /api/homepage-videos (public)
router.get('/homepage-videos', async (_req, res) => {
  try {
    const { rows } = await db.query('SELECT * FROM homepage_videos ORDER BY slot');
    res.json(rows);
  } catch (e) {
    console.error('homepage videos list:', e);
    res.status(500).json({ error: 'Failed to load videos' });
  }
});

// GET /api/admin/homepage-videos/signature (admin)
router.get('/admin/homepage-videos/signature', auth, adminOnly, (_req, res) => {
  const { cloud_name, api_key, api_secret } = cloudinary.config();
  const timestamp = Math.round(Date.now() / 1000);
  const folder = 'plugwalk/homepage_videos';
  const signature = cloudinary.utils.api_sign_request({ timestamp, folder }, api_secret);
  res.json({ timestamp, folder, signature, apiKey: api_key, cloudName: cloud_name });
});

// PUT /api/admin/homepage-videos/:slot (admin)
router.put('/admin/homepage-videos/:slot', auth, adminOnly, async (req, res) => {
  const slot = Number(req.params.slot);
  if (![1, 2].includes(slot)) return res.status(400).json({ error: 'Invalid slot' });
  const b = req.body || {};
  const src = clean(b.src);
  if (src && !/^https:\/\/res\.cloudinary\.com\//.test(src))
    return res.status(400).json({ error: 'Video must be hosted on Cloudinary' });
  try {
    await db.query(
      `INSERT INTO homepage_videos (slot, src, badge, headline, sub, cta_label, cta_href, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,now())
       ON CONFLICT (slot) DO UPDATE SET
         src=$2, badge=$3, headline=$4, sub=$5, cta_label=$6, cta_href=$7, updated_at=now()`,
      [slot, src, clean(b.badge), clean(b.headline), clean(b.sub), clean(b.cta_label), clean(b.cta_href)]
    );
    res.json({ success: true });
  } catch (e) {
    console.error('homepage video save:', e);
    res.status(500).json({ error: 'Save failed' });
  }
});

// DELETE /api/admin/homepage-videos/:slot (admin) → back to default
router.delete('/admin/homepage-videos/:slot', auth, adminOnly, async (req, res) => {
  try {
    await db.query('DELETE FROM homepage_videos WHERE slot = $1', [Number(req.params.slot)]);
    res.json({ success: true });
  } catch (e) {
    console.error('homepage video reset:', e);
    res.status(500).json({ error: 'Reset failed' });
  }
});

module.exports = router;