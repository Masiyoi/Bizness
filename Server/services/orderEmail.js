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
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${THEME.body};">Thanks for shopping with Plug Walk.${orderNumber ? ` Your order <strong>${escapeHtml(orderNumber)}</strong> is confirmed.` : ' Your order is confirmed.'}</p>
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
    if (!to || !to.includes('@')) return;

    const list = Array.isArray(items) ? items : [];
    const reviewUrl = ordersUrl(orderNumber);
    const { error } = await resend.emails.send({
      from:    `Plug Walk Studio <${process.env.EMAIL_FROM}>`,
      to,
      subject: orderNumber ? `Tell us what you think of order ${orderNumber}` : 'Tell us what you think of your order',
      html:    renderReviewEmail({ name: first, orderNumber, items: list, reviewUrl }),
      text:    `Hi ${String(first || 'there').trim().split(/\s+/)[0]},\n\nThanks for shopping with Plug Walk. Once you've tried your order${orderNumber ? ' ' + orderNumber : ''}, we'd love your review:\n\n${reviewUrl}\n\nSign in if asked, then tap Review next to any item.`,
    });
    if (error) console.error('[order-review-email] Resend error:', error.message || error);
  } catch (err) {
    console.error('[order-review-email] failed:', err.message);
  }
};

module.exports = { sendOrderReviewEmail, renderReviewEmail, ordersUrl };
