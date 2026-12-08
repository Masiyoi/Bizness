const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/campaignController');

// Mounted in index.js as: app.use('/api/admin/campaigns', auth, adminOnly, campaignRoutes)
router.get('/', ctrl.list);
router.get('/audience', ctrl.audience);
router.get('/upload-signature', ctrl.uploadSignature);
router.post('/preview', ctrl.preview);
router.post('/test', ctrl.test);
router.post('/send', ctrl.send);

module.exports = router;
