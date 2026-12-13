const router = require('express').Router();
const auth = require('../middleware/auth');
const staffOrAdmin = require('../middleware/staffOrAdmin');
const c = require('../controllers/staffController');
router.use(auth, staffOrAdmin);
router.get('/overview', c.getOverview);
router.get('/orders', c.getOrders);
router.patch('/orders/:id/packed', c.setPacked);
module.exports = router;