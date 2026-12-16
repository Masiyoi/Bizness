const express   = require('express');
const router    = express.Router();
const multer    = require('multer');
const auth      = require('../middleware/auth');
const adminOnly = require('../middleware/adminOnly');
const {
  getProducts, getProductById,
  createProduct, updateProduct, deleteProduct, updateStock,
  getOrders, updateOrderStatus,
  getStats,
  getCustomers, verifyCustomer, getNavCounts,
  updateCostPrice,              // ← add this
  getActivityLogs,
} = require('../controllers/adminController');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

// Separate limit for video (bigger files); images stay small
const uploadProductMedia = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
}).fields([
  { name: 'images', maxCount: 8 },
  { name: 'video',  maxCount: 1 },
]);

// ── Public ────────────────────────────────────────────────────────────────────
router.get('/products',     getProducts);
router.get('/products/:id', getProductById);

// ── Admin only ────────────────────────────────────────────────────────────────
router.get   ('/admin/stats',                 auth, adminOnly, getStats);
router.get   ('/admin/orders',                auth, adminOnly, getOrders);
router.patch ('/admin/orders/:id/status',     auth, adminOnly, updateOrderStatus);
router.post  ('/admin/products',              auth, adminOnly, uploadProductMedia, createProduct);
router.put   ('/admin/products/:id',          auth, adminOnly, uploadProductMedia, updateProduct);
router.patch ('/admin/products/:id/stock',    auth, adminOnly, updateStock);
router.delete('/admin/products/:id',          auth, adminOnly, deleteProduct);
router.get   ('/admin/customers',             auth, adminOnly, getCustomers);        // ← fixed
router.patch ('/admin/customers/:id/verify',  auth, adminOnly, verifyCustomer);     // ← fixed
router.get   ('/admin/nav-counts',             auth, adminOnly, getNavCounts);
router.patch('/admin/products/:id/cost', auth, adminOnly, updateCostPrice);
router.get('/admin/product-bin', auth, adminOnly, require('../controllers/adminController').getBin);
router.post('/admin/products/:id/restore', auth, adminOnly, require('../controllers/adminController').restoreProduct);
router.delete('/admin/products/:id/permanent', auth, adminOnly, require('../controllers/adminController').purgeProduct);
router.get('/admin/activity-logs', auth, adminOnly, getActivityLogs);

module.exports = router;