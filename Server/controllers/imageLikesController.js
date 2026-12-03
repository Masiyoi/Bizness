// Server/controllers/imageLikesController.js
const db = require('../config/db');
const pid = (req) => parseInt(req.params.productId, 10);
// GET /api/image-likes/:productId  (public) -> { counts: { [imageUrl]: n } }
exports.counts = async (req, res) => {
  const productId = pid(req);
  if (Number.isNaN(productId)) return res.status(400).json({ error: 'Bad product id' });
  try {
    const { rows } = await db.query(
      'SELECT image_url, COUNT(*)::int AS n FROM product_image_likes WHERE product_id = $1 GROUP BY image_url',
      [productId]
    );
    const counts = {};
    rows.forEach(r => { counts[r.image_url] = r.n; });
    res.json({ counts });
  } catch (e) {
    console.error('image-likes counts:', e);
    res.status(500).json({ error: 'Failed to load likes' });
  }
};
// GET /api/image-likes/:productId/mine  (auth) -> { liked: [imageUrl, ...] }
exports.mine = async (req, res) => {
  const productId = pid(req);
  if (Number.isNaN(productId)) return res.status(400).json({ error: 'Bad product id' });
  try {
    const { rows } = await db.query(
      'SELECT image_url FROM product_image_likes WHERE product_id = $1 AND user_id = $2',
      [productId, String(req.user.id)]
    );
    res.json({ liked: rows.map(r => r.image_url) });
  } catch (e) {
    console.error('image-likes mine:', e);
    res.status(500).json({ error: 'Failed to load likes' });
  }
};
// POST /api/image-likes/toggle  (auth) body: { product_id, image_url } -> { liked, count }
exports.toggle = async (req, res) => {
  const productId = parseInt(req.body.product_id, 10);
  const imageUrl  = String(req.body.image_url || '').trim();
  if (Number.isNaN(productId) || !imageUrl) return res.status(400).json({ error: 'product_id and image_url required' });
  const userId = String(req.user.id);
  try {
    const del = await db.query(
      'DELETE FROM product_image_likes WHERE product_id = $1 AND image_url = $2 AND user_id = $3 RETURNING id',
      [productId, imageUrl, userId]
    );
    let liked = false;
    if (del.rowCount === 0) {
      await db.query(
        'INSERT INTO product_image_likes (product_id, image_url, user_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [productId, imageUrl, userId]
      );
      liked = true;
    }
    const { rows } = await db.query(
      'SELECT COUNT(*)::int AS n FROM product_image_likes WHERE product_id = $1 AND image_url = $2',
      [productId, imageUrl]
    );
    res.json({ liked, count: rows[0].n });
  } catch (e) {
    console.error('image-likes toggle:', e);
    res.status(500).json({ error: 'Failed to update like' });
  }
};