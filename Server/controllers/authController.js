const db         = require('../config/db');
const bcrypt     = require('bcryptjs');
const jwt        = require('jsonwebtoken');
const { validationResult } = require('express-validator');
const { OAuth2Client } = require('google-auth-library');
const { Resend } = require('resend');
const crypto     = require('crypto');
const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
const { registerMember } = require('./membersController');
const { logActivity } = require('../services/activityLogger');
// Render's free tier permanently blocks outbound SMTP ports (25/465/587),
// so we send email over Resend's HTTPS API instead of Nodemailer/SMTP.
const resend = new Resend(process.env.RESEND_API_KEY);
// Generates a unique 8-char referral code for a new user. Retries on the
// rare collision (unique constraint on users.referral_code).
const generateReferralCode = async () => {
  for (let i = 0; i < 5; i++) {
    const code = crypto.randomBytes(4).toString('hex').toUpperCase();
    const { rows } = await db.query('SELECT 1 FROM users WHERE referral_code = $1', [code]);
    if (!rows.length) return code;
  }
  throw new Error('Could not generate a unique referral code');
};
// â”€â”€ Constants â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES     = 30;
const MAX_EMAIL_LENGTH    = 254;   // RFC 5321
const MAX_PASSWORD_LENGTH = 128;
const MIN_PASSWORD_LENGTH = 8;
const MAX_NAME_LENGTH     = 100;
const RECAPTCHA_MIN_SCORE = 0.5;
const RESET_TOKEN_EXPIRY_MINUTES = 30
// â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const generateToken = (userId, role) =>
  jwt.sign({ id: userId, role }, process.env.JWT_SECRET, { expiresIn: '7d' });
const escapeHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// Shared transactional-email layout (table-based + inline styles so it renders
// in Gmail/Outlook/Apple Mail). `paragraphs` and `note` are trusted HTML we
// write ourselves; anything user-supplied goes through escapeHtml.
const renderEmail = ({ preheader, eyebrow, heading, name, paragraphs, buttonLabel, buttonUrl, note }) => {
  const base = process.env.CLIENT_URL || 'https://plugwalk.co';
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
  const first = escapeHtml(String(name || '').trim().split(/\s+/)[0] || 'there');
  const body = paragraphs.map((p) =>
    `<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:#222222;">${p}</p>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f4;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f4f4;">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid #e5e5e5;">
    <tr><td align="center" style="background:#000000;padding:28px 24px;">
      <img src="${base}/plugwalk.jpg" width="48" height="48" alt="" style="display:block;border-radius:50%;margin:0 auto 12px;">
      <div style="font-family:${font};font-size:14px;font-weight:600;letter-spacing:6px;color:#ffffff;text-transform:uppercase;">Plug Walk</div>
    </td></tr>
    <tr><td style="padding:40px 40px 8px;font-family:${font};">
      <div style="font-size:11px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#888888;margin-bottom:10px;">${escapeHtml(eyebrow)}</div>
      <h1 style="margin:0 0 22px;font-size:26px;line-height:1.25;font-weight:700;color:#000000;">${escapeHtml(heading)}</h1>
      <p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:#222222;">Hi ${first},</p>
      ${body}
    </td></tr>
    <tr><td align="center" style="padding:14px 40px 8px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
        <td align="center" bgcolor="#000000" style="background:#000000;">
          <a href="${buttonUrl}" style="display:inline-block;padding:16px 40px;font-family:${font};font-size:12px;font-weight:700;letter-spacing:3px;text-transform:uppercase;color:#ffffff;text-decoration:none;">${escapeHtml(buttonLabel)} &rarr;</a>
        </td>
      </tr></table>
    </td></tr>
    <tr><td style="padding:22px 40px 36px;font-family:${font};">
      <p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#666666;">${note}</p>
      <p style="margin:0;font-size:12px;line-height:1.6;color:#999999;">If the button doesn't work, copy and paste this link into your browser:<br><a href="${buttonUrl}" style="color:#000000;word-break:break-all;">${buttonUrl}</a></p>
    </td></tr>
    <tr><td align="center" style="background:#000000;border-top:1px solid #000000;padding:18px 24px;font-family:${font};">
  <p style="margin:0;font-size:11px;letter-spacing:1px;color:#ffffff;">&copy; ${new Date().getFullYear()} Plug Walk &middot; Nairobi, Kenya</p>
</td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
};
const sendPasswordResetEmail = async (email, fullName, token) => {
  const resetUrl = `${process.env.CLIENT_URL}/#/reset-password/${token}`;
  await resend.emails.send({
    from:    `Plug Walk Studio <${process.env.EMAIL_FROM}>`,
    to:      email,
    subject: 'Reset your Plug Walk Studio password',
    html: renderEmail({
      preheader:   `Your password reset link expires in ${RESET_TOKEN_EXPIRY_MINUTES} minutes.`,
      eyebrow:     'Password reset',
      heading:     'Reset your password',
      name:        fullName,
      paragraphs:  ['We received a request to reset the password on your Plug Walk account. Tap the button below to choose a new one.'],
      buttonLabel: 'Reset password',
      buttonUrl:   resetUrl,
      note:        `This link expires in <strong>${RESET_TOKEN_EXPIRY_MINUTES} minutes</strong>. If you didn't request this, you can safely ignore this email &mdash; your password won't change unless you use the link.`,
    }),
    text: `Hi ${String(fullName || '').trim().split(/\s+/)[0] || 'there'},\n\nReset your Plug Walk password using this link (valid for ${RESET_TOKEN_EXPIRY_MINUTES} minutes):\n${resetUrl}\n\nIf you didn't request this, ignore this email.`,
  });
};
const _oldSendPasswordResetEmail = async (email, fullName, token) => {
  const resetUrl = `${process.env.CLIENT_URL}/#/reset-password/${token}`;
  await resend.emails.send({
    from:    `Plug Walk Studio <${process.env.EMAIL_FROM}>`,
    to:      email,
    subject: 'Reset your Plug Walk Studio password',
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:auto;background:#0D1B3E;border-radius:12px;overflow:hidden;">
        <div style="padding:28px 36px;text-align:center;">
          <h1 style="color:#C8A951;margin:0;font-size:24px;font-family:'Georgia',serif;">Plug Walk Studio</h1>
        </div>
        <div style="padding:32px 36px;background:#fff;">
          <h2 style="color:#0D1B3E;margin:0 0 12px;font-size:20px;">Hi ${fullName} ðŸ‘‹</h2>
          <p style="color:#333;font-size:15px;line-height:1.6;margin:0 0 10px;">
            We received a request to reset your password. Click the button below to choose a new one.
          </p>
          <p style="color:#999;font-size:13px;margin:0 0 28px;">
            This link expires in <strong>${RESET_TOKEN_EXPIRY_MINUTES} minutes</strong>.
          </p>
          <div style="text-align:center;margin-bottom:28px;">
            <a href="${resetUrl}"
               style="display:inline-block;background:#C8A951;color:#0D1B3E;text-decoration:none;
                      padding:14px 36px;border-radius:40px;font-weight:700;font-size:15px;">
              Reset My Password â†’
            </a>
          </div>
          <p style="color:#999;font-size:12px;text-align:center;line-height:1.6;">
            If you didn't request this, you can safely ignore this email.<br/>
            Your password will <strong>not</strong> change unless you click the link above.
          </p>
        </div>
        <div style="background:#152348;padding:16px 36px;text-align:center;">
          <p style="color:rgba(255,255,255,0.35);font-size:11px;margin:0;">@ 2026 Plug Walk Studio · Kenya's Premium Store</p>
        </div>
      </div>
    `,
  });
};
// Constant-time string comparison to prevent timing attacks
const safeCompare = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) {
    // Still do a comparison to avoid timing differences
    crypto.timingSafeEqual(Buffer.from(a), Buffer.from(a));
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
};
// â”€â”€ reCAPTCHA v3 verification â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const verifyRecaptcha = async (token) => {
  if (!token) return false;
  try {
    const params = new URLSearchParams({
      secret:   process.env.RECAPTCHA_SECRET_KEY,
      response: token,
    });
    const res  = await fetch(`https://www.google.com/recaptcha/api/siteverify`, {
      method: 'POST',
      body:   params,
    });
    const data = await res.json();
    // data.score is 0.0â€“1.0; 1.0 = very likely human
    return data.success && data.score >= RECAPTCHA_MIN_SCORE;
  } catch {
    return false;
  }
};
// â”€â”€ Account lockout helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const recordFailedLogin = async (userId) => {
  await db.query(
    `UPDATE users
     SET failed_login_attempts = failed_login_attempts + 1,
         last_failed_at = NOW(),
         locked_until = CASE
           WHEN failed_login_attempts + 1 >= $1
           THEN NOW() + INTERVAL '${LOCKOUT_MINUTES} minutes'
           ELSE locked_until
         END
     WHERE id = $2`,
    [MAX_FAILED_ATTEMPTS, userId]
  );
};
const clearFailedLogins = async (userId) => {
  await db.query(
    `UPDATE users
     SET failed_login_attempts = 0,
         locked_until = NULL,
         last_failed_at = NULL
     WHERE id = $1`,
    [userId]
  );
};
const isAccountLocked = (user) => {
  if (!user.locked_until) return false;
  return new Date(user.locked_until) > new Date();
};
// â”€â”€ Verification email â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const sendVerificationEmail = async (email, fullName, token) => {
  const verifyUrl = `${process.env.CLIENT_URL}/#/verify-email/${token}`;
  await resend.emails.send({
    from:    `Plug Walk Studio <${process.env.EMAIL_FROM}>`,
    to:      email,
    subject: 'Verify your Plug Walk Studio account',
    html: renderEmail({
      preheader:   'Confirm your email to activate your Plug Walk account.',
      eyebrow:     'Welcome',
      heading:     'Verify your email',
      name:        fullName,
      paragraphs:  ['Thank you for joining Plug Walk. Confirm your email address to activate your account and start shopping.'],
      buttonLabel: 'Verify email',
      buttonUrl:   verifyUrl,
      note:        `This link expires in <strong>24 hours</strong>. If you didn't create an account, you can safely ignore this email.`,
    }),
    text: `Hi ${String(fullName || '').trim().split(/\s+/)[0] || 'there'},\n\nThank you for joining Plug Walk. Confirm your email address to activate your account and start shopping:\n${verifyUrl}\n\nIf you didn't sign up, ignore this email.`,
  });
};
const _oldSendVerificationEmail = async (email, fullName, token) => {
  const verifyUrl = `${process.env.CLIENT_URL}/#/verify-email/${token}`;
  await resend.emails.send({
    from:    `Plug Walk Studio <${process.env.EMAIL_FROM}>`,
    to:      email,
    subject: 'Verify your Plug Walk Studio account',
    html: `
      <div style="font-family:sans-serif;max-width:560px;margin:auto;background:#0D1B3E;border-radius:12px;overflow:hidden;">
        <div style="padding:28px 36px;text-align:center;">
          <h1 style="color:#C8A951;margin:0;font-size:24px;">Plug Walk Studio</h1>
        </div>
        <div style="padding:32px 36px;background:#fff;">
          <h2 style="color:#0D1B3E;margin:0 0 12px;">Hi ${fullName} ðŸ‘‹</h2>
          <p style="color:#333;font-size:15px;line-height:1.6;margin:0 0 28px;">
            Click below to verify your email and activate your account.
          </p>
          <div style="text-align:center;margin-bottom:28px;">
            <a href="${verifyUrl}"
               style="display:inline-block;background:#C8A951;color:#0D1B3E;text-decoration:none;
                      padding:14px 36px;border-radius:40px;font-weight:700;font-size:15px;">
              Verify My Email â†’
            </a>
          </div>
          <p style="color:#999;font-size:12px;text-align:center;">
            Link expires in <strong>24 hours</strong>. Ignore if you didn't sign up.
          </p>
        </div>
      </div>
    `,
  });
};
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// REGISTER
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
exports.registerBuyer = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  const { full_name, email, password, recaptchaToken, referral_code } = req.body;
  // â”€â”€ Character limits â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  if (!full_name || full_name.trim().length > MAX_NAME_LENGTH)
    return res.status(400).json({ msg: `Name must be under ${MAX_NAME_LENGTH} characters.` });
  if (!email || email.length > MAX_EMAIL_LENGTH)
    return res.status(400).json({ msg: 'Invalid email address.' });
  if (!password || password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH)
    return res.status(400).json({ msg: `Password must be ${MIN_PASSWORD_LENGTH}â€“${MAX_PASSWORD_LENGTH} characters.` });
  // â”€â”€ reCAPTCHA â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const captchaOk = await verifyRecaptcha(recaptchaToken);
  if (!captchaOk)
    return res.status(400).json({ msg: 'reCAPTCHA verification failed. Please try again.' });
  try {
    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email.toLowerCase()]);
    if (existing.rows.length > 0)
      return res.status(400).json({ msg: 'An account with this email already exists.' });
    // Resolve referrer (if a referral code was provided) before creating the
    // account. Invalid/unknown codes are silently ignored â€” referral isn't
    // required for signup, and we never reveal whether a code was valid.
    let referredBy = null;
    if (referral_code && typeof referral_code === 'string') {
      const { rows: [referrer] } = await db.query(
        'SELECT id FROM users WHERE referral_code = $1',
        [referral_code.trim().toUpperCase()]
      );
      if (referrer) referredBy = referrer.id;
    }
    const salt          = await bcrypt.genSalt(12);
    const password_hash = await bcrypt.hash(password, salt);
    const verToken      = crypto.randomBytes(32).toString('hex');
    const verExpiry     = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const ownReferralCode = await generateReferralCode();
    try {
      await sendVerificationEmail(email, full_name.trim(), verToken);
    } catch (emailErr) {
      console.error('Email send error:', emailErr.message);
      return res.status(500).json({ msg: 'Could not send verification email. Please try again.' });
    }
    await db.query(
      `INSERT INTO users (full_name, email, password_hash, verification_token, verification_token_expiry, is_verified, referral_code, referred_by)
       VALUES ($1, $2, $3, $4, $5, FALSE, $6, $7)`,
      [full_name.trim(), email.toLowerCase(), password_hash, verToken, verExpiry, ownReferralCode, referredBy]
    );
    logActivity({ userId: null, eventType: 'user_registered', metadata: { email: email.toLowerCase() } }).catch(() => {});
    return res.status(201).json({
      msg: `Verification link sent to ${email}. Check your inbox.`,
    });
  } catch (err) {
    console.error('Register error:', err.message);
    return res.status(500).json({ msg: 'Server error. Please try again.' });
  }
};
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// LOGIN
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
exports.loginUser = async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });
  const { email, password, recaptchaToken } = req.body;
  // â”€â”€ Character limits â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  if (!email || email.length > MAX_EMAIL_LENGTH)
    return res.status(400).json({ msg: 'Invalid email address.' });
  if (!password || password.length > MAX_PASSWORD_LENGTH)
    return res.status(400).json({ msg: 'Invalid credentials.' });
  // â”€â”€ reCAPTCHA â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  const captchaOk = await verifyRecaptcha(recaptchaToken);
  if (!captchaOk)
    return res.status(400).json({ msg: 'reCAPTCHA verification failed. Please try again.' });
  try {
    const result = await db.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
    // Generic message â€” don't reveal whether email exists
    if (result.rows.length === 0) {
      // Still run a fake bcrypt to prevent timing attacks
      await bcrypt.compare(password, '$2b$12$invalidhashpadding000000000000000000000000000000000000');
      return res.status(400).json({ msg: 'Invalid email or password.' });
    }
    const user = result.rows[0];
    // â”€â”€ Lockout check â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    if (isAccountLocked(user)) {
      const lockedUntil = new Date(user.locked_until);
      const minutesLeft = Math.ceil((lockedUntil - new Date()) / 60000);
      return res.status(423).json({
        msg: `Account temporarily locked. Try again in ${minutesLeft} minute${minutesLeft !== 1 ? 's' : ''}.`,
        locked: true,
        lockedUntil: lockedUntil.toISOString(),
      });
    }
    if (!user.password_hash)
      return res.status(400).json({ msg: 'This account uses Google Sign-In. Please log in with Google.' });
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      await recordFailedLogin(user.id);
      // How many attempts remain before lockout
      const attemptsLeft = MAX_FAILED_ATTEMPTS - (user.failed_login_attempts + 1);
      const msg = attemptsLeft <= 0
        ? `Too many failed attempts. Account locked for ${LOCKOUT_MINUTES} minutes.`
        : `Invalid email or password. ${attemptsLeft} attempt${attemptsLeft !== 1 ? 's' : ''} remaining.`;
      return res.status(400).json({ msg });
    }
    if (!user.is_verified)
      return res.status(403).json({
        msg: 'Please verify your email before logging in.',
        unverified: true,
      });
    // â”€â”€ Success â€” clear failed attempts â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
    await clearFailedLogins(user.id);
    logActivity({ userId: user.id, eventType: 'login', metadata: { method: 'password' }, req }).catch(() => {});
    const token = generateToken(user.id, user.role);
    res.cookie('token', token, {
      httpOnly: true,
      secure:   true,
      sameSite: 'none',
      // Once frontend and API share the lukuprime.shop domain family, this
      // makes the cookie first-party everywhere under it â€” sidesteps
      // Brave/Safari third-party-cookie blocking entirely, rather than
      // relying on SameSite=None (which those browsers can still block).
      domain:   '.plugwalk.co',
      maxAge:   7 * 24 * 60 * 60 * 1000,
    });
    return res.json({
      token,
      user: {
        id:              user.id,
        full_name:       user.full_name,
        email:           user.email,
        is_verified:     user.is_verified,
        role:            user.role,
        profile_picture: user.profile_picture,
        avatar_type:     user.avatar_type,
        avatar_color:    user.avatar_color,
      },
    });
  } catch (err) {
    console.error('Login error:', err.message);
    return res.status(500).json({ msg: 'Server error. Please try again.' });
  }
};
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// GOOGLE AUTH  (unchanged â€” Google handles its own bot protection)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
exports.googleAuth = async (req, res) => {
  const { credential, referral_code } = req.body;
  if (!credential) return res.status(400).json({ msg: 'Google credential is required.' });
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken:  credential,
      audience: process.env.GOOGLE_CLIENT_ID,
    });
    const payload = ticket.getPayload();
    if (payload.aud !== process.env.GOOGLE_CLIENT_ID)
      return res.status(401).json({ msg: 'Invalid Google token audience.' });
    const { sub: google_id, email, name: full_name, picture } = payload;
    let result = await db.query(
      'SELECT * FROM users WHERE google_id = $1 OR email = $2',
      [google_id, email.toLowerCase()]
    );
    let user;
    if (result.rows.length > 0) {
      user = result.rows[0];
      if (!user.google_id) {
        await db.query('UPDATE users SET google_id = $1, is_verified = TRUE WHERE id = $2', [google_id, user.id]);
        user.google_id = google_id; user.is_verified = true;
      }
    } else {
      let referredBy = null;
      if (referral_code && typeof referral_code === 'string') {
        const { rows: [referrer] } = await db.query(
          'SELECT id FROM users WHERE referral_code = $1',
          [referral_code.trim().toUpperCase()]
        );
        if (referrer) referredBy = referrer.id;
      }
      const ownReferralCode = await generateReferralCode();
      const newUser = await db.query(
        `INSERT INTO users (full_name, email, google_id, is_verified, profile_picture, referral_code, referred_by)
         VALUES ($1, $2, $3, TRUE, $4, $5, $6) RETURNING id, full_name, email, is_verified, role, profile_picture, avatar_type, avatar_color`,
        [full_name, email.toLowerCase(), google_id, picture, ownReferralCode, referredBy]
      );
      user = newUser.rows[0];
      try {
        await registerMember(user.id);
      } catch (memberErr) {
        console.error('registerMember error (googleAuth):', memberErr.message);
      }
    }
    const token = generateToken(user.id, user.role);
    res.cookie('token', token, { httpOnly:true, secure:true, sameSite:'none', domain:   '.plugwalk.co', maxAge:7*24*60*60*1000 });
    return res.json({ token, user: { id:user.id, full_name:user.full_name, email:user.email, is_verified:user.is_verified, role:user.role, profile_picture:user.profile_picture, avatar_type:user.avatar_type, avatar_color:user.avatar_color } });
  } catch (err) {
    console.error('Google auth error:', err.message);
    return res.status(401).json({ msg: 'Google authentication failed.' });
  }
};
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// VERIFY EMAIL / RESEND  (unchanged)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
exports.verifyEmail = async (req, res) => {
  const { token } = req.params;
  try {
    const result = await db.query(
      `SELECT * FROM users WHERE verification_token = $1 AND verification_token_expiry > NOW() AND is_verified = FALSE`,
      [token]
    );
    if (!result.rows.length)
      return res.status(400).json({ msg: 'Verification link is invalid or has expired.' });
    await db.query(
      `UPDATE users SET is_verified = TRUE, verification_token = NULL, verification_token_expiry = NULL WHERE id = $1`,
      [result.rows[0].id]
    );
    // Create the members-club record + pay the signup bonus now that the
    // account is verified. Kept in its own try/catch so a points failure
    // never blocks email verification itself.
    try {
      await registerMember(result.rows[0].id);
    } catch (memberErr) {
      console.error('registerMember error (verifyEmail):', memberErr.message);
    }
    return res.json({ msg: 'Email verified successfully! You can now log in.' });
  } catch (err) {
    console.error('Verify email error:', err.message);
    return res.status(500).json({ msg: 'Server error. Please try again.' });
  }
};
exports.resendVerification = async (req, res) => {
  const { email } = req.body;
  if (!email || email.length > MAX_EMAIL_LENGTH) return res.status(400).json({ msg: 'Valid email required.' });
  try {
    const result = await db.query('SELECT * FROM users WHERE email = $1 AND is_verified = FALSE', [email.toLowerCase()]);
    // Always return the same message â€” don't reveal if email is registered
    if (!result.rows.length)
      return res.json({ msg: 'If that email is registered and unverified, we sent a new link.' });
    const user     = result.rows[0];
    const newToken = crypto.randomBytes(32).toString('hex');
    const newExpiry = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await db.query('UPDATE users SET verification_token = $1, verification_token_expiry = $2 WHERE id = $3', [newToken, newExpiry, user.id]);
    await sendVerificationEmail(user.email, user.full_name, newToken);
    return res.json({ msg: 'Verification email resent! Check your inbox.' });
  } catch (err) {
    console.error('Resend error:', err.message);
    return res.status(500).json({ msg: 'Server error. Please try again.' });
  }
};
 exports.forgotPassword = async (req, res) => {
  const { email, recaptchaToken } = req.body;
  // Character limit
  if (!email || email.length > 254)
    return res.status(400).json({ msg: 'Valid email required.' });
  // reCAPTCHA (reuse your existing verifyRecaptcha helper)
  const captchaOk = await verifyRecaptcha(recaptchaToken);
  if (!captchaOk)
    return res.status(400).json({ msg: 'reCAPTCHA verification failed. Please try again.' });
  try {
    const result = await db.query(
      'SELECT id, full_name, email FROM users WHERE email = $1 AND is_verified = TRUE',
      [email.toLowerCase()]
    );
    // Always return success â€” never reveal whether email is registered
    if (!result.rows.length) {
      return res.json({ msg: 'If that email is registered, a reset link is on its way.' });
    }
    const user       = result.rows[0];
    const resetToken = crypto.randomBytes(32).toString('hex');
    const expiry     = new Date(Date.now() + RESET_TOKEN_EXPIRY_MINUTES * 60 * 1000);
    await db.query(
      'UPDATE users SET reset_token = $1, reset_token_expiry = $2 WHERE id = $3',
      [resetToken, expiry, user.id]
    );
    await sendPasswordResetEmail(user.email, user.full_name, resetToken);
    return res.json({ msg: 'If that email is registered, a reset link is on its way.' });
  } catch (err) {
    console.error('forgotPassword error:', err.message);
    return res.status(500).json({ msg: 'Server error. Please try again.' });
  }
};
// â”€â”€ VALIDATE RESET TOKEN â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// GET /api/auth/reset-password/:token
// Called by the frontend on mount to check if the token is still valid before
// showing the new-password form.
exports.validateResetToken = async (req, res) => {
  const { token } = req.params;
  if (!token) return res.status(400).json({ msg: 'Token required.' });
  try {
    const result = await db.query(
      `SELECT id FROM users
       WHERE reset_token = $1
         AND reset_token_expiry > NOW()`,
      [token]
    );
    if (!result.rows.length)
      return res.status(400).json({ msg: 'Reset link is invalid or has expired.' });
    return res.json({ valid: true });
  } catch (err) {
    console.error('validateResetToken error:', err.message);
    return res.status(500).json({ msg: 'Server error. Please try again.' });
  }
};
// â”€â”€ RESET PASSWORD â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// POST /api/auth/reset-password/:token
// Body: { password }
exports.resetPassword = async (req, res) => {
  const { token }    = req.params;
  const { password } = req.body;
  // Length + complexity checks
  if (!password || password.length < 8 || password.length > 128)
    return res.status(400).json({ msg: 'Password must be 8â€“128 characters.' });
  if (!/[A-Z]/.test(password))
    return res.status(400).json({ msg: 'Password must contain at least one uppercase letter.' });
  if (!/[0-9]/.test(password))
    return res.status(400).json({ msg: 'Password must contain at least one number.' });
  try {
    const result = await db.query(
      `SELECT id FROM users
       WHERE reset_token = $1
         AND reset_token_expiry > NOW()`,
      [token]
    );
    if (!result.rows.length)
      return res.status(400).json({ msg: 'Reset link is invalid or has expired.' });
    const userId       = result.rows[0].id;
    const salt         = await bcrypt.genSalt(12);
    const password_hash = await bcrypt.hash(password, salt);
    await db.query(
      `UPDATE users
       SET password_hash      = $1,
           reset_token        = NULL,
           reset_token_expiry = NULL,
           -- also clear any lockout from failed logins
           failed_login_attempts = 0,
           locked_until          = NULL,
           last_failed_at        = NULL,
           updated_at            = NOW()
       WHERE id = $2`,
      [password_hash, userId]
    );
    return res.json({ msg: 'Password reset successfully! You can now sign in.' });
  } catch (err) {
    console.error('resetPassword error:', err.message);
    return res.status(500).json({ msg: 'Server error. Please try again.' });
  }
};
exports.logoutUser = (req, res) => {
  // domain must match exactly what was used to SET the cookie, or the
  // browser treats this as a different cookie and silently fails to clear it.
  res.clearCookie('token', {
    httpOnly: true,
    secure:   true,
    sameSite: 'none',
    domain:   '.plugwalk.co',
  });
  res.json({ msg: 'Logged out.' });
};
// â”€â”€ CHANGE PASSWORD (in-session, requires auth middleware) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// POST /api/auth/change-password
// Body: { current_password, new_password }
exports.changePassword = async (req, res) => {
  const { current_password, new_password } = req.body;
  if (!current_password || !new_password)
    return res.status(400).json({ msg: 'Current and new password are required.' });
  if (new_password.length < MIN_PASSWORD_LENGTH || new_password.length > MAX_PASSWORD_LENGTH)
    return res.status(400).json({ msg: `Password must be ${MIN_PASSWORD_LENGTH}-${MAX_PASSWORD_LENGTH} characters.` });
  if (!/[A-Z]/.test(new_password))
    return res.status(400).json({ msg: 'Password must contain at least one uppercase letter.' });
  if (!/[0-9]/.test(new_password))
    return res.status(400).json({ msg: 'Password must contain at least one number.' });
  try {
    const result = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    if (!result.rows.length) return res.status(404).json({ msg: 'User not found.' });
    const { password_hash } = result.rows[0];
    if (!password_hash)
      return res.status(400).json({ msg: 'This account uses Google Sign-In and has no password to change.' });
    const isMatch = await bcrypt.compare(current_password, password_hash);
    if (!isMatch) return res.status(400).json({ msg: 'Current password is incorrect.' });
    if (await bcrypt.compare(new_password, password_hash))
      return res.status(400).json({ msg: 'New password must be different from your current password.' });
    const salt   = await bcrypt.genSalt(12);
    const newHash = await bcrypt.hash(new_password, salt);
    await db.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [newHash, req.user.id]);
    return res.json({ msg: 'Password updated successfully.' });
  } catch (err) {
    console.error('changePassword error:', err.message);
    return res.status(500).json({ msg: 'Server error. Please try again.' });
  }
};