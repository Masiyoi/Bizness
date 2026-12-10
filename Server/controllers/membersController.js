// src/controllers/membersController.js
//
// Assumes a shared pg Pool exported from ../db, e.g.:
//   const { Pool } = require('pg');
//   module.exports = new Pool({ connectionString: process.env.DATABASE_URL });
// Adjust the import below to match your project's actual db module.
const pool = require('../config/db');
const crypto = require('crypto');
const { sendPush } = require('../utils/webPush');
// Tier thresholds - keep these in sync with TIERS in src/pages/MembersClub.tsx
const TIERS = [
  { name: 'Bronze',  min: 0,    max: 499 },
  { name: 'Gold',    min: 500,  max: 1999 },
  { name: 'Diamond', min: 2000, max: Infinity },
];
// One-time bonus points paid out the moment a member crosses into a new tier
const TIER_BONUS = {
  Gold:    50,
  Diamond: 150,
};
const SIGNUP_BONUS = 150; // awarded once, when the account/member record is created
const JOIN_BONUS    = 20;  // awarded once, when the user explicitly joins the club
function tierFor(points) {
  return TIERS.find(t => points >= t.min && points <= t.max) ?? TIERS[0];
}
// Ã¢â€â‚¬Ã¢â€â‚¬ Free shipping perk (Gold: over KSh 5,000, Diamond: always) Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬Ã¢â€â‚¬
// The client's delivery_fee is a display value computed from the checkout
// page's zone picker -- never the authoritative charge. Call this wherever
// the order total is actually built (stkPush / initiatePayment) and use its
// deliveryFee instead of trusting what the client sent.
const FREE_SHIPPING_GOLD_THRESHOLD = 5000;

async function getShippingOverride(userId, subtotal, clientDeliveryFee) {
  const fallback = { deliveryFee: Number(clientDeliveryFee) || 0, waived: false, reason: null };
  try {
    const { rows: [member] } = await pool.query(
      'SELECT tier, club_joined FROM members WHERE user_id = $1',
      [userId]
    );
    if (!member || !member.club_joined) return fallback;
    if (member.tier === 'Diamond') {
      return { deliveryFee: 0, waived: true, reason: 'diamond_free_shipping' };
    }
    if (member.tier === 'Gold' && Number(subtotal) > FREE_SHIPPING_GOLD_THRESHOLD) {
      return { deliveryFee: 0, waived: true, reason: 'gold_free_shipping_threshold' };
    }
    return fallback;
  } catch (err) {
    console.error('getShippingOverride error:', err.message);
    return fallback;
  }
}
// -- Gold tier: monthly 10% discount code -------------------------------------
// One code per Gold member per calendar month (gold_discount_codes table).
// Validated in discountController.calculateOrderDiscount; marked used only
// on order fulfillment (markGoldDiscountCodeUsed below) so an abandoned
// payment never burns the member's code. A code keeps working until its
// own expiry even if the member later drops out of Gold -- intentional,
// so nothing already shown to the member gets pulled out from under them.
function generateGoldDiscountCode() {
  return 'GOLD-' + crypto.randomBytes(4).toString('hex').toUpperCase();
}
// Run monthly (1st of the month), alongside the existing birthday-bonus
// cron. Idempotent per member per month via the (user_id, month_key)
// UNIQUE constraint -- safe to re-run if the cron fires more than once.
async function generateMonthlyGoldCodes() {
  // Month and expiry are computed in Africa/Nairobi, not the server's timezone: the cron fires
  // at 00:05 Nairobi = 21:05 UTC the day before, so a UTC server would otherwise see last month.
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  const year  = Number(parts.find(p => p.type === 'year').value);
  const month = Number(parts.find(p => p.type === 'month').value); // 1-12
  const monthKey  = `${year}-${String(month).padStart(2, '0')}`;
  const expiresAt = new Date(Date.UTC(year, month, 1) - 3 * 60 * 60 * 1000); // 00:00 on the 1st of next month, Nairobi (UTC+3, no DST)
  try {
    const { rows: goldMembers } = await pool.query(
      "SELECT user_id FROM members WHERE tier = 'Gold' AND club_joined = true"
    );
    let created = 0;
    for (const { user_id } of goldMembers) {
      try {
        const res = await pool.query(
          `INSERT INTO gold_discount_codes (user_id, code, month_key, expires_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, month_key) DO NOTHING`,
          [user_id, generateGoldDiscountCode(), monthKey, expiresAt]
        );
        if (res.rowCount > 0) created++;
      } catch (err) {
        console.error(`generateMonthlyGoldCodes error for user ${user_id}:`, err.message);
      }
    }
    return { processed: goldMembers.length, created };
  } catch (err) {
    console.error('generateMonthlyGoldCodes error:', err.message);
    return { processed: 0, created: 0, error: err.message };
  }
}
// This user's current unused, unexpired Gold code, for display on the
// Members Club profile page. Returns null for everyone else. Never throws.
async function getActiveGoldCode(userId) {
  try {
    const { rows: [code] } = await pool.query(
      `SELECT code, expires_at FROM gold_discount_codes
       WHERE user_id = $1 AND used_at IS NULL AND expires_at > NOW()
       ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );
    return code || null;
  } catch (err) {
    console.error('getActiveGoldCode error:', err.message);
    return null;
  }
}
// Called from paymentController (PayHero/Pesapal) on successful order
// fulfillment only -- never at STK-push/initiate time. Never throws.
async function markGoldDiscountCodeUsed(codeId) {
  if (!codeId) return;
  try {
    await pool.query(
      'UPDATE gold_discount_codes SET used_at = NOW() WHERE id = $1 AND used_at IS NULL',
      [codeId]
    );
  } catch (err) {
    console.error('markGoldDiscountCodeUsed error:', err.message);
  }
}
/**
 * Adds points to a member's balance and logs the activity. If the new
 * balance crosses into a higher tier, the tier-completion bonus for that
 * tier is automatically credited and logged as a second activity row.
 *
 * Call this anywhere points get earned - order completion, review
 * submission, referral confirmation, the join flow, etc.
 *
 * Returns { tierChanged, tierBonusAwarded }.
 */
async function addPoints(memberId, points, description) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [before] } = await client.query(
      'SELECT points, user_id FROM members WHERE id = $1 FOR UPDATE',
      [memberId]
    );
    if (!before) throw new Error('Member not found');
    const beforeTier  = tierFor(before.points);
    const afterPoints = before.points + points;
    const afterTier   = tierFor(afterPoints);
    await client.query(
      'UPDATE members SET points = $1, tier = $2 WHERE id = $3',
      [afterPoints, afterTier.name, memberId]
    );
    await client.query(
      'INSERT INTO member_activities (member_id, description, points) VALUES ($1, $2, $3)',
      [memberId, description, points]
    );
    let tierBonusAwarded = null;
    if (afterTier.name !== beforeTier.name && TIER_BONUS[afterTier.name]) {
      const bonus = TIER_BONUS[afterTier.name];
      const finalPoints = afterPoints + bonus;
      await client.query('UPDATE members SET points = $1 WHERE id = $2', [finalPoints, memberId]);
      await client.query(
        'INSERT INTO member_activities (member_id, description, points) VALUES ($1, $2, $3)',
        [memberId, `Reached ${afterTier.name} tier - bonus reward`, bonus]
      );
      tierBonusAwarded = { tier: afterTier.name, bonus };
    }
    await client.query('COMMIT');
    sendPush(before.user_id, {
      type: 'points',
      title: points >= 0 ? `+${points} points` : `${points} points`,
      body: description,
    }).catch(() => {});
    if (tierBonusAwarded) {
      sendPush(before.user_id, {
        type: 'tier_upgrade',
        title: `You've reached ${tierBonusAwarded.tier} tier`,
        body: `Congratulations! A bonus of ${tierBonusAwarded.bonus} points was added to your balance.`,
      }).catch(() => {});
    }
    return { tierChanged: afterTier.name !== beforeTier.name, tierBonusAwarded };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
/**
 * Call this from your existing user-registration flow, right after a new
 * account is created. It creates the member record and pays the one-time
 * signup bonus. Idempotent - safe to call even if a member row somehow
 * already exists (e.g. re-registration edge cases).
 */
async function registerMember(userId) {
  const { rows: [existing] } = await pool.query(
    'SELECT id FROM members WHERE user_id = $1',
    [userId]
  );
  if (existing) return existing.id;
  const { rows: [member] } = await pool.query(
    'INSERT INTO members (user_id, points, tier, club_joined) VALUES ($1, 0, $2, false) RETURNING id',
    [userId, TIERS[0].name]
  );
  await addPoints(member.id, SIGNUP_BONUS, 'Signed up - welcome bonus');
  return member.id;
}
// POST /api/members/join
// A separate, explicit action from signup - pays its own bonus and is
// safe to call whether or not registerMember already ran for this user.
async function joinClub(req, res) {
  const userId = req.user.id; // set by your auth middleware
  try {
    let { rows: [member] } = await pool.query(
      'SELECT id, club_joined FROM members WHERE user_id = $1',
      [userId]
    );
    // Safety net in case registerMember wasn't wired into the signup flow yet -
    // still creates the record, but does NOT retroactively pay the signup bonus
    // here, so hook registerMember into registration to avoid missing it.
    if (!member) {
      const { rows: [created] } = await pool.query(
        'INSERT INTO members (user_id, points, tier, club_joined) VALUES ($1, 0, $2, false) RETURNING id, club_joined',
        [userId, TIERS[0].name]
      );
      member = created;
    }
    if (member.club_joined) {
      return res.status(409).json({ error: 'Already joined the club' });
    }
    await pool.query('UPDATE members SET club_joined = true WHERE id = $1', [member.id]);
    await addPoints(member.id, JOIN_BONUS, 'Joined the Club');
    res.status(201).json({ joined: true });
  } catch (err) {
    console.error('joinClub error:', err);
    res.status(500).json({ error: 'Could not join Members Club' });
  }
}
// GET /api/members/profile
async function getProfile(req, res) {
  const userId = req.user.id;
  try {
    const { rows: [member] } = await pool.query(
      `SELECT m.id, m.points, m.tier, m.club_joined, m.joined_at, u.referral_code FROM members m JOIN users u ON u.id = m.user_id WHERE m.user_id = $1`,
      [userId]
    );
    if (!member) return res.status(404).json({ error: 'Not a member' });
    // Lifetime total ever earned - differs from member.points once you add
    // a redemption/spend feature, since points can drop but this won't.
    const { rows: [{ total_earned }] } = await pool.query(
      'SELECT COALESCE(SUM(points), 0)::int AS total_earned FROM member_activities WHERE member_id = $1 AND points > 0',
      [member.id]
    );
    const { rows: activities } = await pool.query(
      'SELECT id, description, points, created_at FROM member_activities WHERE member_id = $1 ORDER BY created_at DESC LIMIT 20',
      [member.id]
    );
    // Gold tier perk -- null for non-Gold, and null once used or expired.
    const goldCode = await getActiveGoldCode(userId);
    res.json({
      points: member.points,
      tier: member.tier,
      club_joined: member.club_joined,
      joined_at: member.joined_at,
      referral_code: member.referral_code,
      total_points_earned: total_earned,
      activities,
      gold_discount_code: goldCode
        ? { code: goldCode.code, expires_at: goldCode.expires_at }
        : null,
    });
  } catch (err) {
    console.error('getProfile error:', err);
    res.status(500).json({ error: 'Could not load profile' });
  }
}
// Generates a short, URL-safe referral code (fallback for accounts created
// before referral codes were assigned at signup/Google-auth time).
function generateReferralCode() {
  return crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, 8);
}
// GET /api/members/referral-link
// Returns the member's referral code + a full shareable signup URL,
// generating and persisting a code on first request if the user
// somehow doesn't have one yet (e.g. pre-existing accounts).
async function getReferralLink(req, res) {
  const userId = req.user.id;
  try {
    const { rows: [user] } = await pool.query(
      'SELECT referral_code FROM users WHERE id = $1',
      [userId]
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    let code = user.referral_code;
    if (!code) {
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = generateReferralCode();
        try {
          await pool.query('UPDATE users SET referral_code = $1 WHERE id = $2', [candidate, userId]);
          code = candidate;
          break;
        } catch (err) {
          if (err.code === '23505') continue; // collision - retry with a new code
          throw err;
        }
      }
      if (!code) throw new Error('Could not generate a unique referral code');
    }
    const baseUrl = process.env.FRONTEND_URL || 'https://plugwalk.co';
    res.json({
      referral_code: code,
      referral_url: `${baseUrl}/#/register?ref=${code}`,
    });
  } catch (err) {
    console.error('getReferralLink error:', err);
    res.status(500).json({ error: 'Could not load referral link' });
  }
}
// Points earned per KSh 100 spent on a confirmed order - keep in sync with
// the "Every KSh 100 spent" row in EARN_WAYS in src/pages/MembersClub.tsx
const SPEND_POINTS_PER_KSH100 = 1;
// One-time bonus for a member's first confirmed order - keep in sync with
// "First order ever" in EARN_WAYS in src/pages/MembersClub.tsx
const FIRST_ORDER_BONUS = 100;
// One-time bonus paid to the REFERRER when their referred friend's first
// order is confirmed - keep in sync with "Refer a friend" in EARN_WAYS
// in src/pages/MembersClub.tsx
const REFERRAL_BONUS = 150;
// Paid once a year, on the member's birthday - keep in sync with "Birthday
// month bonus" in EARN_WAYS in src/pages/MembersClub.tsx (also referenced
// in the Bronze tier perks list as "Birthday bonus (50 points)").
const BIRTHDAY_BONUS = 50;
/**
 * Pays the referrer once, the first time their referred friend's order is
 * confirmed. No-ops if there's no referral, it was already rewarded, or
 * the referrer isn't a club member. Never throws.
 */
async function awardReferralBonus(referredUserId) {
  try {
    const { rows: [referredUser] } = await pool.query(
      'SELECT referred_by, referral_rewarded_at FROM users WHERE id = $1',
      [referredUserId]
    );
    if (!referredUser || !referredUser.referred_by || referredUser.referral_rewarded_at) return;
    const { rows: [referrerMember] } = await pool.query(
      'SELECT id, club_joined FROM members WHERE user_id = $1',
      [referredUser.referred_by]
    );
    if (!referrerMember || !referrerMember.club_joined) return;
    await addPoints(referrerMember.id, REFERRAL_BONUS, 'Referred a friend - bonus reward');
    await pool.query('UPDATE users SET referral_rewarded_at = NOW() WHERE id = $1', [referredUserId]);
  } catch (err) {
    console.error('awardReferralBonus error:', err.message);
  }
}
/**
 * Call this right after an order is inserted (e.g. from
 * fulfillPesapalPayment / the M-Pesa equivalent), once status = 'confirmed'.
 * Awards the referral bonus on the referred user's first confirmed order
 * regardless of the referred user's own club-membership status. Order
 * spend/first-order points remain a club perk and require club_joined.
 * Never throws: a points failure should not roll back or block order
 * fulfillment.
 */
async function awardOrderPoints(userId, orderTotal) {
  try {
    const { rows: [{ count }] } = await pool.query(
      "SELECT COUNT(*)::int AS count FROM orders WHERE user_id = $1 AND status <> 'cancelled'",
      [userId]
    );
    const isFirstOrder = Number(count) === 1;

    // Referral bonus fires on the referred user's first order regardless
    // of whether THEY are a club member.
    if (isFirstOrder) {
      await awardReferralBonus(userId);
    }

    const { rows: [member] } = await pool.query(
      'SELECT id, club_joined FROM members WHERE user_id = $1',
      [userId]
    );
    if (!member || !member.club_joined) return;

    const spendPoints = Math.floor(Number(orderTotal) / 100) * SPEND_POINTS_PER_KSH100;
    if (spendPoints > 0) {
      await addPoints(member.id, spendPoints, `Order purchase - KSh ${orderTotal}`);
    }
    if (isFirstOrder) {
      const { rows: alreadyPaid } = await pool.query(
        "SELECT 1 FROM member_activities WHERE member_id = $1 AND description = 'First order bonus' LIMIT 1",
        [member.id]
      );
      if (alreadyPaid.length === 0) {
        await addPoints(member.id, FIRST_ORDER_BONUS, 'First order bonus');
      }
    }
  } catch (err) {
    console.error('awardOrderPoints error:', err.message);
  }
}
/**
 * Run daily (see the node-cron wiring added to server.js). Finds every
 * club member whose birthday (month + day, year ignored) is today and who
 * hasn't already been paid the bonus this calendar year, and awards the
 * one-time 50pt "Birthday bonus" to each.
 *
 * birthday_bonus_year is the guard against double-paying if the cron runs
 * more than once on the same day, or is re-triggered manually.
 *
 * Non-members (no club_joined row) are silently skipped - same rule as
 * every other points source in this file, matching MembersClub.tsx's
 * "Join the club to start earning" framing.
 */
async function awardBirthdayBonuses() {
  const now = new Date();
  const currentYear = now.getFullYear();
  try {
    const { rows: dueUsers } = await pool.query(
      `SELECT u.id AS user_id, m.id AS member_id
       FROM users u
       JOIN members m ON m.user_id = u.id
       WHERE u.birthday IS NOT NULL
         AND m.club_joined = true
         AND EXTRACT(MONTH FROM u.birthday) = EXTRACT(MONTH FROM CURRENT_DATE)
         AND EXTRACT(DAY FROM u.birthday)   = EXTRACT(DAY FROM CURRENT_DATE)
         AND (u.birthday_bonus_year IS NULL OR u.birthday_bonus_year <> $1)`,
      [currentYear]
    );

    for (const { user_id, member_id } of dueUsers) {
      try {
        await addPoints(member_id, BIRTHDAY_BONUS, 'Birthday bonus');
        await pool.query('UPDATE users SET birthday_bonus_year = $1 WHERE id = $2', [currentYear, user_id]);
      } catch (err) {
        // One user's failure shouldn't block the rest of the batch.
        console.error(`awardBirthdayBonuses error for user ${user_id}:`, err.message);
      }
    }

    return { awarded: dueUsers.length };
  } catch (err) {
    console.error('awardBirthdayBonuses error:', err.message);
    return { awarded: 0, error: err.message };
  }
}
// GET /api/members/admin/total-points-rewarded
// Admin-only stat - total points ever paid out across all members.
async function getTotalPointsRewarded(req, res) {
  try {
    const { rows: [{ total_rewarded }] } = await pool.query(
      'SELECT COALESCE(SUM(points), 0)::int AS total_rewarded FROM member_activities WHERE points > 0'
    );
    res.json({ total_points_rewarded: total_rewarded });
  } catch (err) {
    console.error('getTotalPointsRewarded error:', err);
    res.status(500).json({ error: 'Could not load total points rewarded' });
  }
}
// GET /api/members/count
// Total number of club members (club_joined = true). Any authenticated
// user can see this Ã¢â‚¬â€ it's just a headline stat, not sensitive.
async function getMemberCount(req, res) {
  try {
    const { rows: [{ total }] } = await pool.query(
      'SELECT COUNT(*)::int AS total FROM members WHERE club_joined = true'
    );
    res.json({ total_members: total });
  } catch (err) {
    console.error('getMemberCount error:', err);
    res.status(500).json({ error: 'Could not load member count' });
  }
}
// GET /api/members/admin/all
// Admin-only. Every club member with tier, current points, lifetime
// points earned, and join date Ã¢â‚¬â€ used by the Admin > Members tab.
async function getAllMembers(req, res) {
  try {
    const { rows } = await pool.query(
      `SELECT m.id, m.points, m.tier, m.joined_at,
              u.full_name, u.email,
              COALESCE(SUM(CASE WHEN ma.points > 0 THEN ma.points ELSE 0 END), 0)::int AS total_earned
       FROM members m
       JOIN users u ON u.id = m.user_id
       LEFT JOIN member_activities ma ON ma.member_id = m.id
       WHERE m.club_joined = true
       GROUP BY m.id, u.full_name, u.email
       ORDER BY m.points DESC`
    );
    res.json(rows);
  } catch (err) {
    console.error('getAllMembers error:', err);
    res.status(500).json({ error: 'Could not load members' });
  }
}
module.exports = { registerMember, joinClub, getProfile, addPoints, awardOrderPoints, awardReferralBonus, awardBirthdayBonuses, getReferralLink, getMemberCount, tierFor, TIERS, TIER_BONUS, getTotalPointsRewarded, getAllMembers, getShippingOverride, generateMonthlyGoldCodes, markGoldDiscountCodeUsed };
