const db = require('../config/db');
const { logActivity } = require('../services/activityLogger');
const { generateUniqueCouponCode } = require('../utils/generateCouponCode');
const { sendStaffWelcomeEmail } = require('../services/staffEmail');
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
// Makes the user staff, gives them an affiliate coupon code (the same
// salespersons table the Affiliate tab reads) and emails them a welcome message
// that includes the code. Re-adding an existing staff member who has no code
// yet fills in the missing code and sends the email.
const DEFAULT_COMMISSION_PCT = 10;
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
    const spRes = await db.query(
      'SELECT id, coupon_code, commission_pct, status FROM salespersons WHERE user_id = $1',
      [u.id]
    );
    let sp = spRes.rows[0] || null;
    if (u.role === 'staff' && sp) {
      return res.status(400).json({ msg: 'That account is already staff.' });
    }
    if (u.role !== 'staff') {
      await db.query("UPDATE users SET role = 'staff' WHERE id = $1", [u.id]);
    }
    // Affiliate record: create one, or switch an inactive one back on
    let affiliateOk = true;
    try {
      if (!sp) {
        const code = await generateUniqueCouponCode(u.full_name || u.email.split('@')[0]);
        const ins = await db.query(
          `INSERT INTO salespersons (user_id, coupon_code, commission_pct, status)
           VALUES ($1, $2, $3, 'active')
           RETURNING id, coupon_code, commission_pct, status`,
          [u.id, code, DEFAULT_COMMISSION_PCT]
        );
        sp = ins.rows[0];
      } else if (sp.status !== 'active') {
        await db.query("UPDATE salespersons SET status = 'active' WHERE id = $1", [sp.id]);
        sp.status = 'active';
      }
    } catch (err) {
      affiliateOk = false;
      console.error('addStaff affiliate create failed:', err.message);
    }
    const couponCode = affiliateOk && sp ? sp.coupon_code : null;
    const emailSent = await sendStaffWelcomeEmail({
      email: u.email,
      name: u.full_name,
      couponCode,
      commissionPct: sp ? Number(sp.commission_pct) : DEFAULT_COMMISSION_PCT,
    });
    logActivity({
      userId: req.user?.id ?? null,
      eventType: 'staff_added',
      metadata: { staff_id: u.id, email: u.email, coupon_code: couponCode },
      req,
    }).catch(() => {});
    res.status(201).json({
      id: u.id,
      email: u.email,
      name: u.full_name,
      is_verified: u.is_verified,
      coupon_code: couponCode,
      email_sent: emailSent,
    });
  } catch (err) {
    console.error('addStaff error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};// DELETE /api/admin/staff/:id   (packed history on orders is kept)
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