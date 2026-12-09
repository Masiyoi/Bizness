const { Resend } = require('resend');
const db = require('../config/db');

const resend = new Resend(process.env.RESEND_API_KEY);

// Same light-blue & white theme as subscriberEmail.js / authController.js
const THEME = {
  accent:     '#5bc0eb',
  onAccent:   '#ffffff',
  accentText: '#2b9ac9',
  pageBg:     '#eaf6fc',
  border:     '#d4ecf8',
  heading:    '#0b2a3c',
  body:       '#222222',
  muted:      '#5f7380',
  faint:      '#8aa0ad',
};
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

// ---- Edit these if your storefront routes differ --------------------------
const ORDERS_PATH = '/orders';   // the Orders page route
const USE_HASH_ROUTER = true;    // storefront uses HashRouter (/#/...)
const MAX_ITEMS_SHOWN = 6;
// ---------------------------------------------------------------------------

const escapeHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const SITE = () => (process.env.CLIENT_URL || 'https://plugwalk.co').replace(/\/+$/, '');

// Opens the Orders page with this order expanded. UTMs go before the hash so analytics can read them.
const ordersUrl = (orderNumber) => {
  const utm = 'utm_source=email&utm_medium=transactional&utm_campaign=review-request';
  const q = orderNumber ? `?order=${encodeURIComponent(orderNumber)}` : '';
  return USE_HASH_ROUTER
    ? `${SITE()}/?${utm}#${ORDERS_PATH}${q}`
    : `${SITE()}${ORDERS_PATH}${q}${q ? '&' : '?'}${utm}`;
};

// Email apps can't show webp/avif; ask Cloudinary for a small jpg
const emailImage = (url) => {
  if (!url) return '';
  if (url.includes('res.cloudinary.com') && url.includes('/upload/')) {
    return url
      .replace('/upload/', '/upload/w_160,h_200,c_fill,b_white,q_auto,f_jpg/')
      .replace(/\.[a-zA-Z0-9]+(\?.*)?$/, '.jpg');
  }
  return url;
};

const itemRow = (it) => {
  const variant = [it.selected_color, it.selected_size].filter(Boolean).join(' \u00b7 ');
  const img = emailImage(it.image_url);
  const qty = Number(it.quantity) || 1;
  return `
<tr>
  <td width="76" valign="top" style="padding:12px 14px 12px 0;border-bottom:1px solid ${THEME.border};">
    ${img ? `<img src="${escapeHtml(img)}" width="64" height="80" alt="${escapeHtml(it.name)}" style="display:block;width:64px;height:80px;border:0;">` : ''}
  </td>
  <td valign="middle" style="padding:12px 0;border-bottom:1px solid ${THEME.border};font-family:${FONT};">
    <div style="font-size:14px;font-weight:600;line-height:1.4;color:${THEME.heading};">${escapeHtml(it.name)}</div>
    <div style="font-size:12px;line-height:1.5;color:${THEME.muted};margin-top:3px;">Qty ${qty}${variant ? ` &middot; ${escapeHtml(variant)}` : ''}</div>
  </td>
</tr>`;
};

// Same links as the storefront footer. Icons are served from frontend/public/email-icons.
const SOCIALS = [
  { key: 'instagram', alt: 'Instagram', href: 'https://www.instagram.com/plugwalkstudio?stkn=MXE5bHNucTNraHY0OA==' },
  { key: 'tiktok',    alt: 'TikTok',    href: 'https://tiktok.com/@plugwalkstudio' },
  { key: 'youtube',   alt: 'YouTube',   href: 'https://youtube.com/@plugwalkco?si=D2ct6cKmTSVnDUBU' },
  { key: 'facebook',  alt: 'Facebook',  href: 'https://www.facebook.com/plugwalkstudio' },
  { key: 'pinterest', alt: 'Pinterest', href: 'https://pin.it/4CAtrY1jW' },
  { key: 'whatsapp',  alt: 'WhatsApp',  href: 'https://wa.me/254723831949' },
  { key: 'email',     alt: 'Email',     href: 'mailto:plugwalkstudio@gmail.com' },
];

const socialRow = () => {
  // Must be a public URL; email apps can't reach localhost. Override with EMAIL_ASSET_URL if needed.
  const assets = (process.env.EMAIL_ASSET_URL || 'https://plugwalk.co').replace(/\/+$/, '');
  const cells = SOCIALS.map((s) =>
    `<td style="padding:0 7px;"><a href="${escapeHtml(s.href)}" style="text-decoration:none;"><img src="${assets}/email-icons/${s.key}.png" width="24" height="24" alt="${s.alt}" style="display:block;border:0;width:24px;height:24px;"></a></td>`
  ).join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:0 auto;"><tr>${cells}</tr></table>`;
};

const renderReviewEmail = ({ name, orderNumber, items, reviewUrl }) => {
  const base = SITE();
  const first = escapeHtml(String(name || '').trim().split(/\s+/)[0] || 'there');
  const shown = items.slice(0, MAX_ITEMS_SHOWN);
  const extra = items.length - shown.length;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>Tell us what you think</title>
</head>
<body style="margin:0;padding:0;background:${THEME.pageBg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">Got your order? Tell us what you think. It takes a minute.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${THEME.pageBg};">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid ${THEME.border};">
    <tr><td align="center" style="background:${THEME.accent};padding:28px 24px;">
      <img src="${base}/plugwalk.jpg" width="48" height="48" alt="" style="display:block;border-radius:50%;margin:0 auto 12px;">
      <div style="font-family:${FONT};font-size:14px;font-weight:600;letter-spacing:6px;color:${THEME.onAccent};text-transform:uppercase;">Plug Walk</div>
    </td></tr>
    <tr><td style="padding:40px 40px 8px;font-family:${FONT};">
      <div style="font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.accentText};margin-bottom:10px;">Order confirmed</div>
      <h1 style="margin:0 0 22px;font-size:26px;line-height:1.25;font-weight:700;color:${THEME.heading};">Tell us what you think</h1>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${THEME.body};">Hi ${first},</p>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${THEME.body};">Thank you for shopping from the number one Plug in Kenya.${orderNumber ? ` Your order <strong>${escapeHtml(orderNumber)}</strong> has been delivered.` : ' Your order has been delivered.'}</p>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.7;color:${THEME.body};">Once you've tried your ${items.length === 1 ? 'piece' : 'pieces'}, we'd love to hear what you think. A quick review helps other shoppers find their fit, and it means a lot to our team.</p>
      <div style="font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.faint};margin-bottom:4px;">In this order</div>
    </td></tr>
    <tr><td style="padding:0 40px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${shown.map(itemRow).join('')}</table>
      ${extra > 0 ? `<p style="margin:10px 0 0;font-family:${FONT};font-size:12px;color:${THEME.muted};">+ ${extra} more item${extra === 1 ? '' : 's'}</p>` : ''}
    </td></tr>
    <tr><td align="center" style="padding:28px 40px 8px;">
      <div style="font-family:${FONT};font-size:22px;letter-spacing:6px;color:${THEME.accent};margin-bottom:16px;">&#9733;&#9733;&#9733;&#9733;&#9733;</div>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td align="center" bgcolor="${THEME.accent}" style="background:${THEME.accent};">
          <a href="${escapeHtml(reviewUrl)}" style="display:inline-block;padding:16px 40px;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.onAccent};text-decoration:none;">Review your purchase &rarr;</a>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:22px 40px 36px;font-family:${FONT};">
      <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:${THEME.muted};">Sign in to your account if asked, then tap Review next to any item. Members Club members earn points for every review.</p>
      <p style="margin:0;font-size:12px;line-height:1.6;color:${THEME.faint};">If the button doesn't work, copy and paste this link into your browser:<br><a href="${escapeHtml(reviewUrl)}" style="color:${THEME.accentText};word-break:break-all;">${escapeHtml(reviewUrl)}</a></p>
    </td></tr>
    <tr><td align="center" style="padding:24px 40px 32px;border-top:1px solid ${THEME.border};font-family:${FONT};">
      <div style="font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.faint};margin-bottom:14px;">Follow Plug Walk</div>
      ${socialRow()}
    </td></tr>
    <tr><td align="center" style="background:${THEME.accent};padding:18px 24px;font-family:${FONT};">
      <p style="margin:0 0 4px;font-size:11px;letter-spacing:1px;color:${THEME.onAccent};">&copy; ${new Date().getFullYear()} Plug Walk &middot; Nairobi, Kenya</p>
      <p style="margin:0;font-size:11px;color:${THEME.onAccent};">You're receiving this because you placed an order at Plug Walk.</p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
};

/**
 * Sends the "tell us what you think" email after a successful purchase.
 * Never throws: a mail failure must not affect order fulfilment.
 *
 * { userId, email, name, orderNumber, items: [{ name, image_url, quantity, selected_color, selected_size }] }
 */
const sendOrderReviewEmail = async ({ userId, email, name, orderNumber, items }) => {
  try {
    let to = String(email || '').trim();
    let first = name;
    if (!to.includes('@') || !first) {
      const { rows } = await db.query('SELECT email, full_name FROM users WHERE id = $1', [userId]);
      if (rows[0]) {
        if (!to.includes('@')) to = rows[0].email;
        if (!first) first = rows[0].full_name;
      }
    }
    if (!to || !to.includes('@')) return false; // no recipient

    const list = Array.isArray(items) ? items : [];
    const reviewUrl = ordersUrl(orderNumber);
    const { error } = await resend.emails.send({
      from:    `Plug Walk Studio <${process.env.EMAIL_FROM}>`,
      to,
      subject: orderNumber ? `Tell us what you think of order ${orderNumber}` : 'Tell us what you think of your order',
      html:    renderReviewEmail({ name: first, orderNumber, items: list, reviewUrl }),
      text:    `Hi ${String(first || 'there').trim().split(/\s+/)[0]},\n\nThank you for shopping with Plug Walk. Once you've tried your order${orderNumber ? ' ' + orderNumber : ''}, we'd love your review:\n\n${reviewUrl}\n\nSign in if asked, then tap Review next to any item.`,
    });
    if (error) {
      console.error('[order-review-email] Resend error:', error.message || error);
      return false;
    }
    return true; // sent
  } catch (err) {
    console.error('[order-review-email] failed:', err.message);
    return false;
  }
};

// ---------------------------------------------------------------------------
// Instant "Order confirmed" email: the order summary
// ---------------------------------------------------------------------------
const money = (n) => 'KSh ' + Number(n || 0).toLocaleString('en-KE');

const ZONE_LABELS = {
  pickup:   'Pick up from shop',
  cbd:      'Nairobi CBD',
  environs: 'Nairobi Environs',
  county:   'Other counties',
};
const DISCOUNT_LABELS = {
  first_order: 'First-order discount',
  loyalty:     'Loyalty discount',
};

const summaryRow = (it) => {
  const variant = [it.selected_color, it.selected_size].filter(Boolean).join(' \u00b7 ');
  const img = emailImage(it.image_url);
  const qty = Number(it.quantity) || 1;
  const price = Number(it.price) || 0;
  return `
<tr>
  <td width="76" valign="top" style="padding:12px 14px 12px 0;border-bottom:1px solid ${THEME.border};">
    ${img ? `<img src="${escapeHtml(img)}" width="64" height="80" alt="${escapeHtml(it.name)}" style="display:block;width:64px;height:80px;border:0;">` : ''}
  </td>
  <td valign="middle" style="padding:12px 0;border-bottom:1px solid ${THEME.border};font-family:${FONT};">
    <div style="font-size:14px;font-weight:600;line-height:1.4;color:${THEME.heading};">${escapeHtml(it.name)}</div>
    <div style="font-size:12px;line-height:1.5;color:${THEME.muted};margin-top:3px;">${qty} &times; ${money(price)}${variant ? ` &middot; ${escapeHtml(variant)}` : ''}</div>
  </td>
  <td align="right" valign="middle" style="padding:12px 0 12px 12px;border-bottom:1px solid ${THEME.border};font-family:${FONT};font-size:14px;font-weight:600;color:${THEME.heading};white-space:nowrap;">${money(price * qty)}</td>
</tr>`;
};

const totalRow = (label, value, strong) => {
  const cell = `padding:${strong ? '12px 0 4px' : '5px 0'};${strong ? `border-top:1px solid ${THEME.border};` : ''}font-family:${FONT};font-size:${strong ? 16 : 13}px;${strong ? 'font-weight:700;' : ''}color:${strong ? THEME.heading : THEME.body};`;
  return `<tr><td style="${cell}">${label}</td><td align="right" style="${cell}white-space:nowrap;">${value}</td></tr>`;
};

const detailRow = (label, valueHtml) =>
  `<tr><td valign="top" width="110" style="padding:4px 12px 4px 0;font-family:${FONT};font-size:12px;color:${THEME.muted};">${label}</td><td valign="top" style="padding:4px 0;font-family:${FONT};font-size:13px;line-height:1.5;color:${THEME.body};">${valueHtml}</td></tr>`;

const deliveryDetails = ({ zoneLabel, deliveryZone, shipping }) => {
  const s = shipping || {};
  const rows = [['Method', escapeHtml(zoneLabel)]];
  if (s.firstName) rows.push(['Name', escapeHtml(s.firstName)]);
  if (s.phone) rows.push(['Phone', escapeHtml(s.phone)]);
  if (deliveryZone === 'pickup') {
    if (s.pickupLocation) rows.push(['Pickup point', escapeHtml(s.pickupLocation)]);
  } else {
    const where = [s.address, s.city, s.county].filter(Boolean).join(', ');
    if (where) rows.push(['Deliver to', escapeHtml(where)]);
  }
  if (s.additionalInfo) rows.push(['Note', `<em>${escapeHtml(s.additionalInfo)}</em>`]);
  return rows.map(([l, v]) => detailRow(l, v)).join('');
};

const renderConfirmationEmail = ({
  name, orderNumber, placedAt, items, subtotal, discountAmount, discountLabel,
  deliveryFee, zoneLabel, deliveryZone, total, shipping, paymentLabel, receipt, orderUrl,
}) => {
  const base = SITE();
  const first = escapeHtml(String(name || '').trim().split(/\s+/)[0] || 'there');
  const socials = typeof socialRow === 'function' ? socialRow() : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>Order confirmed</title>
</head>
<body style="margin:0;padding:0;background:${THEME.pageBg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${orderNumber ? `Order ${escapeHtml(orderNumber)} is confirmed. ` : ''}Here is your order summary.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${THEME.pageBg};">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid ${THEME.border};">
    <tr><td align="center" style="background:${THEME.accent};padding:28px 24px;">
      <img src="${base}/plugwalk.jpg" width="48" height="48" alt="" style="display:block;border-radius:50%;margin:0 auto 12px;">
      <div style="font-family:${FONT};font-size:14px;font-weight:600;letter-spacing:6px;color:${THEME.onAccent};text-transform:uppercase;">Plug Walk</div>
    </td></tr>
    <tr><td style="padding:40px 40px 8px;font-family:${FONT};">
      <div style="font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.accentText};margin-bottom:10px;">Order confirmed</div>
      <h1 style="margin:0 0 22px;font-size:26px;line-height:1.25;font-weight:700;color:${THEME.heading};">Thank you for your order</h1>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${THEME.body};">Hi ${first},</p>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.7;color:${THEME.body};">We've received your payment and your order is confirmed. Here's your summary.</p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:8px;">
        ${orderNumber ? detailRow('Order number', `<strong>${escapeHtml(orderNumber)}</strong>`) : ''}
        ${placedAt ? detailRow('Placed', escapeHtml(placedAt)) : ''}
        ${paymentLabel ? detailRow('Paid with', `${escapeHtml(paymentLabel)}${receipt ? ` &middot; ${escapeHtml(receipt)}` : ''}`) : ''}
      </table>
      <div style="font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.faint};margin:18px 0 4px;">Your items</div>
    </td></tr>
    <tr><td style="padding:0 40px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${items.map(summaryRow).join('')}</table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:12px;">
        ${totalRow('Subtotal', money(subtotal))}
        ${discountAmount > 0 ? totalRow(escapeHtml(discountLabel || 'Discount'), `&minus; ${money(discountAmount)}`) : ''}
        ${totalRow('Delivery', deliveryFee > 0 ? money(deliveryFee) : 'FREE')}
        ${totalRow('Total paid', money(total), true)}
      </table>
    </td></tr>
    <tr><td style="padding:28px 40px 4px;font-family:${FONT};">
      <div style="font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.faint};margin-bottom:6px;">Delivery details</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${deliveryDetails({ zoneLabel, deliveryZone, shipping })}</table>
    </td></tr>
    <tr><td align="center" style="padding:28px 40px 8px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td align="center" bgcolor="${THEME.accent}" style="background:${THEME.accent};">
          <a href="${escapeHtml(orderUrl)}" style="display:inline-block;padding:16px 40px;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.onAccent};text-decoration:none;">View your order &rarr;</a>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:22px 40px 32px;font-family:${FONT};">
      <p style="margin:0;font-size:13px;line-height:1.6;color:${THEME.muted};">Questions about your order? Just reply to this email or message us on WhatsApp.</p>
    </td></tr>
    ${socials ? `<tr><td align="center" style="padding:24px 40px 32px;border-top:1px solid ${THEME.border};font-family:${FONT};">
      <div style="font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.faint};margin-bottom:14px;">Follow Plug Walk</div>
      ${socials}
    </td></tr>` : ''}
    <tr><td align="center" style="background:${THEME.accent};padding:18px 24px;font-family:${FONT};">
      <p style="margin:0 0 4px;font-size:11px;letter-spacing:1px;color:${THEME.onAccent};">&copy; ${new Date().getFullYear()} Plug Walk &middot; Nairobi, Kenya</p>
      <p style="margin:0;font-size:11px;color:${THEME.onAccent};">You're receiving this because you placed an order at Plug Walk.</p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
};

/**
 * Sends the instant "Order confirmed" summary right after payment succeeds.
 * Never throws: a mail failure must not affect order fulfilment. Resolves true if sent.
 */
const sendOrderConfirmationEmail = async ({
  userId, email, name, orderNumber, items, discountAmount, discountType,
  deliveryFee, deliveryZone, total, shipping, paymentLabel, receipt,
}) => {
  try {
    let to = String(email || '').trim();
    let first = name;
    if (!to.includes('@') || !first) {
      const { rows } = await db.query('SELECT email, full_name FROM users WHERE id = $1', [userId]);
      if (rows[0]) {
        if (!to.includes('@')) to = rows[0].email;
        if (!first) first = rows[0].full_name;
      }
    }
    if (!to || !to.includes('@')) return false;

    const list = Array.isArray(items) ? items : [];
    const subtotal = list.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.quantity) || 1), 0);
    const discount = Number(discountAmount) || 0;
    const fee = Number(deliveryFee) || 0;
    const grandTotal = Number(total) || Math.max(subtotal - discount, 0) + fee;
    const zoneLabel = ZONE_LABELS[deliveryZone] || deliveryZone || 'Delivery';
    const placedAt = new Date().toLocaleString('en-KE', {
      timeZone: 'Africa/Nairobi', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
    });
    const orderUrl = ordersUrl(orderNumber).replace('utm_campaign=review-request', 'utm_campaign=order-confirmation');

    const { error } = await resend.emails.send({
      from:    `Plug Walk Studio <${process.env.EMAIL_FROM}>`,
      to,
      subject: orderNumber ? `Order confirmed: ${orderNumber}` : 'Your Plug Walk order is confirmed',
      html:    renderConfirmationEmail({
        name: first, orderNumber, placedAt, items: list, subtotal,
        discountAmount: discount, discountLabel: DISCOUNT_LABELS[discountType] || 'Discount',
        deliveryFee: fee, zoneLabel, deliveryZone, total: grandTotal,
        shipping, paymentLabel, receipt, orderUrl,
      }),
      text: [
        `Hi ${String(first || 'there').trim().split(/\s+/)[0]},`,
        '',
        `Thank you for your order${orderNumber ? ' ' + orderNumber : ''}. It is confirmed.`,
        '',
        ...list.map((i) => `- ${Number(i.quantity) || 1} x ${i.name}  ${money((Number(i.price) || 0) * (Number(i.quantity) || 1))}`),
        '',
        `Delivery (${zoneLabel}): ${fee > 0 ? money(fee) : 'FREE'}`,
        `Total paid: ${money(grandTotal)}`,
        '',
        `View your order: ${orderUrl}`,
      ].join('\n'),
    });
    if (error) {
      console.error('[order-confirmation-email] Resend error:', error.message || error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[order-confirmation-email] failed:', err.message);
    return false;
  }
};

module.exports = {
  sendOrderReviewEmail, sendOrderConfirmationEmail,
  renderReviewEmail, renderConfirmationEmail, ordersUrl,
};
