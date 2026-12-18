const axios = require('axios');
const { buildPosSale, posMeta, ZONE_FEES } = require('../utils/posSale');
const db    = require('../config/db');
const { generateOrderNumber } = require('../services/orderNumber');
const { calculateFirstOrderDiscount, calculateOrderDiscount } = require('./discountController');
const { awardOrderPoints, getShippingOverride, markGoldDiscountCodeUsed } = require('./membersController');
const { computeInitialDeliveryState } = require('../utils/deliveryAutomation');
const { decrementStockForItems } = require('../utils/stockDeduction');
const { sendMetaEvent, shippingToUserData } = require('../services/metaCapi');
const { sendPush, notifyAdminsOfOrder } = require('../utils/webPush');
const { sendOrderConfirmationEmail } = require('../services/orderEmail');
const { logActivity } = require('../services/activityLogger');

// â”€â”€ Pesapal base URLs â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const PESAPAL_BASE = process.env.PESAPAL_ENV === 'production'
  ? 'https://pay.pesapal.com/v3'
  : 'https://cybqa.pesapal.com/pesapalv3';

// â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Authenticate with Pesapal and return a Bearer token.
 * Tokens are valid for 5 minutes â€” fetch fresh on every request (simple & safe).
 */
const getPesapalToken = async () => {
  const res = await axios.post(
    `${PESAPAL_BASE}/api/Auth/RequestToken`,
    {
      consumer_key:    process.env.PESAPAL_CONSUMER_KEY,
      consumer_secret: process.env.PESAPAL_CONSUMER_SECRET,
    },
    { headers: { 'Content-Type': 'application/json', Accept: 'application/json' } }
  );

  if (!res.data.token) throw new Error('Pesapal auth failed: no token returned');
  return res.data.token;
};

/**
 * Register (or re-register) your IPN URL with Pesapal.
 * Returns the notification_id needed when submitting orders.
 * Call this once at server start or whenever your IPN URL changes.
 */
const registerIPN = async (token) => {
  const res = await axios.post(
    `${PESAPAL_BASE}/api/URLSetup/RegisterIPN`,
    {
      url:                   process.env.PESAPAL_IPN_URL,  // e.g. https://yoursite.com/api/payments/pesapal/ipn
      ipn_notification_type: 'POST',
    },
    {
      headers: {
        Authorization:  `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept:         'application/json',
      },
    }
  );

  if (!res.data.ipn_id) throw new Error('IPN registration failed');
  return res.data.ipn_id;
};

// â”€â”€ Shared: create the order + clear the cart for a completed Pesapal payment â”€â”€
// Idempotent â€” safe to call from both the IPN webhook and the frontend's
// live-status-check fallback, whichever gets to "completed" first. Without
// this, only the IPN path created the order and cleared the cart; if the
// live check learned about completion first (or the IPN was delayed/never
// arrived), the payment got marked completed but the cart was left
// untouched â€” which is why items stayed in cart after a successful payment.
const fulfillPesapalPayment = async (orderTrackingId, confirmationCode) => {
  const existing = await db.query(
    `SELECT o.id FROM orders o
     JOIN payments p ON p.id = o.payment_id
     WHERE p.checkout_request_id = $1`,
    [orderTrackingId]
  );
  if (existing.rows.length > 0) return; // already fulfilled â€” IPN and live-check raced

  const paymentRes = await db.query(
    `SELECT id, user_id, amount, phone, delivery_zone, delivery_fee, shipping_meta
     FROM payments WHERE checkout_request_id = $1`,
    [orderTrackingId]
  );
  if (paymentRes.rows.length === 0) {
    return console.error('fulfillPesapalPayment: payment row not found for', orderTrackingId);
  }

  const payment       = paymentRes.rows[0];
  const shippingMeta  = payment.shipping_meta || {};
  const { shipping = {}, selectedColors = {}, selectedSizes = {} } = shippingMeta;
  const deliveryZone  = shippingMeta.delivery_zone || payment.delivery_zone || 'cbd';
  const deliveryFee   = shippingMeta.delivery_fee  || payment.delivery_fee  || 0;
  const discountAmount = Number(shippingMeta.discount_amount) || 0;
  const discountType   = shippingMeta.discount_type || null;
  const reservedOrderNumber = shippingMeta.reserved_order_number || await generateOrderNumber();
  const affiliateCode = shippingMeta.affiliate_code || null;
  const discountCodeId = shippingMeta.discount_code_id || null;
  const fbc = shippingMeta.fbc || null;
  const fbp = shippingMeta.fbp || null;
  const clientIp = shippingMeta.client_ip || null;
  const clientUa = shippingMeta.client_ua || null;
  const eventSourceUrl = shippingMeta.event_source_url || null;
  const ttclid = shippingMeta.ttclid || null;
  const ttp = shippingMeta.ttp || null;
  const metaAdId = shippingMeta.meta_ad_id || null;
  const metaAdTs = Number(shippingMeta.meta_ad_ts) || null;

  // NOTE: mirrors the same sale-price CASE WHEN used in initiatePayment's
  // total calculation, so the snapshot stores what was actually charged
  // instead of the regular (pre-sale) price.
  const cartRes = await db.query(
    `SELECT
       ci.id, ci.product_id, ci.quantity, ci.selected_color, ci.selected_size,
       p.name, p.image_url, p.category,
       CASE
          WHEN p.sale_price IS NOT NULL
           AND p.sale_price < p.price
           AND (p.sale_ends_at IS NULL OR p.sale_ends_at > NOW())
         THEN p.sale_price
         ELSE p.price
       END AS effective_price
     FROM carts c
     JOIN cart_items ci ON ci.cart_id = c.id
     JOIN products   p  ON p.id = ci.product_id
     WHERE c.user_id = $1`,
    [payment.user_id]
  );

  const itemsArray = shippingMeta.pos_items || cartRes.rows.map(item => ({
    id:             item.id,
    product_id:     item.product_id,
    name:           item.name,
    price:          item.effective_price,
    image_url:      item.image_url,
    category:       item.category,
    quantity:       item.quantity,
    selected_color: item.selected_color || selectedColors[String(item.id)] || null,
    selected_size:  item.selected_size  || selectedSizes[String(item.id)]  || null,
  }));

  const itemsSnapshot = { items: itemsArray, shipping, deliveryZone };

  const deliveryState = computeInitialDeliveryState(deliveryZone);
  const orderInsertRes = await db.query(
    `INSERT INTO orders
       (user_id, payment_id, status, tracking_status, total, delivery_fee,
        delivery_zone, items_snapshot, customer_name, mpesa_phone, mpesa_receipt,
        discount_type, discount_amount, order_number, affiliate_code, auto_deliver_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     RETURNING id`,
    [
      payment.user_id,
      payment.id,
      deliveryState.status,
      deliveryState.tracking_status,
      payment.amount,
      deliveryFee,
      deliveryZone,
      JSON.stringify(itemsSnapshot),
      shipping.firstName || 'Customer',
      shipping.phone || payment.phone,
      confirmationCode,
      discountType,
      discountAmount,
      reservedOrderNumber,
      affiliateCode,
      deliveryState.auto_deliver_at,
    ]
  );
  const newOrderId = orderInsertRes.rows[0]?.id;
  notifyAdminsOfOrder(
    { order_number: reservedOrderNumber, id: newOrderId, total: payment.amount, customer_name: shipping.firstName },
    'confirmed'
  ).catch(() => {});
  logActivity({
    userId: payment.user_id,
    eventType: 'order_placed',
    metadata: { order_id: newOrderId, amount: payment.amount },
  }).catch(() => {});

  sendPush(payment.user_id, {
    type: 'order_confirmed',
    title: 'Order confirmed',
    body: `Your order ${reservedOrderNumber || '#' + newOrderId} (KSh ${payment.amount}) has been confirmed.`,
  }).catch(() => {});

  if (discountAmount > 0) {
    sendPush(payment.user_id, {
      type: 'discount',
      title: `You saved KSh ${discountAmount}`,
      body: `A discount was applied to order ${reservedOrderNumber || '#' + newOrderId}.`,
    }).catch(() => {});
  }

  if (affiliateCode && newOrderId) {
    try {
      const spRes = await db.query(
        `SELECT id, user_id, commission_pct FROM salespersons WHERE coupon_code = $1 AND status = 'active'`,
        [affiliateCode]
      );
      if (spRes.rows.length > 0) {
        const sp = spRes.rows[0];
        const commissionAmount = (Number(payment.amount) * Number(sp.commission_pct)) / 100;
        await db.query(
          `INSERT INTO affiliate_earnings (salesperson_id, order_id, order_total, commission_amount)
           VALUES ($1, $2, $3, $4)`,
          [sp.id, newOrderId, payment.amount, commissionAmount]
        );
        sendPush(sp.user_id, {
          type: 'commission',
          title: `Commission earned: KSh ${commissionAmount.toFixed(2)}`,
          body: `Order ${reservedOrderNumber || '#' + newOrderId} was placed with your coupon code.`,
        }).catch(() => {});
      }
    } catch (commErr) {
      console.error('Affiliate commission recording error:', commErr.message);
    }
  }

  await decrementStockForItems(itemsArray);

  if (!shippingMeta.pos_sale) await db.query(
    `DELETE FROM cart_items
     WHERE cart_id = (SELECT id FROM carts WHERE user_id = $1)`,
    [payment.user_id]
  );

  // Award members-club points now that the order is confirmed and the
  // cart is cleared. No-op for non-members; never throws.
if (!shippingMeta.pos_sale) await awardOrderPoints(payment.user_id, payment.amount);
  await markGoldDiscountCodeUsed(discountCodeId);

  // Instant "Order confirmed" summary email. Fire-and-forget: a mail failure must never affect fulfilment.
  // (The "please review" email goes out 48h later from utils/reviewEmailJob.js.)
  if (!shippingMeta.pos_sale) sendOrderConfirmationEmail({
    userId: payment.user_id,
    email: shipping.email,
    name: shipping.firstName,
    orderNumber: reservedOrderNumber,
    items: itemsArray,
    discountAmount,
    discountType,
    deliveryFee,
    deliveryZone,
    total: payment.amount,
    shipping,
    paymentLabel: 'Pesapal',
    receipt: confirmationCode,
  }).catch(() => {});

  if (!shippingMeta.pos_sale) sendMetaEvent({
    eventName: 'Purchase',
    eventId: `purchase-${reservedOrderNumber || newOrderId}`,
    userData: {
      email: shipping.email,
      phone: shipping.phone || payment.phone,
      fbc,
      fbp,
      ip: clientIp,
      userAgent: clientUa,
      externalId: payment.user_id,
      ttclid,
      ttp,
      eventSourceUrl,
      orderId: newOrderId,
      adId: metaAdId,
      adTouchTs: metaAdTs,
      ...shippingToUserData(shipping, deliveryZone),
    },
    customData: {
      currency: 'KES',
      value: Number(payment.amount),
      variantItems: itemsArray.map(i => ({ product_id: i.product_id, color: i.selected_color, size: i.selected_size })),
    },
  }).catch(() => {}); // never let a tracking failure affect order fulfillment

  console.log(`âœ… Pesapal order fulfilled â€” user ${payment.user_id} â€” ref ${confirmationCode}`);
};

// â”€â”€ POST /api/payments/pesapal/initiate â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
/**
 * Creates a Pesapal order and returns a redirect_url.
 * The frontend redirects the customer there (or embeds it in an iframe).
 *
 * Body: { amount, delivery_zone, delivery_fee, shipping, selectedColors, selectedSizes }
 */
exports.initiatePayment = async (req, res) => {
  const {
    delivery_zone,
    delivery_fee = 0,
    shipping       = {},
    selectedColors = {},
    selectedSizes  = {},
    reserved_order_number = null,
    affiliate_code = null,
    discount_code = null,
    fbc = null,
    fbp = null,
    event_source_url = null,
    ttclid = null,
    ttp = null,
    meta_ad_id = null,
    meta_ad_ts = null,
  } = req.body;
  const userId = req.user.id;
  const clientIp = req.ip;
  const clientUa = req.headers['user-agent'] || null;

  // â”€â”€ Compute the authoritative order total server-side â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Never trust a client-supplied amount â€” recompute the subtotal from the DB
  // cart (using flash-sale price where active) and apply the first-order
  // discount (if eligible) here, mirroring stkPush.
  let roundedAmount, discountInfo, deliveryOverride;
  try {
    const cartRes = await db.query(
      `SELECT ci.quantity,
              CASE
                 WHEN p.sale_price IS NOT NULL
                  AND p.sale_price < p.price
                  AND (p.sale_ends_at IS NULL OR p.sale_ends_at > NOW())
                 THEN p.sale_price
                 ELSE p.price
               END AS effective_price
       FROM cart_items ci
       JOIN carts c ON c.id = ci.cart_id
       JOIN products p ON p.id = ci.product_id
       WHERE c.user_id = $1`,
      [userId]
    );

    if (cartRes.rows.length === 0) {
      return res.status(400).json({ msg: 'Cart is empty' });
    }

    const subtotal = cartRes.rows.reduce(
      (sum, row) => sum + Number(row.effective_price) * row.quantity, 0
    );

    discountInfo = await calculateOrderDiscount(userId, subtotal, discount_code);
    deliveryOverride = await getShippingOverride(userId, subtotal, ZONE_FEES[delivery_zone] ?? 400);
    const total  = discountInfo.discountedSubtotal + deliveryOverride.deliveryFee;
    roundedAmount = Math.ceil(total);
  } catch (err) {
    console.error('Order total calculation error:', err.message);
    return res.status(500).json({ msg: 'Failed to calculate order total' });
  }

  let validatedAffiliateCode = null;
  if (affiliate_code) {
    try {
      const spRes = await db.query(
        `SELECT coupon_code FROM salespersons WHERE coupon_code = $1 AND status = 'active'`,
        [String(affiliate_code).trim().toUpperCase()]
      );
      if (spRes.rows.length > 0) {
        validatedAffiliateCode = spRes.rows[0].coupon_code;
      }
    } catch (err) {
      console.error('Affiliate code validation error:', err.message);
    }
  }

  // Generate a unique merchant reference for this order
  // Show the human-readable order number on Pesapal's hosted page â€” kept
  // unique per submission attempt (a timestamp suffix) since Pesapal
  // requires each order id to be unique, even on a retried payment.
  const merchantReference = reserved_order_number
    ? `${reserved_order_number}-${Date.now()}`
    : `PP-${userId}-${Date.now()}`;

  try {
    const token = await getPesapalToken();

    // Get (or refresh) the IPN notification id
    // In production you'd cache this; for simplicity we re-register on each call
    // (Pesapal deduplicates by URL so this is safe)
    const notificationId = await registerIPN(token);

    const orderPayload = {
      id:           merchantReference,
      currency:     'KES',
      amount:       roundedAmount,
      description:  'LukuPrime Order',
      callback_url: process.env.PESAPAL_CALLBACK_URL,  // e.g. https://yoursite.com/payment-complete
      redirect_mode: '',                                // '' = redirect | 'TOP_WINDOW' = same tab
      notification_id: notificationId,
      branch: 'LukuPrime',
      billing_address: {
        phone_number:  shipping.phone       || '',
        country_code:  'KE',
        first_name:    shipping.firstName   || 'Customer',
        line_1:        shipping.address     || '',
        city:          shipping.city        || '',
      },
    };

    const orderRes = await axios.post(
      `${PESAPAL_BASE}/api/Transactions/SubmitOrderRequest`,
      orderPayload,
      {
        headers: {
          Authorization:  `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept:         'application/json',
        },
      }
    );

    const { order_tracking_id, redirect_url, status, error } = orderRes.data;

    if (error || !redirect_url) {
      console.error('Pesapal order error:', orderRes.data);
      return res.status(400).json({ msg: error?.message || 'Failed to create Pesapal order' });
    }

    // Persist a pending payment row â€” mirrors your M-Pesa pattern
    await db.query(
      `INSERT INTO payments
         (user_id, checkout_request_id, merchant_request_id, amount, phone,
          status, delivery_zone, delivery_fee, shipping_meta, payment_method)
       VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8, 'pesapal')
       ON CONFLICT (checkout_request_id) DO NOTHING`,
      [
        userId,
        order_tracking_id,           // reuse checkout_request_id column for tracking
        merchantReference,           // reuse merchant_request_id column
        roundedAmount,
        shipping.phone || '',
        delivery_zone  || 'cbd',
        deliveryOverride.deliveryFee,
        JSON.stringify({
          shipping, selectedColors, selectedSizes, delivery_zone,
          delivery_fee: deliveryOverride.deliveryFee,
          free_shipping_reason: deliveryOverride.reason,
          discount_amount: discountInfo.discountAmount,
          discount_type: discountInfo.discountType,
          discount_code_id: discountInfo.discountCodeId,
          reserved_order_number,
          affiliate_code: validatedAffiliateCode,
          client_ip: clientIp,
          client_ua: clientUa,
          meta_ad_id,
          meta_ad_ts,
          fbc,
          fbp,
          event_source_url,
          ttclid,
          ttp,
        }),
      ]
    );

    return res.json({
      msg:             'Redirect customer to the payment page.',
      redirectUrl:     redirect_url,
      orderTrackingId: order_tracking_id,
      merchantReference,
    });
  } catch (err) {
    console.error('Pesapal initiate error:', err.response?.data || err.message);
    return res.status(500).json({ msg: 'Payment initiation failed. Try again.' });
  }
};

// â”€â”€ POST /api/payments/pesapal/ipn  (called by Pesapal servers) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
/**
 * Pesapal posts here whenever a transaction status changes.
 * We MUST respond 200 immediately, then verify and fulfil the order.
 */
exports.pesapalIPN = async (req, res) => {
  // Always acknowledge immediately so Pesapal stops retrying
  res.json({ orderNotificationType: 'IPN_CHANGE', orderTrackingId: req.body.OrderTrackingId, orderMerchantReference: req.body.OrderMerchantReference, status: '200' });

  const { OrderTrackingId, OrderMerchantReference, OrderNotificationType } = req.body;

  if (!OrderTrackingId) return; // nothing to process

  try {
    const token     = await getPesapalToken();
    const statusRes = await axios.get(
      `${PESAPAL_BASE}/api/Transactions/GetTransactionStatus?orderTrackingId=${OrderTrackingId}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept:        'application/json',
        },
      }
    );

    const { payment_status_description, confirmation_code, amount } = statusRes.data;
    // payment_status_description: 'Completed' | 'Failed' | 'Pending' | 'Invalid'
    const status = payment_status_description?.toLowerCase();

    if (status === 'completed') {
      // 1. Mark payment completed
      await db.query(
        `UPDATE payments
         SET status = 'completed', mpesa_receipt = $1, result_desc = $2, updated_at = NOW()
         WHERE checkout_request_id = $3`,
        [confirmation_code, payment_status_description, OrderTrackingId]
      );

      // 2-5. Create the order + clear the cart (idempotent â€” safe even if
      // the frontend's live-status-check fallback already did this first).
      await fulfillPesapalPayment(OrderTrackingId, confirmation_code);
      console.log(`âœ… Pesapal IPN processed â€” ref ${confirmation_code} â€” KSh ${amount}`);

    } else if (status === 'failed' || status === 'invalid') {
      await db.query(
        `UPDATE payments SET status = 'cancelled', result_desc = $1, updated_at = NOW()
         WHERE checkout_request_id = $2`,
        [payment_status_description, OrderTrackingId]
      );
      console.log(`âŒ Pesapal payment ${status}: ${OrderTrackingId}`);

      // Create a 'cancelled' order so the customer sees the failed attempt.
      // Cart is intentionally left intact so they can retry checkout.
      try {
        const paymentRes = await db.query(
          `SELECT id, user_id, amount, phone, delivery_zone, delivery_fee, shipping_meta
           FROM payments WHERE checkout_request_id = $1`,
          [OrderTrackingId]
        );

        if (paymentRes.rows.length > 0 &&
          !(await db.query('SELECT 1 FROM orders WHERE payment_id = $1', [paymentRes.rows[0].id])).rows.length) {
          const payment      = paymentRes.rows[0];
          const shippingMeta = payment.shipping_meta || {};
          const { shipping = {}, selectedColors = {}, selectedSizes = {} } = shippingMeta;
          const deliveryZone = shippingMeta.delivery_zone || payment.delivery_zone || 'cbd';
          const deliveryFee  = shippingMeta.delivery_fee  || payment.delivery_fee  || 0;
          const discountAmount = Number(shippingMeta.discount_amount) || 0;
          const discountType   = shippingMeta.discount_type || null;
          const reservedOrderNumber = shippingMeta.reserved_order_number || await generateOrderNumber();
          const affiliateCode = shippingMeta.affiliate_code || null;

          const cartRes = await db.query(
            `SELECT
               ci.id, ci.product_id, ci.quantity, ci.selected_color, ci.selected_size,
               p.name, p.price, p.image_url, p.category
             FROM carts c
             JOIN cart_items ci ON ci.cart_id = c.id
             JOIN products   p  ON p.id = ci.product_id
             WHERE c.user_id = $1`,
            [payment.user_id]
          );

          const itemsArray = shippingMeta.pos_items || cartRes.rows.map(item => ({
            id:             item.id,
            product_id:     item.product_id,
            name:           item.name,
            price:          item.price,
            image_url:      item.image_url,
            category:       item.category,
            quantity:       item.quantity,
            selected_color: item.selected_color || selectedColors[String(item.id)] || null,
            selected_size:  item.selected_size  || selectedSizes[String(item.id)]  || null,
          }));

          const itemsSnapshot = { items: itemsArray, shipping, deliveryZone };

          await db.query(
            `INSERT INTO orders
               (user_id, payment_id, status, tracking_status, total, delivery_fee,
                delivery_zone, items_snapshot, customer_name, mpesa_phone, mpesa_receipt,
                discount_type, discount_amount, order_number, affiliate_code)
             VALUES ($1, $2, 'cancelled', 'Payment Failed', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
            [
              payment.user_id,
              payment.id,
              payment.amount,
              deliveryFee,
              deliveryZone,
              JSON.stringify(itemsSnapshot),
              shipping.firstName || 'Customer',
              shipping.phone || payment.phone,
              null,
              discountType,
              discountAmount,
              reservedOrderNumber,
              affiliateCode,
            ]
          );

          console.log(`ðŸ“‹ Cancelled-order record created for user ${payment.user_id}`);
          notifyAdminsOfOrder(
            { order_number: reservedOrderNumber, total: payment.amount, customer_name: shipping.firstName },
            'failed',
            payment_status_description
          ).catch(() => {});
        }
      } catch (orderErr) {
        console.error('Failed to create cancelled-order record:', orderErr.message);
      }
    }
    // 'pending' â€” do nothing, wait for next IPN

  } catch (err) {
    console.error('Pesapal IPN error:', err.response?.data || err.message);
  }
};

// â”€â”€ GET /api/payments/pesapal/status/:orderTrackingId  (polled by frontend) â”€â”€â”€
/**
 * Frontend polls this after the customer is redirected back from Pesapal.
 * Mirrors your existing /status/:checkoutRequestId endpoint.
 */
exports.getPesapalStatus = async (req, res) => {
  const { orderTrackingId } = req.params;
  try {
    // First check our DB
    const dbResult = await db.query(
      `SELECT
         p.status,
         p.mpesa_receipt AS confirmation_code,
         p.result_desc,
         p.amount,
         o.order_number,
         o.created_at    AS order_created_at,
         o.total         AS order_total,
         o.delivery_fee,
         o.delivery_zone,
         o.items_snapshot,
         o.discount_type,
         o.discount_amount
       FROM payments p
       LEFT JOIN orders o ON o.payment_id = p.id
       WHERE p.checkout_request_id = $1`,
      [orderTrackingId]
    );

    if (dbResult.rows.length === 0) {
      return res.status(404).json({ msg: 'Payment not found' });
    }

    const payment = dbResult.rows[0];

    // If still pending, do a live check with Pesapal
    if (payment.status === 'pending') {
      try {
        const token     = await getPesapalToken();
        const statusRes = await axios.get(
          `${PESAPAL_BASE}/api/Transactions/GetTransactionStatus?orderTrackingId=${orderTrackingId}`,
          { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } }
        );
        const { payment_status_description, confirmation_code } = statusRes.data;
        const liveStatus = payment_status_description?.toLowerCase();

        if (liveStatus === 'completed') {
          await db.query(
            `UPDATE payments SET status = 'completed', mpesa_receipt = $1, updated_at = NOW()
             WHERE checkout_request_id = $2`,
            [confirmation_code, orderTrackingId]
          );
          // The IPN webhook is what normally creates the order and clears
          // the cart, but it's async and can lag or fail to arrive. Without
          // this call, a user whose frontend learned "completed" here
          // before the IPN fired would see success with their cart never
          // emptied and no order ever created.
          await fulfillPesapalPayment(orderTrackingId, confirmation_code);
          payment.status            = 'completed';
          payment.confirmation_code = confirmation_code;

          const orderLookup = await db.query(
            `SELECT order_number, created_at AS order_created_at, total AS order_total,
                    delivery_fee, delivery_zone, items_snapshot, discount_type, discount_amount
             FROM orders WHERE payment_id = (SELECT id FROM payments WHERE checkout_request_id = $1)`,
            [orderTrackingId]
          );
          if (orderLookup.rows.length > 0) {
            payment.order_number     = orderLookup.rows[0].order_number;
            payment.order_created_at = orderLookup.rows[0].order_created_at;
            payment.order_total      = orderLookup.rows[0].order_total;
            payment.delivery_fee     = orderLookup.rows[0].delivery_fee;
            payment.delivery_zone    = orderLookup.rows[0].delivery_zone;
            payment.items_snapshot   = orderLookup.rows[0].items_snapshot;
            payment.discount_type    = orderLookup.rows[0].discount_type;
            payment.discount_amount  = orderLookup.rows[0].discount_amount;
          }
        } else if (liveStatus === 'failed' || liveStatus === 'invalid') {
          await db.query(
            `UPDATE payments SET status = 'cancelled', updated_at = NOW()
             WHERE checkout_request_id = $1`,
            [orderTrackingId]
          );
          payment.status = 'cancelled';
        }
      } catch (liveErr) {
        console.error('Live Pesapal status check failed:', liveErr.message);
        // Return whatever we have in DB â€” frontend will retry
      }
    }

    return res.json(payment);
  } catch (err) {
    console.error('Pesapal status error:', err.message);
    return res.status(500).json({ msg: 'Server error' });
  }
};// Staff point of sale: Pesapal hosted page opened on the staff device
exports.posInitiate = async (req, res) => {
  try {
    const sale = await buildPosSale(req.user, req.body || {});
    const token = await getPesapalToken();
    const notificationId = await registerIPN(token);
    const merchantReference = `POS-${req.user.id}-${Date.now()}`;
    const callback = process.env.PESAPAL_POS_CALLBACK_URL
      || String(process.env.PESAPAL_CALLBACK_URL || '').replace(/checkout.*$/i, 'admin');
    const orderRes = await axios.post(
      `${PESAPAL_BASE}/api/Transactions/SubmitOrderRequest`,
      {
        id: merchantReference, currency: 'KES', amount: sale.amount,
        description: 'LukuPrime Order', callback_url: callback, redirect_mode: '',
        notification_id: notificationId, branch: 'LukuPrime',
        billing_address: { phone_number: sale.shipping.phone, country_code: 'KE', first_name: sale.customerName, line_1: '', city: '' },
      },
      { headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' } }
    );
    const { order_tracking_id, redirect_url, error } = orderRes.data;
    if (error || !redirect_url) return res.status(400).json({ msg: error?.message || 'Failed to create Pesapal order' });
    await db.query(
      `INSERT INTO payments
         (user_id, checkout_request_id, merchant_request_id, amount, phone,
          status, delivery_zone, delivery_fee, shipping_meta, payment_method)
       VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8, 'pesapal')
       ON CONFLICT (checkout_request_id) DO NOTHING`,
      [req.user.id, order_tracking_id, merchantReference, sale.amount, sale.shipping.phone, sale.zone, sale.deliveryFee,
       posMeta(sale, {})]
    );
    res.json({ redirectUrl: redirect_url, orderTrackingId: order_tracking_id, amount: sale.amount });
  } catch (err) {
    console.error('posInitiate error:', err.response?.data || err.message);
    res.status(err.status || 500).json({ msg: err.status ? err.message : 'Payment initiation failed. Try again.' });
  }
};