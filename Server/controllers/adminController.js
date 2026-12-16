const db          = require('../config/db');
const { logActivity } = require('../services/activityLogger');
const { sendPush, sendPushToAll } = require('../utils/webPush');
const cloudinary  = require('cloudinary').v2;
const streamifier = require('streamifier');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key:    process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// ── Upload helper ────────────────────────────────────────────────────────────
const uploadToCloudinary = (buffer) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'bizna_products',
        transformation: [
          { width: 800, height: 1000, crop: 'fill', gravity: 'auto' },
          { quality: 'auto', fetch_format: 'auto' },
        ],
      },
      (err, result) => (err ? reject(err) : resolve(result))
    );
    streamifier.createReadStream(buffer).pipe(stream);
  });

const uploadVideoToCloudinary = (buffer) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder: 'bizna_products_video', resource_type: 'video' },
      (err, result) => (err ? reject(err) : resolve(result))
    );
    streamifier.createReadStream(buffer).pipe(stream);
  });

// ── Save variants for a product (upsert all, delete removed) ────────────────
const saveVariants = async (productId, variantsJson) => {
  let variants = [];
  try {
    const parsed = typeof variantsJson === 'string' ? JSON.parse(variantsJson) : variantsJson;
    variants = Array.isArray(parsed) ? parsed : [];
  } catch {
    variants = [];
  }

  if (!variants.length) return;

  await db.query('DELETE FROM product_variants WHERE product_id = $1', [productId]);

  for (const v of variants) {
    const color = v.color || null;
    const size  = v.size  || null;
    if (!color && !size) continue;
    // zero-stock variants are valid — do not skip them
    await db.query(
      `INSERT INTO product_variants (product_id, color, size, stock, sku)
       VALUES ($1, $2, $3, $4, $5)`,
      [productId, color, size, parseInt(v.stock) || 0, v.sku || null]
    );
  }
};

// ── Fetch variants for a product ─────────────────────────────────────────────
const getVariants = async (productId) => {
  const result = await db.query(
    'SELECT * FROM product_variants WHERE product_id = $1 ORDER BY color, size',
    [productId]
  );
  return result.rows;
};

// ── Compute total stock from variants ────────────────────────────────────────
const sumVariantStock = (variants) =>
  variants.reduce((sum, v) => sum + (parseInt(v.stock) || 0), 0);

// ── Safely convert any value to a valid JSON array string ───────────────────
const toJsonString = (val) => {
  if (Array.isArray(val)) return JSON.stringify(val);
  if (typeof val === 'string' && val.trim() !== '') {
    try {
      const parsed = JSON.parse(val);
      return JSON.stringify(Array.isArray(parsed) ? parsed : []);
    } catch {
      return '[]';
    }
  }
  return '[]';
};

// ── Normalise a product row before sending to the client ────────────────────
const normaliseProduct = (p) => ({
  ...p,
  images:      Array.isArray(p.images)   ? p.images   : [],
  features:    Array.isArray(p.features) ? p.features : [],
  colors:      Array.isArray(p.colors)   ? p.colors   : [],
  sizes:       Array.isArray(p.sizes)    ? p.sizes    : [],
  image_colors: Array.isArray(p.image_colors) ? p.image_colors : [],
  complete_the_look: Array.isArray(p.complete_the_look) ? p.complete_the_look : [],
  cost_price:  p.cost_price  ? parseFloat(p.cost_price)  : null,
  sale_price:  p.sale_price  ? parseFloat(p.sale_price)  : null,
  sale_ends_at: p.sale_ends_at ?? null,
  video_url:   p.video_url ?? null,
});

// ── GET /api/products  (public) ──────────────────────────────────────────────
exports.getProducts = async (req, res) => {
  try {
    const { category, gender, department, search, sort } = req.query;
    let query  = `SELECT * FROM products WHERE deleted_at IS NULL`;
    const vals = [];

    if (category) {
      vals.push(category);
      query += ` AND category_id = (SELECT id FROM categories WHERE slug = $${vals.length})`;
    } else if (gender && department) {
      vals.push(gender);
      query += ` AND category_id IN (SELECT id FROM categories WHERE gender = $${vals.length}`;
      vals.push(department);
      query += ` AND department = $${vals.length})`;
    } else if (gender) {
      vals.push(gender);
      query += ` AND category_id IN (SELECT id FROM categories WHERE gender = $${vals.length})`;
    }
    if (search)   { vals.push(`%${search}%`); query += ` AND name ILIKE $${vals.length}`; }

    query +=
      sort === 'price_asc'  ? ' ORDER BY price ASC'  :
      sort === 'price_desc' ? ' ORDER BY price DESC' :
                              ' ORDER BY created_at DESC';

    const result = await db.query(query, vals);
    res.json(result.rows.map(normaliseProduct));
  } catch (err) {
    console.error('getProducts error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── GET /api/products/:id  (public) ─────────────────────────────────────────
exports.getProductById = async (req, res) => {
  try {
    const result = await db.query(
      'SELECT * FROM products WHERE id = $1 AND deleted_at IS NULL',
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ msg: 'Product not found' });

    const product = normaliseProduct(result.rows[0]);

    const variantResult = await db.query(
      `SELECT id, product_id, color, size,
              stock::integer AS stock,
              sku, created_at
       FROM product_variants
       WHERE product_id = $1
       ORDER BY color, size`,
      [req.params.id]
    );

     product.variants = variantResult.rows;

    if (product.variants.length > 0) {
      const variantColors = product.variants.map(v => v.color).filter(Boolean);
      const imageColors   = (product.image_colors || []).map(c => String(c || '').trim()).filter(Boolean);

      // union: stored colours + variant colours + photo-tagged colours
      const seenColors = new Set();
      product.colors = [...(product.colors || []), ...variantColors, ...imageColors].filter(c => {
        const k = String(c).toLowerCase();
        if (seenColors.has(k)) return false;
        seenColors.add(k);
        return true;
      });
      product.sizes  = [...new Set(product.variants.map(v => v.size).filter(Boolean))];
    }

    res.json(product);
  } catch (err) {
    console.error('getProductById error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── POST /api/admin/products ─────────────────────────────────────────────────
exports.createProduct = async (req, res) => {
  try {
    const {
      name,
      price,
      cost_price   = null,   // NEW
      category_id  = null,   // NEW (was: category)
      description  = null,
      features     = '[]',
      colors       = '[]',
      sizes        = '[]',
      variants     = '[]',
      complete_the_look = '[]',
      sale_price   = null,
      sale_ends_at = null,
      imageColors  = '[]',
    } = req.body;

    if (!name || !price) return res.status(400).json({ msg: 'Name and price are required' });

    const imageFiles = req.files?.images || [];
    const videoFile  = req.files?.video?.[0] || null;

    let imageUrls = [];
    if (imageFiles.length > 0) {
      const uploads = await Promise.all(imageFiles.map(f => uploadToCloudinary(f.buffer)));
      imageUrls = uploads.map(u => u.secure_url);
    }

    let videoUrl = null;
    if (videoFile) {
      const videoUpload = await uploadVideoToCloudinary(videoFile.buffer);
      videoUrl = videoUpload.secure_url;
    }

    let parsedVariants = [];
    try { parsedVariants = JSON.parse(variants); } catch { parsedVariants = []; }
    const stockValue = parsedVariants.length ? sumVariantStock(parsedVariants) : 0;

    const featuresJson = toJsonString(features);
    const colorsJson   = toJsonString(colors);
    const sizesJson    = toJsonString(sizes);
    const imagesJson   = JSON.stringify(imageUrls);
    const completeTheLookJson = toJsonString(complete_the_look);

    let imageColorsArr = [];
    try {
      const parsed = typeof imageColors === 'string' ? JSON.parse(imageColors) : imageColors;
      imageColorsArr = Array.isArray(parsed) ? parsed : [];
    } catch { imageColorsArr = []; }
    const imageColorsJson = JSON.stringify(imageUrls.map((_, i) => imageColorsArr[i] || ''));

    const result = await db.query(
      `INSERT INTO products
         (name, price, cost_price, category_id, description, features, stock, images, image_url, colors, sizes, sale_price, sale_ends_at, complete_the_look, video_url, image_colors)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8::jsonb, $9, $10::jsonb, $11::jsonb, $12, $13, $14::jsonb, $15, $16::jsonb)
       RETURNING *`,
      [
        name,
        price,
        cost_price   ? parseFloat(cost_price)   : null,
        category_id  || null,
        description  || null,
        featuresJson,
        stockValue,
        imagesJson,
        imageUrls[0] || null,
        colorsJson,
        sizesJson,
        sale_price   || null,
        sale_ends_at || null,
        completeTheLookJson,
        videoUrl,
        imageColorsJson,
      ]
    );

    const newProduct = normaliseProduct(result.rows[0]);
    await saveVariants(newProduct.id, variants);
    newProduct.variants = await getVariants(newProduct.id);
    sendPushToAll({
      type: 'new_arrival',
      title: 'New arrival',
      body: `${result.rows[0].name} just dropped for KSh ${Number(result.rows[0].price || 0).toLocaleString('en-US')}.`,
      path: `/product/${result.rows[0].id}`,
    }).catch(() => {});

    res.status(201).json(newProduct);
  } catch (err) {
    console.error('createProduct error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── PUT /api/admin/products/:id ──────────────────────────────────────────────
exports.updateProduct = async (req, res) => {
  try {
    let prevSale = null;
    try {
      const prev = await db.query('SELECT sale_price FROM products WHERE id = $1', [req.params.id]);
      prevSale = prev.rows[0] || null;
    } catch { prevSale = null; }
    const {
      name,
      price,
      cost_price     = null,   // NEW
      category_id    = null,   // NEW (was: category)
      description    = null,
      features       = '[]',
      existingImages = '[]',
      colors         = '[]',
      sizes          = '[]',
      variants       = '[]',
      complete_the_look = '[]',
      sale_price     = null,
      sale_ends_at   = null,
      existingVideo  = '',
      existingImageColors = '[]',
      imageColors    = '[]',
    } = req.body;

    const productId = req.params.id;

    const imageFiles = req.files?.images || [];
    const videoFile   = req.files?.video?.[0] || null;

    let newUrls = [];
    if (imageFiles.length > 0) {
      const uploads = await Promise.all(imageFiles.map(f => uploadToCloudinary(f.buffer)));
      newUrls = uploads.map(u => u.secure_url);
    }

    let keptImages = [];
    try {
      const parsed = JSON.parse(existingImages);
      keptImages = Array.isArray(parsed) ? parsed : [];
    } catch { keptImages = []; }

    const allImgs = [...keptImages, ...newUrls];
    let keptImgColors = [];
    try {
      const parsed = JSON.parse(existingImageColors);
      keptImgColors = Array.isArray(parsed) ? parsed : [];
    } catch { keptImgColors = []; }
    let newImgColorsArr = [];
    try {
      const parsed = typeof imageColors === 'string' ? JSON.parse(imageColors) : imageColors;
      newImgColorsArr = Array.isArray(parsed) ? parsed : [];
    } catch { newImgColorsArr = []; }
    const allImgColors = allImgs.map((_, i) =>
      (i < keptImages.length ? keptImgColors[i] : newImgColorsArr[i - keptImages.length]) || ''
    );

    // Video: new upload wins; otherwise keep existingVideo if still present, else cleared
    let videoUrl = existingVideo || null;
    if (videoFile) {
      const videoUpload = await uploadVideoToCloudinary(videoFile.buffer);
      videoUrl = videoUpload.secure_url;
    }

    let parsedVariants = [];
    try { parsedVariants = JSON.parse(variants); } catch { parsedVariants = []; }
    const stockValue = parsedVariants.length ? sumVariantStock(parsedVariants) : parseInt(req.body.stock) || 0;

    const featuresJson = toJsonString(features);
    const colorsJson   = toJsonString(colors);
    const sizesJson    = toJsonString(sizes);
    const imagesJson   = JSON.stringify(allImgs);
    const imageColorsJson = JSON.stringify(allImgColors);
    const completeTheLookJson = toJsonString(complete_the_look);

    const result = await db.query(
      `UPDATE products
       SET name         = $1,
           price        = $2,
           cost_price   = $3,
           category_id  = $4,
           description  = $5,
           features     = $6::jsonb,
           stock        = $7,
           images       = $8::jsonb,
           image_url    = $9,
           colors       = $10::jsonb,
           sizes        = $11::jsonb,
           sale_price   = $12,
           sale_ends_at = $13,
           complete_the_look = $14::jsonb,
           video_url    = $15,
           image_colors = $17::jsonb,
           updated_at   = NOW()
       WHERE id = $16
       RETURNING *`,
      [
        name,
        price,
        cost_price   ? parseFloat(cost_price)   : null,
        category_id  || null,
        description  || null,
        featuresJson,
        stockValue,
        imagesJson,
        allImgs[0]   || null,
        colorsJson,
        sizesJson,
        sale_price   || null,
        sale_ends_at || null,
        completeTheLookJson,
        videoUrl,
        productId,
        imageColorsJson,
      ]
    );

    if (!result.rows.length) return res.status(404).json({ msg: 'Product not found' });

    {
      const row     = result.rows[0];
      const newSale = Number(row.sale_price) || 0;
      const oldSale = prevSale ? (Number(prevSale.sale_price) || 0) : 0;
      const price   = Number(row.price) || 0;
      const active  = newSale > 0 && newSale < price && (!row.sale_ends_at || new Date(row.sale_ends_at) > new Date());
      if (active && (oldSale === 0 || newSale < oldSale)) {
        const off = Math.round((1 - newSale / price) * 100);
        sendPushToAll({
          type: 'flash_sale',
          title: `Flash sale: ${off}% off`,
          body: `${row.name} is now KSh ${newSale.toLocaleString('en-US')}.`,
          path: `/product/${row.id}`,
        }).catch(() => {});
      }
    }
    const updated = normaliseProduct(result.rows[0]);
    await saveVariants(productId, variants);
    updated.variants = await getVariants(productId);

    res.json(updated);
  } catch (err) {
    console.error('updateProduct error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── PATCH /api/admin/products/:id/stock ──────────────────────────────────────
exports.updateStock = async (req, res) => {
  try {
    const { stock } = req.body;
    if (stock === undefined || parseInt(stock) < 0)
      return res.status(400).json({ msg: 'Valid stock value required' });

    const result = await db.query(
      `UPDATE products SET stock = $1, updated_at = NOW() WHERE id = $2 RETURNING id, name, stock`,
      [parseInt(stock), req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ msg: 'Product not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('updateStock error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── PATCH /api/admin/products/:id/cost ───────────────────────────────────────
exports.updateCostPrice = async (req, res) => {
  try {
    const { cost_price } = req.body;
    if (cost_price === undefined || isNaN(parseFloat(cost_price)) || parseFloat(cost_price) < 0)
      return res.status(400).json({ msg: 'Valid cost_price required' });

    const result = await db.query(
      `UPDATE products SET cost_price = $1, updated_at = NOW()
       WHERE id = $2 RETURNING id, name, price, cost_price`,
      [parseFloat(cost_price), req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ msg: 'Product not found' });
    res.json(result.rows[0]);
  } catch (err) {
    console.error('updateCostPrice error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── DELETE /api/admin/products/:id ───────────────────────────────────────────
exports.deleteProduct = async (req, res) => {
  try {
    const result = await db.query(
      'UPDATE products SET deleted_at = NOW() WHERE id = $1 AND deleted_at IS NULL RETURNING id',
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ msg: 'Product not found' });
    await db.query('DELETE FROM cart_items WHERE product_id = $1', [req.params.id]);
    res.json({ msg: 'Product moved to bin' });
  } catch (err) {
    console.error('deleteProduct error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};
exports.getBin = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT *, GREATEST(0, CEIL(EXTRACT(EPOCH FROM (deleted_at + INTERVAL '90 days' - NOW())) / 86400))::int AS days_left
       FROM products WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC`
    );
    res.json(result.rows.map(normaliseProduct));
  } catch (err) {
    console.error('getBin error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};
exports.restoreProduct = async (req, res) => {
  try {
    const result = await db.query(
      'UPDATE products SET deleted_at = NULL WHERE id = $1 RETURNING id',
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ msg: 'Product not found' });
    res.json({ msg: 'Product restored' });
  } catch (err) {
    console.error('restoreProduct error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};
exports.purgeProduct = async (req, res) => {
  try {
    // Keep reviews: stamp the product name on them before the FK nulls product_id
    await db.query(
      `UPDATE reviews
       SET product_name = (SELECT name FROM products WHERE id = $1)
       WHERE product_id = $1 AND product_name IS NULL`,
      [req.params.id]
    );
    const result = await db.query(
      'DELETE FROM products WHERE id = $1 AND deleted_at IS NOT NULL RETURNING id',
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ msg: 'Product not found' });
    res.json({ msg: 'Product deleted' });
  } catch (err) {
    console.error('deleteProduct error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── GET /api/admin/orders ────────────────────────────────────────────────────
exports.getOrders = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT o.*,
              COALESCE(o.customer_name,  u.full_name)    AS customer_name,
              COALESCE(o.customer_email, u.email)         AS customer_email,
              COALESCE(o.mpesa_phone,    p.phone)         AS mpesa_phone,
              COALESCE(o.mpesa_receipt,  p.mpesa_receipt) AS mpesa_receipt,
              m.tier                                      AS member_tier,
              m.points                                     AS member_points
       FROM orders o
       LEFT JOIN users    u ON o.user_id    = u.id
       LEFT JOIN payments p ON o.payment_id = p.id
       LEFT JOIN members  m ON m.user_id = o.user_id AND m.club_joined = true
       ORDER BY o.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getOrders error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── PATCH /api/admin/orders/:id/status ───────────────────────────────────────
const TERMINAL_STATUSES = ['delivered', 'cancelled'];

exports.updateOrderStatus = async (req, res) => {
  try {
    const { status, tracking_status } = req.body;
    const clearAutoDeliver = TERMINAL_STATUSES.includes(status);
    let wasDelivered = false;
    try {
      const prevOrder = await db.query('SELECT status, tracking_status FROM orders WHERE id = $1', [req.params.id]);
      const p = prevOrder.rows[0];
      wasDelivered = !!p && (String(p.status).toLowerCase() === 'delivered' || String(p.tracking_status).toLowerCase() === 'delivered');
    } catch { wasDelivered = false; }

    const result = await db.query(
      `UPDATE orders
       SET status = $1,
           tracking_status = $2,
           auto_deliver_at = CASE WHEN $3 THEN NULL ELSE auto_deliver_at END,
           updated_at = NOW()
       WHERE id = $4
       RETURNING *`,
      [status, tracking_status, clearAutoDeliver, req.params.id]
    );
    if (
      result.rows.length && !wasDelivered &&
      (String(status).toLowerCase() === 'delivered' || String(tracking_status).toLowerCase() === 'delivered')
    ) {
      const o = result.rows[0];
      sendPush(o.user_id, {
        type: 'order_delivered',
        title: 'Order delivered',
        body: `Your order ${o.order_number || '#' + o.id} has been delivered. Enjoy!`,
      }).catch(() => {});
    }
    if (!result.rows.length) return res.status(404).json({ msg: 'Order not found' });
    logActivity({
      userId: req.user?.id ?? null,
      eventType: 'order_status_change',
      metadata: { order_id: req.params.id, status, tracking_status },
      req,
    }).catch(() => {});
    res.json(result.rows[0]);
  } catch (err) {
    console.error('updateOrderStatus error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── GET /api/admin/stats ─────────────────────────────────────────────────────
// Now supports ?from=YYYY-MM-DD&to=YYYY-MM-DD for date-ranged KPIs.
// Falls back to last 7 days when params are absent (backwards-compatible).
exports.getStats = async (req, res) => {
  try {
    // ── Date range ──────────────────────────────────────────────────────────
    const to   = req.query.to   ? new Date(req.query.to)   : new Date();
    const from = req.query.from ? new Date(req.query.from)  : new Date(Date.now() - 6 * 86400000);
    to.setHours(23, 59, 59, 999);
    from.setHours(0, 0, 0, 0);

    // Previous period (same length) for % change comparison
    const days  = Math.round((to - from) / 86400000) + 1;
    const pTo   = new Date(from.getTime() - 1);
    const pFrom = new Date(pTo.getTime() - (days - 1) * 86400000);
    pFrom.setHours(0, 0, 0, 0);
    pTo.setHours(23, 59, 59, 999);

    const pct = (cur, prev) =>
      !prev ? (cur > 0 ? 100 : 0)
            : parseFloat((((cur - prev) / prev) * 100).toFixed(1));

    const [
      totalsRes,
      prevTotalsRes,
      totalProductsRes,
      totalUsersRes,
      activeOrdersRes,
      recentOrdersRes,
      topProductsRes,
      lowStockRes,
      revenueByDayRes,
      ordersByStatusRes,
    ] = await Promise.all([

      // ── Current period: revenue + cost (for profit) ─────────────────────
      db.query(`
        SELECT
          COALESCE(SUM(o.total::numeric), 0) AS revenue,
          COUNT(o.id)                        AS orders,
          COALESCE(SUM(
            (
              SELECT COALESCE(SUM(
                (item->>'quantity')::numeric *
                COALESCE(p.cost_price, 0)
              ), 0)
              FROM jsonb_array_elements(
                CASE WHEN jsonb_typeof(o.items_snapshot::jsonb) = 'array'
                  THEN o.items_snapshot::jsonb
                  ELSE '[]'::jsonb
                END
              ) AS item
              LEFT JOIN products p ON p.id = (item->>'product_id')::int
            )
          ), 0) AS total_cost
        FROM orders o
        WHERE o.created_at BETWEEN $1 AND $2
          AND o.status NOT IN ('cancelled', 'pending')
      `, [from.toISOString(), to.toISOString()]),

      // ── Previous period: revenue + orders for % comparison ───────────────
      db.query(`
        SELECT
          COALESCE(SUM(total::numeric), 0) AS revenue,
          COUNT(id)                        AS orders
        FROM orders
        WHERE created_at BETWEEN $1 AND $2
          AND status NOT IN ('cancelled', 'pending')
      `, [pFrom.toISOString(), pTo.toISOString()]),

      db.query(`SELECT COUNT(*) FROM products WHERE deleted_at IS NULL`),
      db.query(`SELECT COUNT(*) FROM users WHERE role != 'admin'`),

      db.query(`
        SELECT COUNT(*) FROM orders
        WHERE status NOT IN ('delivered', 'cancelled')
      `),

      // Recent orders (always latest 8, not date-filtered)
      db.query(`
        SELECT o.id, o.total, o.status, o.tracking_status, o.created_at,
               COALESCE(o.customer_name,  u.full_name)    AS customer_name,
               COALESCE(o.customer_email, u.email)         AS customer_email,
               COALESCE(o.mpesa_phone,    p.phone)         AS mpesa_phone,
               COALESCE(o.mpesa_receipt,  p.mpesa_receipt) AS mpesa_receipt
        FROM orders o
        LEFT JOIN users    u ON o.user_id    = u.id
        LEFT JOIN payments p ON o.payment_id = p.id
        ORDER BY o.created_at DESC LIMIT 8
      `),

      db.query(`
        SELECT p.id, p.name, p.price, p.image_url, p.stock,
               COUNT(o.id)              AS order_count,
               COALESCE(SUM(o.total::numeric), 0) AS total_revenue
        FROM products p
        LEFT JOIN orders o
          ON o.items_snapshot::text ILIKE '%"product_id":' || p.id || '%'
        WHERE p.deleted_at IS NULL GROUP BY p.id
        ORDER BY order_count DESC, p.created_at DESC LIMIT 5
      `),

      // Low stock — prefer variant sum, fallback to products.stock
      db.query(`
        SELECT
          p.id, p.name, p.image_url, p.price,
          COALESCE(
            (SELECT SUM(pv.stock) FROM product_variants pv WHERE pv.product_id = p.id),
            p.stock
          ) AS stock
        FROM products p
        WHERE p.deleted_at IS NULL AND COALESCE(
          (SELECT SUM(pv.stock) FROM product_variants pv WHERE pv.product_id = p.id),
          p.stock
        ) <= 5
        ORDER BY stock ASC LIMIT 6
      `),

      // Revenue by day in range (with cost for profit overlay)
      db.query(`
        SELECT
          DATE(o.created_at)                   AS day,
          COALESCE(SUM(o.total::numeric), 0)   AS revenue,
          COUNT(o.id)                          AS orders,
          COALESCE(SUM(
            (
              SELECT COALESCE(SUM(
                (item->>'quantity')::numeric *
                COALESCE(p.cost_price, 0)
              ), 0)
              FROM jsonb_array_elements(
                CASE WHEN jsonb_typeof(o.items_snapshot::jsonb) = 'array'
                  THEN o.items_snapshot::jsonb
                  ELSE '[]'::jsonb
                END
              ) AS item
              LEFT JOIN products p ON p.id = (item->>'product_id')::int
            )
          ), 0) AS cost
        FROM orders o
        WHERE o.created_at BETWEEN $1 AND $2
          AND o.status NOT IN ('cancelled', 'pending')
        GROUP BY DATE(o.created_at)
        ORDER BY day ASC
      `, [from.toISOString(), to.toISOString()]),

      db.query(`
        SELECT status, COUNT(*) AS count
        FROM orders GROUP BY status ORDER BY count DESC
      `),
    ]);

    const t       = totalsRes.rows[0];
    const pt      = prevTotalsRes.rows[0];
    const revenue = parseFloat(t.revenue);
    const cost    = parseFloat(t.total_cost);
    const profit  = revenue - cost;
    const orders  = parseInt(t.orders);
    const pRev    = parseFloat(pt.revenue);
    const pOrds   = parseInt(pt.orders);
    const aov     = orders > 0 ? revenue / orders : 0;

    // Attach profit to each day row
    const revenueByDay = revenueByDayRes.rows.map(r => ({
      day:     r.day,
      revenue: r.revenue,
      orders:  r.orders,
      cost:    r.cost,
      profit:  (parseFloat(r.revenue) - parseFloat(r.cost)).toFixed(2),
    }));

    res.json({
      totalOrders:    orders,
      totalProducts:  parseInt(totalProductsRes.rows[0].count),
      totalRevenue:   revenue,
      totalUsers:     parseInt(totalUsersRes.rows[0].count),
      activeOrders:   parseInt(activeOrdersRes.rows[0].count),
      avgOrderValue:  parseFloat(aov.toFixed(2)),
      totalCost:      parseFloat(cost.toFixed(2)),
      totalProfit:    parseFloat(profit.toFixed(2)),
      profitMargin:   revenue > 0 ? parseFloat(((profit / revenue) * 100).toFixed(1)) : 0,
      revenueVsPrev:  pct(revenue, pRev),
      ordersVsPrev:   pct(orders,  pOrds),
      recentOrders:   recentOrdersRes.rows,
      topProducts:    topProductsRes.rows,
      lowStock:       lowStockRes.rows,
      revenueByDay,
      ordersByStatus: ordersByStatusRes.rows,
    });
  } catch (err) {
    console.error('getStats error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── GET /api/admin/customers ─────────────────────────────────────────────────
exports.getCustomers = async (req, res) => {
  try {
    const usersResult = await db.query(`
      SELECT id, full_name AS name, email, role,
             is_verified, profile_picture, created_at
      FROM users
      WHERE role != 'admin'
      ORDER BY created_at DESC
    `);

    const users = usersResult.rows;
    if (!users.length) return res.json([]);

    const userIds = users.map(u => u.id);

    const ordersResult = await db.query(`
      SELECT id, user_id, total, status, created_at
      FROM orders
      WHERE user_id = ANY($1::int[])
      ORDER BY created_at DESC
    `, [userIds]);

    const ordersByUser = {};
    for (const o of ordersResult.rows) {
      if (!ordersByUser[o.user_id]) ordersByUser[o.user_id] = [];
      ordersByUser[o.user_id].push(o);
    }

    const customers = users.map(u => {
      const orders = ordersByUser[u.id] || [];
      const total_spent = orders
        .filter(o => o.status !== 'cancelled')
        .reduce((sum, o) => sum + parseFloat(o.total || 0), 0);
      return { ...u, orders, total_spent };
    });

    res.json(customers);
  } catch (err) {
    console.error('getCustomers error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── GET /api/admin/activity-logs ─────────────────────────────────────────────
exports.getActivityLogs = async (req, res) => {
  try {
    const { eventType, userId, from, to, page = 1, limit = 50 } = req.query;
    const conditions = [];
    const params = [];
    if (eventType) { params.push(eventType); conditions.push(`al.event_type = $${params.length}`); }
    if (userId)    { params.push(userId);    conditions.push(`al.user_id = $${params.length}`); }
    if (from) {
      const fromStart = new Date(from);
      fromStart.setHours(0, 0, 0, 0);
      params.push(fromStart.toISOString());
      conditions.push(`al.created_at >= $${params.length}`);
    }
    if (to) {
      // Include the entire "to" day — without this, a bare date like
      // "2026-09-17" is parsed as midnight, silently excluding anything
      // logged later that same day.
      const toEnd = new Date(to);
      toEnd.setHours(23, 59, 59, 999);
      params.push(toEnd.toISOString());
      conditions.push(`al.created_at <= $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const offset = (page - 1) * limit;
    const result = await db.query(
      `SELECT al.*, u.email, u.full_name AS name, p.name AS product_name
       FROM activity_logs al
       LEFT JOIN users u ON u.id = al.user_id
       LEFT JOIN products p
         ON al.metadata ? 'product_id'
        AND p.id = (al.metadata->>'product_id')::int
       ${where}
       ORDER BY al.created_at DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('getActivityLogs error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── PATCH /api/admin/customers/:id/verify ────────────────────────────────────
exports.verifyCustomer = async (req, res) => {
  const { id } = req.params;
  try {
    const result = await db.query(
      `UPDATE users
       SET is_verified              = TRUE,
           verification_token       = NULL,
           verification_token_expiry = NULL
       WHERE id = $1 AND role != 'admin'
       RETURNING id, full_name, email, is_verified`,
      [id]
    );
    if (!result.rows.length) return res.status(404).json({ msg: 'User not found' });
    res.json({ success: true, user: result.rows[0] });
  } catch (err) {
    console.error('verifyCustomer error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};

// ── GET /api/admin/nav-counts ────────────────────────────────────────────────
// Sidebar badge totals for tabs that load their own data.
const NAV_COUNT_QUERIES = {
  reviews:     `SELECT COUNT(*) FROM reviews`,
  members:     `SELECT COUNT(*) FROM members WHERE club_joined = true`,
  affiliate:   `SELECT COUNT(*) FROM salespersons`,
  subscribers: `SELECT COUNT(*) FROM subscribers`,
  staff:       `SELECT COUNT(*) FROM users WHERE role = 'staff'`,
};
exports.getNavCounts = async (req, res) => {
  const out = {};
  await Promise.all(Object.entries(NAV_COUNT_QUERIES).map(async ([key, sql]) => {
    try {
      const r = await db.query(sql);
      out[key] = parseInt(r.rows[0].count, 10) || 0;
    } catch (err) {
      console.error(`getNavCounts ${key} error:`, err.message);
      out[key] = 0;
    }
  }));
  res.json(out);
};
