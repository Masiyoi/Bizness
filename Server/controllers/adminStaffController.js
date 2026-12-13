const db = require('../config/db');
const { logActivity } = require('../services/activityLogger');
// Role given back to someone removed from staff.
// Check with:  SELECT DISTINCT role FROM users;  and change if buyers use another value.
const DEFAULT_ROLE = 'user';
// GET /api/admin/staff
exports.listStaff = async (req, res) => {
  try {
    const staffRes = await db.query(
      `SELECT u.id, u.full_name AS name, u.email, u.is_verified, u.created_at,
              COUNT(o.id) AS packed_total,
              COUNT(o.id) FILTER (
                WHERE (o.packed_at AT TIME ZONE 'Africa/Nairobi')::date
                    = (NOW()       AT TIME ZONE 'Africa/Nairobi')::date
              ) AS packed_today,
              MAX(o.packed_at) AS last_packed_at
       FROM users u
       LEFT JOIN orders o ON o.packed_by = u.id
       WHERE u.role = 'staff'
       GROUP BY u.id
       ORDER BY u.created_at DESC`
    );
    const staff = staffRes.rows.map(r => ({
      ...r,
      packed_total: parseInt(r.packed_total, 10),
      packed_today: parseInt(r.packed_today, 10),
      is_affiliate: false,
      coupon_code: null,
      pending_payout: null,
      total_earned: null,
    }));
    // Affiliate payouts are looked up separately so a schema mismatch here
    // can never break the packed-order stats above.
    if (staff.length) {
      try {
        const payRes = await db.query(
          `SELECT a.user_id, a.coupon_code,
                  COALESCE(SUM(e.commission_amount), 0) AS total_earned,
                  COALESCE(SUM(e.commission_amount) FILTER (WHERE e.payout_status = 'pending'), 0) AS pending_payout
           FROM salespersons a
           LEFT JOIN affiliate_earnings e ON e.salesperson_id = a.id
           WHERE a.user_id = ANY($1::int[])
           GROUP BY a.user_id, a.coupon_code`,
          [staff.map(s => s.id)]
        );
        const byUser = new Map(payRes.rows.map(r => [r.user_id, r]));
        staff.forEach(s => {
          const p = byUser.get(s.id);
          if (p) {
            s.is_affiliate   = true;
            s.coupon_code    = p.coupon_code;
            s.pending_payout = parseFloat(p.pending_payout);
            s.total_earned   = parseFloat(p.total_earned);
          }
        });
      } catch (err) {
        console.error('staff payout lookup failed:', err.message);
      }
    }
    res.json(staff);
  } catch (err) {
    console.error('listStaff error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};
// POST /api/admin/staff   body: { email }
exports.addStaff = async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) return res.status(400).json({ msg: 'Email is required' });
    const found = await db.query(
      'SELECT id, full_name, email, role, is_verified FROM users WHERE LOWER(email) = $1',
      [email]
    );
    if (!found.rows.length) {
      return res.status(404).json({ msg: 'No account with that email. They need to sign up first.' });
    }
    const u = found.rows[0];
    if (u.role === 'admin') return res.status(400).json({ msg: 'That account is a super admin.' });
    if (u.role === 'staff') return res.status(400).json({ msg: 'That account is already staff.' });
    await db.query("UPDATE users SET role = 'staff' WHERE id = $1", [u.id]);
    logActivity({
      userId: req.user?.id ?? null,
      eventType: 'staff_added',
      metadata: { staff_id: u.id, email: u.email },
      req,
    }).catch(() => {});
    res.status(201).json({ id: u.id, email: u.email, name: u.full_name, is_verified: u.is_verified });
  } catch (err) {
    console.error('addStaff error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};
// DELETE /api/admin/staff/:id   (packed history on orders is kept)
exports.removeStaff = async (req, res) => {
  try {
    const result = await db.query(
      "UPDATE users SET role = $2 WHERE id = $1 AND role = 'staff' RETURNING id, email",
      [req.params.id, DEFAULT_ROLE]
    );
    if (!result.rows.length) return res.status(404).json({ msg: 'Staff member not found' });
    logActivity({
      userId: req.user?.id ?? null,
      eventType: 'staff_removed',
      metadata: { staff_id: result.rows[0].id, email: result.rows[0].email },
      req,
    }).catch(() => {});
    res.json({ msg: 'Staff member removed' });
  } catch (err) {
    console.error('removeStaff error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};