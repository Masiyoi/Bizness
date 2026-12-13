// Server/controllers/galleryController.js
const db = require('../config/db');
const cloudinary = require('cloudinary').v2;
const streamifier = require('streamifier');
const uploadBuffer = (buffer) => new Promise((resolve, reject) => {
  const stream = cloudinary.uploader.upload_stream(
    { folder: 'plugwalk/gallery', resource_type: 'image' },
    (err, result) => (err ? reject(err) : resolve(result))
  );
  streamifier.createReadStream(buffer).pipe(stream);
});
// GET /api/gallery  (public)
exports.list = async (req, res) => {
  try {
    const { rows } = await db.query(
      'SELECT id, url, sort_order FROM gallery_images ORDER BY sort_order ASC, id ASC'
    );
    res.json(rows);
  } catch (e) {
    console.error('gallery list:', e);
    res.status(500).json({ error: 'Failed to load gallery' });
  }
};
// POST /api/admin/gallery  (admin, multipart field "images")
exports.add = async (req, res) => {
  try {
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ error: 'No images uploaded' });
    const { rows: m } = await db.query('SELECT COALESCE(MAX(sort_order), 0) AS max FROM gallery_images');
    let order = Number(m[0].max);
    const created = [];
    for (const f of files) {
      const r = await uploadBuffer(f.buffer);
      order += 1;
      const { rows } = await db.query(
        'INSERT INTO gallery_images (url, public_id, sort_order) VALUES ($1, $2, $3) RETURNING id, url, sort_order',
        [r.secure_url, r.public_id, order]
      );
      created.push(rows[0]);
    }
    res.status(201).json(created);
  } catch (e) {
    console.error('gallery add:', e);
    res.status(500).json({ error: 'Upload failed' });
  }
};
// DELETE /api/admin/gallery/:id  (admin)
exports.remove = async (req, res) => {
  try {
    const { rows } = await db.query('SELECT public_id, url FROM gallery_images WHERE id = $1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Not found' });
    if (rows[0].public_id) {
      try { await cloudinary.uploader.destroy(rows[0].public_id, { resource_type: /\/video\/upload\//.test(rows[0].url || '') ? 'video' : 'image' }); } catch (e) { console.warn('cloudinary destroy:', e.message); }
    }
    await db.query('DELETE FROM gallery_images WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (e) {
    console.error('gallery remove:', e);
    res.status(500).json({ error: 'Delete failed' });
  }
};

// GET /api/admin/gallery/signature  (admin) — signed direct browser → Cloudinary video upload
exports.signature = (req, res) => {
  const { cloud_name, api_key, api_secret } = cloudinary.config();
  const timestamp = Math.round(Date.now() / 1000);
  const folder = 'plugwalk/gallery_videos';
  const signature = cloudinary.utils.api_sign_request({ timestamp, folder }, api_secret);
  res.json({ timestamp, folder, signature, apiKey: api_key, cloudName: cloud_name });
};

// POST /api/admin/gallery/video  (admin) body { url, public_id }
exports.addVideo = async (req, res) => {
  try {
    const { url, public_id } = req.body || {};
    if (typeof url !== 'string' || !/^https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\//.test(url)) {
      return res.status(400).json({ error: 'Invalid video URL' });
    }
    const { rows: m } = await db.query('SELECT COALESCE(MAX(sort_order), 0) AS max FROM gallery_images');
    const { rows } = await db.query(
      'INSERT INTO gallery_images (url, public_id, sort_order) VALUES ($1, $2, $3) RETURNING id, url, sort_order',
      [url, public_id || null, Number(m[0].max) + 1]
    );
    res.status(201).json(rows[0]);
  } catch (e) {
    console.error('gallery addVideo:', e);
    res.status(500).json({ error: 'Failed to add video' });
  }
};