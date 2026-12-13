const router = require('express').Router();
const c = require('../controllers/adminStaffController');
// Mounted in index.js behind auth + adminOnly
router.get('/', c.listStaff);
router.post('/', c.addStaff);
router.delete('/:id', c.removeStaff);
module.exports = router;