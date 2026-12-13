// Server/routes/galleryRoutes.js
const express = require('express');
const multer  = require('multer');
const auth      = require('../middleware/auth');
const adminOnly = require('../middleware/adminOnly');
const ctrl = require('../controllers/galleryController');
const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, /^image\//.test(file.mimetype)),
});
router.get('/gallery', ctrl.list);
router.post('/admin/gallery', auth, adminOnly, upload.array('images', 12), ctrl.add);
router.get('/admin/gallery/signature', auth, adminOnly, ctrl.signature);
router.post('/admin/gallery/video', auth, adminOnly, ctrl.addVideo);
router.delete('/admin/gallery/:id', auth, adminOnly, ctrl.remove);
module.exports = router;