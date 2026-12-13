const { Resend } = require('resend');
const resend = new Resend(process.env.RESEND_API_KEY);
// Same light-blue & white theme and layout as subscriberEmail.js / orderEmail.js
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
const escapeHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const SITE = () => (process.env.CLIENT_URL || 'https://plugwalk.co').replace(/\/+$/, '');
const renderStaffWelcomeEmail = ({ name, couponCode, commissionPct, dashboardUrl }) => {
  const base  = SITE();
  const first = escapeHtml(String(name || '').trim().split(/\s+/)[0] || 'there');
  const pct   = Number(commissionPct) || 10;
  const p = (html) =>
    `<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${THEME.body};">${html}</p>`;
  const codeBlock = couponCode
    ? `${p(`As part of the team, you also get your own coupon code. Share it with friends and followers, and you earn <strong>${pct}%</strong> commission on every order placed with it.`)}
      <div style="border:2px dashed ${THEME.accent};padding:16px;text-align:center;margin:0 0 14px;color:${THEME.heading};font-size:13px;letter-spacing:2px;text-transform:uppercase;">
        Your coupon code<br>
        <strong style="font-size:24px;letter-spacing:4px;">${escapeHtml(couponCode)}</strong>
      </div>`
    : '';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>Welcome to the Plug Walk team</title>
</head>
<body style="margin:0;padding:0;background:${THEME.pageBg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">You're now part of the Plug Walk team.${couponCode ? ' Your staff access and coupon code are inside.' : ' Your staff access is ready.'}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${THEME.pageBg};">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid ${THEME.border};">
    <tr><td align="center" style="background:${THEME.accent};padding:28px 24px;">
      <img src="${base}/plugwalk.jpg" width="48" height="48" alt="" style="display:block;border-radius:50%;margin:0 auto 12px;">
      <div style="font-family:${FONT};font-size:14px;font-weight:600;letter-spacing:6px;color:${THEME.onAccent};text-transform:uppercase;">Plug Walk</div>
    </td></tr>
    <tr><td style="padding:40px 40px 8px;font-family:${FONT};">
      <div style="font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.accentText};margin-bottom:10px;">Welcome to the team</div>
      <h1 style="margin:0 0 22px;font-size:26px;line-height:1.25;font-weight:700;color:${THEME.heading};">You're part of the Plug Walk community</h1>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${THEME.body};">Hi ${first},</p>
      ${p("Welcome aboard. You've been added to the Plug Walk team, and we're glad to have you with us.")}
      ${p('Sign in with this email address to open your staff dashboard. There you can see incoming orders, mark them as packed once they are ready, and follow your own sales.')}
      ${codeBlock}
    </td></tr>
    <tr><td align="center" style="padding:14px 40px 8px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td align="center" bgcolor="${THEME.accent}" style="background:${THEME.accent};">
          <a href="${escapeHtml(dashboardUrl)}" style="display:inline-block;padding:16px 40px;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:${THEME.onAccent};text-decoration:none;">Open staff dashboard &rarr;</a>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:22px 40px 36px;font-family:${FONT};">
      <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:${THEME.muted};">If you're already signed in, log out and back in so your new access shows up. If you weren't expecting this email, just reply and let us know.</p>
      <p style="margin:0;font-size:12px;line-height:1.6;color:${THEME.faint};">If the button doesn't work, copy and paste this link into your browser:<br><a href="${escapeHtml(dashboardUrl)}" style="color:${THEME.accentText};word-break:break-all;">${escapeHtml(dashboardUrl)}</a></p>
    </td></tr>
    <tr><td align="center" style="background:${THEME.accent};padding:18px 24px;font-family:${FONT};">
      <p style="margin:0 0 4px;font-size:11px;letter-spacing:1px;color:${THEME.onAccent};">&copy; ${new Date().getFullYear()} Plug Walk &middot; Nairobi, Kenya</p>
      <p style="margin:0;font-size:11px;color:${THEME.onAccent};">You're receiving this because you were added to the Plug Walk team.</p>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
};
/**
 * Welcome email for new staff. Never throws; resolves true if sent.
 * { email, name, couponCode, commissionPct }
 */
const sendStaffWelcomeEmail = async ({ email, name, couponCode, commissionPct }) => {
  try {
    const to = String(email || '').trim();
    if (!to.includes('@')) return false;
    const dashboardUrl = `${SITE()}/#/admin`;
    const first = String(name || 'there').trim().split(/\s+/)[0];
    const { error } = await resend.emails.send({
      from:    `Plug Walk Studio <${process.env.EMAIL_FROM}>`,
      to,
      subject: 'Welcome to the Plug Walk team',
      html:    renderStaffWelcomeEmail({ name, couponCode, commissionPct, dashboardUrl }),
      text: [
        `Hi ${first},`,
        '',
        "Welcome aboard. You've been added to the Plug Walk team.",
        'Sign in with this email address to open your staff dashboard, see incoming orders, mark them as packed and follow your own sales.',
        '',
        couponCode ? `Your coupon code: ${couponCode} (you earn ${Number(commissionPct) || 10}% commission on every order placed with it).` : '',
        couponCode ? '' : null,
        `Open your dashboard: ${dashboardUrl}`,
        '',
        "If you're already signed in, log out and back in so your new access shows up.",
      ].filter((l) => l !== null).join('\n'),
    });
    if (error) {
      console.error('[staff-welcome-email] Resend error:', error.message || error);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[staff-welcome-email] failed:', err.message);
    return false;
  }
};
module.exports = { sendStaffWelcomeEmail, renderStaffWelcomeEmail };