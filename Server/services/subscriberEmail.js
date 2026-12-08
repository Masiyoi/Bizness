const { Resend } = require('resend');
const resend = new Resend(process.env.RESEND_API_KEY);
// Light-blue & white theme. Layout mirrors renderEmail in authController.js.
const THEME = {
  accent:     '#5bc0eb',  // header, button, footer backgrounds
  onAccent:   '#ffffff',  // text on those surfaces
  accentText: '#2b9ac9',  // eyebrow + link text on white (deeper blue so it stays readable)
  pageBg:     '#eaf6fc',
  border:     '#d4ecf8',
  heading:    '#0b2a3c',
  body:       '#222222',
  muted:      '#5f7380',
  faint:      '#8aa0ad',
};
const escapeHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const renderEmail = ({ preheader, eyebrow, heading, name, paragraphs, buttonLabel, buttonUrl, note }) => {
  const base = process.env.CLIENT_URL || 'https://plugwalk.co';
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
  const first = escapeHtml(String(name || '').trim().split(/\s+/)[0] || 'there');
  const body = paragraphs.map((p) =>
    `<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${THEME.body};">${p}</p>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background:${THEME.pageBg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${THEME.pageBg};">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid ${THEME.border};">
    <tr><td align="center" style="background:${THEME.accent};padding:28px 24px;">
      <img src="${base}/plugwalk.jpg" width="48" height="48" alt="" style="display:block;border-radius:50%;margin:0 auto 12px;">
      <div style="font-family:${font};font-size:14px;font-weight:600;letter-spacing:6px;color:${THEME.onAccent};text-transform:uppercase;">Plug Walk</div>
    </td></tr>
    <tr><td style="padding:40px 40px 8px;font-family:${font};">
      <div style="font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.accentText};margin-bottom:10px;">${escapeHtml(eyebrow)}</div>
      <h1 style="margin:0 0 22px;font-size:26px;line-height:1.25;font-weight:700;color:${THEME.heading};">${escapeHtml(heading)}</h1>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${THEME.body};">Hi ${first},</p>
      ${body}
    </td></tr>
    <tr><td align="center" style="padding:14px 40px 8px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td align="center" bgcolor="${THEME.accent}" style="background:${THEME.accent};">
          <a href="${buttonUrl}" style="display:inline-block;padding:16px 40px;font-family:${font};font-size:12px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.onAccent};text-decoration:none;">${escapeHtml(buttonLabel)} &rarr;</a>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:22px 40px 36px;font-family:${font};">
      <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:${THEME.muted};">${note}</p>
      <p style="margin:0;font-size:12px;line-height:1.6;color:${THEME.faint};">If the button doesn't work, copy and paste this link into your browser:<br><a href="${buttonUrl}" style="color:${THEME.accentText};word-break:break-all;">${buttonUrl}</a></p>
    </td></tr>
    <tr><td align="center" style="background:${THEME.accent};padding:18px 24px;font-family:${font};">
      <p style="margin:0;font-size:11px;letter-spacing:1px;color:${THEME.onAccent};">&copy; ${new Date().getFullYear()} Plug Walk &middot; Nairobi, Kenya</p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
};
// Auto-reply sent when someone joins the newsletter from the footer.
const sendSubscriberWelcomeEmail = async (email) => {
  const base = process.env.CLIENT_URL || 'https://plugwalk.co';
  await resend.emails.send({
    from:    `Plug Walk Studio <${process.env.EMAIL_FROM}>`,
    to:      email,
    subject: "You're on the Plug Walk list",
    html: renderEmail({
      preheader:   'Thanks for subscribing. New drops and offers are on the way.',
      eyebrow:     'Welcome',
      heading:     "You're on the list",
      name:        '',
      paragraphs:  [
        "Thanks for subscribing to the Plug Walk newsletter. You'll be the first to hear about new drops, restocks and offers on footwear and streetwear.",
        'Make your move. We bring the access.',
      ],
      buttonLabel: 'Shop now',
      buttonUrl:   base,
      note:        "You're receiving this because this email address was used to join the Plug Walk newsletter. If that wasn't you, you can safely ignore this email.",
    }),
    text: `Hi there,\n\nThanks for subscribing to the Plug Walk newsletter. You'll be the first to hear about new drops, restocks and offers.\n\nShop now: ${base}\n\nIf you didn't sign up, ignore this email.`,
  });
};
// ---------------------------------------------------------------------------
// Campaign emails: admin-composed product drops and offers
// ---------------------------------------------------------------------------
const CAMPAIGN_FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const money = (n) => 'KSh ' + Number(n).toLocaleString('en-KE');

const productCell = (p) => `
<td width="50%" valign="top" style="padding:8px;">
  <a href="${escapeHtml(p.url)}" style="text-decoration:none;display:block;">
    ${p.image ? `<img src="${escapeHtml(p.image)}" width="240" alt="${escapeHtml(p.name)}" style="display:block;width:100%;height:auto;border:0;">` : ''}
    <div style="padding-top:10px;font-family:${CAMPAIGN_FONT};font-size:14px;font-weight:600;color:${THEME.heading};">${escapeHtml(p.name)}</div>
    <div style="font-family:${CAMPAIGN_FONT};font-size:14px;color:${THEME.accentText};">
      ${p.salePrice ? `<s style="color:${THEME.faint};">${money(p.price)}</s> &nbsp;${money(p.salePrice)}` : money(p.price)}
    </div>
  </a>
</td>`;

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
  // Must be a public URL; email clients can't reach localhost. Override with EMAIL_ASSET_URL if needed.
  const assets = (process.env.EMAIL_ASSET_URL || 'https://plugwalk.co').replace(/\/+$/, '');
  const cells = SOCIALS.map((s) =>
    `<td style="padding:0 7px;"><a href="${escapeHtml(s.href)}" style="text-decoration:none;"><img src="${assets}/email-icons/${s.key}.png" width="24" height="24" alt="${s.alt}" style="display:block;border:0;width:24px;height:24px;"></a></td>`
  ).join('');
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:24px auto 0;"><tr>${cells}</tr></table>`;
};

// Admin-uploaded image or video. Video = still frame + "Watch video" button (email apps can't play video inline).
const mediaRow = (m) => `
<tr><td style="padding:0 24px 18px;">
  <a href="${escapeHtml(m.href)}" style="text-decoration:none;display:block;">
    <img src="${escapeHtml(m.image)}" width="512" alt="${escapeHtml(m.caption || 'Plug Walk')}" style="display:block;width:100%;height:auto;border:0;">
  </a>
  ${m.caption ? `<p style="margin:10px 0 0;font-family:${CAMPAIGN_FONT};font-size:14px;line-height:1.5;color:${THEME.body};">${escapeHtml(m.caption)}</p>` : ''}
  ${m.type === 'video' ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:12px auto 0;"><tr><td align="center" bgcolor="${THEME.heading}" style="background:${THEME.heading};"><a href="${escapeHtml(m.watchHref)}" style="display:inline-block;padding:12px 28px;font-family:${CAMPAIGN_FONT};font-size:12px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#ffffff;text-decoration:none;">&#9654; Watch video</a></td></tr></table>` : ''}
</td></tr>`;

const productGrid = (products) => {
  const rows = [];
  for (let i = 0; i < products.length; i += 2) {
    const pair = products.slice(i, i + 2);
    rows.push(`<tr>${pair.map(productCell).join('')}${pair.length === 1 ? '<td width="50%"></td>' : ''}</tr>`);
  }
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows.join('')}</table>`;
};

const renderCampaignEmail = ({ preheader, eyebrow, heading, intro, products = [], media = [], offer, buttonLabel, buttonUrl, unsubscribeUrl }) => {
  const base = process.env.CLIENT_URL || 'https://plugwalk.co';
  const font = CAMPAIGN_FONT;
  const introHtml = escapeHtml(intro || '').replace(/\n/g, '<br>');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background:${THEME.pageBg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader || '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${THEME.pageBg};">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid ${THEME.border};">
    <tr><td align="center" style="background:${THEME.accent};padding:28px 24px;">
      <img src="${base}/plugwalk.jpg" width="48" height="48" alt="" style="display:block;border-radius:50%;margin:0 auto 12px;">
      <div style="font-family:${font};font-size:14px;font-weight:600;letter-spacing:6px;color:${THEME.onAccent};text-transform:uppercase;">Plug Walk</div>
    </td></tr>
    <tr><td style="padding:36px 32px 12px;font-family:${font};">
      <div style="font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.accentText};margin-bottom:10px;">${escapeHtml(eyebrow)}</div>
      <h1 style="margin:0 0 16px;font-size:26px;line-height:1.25;font-weight:700;color:${THEME.heading};">${escapeHtml(heading)}</h1>
      ${introHtml ? `<p style="margin:0 0 18px;font-size:15px;line-height:1.7;color:${THEME.body};">${introHtml}</p>` : ''}
      ${offer ? `<div style="border:2px dashed ${THEME.accent};padding:16px;text-align:center;margin:0 0 12px;color:${THEME.heading};font-size:15px;line-height:1.5;">
        ${offer.text ? escapeHtml(offer.text) : ''}${offer.text && offer.code ? '<br>' : ''}${offer.code ? `<strong style="font-size:22px;letter-spacing:3px;">${escapeHtml(offer.code)}</strong>` : ''}
      </div>` : ''}
    </td></tr>
    ${media.map(mediaRow).join('')}
    ${products.length ? `<tr><td style="padding:0 24px;">${productGrid(products)}</td></tr>` : ''}
    <tr><td align="center" style="padding:24px 32px 32px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td align="center" bgcolor="${THEME.accent}" style="background:${THEME.accent};">
          <a href="${escapeHtml(buttonUrl || base)}" style="display:inline-block;padding:16px 40px;font-family:${font};font-size:12px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.onAccent};text-decoration:none;">${escapeHtml(buttonLabel || 'Shop now')} &rarr;</a>
        </td>
      </tr></table>
      ${socialRow()}
    </td></tr>
    <tr><td align="center" style="background:${THEME.accent};padding:18px 24px;font-family:${font};">
      <p style="margin:0 0 6px;font-size:11px;letter-spacing:1px;color:${THEME.onAccent};">&copy; ${new Date().getFullYear()} Plug Walk &middot; Nairobi, Kenya</p>
      <p style="margin:0;font-size:11px;color:${THEME.onAccent};">You're receiving this because you joined the Plug Walk newsletter. <a href="${escapeHtml(unsubscribeUrl || '#')}" style="color:${THEME.onAccent};text-decoration:underline;">Unsubscribe</a></p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
};

// Sends to everyone in batches of 100 (Resend batch limit). Returns { sent, failed }.
const sendCampaign = async (subject, content, subscribers) => {
  const api = (process.env.API_URL || 'https://bizness.onrender.com').replace(/\/+$/, '');
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < subscribers.length; i += 100) {
    const chunk = subscribers.slice(i, i + 100);
    const payload = chunk.map((s) => {
      const unsub = `${api}/api/subscribers/unsubscribe?token=${s.unsubscribe_token}`;
      return {
        from:    `Plug Walk Studio <${process.env.EMAIL_FROM}>`,
        to:      s.email,
        subject,
        html:    renderCampaignEmail({ ...content, unsubscribeUrl: unsub }),
        headers: {
          'List-Unsubscribe':      `<${unsub}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
      };
    });
    try {
      const { error } = await resend.batch.send(payload);
      if (error) {
        failed += chunk.length;
        console.error('[CAMPAIGN] batch error:', error.message || error);
      } else {
        sent += chunk.length;
      }
    } catch (err) {
      failed += chunk.length;
      console.error('[CAMPAIGN] batch threw:', err.message);
    }
    await new Promise((r) => setTimeout(r, 600)); // stay under Resend's rate limit
  }
  return { sent, failed };
};

// One-off test send to a single address (the unsubscribe link is inert).
const sendCampaignTest = async (subject, content, to) => {
  const { error } = await resend.emails.send({
    from:    `Plug Walk Studio <${process.env.EMAIL_FROM}>`,
    to,
    subject: `[TEST] ${subject}`,
    html:    renderCampaignEmail({ ...content, unsubscribeUrl: '#' }),
  });
  if (error) throw new Error(error.message || 'Resend rejected the test email.');
};

module.exports = { sendSubscriberWelcomeEmail, renderCampaignEmail, sendCampaign, sendCampaignTest };