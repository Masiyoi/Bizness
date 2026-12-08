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
module.exports = { sendSubscriberWelcomeEmail };