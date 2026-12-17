const axios = require('axios');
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

// â”€â”€ PayHero base URL â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const PAYHERO_BASE = 'https://backend.payhero.co.ke/api/v2';

// â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * PayHero uses HTTP Basic Auth â€” base64("username:password") from the
 * API Keys page in your dashboard (app.payhero.co.ke â†’ API Keys).
 * Set PAYHERO_API_USERNAME / PAYHERO_API_PASSWORD in your .env.
 */
const getAuthHeader = () => {
  const token = Buffer.from(
    `${process.env.PAYHERO_API_USERNAME}:${process.env.PAYHERO_API_PASSWORD}`
  ).toString('base64');
  return `Basic ${token}`;
};

const formatPhone = (phone) => {
  const cleaned = phone.replace(/\s+/g, '').replace(/^0/, '254').replace(/^\+/, '');
  if (!/^254\d{9}$/.test(cleaned)) throw new Error('Invalid phone number format');
  return cleaned;
};

// Best-effort version for CAPI hashing â€” unlike formatPhone() above, this
// must never throw (a malformed number should still let Purchase fire,
// just without a perfectly-formatted phone match key) and falls back to
// the raw value if it can't confidently normalize it.
const safeFormatPhone = (phone) => {
  if (!phone) return undefined;
  try { return formatPhone(phone); } catch { return phone; }
};

// â”€â”€ Shared: create the order + clear the cart for a completed PayHero payment â”€â”€
// Mirrors fulfillPesapalPayment â€” idempotent, safe to call from the callback
// and (if you add one later) any live-status-check fallback.
const fulfillPayHeroPayment = async (checkoutRequestId, confirmationCode) => {
  const existing = await db.query(
    `SELECT o.id FROM orders o
     JOIN payments p ON p.id = o.payment_id
     WHERE p.checkout_request_id = $1`,
    [checkoutRequestId]
  );
  if (existing.rows.length > 0) return; // already fulfilled

  const paymentRes = await db.query(
    `SELECT id, user_id, amount, phone, delivery_zone, delivery_fee, shipping_meta
     FROM payments WHERE checkout_request_id = $1`,
    [checkoutRequestId]
  );
  if (paymentRes.rows.length === 0) {
    return console.error('fulfillPayHeroPayment: payment row not found for', checkoutRequestId);
  }

  const payment       = paymentRes.rows[0];
  const shippingMeta  = payment.shipping_meta || {};
  const { shipping = {}, selectedColors = {}, selectedSizes = {} } = shippingMeta;
  const deliveryZone  = shippingMeta.delivery_zone || payment.delivery_zone || 'cbd';
  const deliveryFee   = shippingMeta.delivery_fee  || payment.delivery_fee  || 0;
  const discountAmount = Number(shippingMeta.discount_amount) || 0;
  const discountType   = shippingMeta.discount_type || null;
  const reservedOrderNumber = shippingMeta.reserved_order_number || await generateOrderNumber();
  const affiliateCode  = shippingMeta.affiliate_code || null;
  const discountCodeId = shippingMeta.discount_code_id || null;
  // Captured client-side when checkout started (see stkPush below) and
  // carried through shipping_meta so it's available here even though this
  // function runs from a server-to-server PayHero webhook with no browser
  // cookies of its own.
  const fbc = shippingMeta.fbc || null;
  const fbp = shippingMeta.fbp || null;
  const clientIp = shippingMeta.client_ip || null;
  const clientUa = shippingMeta.client_ua || null;
  const eventSourceUrl = shippingMeta.event_source_url || null;
  const ttclid = shippingMeta.ttclid || null;
  const ttp = shippingMeta.ttp || null;
  const metaAdId = shippingMeta.meta_ad_id || null;
  const metaAdTs = Number(shippingMeta.meta_ad_ts) || null;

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
    paymentLabel: 'M-Pesa',
    receipt: confirmationCode,
  }).catch(() => {});


  // â”€â”€ Purchase CAPI event â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // No `req` here â€” this function runs from a server-to-server PayHero
  // webhook, not a customer HTTP request, so there's no IP/user-agent/cookie
  // context to attach automatically. fbc/fbp are instead passed explicitly,
  // having been captured client-side at checkout and carried through
  // shipping_meta (see stkPush below). Phone is normalized the same way the
  // payment payload itself is (formatPhone/safeFormatPhone), since Meta
  // matches on E.164-style digits, not however the customer typed it.
  if (!shippingMeta.pos_sale) sendMetaEvent({
    eventName: 'Purchase',
    eventId: `purchase-${reservedOrderNumber || newOrderId}`,
    userData: {
      email: shipping.email,
      phone: safeFormatPhone(shipping.phone || payment.phone),
      ip: clientIp,
      userAgent: clientUa,
      externalId: payment.user_id,
      ttclid,
      ttp,
      fbc,
      fbp,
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
  }).catch(() => {});

  console.log(`âœ… PayHero order fulfilled â€” user ${payment.user_id} â€” ref ${confirmationCode}`);
};

// â”€â”€ POST /api/payments/payhero/stk-push â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
/**
 * Triggers an M-Pesa STK push via PayHero.
 * Body: { phone, delivery_zone, delivery_fee, shipping, selectedColors, selectedSizes,
 *         fbc, fbp }
 *
 * fbc/fbp: the _fbc/_fbp cookies read client-side (set by the base Meta Pixel
 * snippet) and sent here so they can be persisted into shipping_meta and
 * later attached to the Purchase CAPI event in fulfillPayHeroPayment, which
 * runs from a webhook with no cookies of its own. See Checkout.tsx for the
 * client-side capture â€” read document.cookie for _fbc/_fbp and include them
 * in this request body alongside phone/shipping/etc.
 */
exports.stkPush = async (req, res) => {
  const {
    phone,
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
  const userId = req.user.id;
  const clientIp = req.ip;
  const clientUa = req.headers['user-agent'] || null;

  if (!phone) {
    return res.status(400).json({ msg: 'Phone is required' });
  }

  let formattedPhone;
  try {
    formattedPhone = formatPhone(phone);
  } catch (err) {
    return res.status(400).json({ msg: err.message });
  }

  // â”€â”€ Compute the authoritative order total server-side â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Same pattern as stkPush (M-Pesa) / initiatePayment (Pesapal) â€” never
  // trust a client-supplied amount.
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
    deliveryOverride = await getShippingOverride(userId, subtotal, delivery_fee);
    const total  = discountInfo.discountedSubtotal + deliveryOverride.deliveryFee;
    roundedAmount = Math.ceil(total);
  } catch (err) {
    console.error('Order total calculation error:', err.message);
    return res.status(500).json({ msg: 'Failed to calculate order total' });
  }

  // Unique external reference PayHero will echo back in the callback
  const externalReference = reserved_order_number
    ? `${reserved_order_number}-${Date.now()}`
    : `PH-${userId}-${Date.now()}`;

  try {
    const payload = {
      amount:              roundedAmount,
      phone_number:        formattedPhone,
      channel_id:          Number(process.env.PAYHERO_CHANNEL_ID), // from Payment Channels â†’ My Payment Channels
      provider:             'm-pesa',
      external_reference:   externalReference,
      customer_name:        shipping.firstName || 'Customer',
      callback_url:          process.env.PAYHERO_CALLBACK_URL, // e.g. https://yoursite.com/api/payments/payhero/callback
    };

    const phRes = await axios.post(`${PAYHERO_BASE}/payments`, payload, {
      headers: {
        Authorization:  getAuthHeader(),
        'Content-Type': 'application/json',
      },
    });

    const { success, status, reference, CheckoutRequestID } = phRes.data;

    if (!success || !CheckoutRequestID) {
      console.error('PayHero STK push error:', phRes.data);
      return res.status(400).json({ msg: 'Failed to initiate PayHero STK push' });
    }

    // Persist a pending payment row â€” same shape as your Pesapal/M-Pesa rows
    await db.query(
      `INSERT INTO payments
         (user_id, checkout_request_id, merchant_request_id, amount, phone,
          status, delivery_zone, delivery_fee, shipping_meta, payment_method)
       VALUES ($1, $2, $3, $4, $5, 'pending', $6, $7, $8, 'payhero')
       ON CONFLICT (checkout_request_id) DO NOTHING`,
      [
        userId,
        CheckoutRequestID,
        reference,
        roundedAmount,
        formattedPhone,
        delivery_zone || 'cbd',
        deliveryOverride.deliveryFee,
        JSON.stringify({
          shipping, selectedColors, selectedSizes, delivery_zone, delivery_fee: deliveryOverride.deliveryFee,
          discount_amount: discountInfo.discountAmount,
          discount_type: discountInfo.discountType,
          discount_code_id: discountInfo.discountCodeId,
          reserved_order_number,
          external_reference: externalReference,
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
      msg: 'STK push sent via PayHero. Check your phone.',
      status,
      checkoutRequestId: CheckoutRequestID,
    });
  } catch (err) {
    console.error('PayHero STK push error:', err.response?.data || err.message);
    return res.status(500).json({
      msg: err.response?.data?.error || 'Payment initiation failed. Try again.',
    });
  }
};

// â”€â”€ POST /api/payments/payhero/callback  (called by PayHero servers) â”€â”€â”€â”€â”€â”€â”€â”€â”€
/**
 * PayHero posts the transaction result here once M-Pesa responds.
 * NOTE: PayHero's public docs confirm this wrapper shape for their withdraw
 * callback ({ forward_url, response: {...}, status }); the payments callback
 * has not been independently confirmed to use identical field names, so this
 * handler logs the full raw body on first hit â€” check your logs after your
 * first real test payment and adjust the field names below if needed.
 */
exports.payHeroCallback = async (req, res) => {
  // Always acknowledge immediately
  res.json({ received: true });

  console.log('PayHero callback raw body:', JSON.stringify(req.body));

  const payload = req.body?.response || req.body; // handle both wrapped and flat shapes
  const {
    CheckoutRequestID,
    ExternalReference,
    MpesaReceiptNumber,
    ResultCode,
    ResultDesc,
    Status,
    Amount,
  } = payload || {};

  if (!CheckoutRequestID) return;

  try {
    const succeeded = Status === 'Success' || ResultCode === 0;

    if (succeeded) {
      await db.query(
        `UPDATE payments
         SET status = 'completed', mpesa_receipt = $1, result_desc = $2, updated_at = NOW()
         WHERE checkout_request_id = $3`,
        [MpesaReceiptNumber, ResultDesc, CheckoutRequestID]
      );

      await fulfillPayHeroPayment(CheckoutRequestID, MpesaReceiptNumber);
      console.log(`âœ… PayHero callback processed â€” ref ${MpesaReceiptNumber} â€” KSh ${Amount}`);
    } else {
      await db.query(
        `UPDATE payments SET status = 'cancelled', result_desc = $1, updated_at = NOW()
         WHERE checkout_request_id = $2`,
        [ResultDesc || 'Payment failed', CheckoutRequestID]
      );
      console.log(`âŒ PayHero payment failed: ${CheckoutRequestID} â€” ${ResultDesc}`);

      // Create a 'cancelled' order record, same pattern as Pesapal/M-Pesa â€”
      // cart intentionally left intact so the customer can retry.
      try {
        const paymentRes = await db.query(
          `SELECT id, user_id, amount, phone, delivery_zone, delivery_fee, shipping_meta
           FROM payments WHERE checkout_request_id = $1`,
          [CheckoutRequestID]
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
            ResultDesc
          ).catch(() => {});
        }
      } catch (orderErr) {
        console.error('Failed to create cancelled-order record:', orderErr.message);
      }
    }
  } catch (err) {
    console.error('PayHero callback error:', err.message);
  }
};

// â”€â”€ GET /api/payments/payhero/status/:checkoutRequestId  (polled by frontend) â”€
/**
 * Mirrors getPaymentStatus / getPesapalStatus. Reads from our own DB, which
 * the callback above keeps up to date. (PayHero also exposes a live
 * "Get Transaction Status" query endpoint per their docs â€” add a live
 * fallback here the same way getPesapalStatus does, once you've confirmed
 * its exact path/params against your dashboard, in case the callback is
 * ever delayed or missed.)
 */
exports.getPayHeroStatus = async (req, res) => {
  const { checkoutRequestId } = req.params;
  try {
    const result = await db.query(
      `SELECT
         p.status,
         p.mpesa_receipt AS confirmation_code,
         p.result_desc,
         p.amount,
         o.order_number,
         o.created_at AS order_created_at,
         o.total      AS order_total,
         o.delivery_fee,
         o.delivery_zone,
         o.items_snapshot,
         o.discount_type,
         o.discount_amount
       FROM payments p
       LEFT JOIN orders o ON o.payment_id = p.id
       WHERE p.checkout_request_id = $1`,
      [checkoutRequestId]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ msg: 'Payment not found' });
    }
    return res.json(result.rows[0]);
  } catch (err) {
    console.error('PayHero status error:', err.message);
    return res.status(500).json({ msg: 'Server error' });
  }
};
// Staff point of sale: the coupon always comes from the logged-in staff account
const staffCoupon = async (userId) => {
  const r = await db.query(
    `SELECT coupon_code FROM salespersons WHERE user_id = $1 AND status = 'active' LIMIT 1`,
    [userId]
  );
  return r.rows[0]?.coupon_code || null;
};
exports.posMe = async (req, res) => {
  try {
    res.json({ coupon: await staffCoupon(req.user.id) });
  } catch (err) {
    console.error('posMe error:', err.message);
    res.status(500).json({ msg: 'Server error' });
  }
};
exports.posStkPush = async (req, res) => {
  const { items, customer_name, phone } = req.body || {};
  const name = String(customer_name || '').trim().slice(0, 100);
  if (!name || !phone) return res.status(400).json({ msg: 'Customer name and phone are required' });
  if (!Array.isArray(items) || !items.length || items.length > 25) {
    return res.status(400).json({ msg: 'Add between 1 and 25 items' });
  }
  let formattedPhone;
  try { formattedPhone = formatPhone(String(phone)); }
  catch (err) { return res.status(400).json({ msg: err.message }); }
  try {
    const coupon = await staffCoupon(req.user.id);
    if (!coupon && req.user.role === 'staff') {
      return res.status(400).json({ msg: 'You have no active coupon code. Ask the admin.' });
    }
    const lines = [];
    const seen = new Set();
    let total = 0;
    for (const [index, item] of items.entries()) {
      const productId = Number(item.product_id);
      const variantId = item.variant_id ? Number(item.variant_id) : null;
      const quantity  = Number(item.quantity);
      const key = `${productId}-${variantId}`;
      if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity < 1 || seen.has(key)) {
        return res.status(400).json({ msg: 'Invalid item in sale' });
      }
      seen.add(key);
      const pr = await db.query(
        `SELECT id, name, image_url, category, stock,
                CASE WHEN sale_price IS NOT NULL AND sale_price < price
                      AND (sale_ends_at IS NULL OR sale_ends_at > NOW())
                     THEN sale_price ELSE price END AS effective_price
         FROM products WHERE id = $1 AND deleted_at IS NULL`,
        [productId]
      );
      const p = pr.rows[0];
      if (!p) return res.status(400).json({ msg: 'A product is no longer available' });
      const vr = await db.query('SELECT id, color, size, stock FROM product_variants WHERE product_id = $1', [productId]);
      const variant = vr.rows.find(v => Number(v.id) === variantId) || null;
      if (vr.rows.length && !variant) return res.status(400).json({ msg: `Choose a colour/size for ${p.name}` });
      const stock = Number(variant ? variant.stock : p.stock);
      if (quantity > stock) return res.status(400).json({ msg: `Only ${stock} left of ${p.name}` });
      total += Number(p.effective_price) * quantity;
      lines.push({
        id: index + 1, product_id: p.id, name: p.name, price: p.effective_price,
        image_url: p.image_url, category: p.category, quantity,
        selected_color: variant?.color || null, selected_size: variant?.size || null,
      });
    }
    const amount = Math.ceil(total);
    const externalReference = `POS-${req.user.id}-${Date.now()}`;
    const phRes = await axios.post(`${PAYHERO_BASE}/payments`, {
      amount,
      phone_number: formattedPhone,
      channel_id: Number(process.env.PAYHERO_CHANNEL_ID),
      provider: 'm-pesa',
      external_reference: externalReference,
      customer_name: name,
      callback_url: process.env.PAYHERO_CALLBACK_URL,
    }, { headers: { Authorization: getAuthHeader(), 'Content-Type': 'application/json' } });
    const { success, reference, CheckoutRequestID } = phRes.data;
    if (!success || !CheckoutRequestID) return res.status(400).json({ msg: 'Failed to send the payment prompt' });
    await db.query(
      `INSERT INTO payments
         (user_id, checkout_request_id, merchant_request_id, amount, phone,
          status, delivery_zone, delivery_fee, shipping_meta, payment_method)
       VALUES ($1, $2, $3, $4, $5, 'pending', 'pickup', 0, $6, 'payhero')`,
      [
        req.user.id, CheckoutRequestID, reference, amount, formattedPhone,
        JSON.stringify({
          pos_sale: true, pos_items: lines, delivery_zone: 'pickup',
          shipping: { firstName: name, phone: formattedPhone },
          affiliate_code: coupon, external_reference: externalReference,
        }),
      ]
    );
    res.json({ checkoutRequestId: CheckoutRequestID, amount });
  } catch (err) {
    console.error('posStkPush error:', err.response?.data || err.message);
    res.status(500).json({ msg: 'Payment initiation failed. Try again.' });
  }
};