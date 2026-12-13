const db = require('../config/db');
const { logActivity } = require('../services/activityLogger');
const day = (col) =>
  `(${col} AT TIME ZONE 'Africa/Nairobi')::date = (NOW() AT TIME ZONE 'Africa/Nairobi')::date`;
// An order still needs packing if it is paid, not cancelled/delivered/failed
const OPEN = `o.status NOT IN ('cancelled','delivered','pending')
              AND COALESCE(o.tracking_status,'') NOT IN ('Payment Failed','Delivered')`;
// GET /api/staff/orders  (read-only view, same shape as the admin list)
exports.getOrders = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT o.*,
              COALESCE(o.customer_name,  u.full_name)    AS customer_name,
              COALESCE(o.customer_email, u.email)         AS customer_email,
              COALESCE(o.mpesa_phone,    p.phone)         AS mpesa_phone,
              COALESCE(o.mpesa_receipt,  p.mpesa_receipt) AS mpesa_receipt,
              m.tier                                      AS member_tier,
              m.points                                    AS member_points
       FROM orders o
       LEFT JOIN users    u ON o.user_id    = u.id
       LEFT JOIN payments p ON o.payment_id = p.id
       LEFT JOIN members  m ON m.user_id = o.user_id AND m.club_joined = true
       ORDER BY o.created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error('staff getOrders error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};
// GET /api/staff/overview
exports.getOverview = async (req, res) => {
  try {
    const [counts, queue] = await Promise.all([
      db.query(
        `SELECT
           COUNT(*) FILTER (WHERE o.packed_at IS NULL AND ${OPEN})                 AS to_pack,
           COUNT(*) FILTER (WHERE o.packed_at IS NOT NULL AND ${day('o.packed_at')}) AS packed_today,
           COUNT(*) FILTER (WHERE o.packed_by = $1 AND ${day('o.packed_at')})        AS my_today,
           COUNT(*) FILTER (WHERE o.packed_by = $1)                                  AS my_total
         FROM orders o`,
        [req.user.id]
      ),
      db.query(
        `SELECT o.id, o.order_number, o.total, o.created_at,
                COALESCE(o.customer_name, u.full_name) AS customer_name
         FROM orders o
         LEFT JOIN users u ON u.id = o.user_id
         WHERE o.packed_at IS NULL AND ${OPEN}
         ORDER BY o.created_at ASC
         LIMIT 8`
      ),
    ]);
    const c = counts.rows[0];
    res.json({
      toPack:        parseInt(c.to_pack, 10),
      packedToday:   parseInt(c.packed_today, 10),
      myPackedToday: parseInt(c.my_today, 10),
      myPackedTotal: parseInt(c.my_total, 10),
      queue:         queue.rows,
    });
  } catch (err) {
    console.error('staff getOverview error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};
// PATCH /api/staff/orders/:id/packed   body: { packed: true|false }
exports.setPacked = async (req, res) => {
  try {
    const packed = req.body?.packed !== false;
    const result = await db.query(
      `UPDATE orders
       SET packed_at  = CASE WHEN $1::boolean THEN NOW() ELSE NULL END,
           packed_by  = CASE WHEN $1::boolean THEN $2::int ELSE NULL END,
           updated_at = NOW()
       WHERE id = $3 AND status <> 'cancelled'
       RETURNING id, packed_at, packed_by`,
      [packed, req.user.id, req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ msg: 'Order not found or cancelled' });
    logActivity({
      userId: req.user?.id ?? null,
      eventType: packed ? 'order_packed' : 'order_unpacked',
      metadata: { order_id: req.params.id },
      req,
    }).catch(() => {});
    res.json(result.rows[0]);
  } catch (err) {
    console.error('staff setPacked error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};