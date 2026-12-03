// Server/routes/imageLikesRoutes.js
const express = require('express');
const auth = require('../middleware/auth');
const ctrl = require('../controllers/imageLikesController');
const router = express.Router();
router.post('/toggle', auth, ctrl.toggle);
router.get('/:productId/mine', auth, ctrl.mine);
router.get('/:productId', ctrl.counts);
module.exports = router;