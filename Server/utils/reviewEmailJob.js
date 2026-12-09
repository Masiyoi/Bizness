const db = require('../config/db');
const { sendOrderReviewEmail } = require('../services/orderEmail');

// ---- Tweak here ------------------------------------------------------------
const DELAY_HOURS = 48;   // how long after purchase the review email goes out
const MAX_ATTEMPTS = 3;   // give up on an order after this many failed sends
const BATCH = 25;         // orders handled per run
// ----------------------------------------------------------------------------

/**
 * Sends the "tell us what you think" email for orders that are DELAY_HOURS old.
 * State lives in orders.review_email_sent_at, so a restart or redeploy can't lose or duplicate emails.
 * Items the customer has already reviewed are left out; if they reviewed everything, nothing is sent.
 * Returns the number of emails sent.
 */
const sendDueReviewEmails = async () => {
  const { rows } = await db.query(
    `SELECT o.id, o.user_id, o.order_number, o.customer_name, o.items_snapshot, u.email AS user_email
     FROM orders o
     LEFT JOIN users u ON u.id = o.user_id
     WHERE o.review_email_sent_at IS NULL
       AND o.review_email_attempts < $1
       AND o.created_at <= NOW() - make_interval(hours => $2::int)
       AND o.created_at >= NOW() - INTERVAL '7 days'
       AND o.status NOT IN ('cancelled', 'paymentFailed')
       AND COALESCE(o.tracking_status, '') <> 'Payment Failed'
     ORDER BY o.created_at ASC
     LIMIT $3`,
    [MAX_ATTEMPTS, DELAY_HOURS, BATCH]
  );

  let sent = 0;
  for (const o of rows) {
    // Claim the order first so overlapping runs can't email it twice
    const claim = await db.query(
      `UPDATE orders
       SET review_email_sent_at = NOW(), review_email_attempts = review_email_attempts + 1
       WHERE id = $1 AND review_email_sent_at IS NULL
       RETURNING id`,
      [o.id]
    );
    if (!claim.rows.length) continue;

    try {
      const snap = typeof o.items_snapshot === 'string' ? JSON.parse(o.items_snapshot) : (o.items_snapshot || {});
      const all = Array.isArray(snap.items) ? snap.items : [];

      const ids = all.map((i) => parseInt(i.product_id, 10)).filter(Number.isInteger);
      let reviewed = new Set();
      if (ids.length) {
        const r = await db.query(
          'SELECT product_id FROM reviews WHERE user_id = $1 AND product_id = ANY($2::bigint[])',
          [o.user_id, ids]
        );
        reviewed = new Set(r.rows.map((x) => String(x.product_id)));
      }
      const items = all.filter((i) => !reviewed.has(String(i.product_id)));
      if (!items.length) continue; // already reviewed everything: nothing to ask

      const shipping = snap.shipping || {};
      const ok = await sendOrderReviewEmail({
        userId: o.user_id,
        email: shipping.email || o.user_email,
        name: shipping.firstName || o.customer_name,
        orderNumber: o.order_number,
        items,
      });
      if (ok) {
        sent++;
      } else {
        // Un-claim so the next run retries (bounded by MAX_ATTEMPTS)
        await db.query('UPDATE orders SET review_email_sent_at = NULL WHERE id = $1', [o.id]);
      }
    } catch (err) {
      console.error('[review-email-job] order', o.id, err.message);
      await db.query('UPDATE orders SET review_email_sent_at = NULL WHERE id = $1', [o.id]).catch(() => {});
    }
  }
  return sent;
};

module.exports = { sendDueReviewEmails };
