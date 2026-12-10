// /api/buy: aicardly.com/ai-digital-card, make a card without the sign-up form. The visitor types
// their name (their card address aicardly.com/<username> appears at once), designs the card, and
// gives email and WhatsApp number. Then either:
//   POST /free   → the card goes live on the 24-hour free trial and they are signed in
//                  ({ authToken, username }); they pick a plan from the dashboard / upgrade emails
//   POST /start  → the same, plus a Cashfree order to buy a plan now ({ token, orderId,
//                  paymentSessionId, username }); the plan starts when the payment comes in
//                  (services/payments.js markCompleted → services/guestBuy.js welcome)
//   POST /otp/send           → a 6-digit code on WhatsApp to the number they typed; /free needs
//                              it back as `otp` (proves the number is theirs)
//   GET  /username/:u        → { available, suggestion } for the address field
//   POST /:token/verify      → after Cashfree: { status, username, authToken (when paid) }
const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const User = require('../models/User');
const vCard = require('../models/vCard');
const { startOrder, checkOrder } = require('./transactions');
const { newUpgradeToken, userForToken } = require('../services/trial');
const { priceFor, FREE_THEME } = require('../constants/plans');
const { OFFICIAL_EMAIL_MSG, isOfficialEmail, INDIA_PHONE_MSG, indiaPhone } = require('../constants/signupRules');
const { logEvent } = require('../utils/logger');
const { upgradeLimiter, otpLimiter } = require('../middleware/rateLimiter');
const PhoneOtp = require('../models/PhoneOtp');
const { POLICY_VERSION } = require('../constants/legal');
const { usernameProblem } = require('./vcard');

const router = express.Router();
router.use(upgradeLimiter);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const text = (max) => z.string().trim().max(max).optional().default('');
const image = z.string().max(1_800_000).regex(/^data:image\/(png|jpe?g|webp);base64,/).optional();

const startSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name.').max(60),
  email: z.string().trim().toLowerCase().regex(EMAIL_RE, 'Please enter a valid email address.').refine(isOfficialEmail, OFFICIAL_EMAIL_MSG),
  phone: z.string().trim().min(6).max(20).refine((v) => Boolean(indiaPhone(v)), INDIA_PHONE_MSG),
  designation: text(80),
  company: z.string().trim().min(2, 'Please enter your company name.').max(80),
  bio: text(400),
  username: z.string().trim().toLowerCase().max(30).optional().default(''),
  photo: image,
  banner: image,
  palette: z.coerce.number().int().min(0).max(4).optional().default(0),
  planId: z.string().optional(),
  billing: z.enum(['monthly', 'yearly']).optional(),
  acceptTerms: z.literal(true, { error: 'Please accept the Terms & Conditions and Privacy Policy.' }),
});

// A free card address from the name: priya-sharma, then priya-sharma-2, ...
async function freeUsername(name) {
  const base = String(name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'card';
  const stem = base.length < 3 ? `${base}-card` : base;
  for (let i = 0; i < 30; i += 1) {
    const u = i === 0 ? stem : `${stem}-${i + 1}`;
    if (!usernameProblem(u) && !(await vCard.exists({ username: u }))) return u;
  }
  return `${stem}-${crypto.randomBytes(3).toString('hex')}`;
}

// A photo from the page (data URL, already made small in the browser) → Cloudinary URL ('' if none).
async function uploadImage(dataUrl, kind) {
  if (!dataUrl) return '';
  const { useCloudinary } = require('../utils/upload');
  if (!useCloudinary) return '';
  const cloudinary = require('cloudinary').v2;
  const r = await cloudinary.uploader.upload(dataUrl, {
    folder: process.env.CLOUDINARY_FOLDER || 'webcard',
    public_id: `${kind}-${Date.now()}-${Math.round(Math.random() * 1e9)}`,
    resource_type: 'image',
  });
  return r.secure_url || '';
}

const EXISTS = { code: 'ACCOUNT_EXISTS', msg: 'You already have an Aicardly account with this email. Please sign in to see your card.' };
const signIn = (user) => jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
// The account id in the request's sign-in token (Authorization: Bearer …), or ''.
const tokenUser = (req) => {
  try {
    const t = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '');
    return t ? jwt.verify(t, process.env.JWT_SECRET).userId || '' : '';
  } catch {
    return '';
  }
};

// ─── WhatsApp code for a new number ──────────────────────────────────────────────────────────
// Codes last 10 minutes, 5 wrong tries, a new one at most every 45 s (each is a paid message).
const OTP_MINUTES = 10;
const OTP_MAX_TRIES = 5;
const otpHash = (phone, code) => crypto.createHash('sha256').update(`${phone}:${code}:${process.env.JWT_SECRET}`).digest('hex');
const PHONE_EXISTS = { code: 'PHONE_EXISTS', msg: 'This WhatsApp number already has an Aicardly account. Please sign in to see your card.' };

// Another account (not `exceptId`) already has this number saved (compared on the last 10 digits)?
async function phoneTaken(e164, exceptId) {
  const last10 = e164.replace(/\D/g, '').slice(-10);
  const re = new RegExp(`${last10.split('').join('\\D*')}\\D*$`);
  const users = await User.find({ phone: re, deletedAt: null }).select('_id phone').lean();
  return users.some((u) => String(u._id) !== String(exceptId || '') && String(u.phone || '').replace(/\D/g, '').endsWith(last10));
}

router.post('/otp/send', otpLimiter, async (req, res) => {
  try {
    const { isWhatsAppConfigured, sendTemplate } = require('../utils/whatsapp');
    if (!isWhatsAppConfigured()) return res.status(503).json({ msg: 'WhatsApp codes are not available right now. Please try again later.' });
    // Check name, company and email before sending a code, so a wrong field shows up now and not after.
    const who = startSchema.pick({ name: true, company: true, email: true }).safeParse(req.body || {});
    if (!who.success) return res.status(400).json({ msg: who.error.issues[0]?.message || 'Please check your details.' });
    const phone = indiaPhone(req.body?.phone);
    if (!phone) return res.status(400).json({ msg: INDIA_PHONE_MSG });
    if (await phoneTaken(phone, tokenUser(req))) return res.status(409).json(PHONE_EXISTS);
    const last = await PhoneOtp.findOne({ phone }).lean();
    if (last?.sentAt && Date.now() - new Date(last.sentAt).getTime() < 45 * 1000) {
      return res.status(429).json({ msg: 'A code was just sent. Please wait a few seconds before asking for a new one.' });
    }
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await PhoneOtp.findOneAndUpdate(
      { phone },
      { $set: { hash: otpHash(phone, code), tries: 0, sentAt: new Date(), expiresAt: new Date(Date.now() + OTP_MINUTES * 60 * 1000) } },
      { upsert: true },
    );
    try {
      await sendTemplate({ to: phone, type: 'login_otp', body: [code] });
    } catch (err) {
      await PhoneOtp.deleteOne({ phone });
      logEvent(req, 'buy.otp.send_failed', err.message, { level: 'error' });
      return res.status(502).json({ msg: "We couldn't send the code on WhatsApp. Please check the number and try again." });
    }
    logEvent(req, 'buy.otp.sent', 'Card code sent on WhatsApp', {});
    res.json({ sent: true, msg: 'Code sent on WhatsApp. It can take a few seconds to arrive.' });
  } catch (err) {
    logEvent(req, 'buy.otp.error', err.message, { level: 'error' });
    res.status(500).json({ msg: 'Could not send the code. Please try again.' });
  }
});

// '' when `code` is the right, unexpired code for `phone`, else the message to show.
async function otpProblem(phone, code) {
  const WRONG = 'Wrong or expired code. Please check it, or ask for a new one.';
  const clean = String(code || '').replace(/\D/g, '');
  if (clean.length !== 6) return 'Please enter the 6-digit code we sent on WhatsApp.';
  const row = await PhoneOtp.findOne({ phone });
  if (!row || !row.hash || row.expiresAt < new Date() || row.tries >= OTP_MAX_TRIES) return WRONG;
  const a = Buffer.from(otpHash(phone, clean));
  const b = Buffer.from(row.hash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    row.tries += 1;
    if (row.tries >= OTP_MAX_TRIES) row.hash = '';
    await row.save();
    return row.tries >= OTP_MAX_TRIES ? 'Too many wrong codes. Please ask for a new one.' : WRONG;
  }
  return '';
}

// Is this card address free? (A taken one gets a free suggestion.)
router.get('/username/:u', async (req, res) => {
  const u = String(req.params.u || '').toLowerCase().trim();
  const problem = usernameProblem(u);
  if (problem) return res.json({ available: false, msg: problem, suggestion: await freeUsername(u) });
  const taken = await vCard.exists({ username: u });
  res.json({ available: !taken, msg: taken ? 'This address is taken.' : '', suggestion: taken ? await freeUsername(u) : u });
});

// Checks the form, then makes (or reuses) the account and its card. Returns { user, username } or
// { error: [status, body] }.
async function makeAccount(req) {
  const parsed = startSchema.safeParse(req.body || {});
  if (!parsed.success) return { error: [400, { msg: parsed.error.issues[0]?.message || 'Please check your details.' }] };
  const b = parsed.data;
  const phone = indiaPhone(b.phone);
  if (!phone) return { error: [400, { msg: INDIA_PHONE_MSG }] };

  let user = await User.findOne({ email: b.email });
  if (user) {
    // Only the browser that made this account here (it holds the sign-in token from /free or
    // /start) may carry on with it, and only before it pays. Anyone else must sign in: knowing an
    // email is not enough to change that card or be signed into it.
    const Transaction = require('../models/Transaction');
    const sameBrowser = String(tokenUser(req)) === String(user._id);
    const ours = sameBrowser && user.signupSource === 'guest-buy' && !(await Transaction.exists({ userId: user._id, status: 'completed' }));
    const card = ours ? await vCard.findOne({ userId: user._id }).select('username').lean() : null;
    if (!ours || !card) return { error: [409, EXISTS] };
  }

  if (!user && (await phoneTaken(phone))) return { error: [409, PHONE_EXISTS] };

  // The card address they chose (must be free), else one from their name.
  const existing = user ? await vCard.findOne({ userId: user._id }).select('username').lean() : null;
  let username = existing?.username || '';
  if (b.username && b.username !== username) {
    const problem = usernameProblem(b.username);
    if (problem) return { error: [400, { msg: problem, field: 'username' }] };
    if (await vCard.exists({ username: b.username })) return { error: [409, { msg: `aicardly.com/${b.username} is taken. Please pick another address.`, field: 'username' }] };
    username = b.username;
  }
  if (!username) username = await freeUsername(b.name);

  const [profilePic, bannerImage] = await Promise.all([uploadImage(b.photo, 'profileImage'), uploadImage(b.banner, 'bannerImage')]);
  if (!user) {
    const parts = b.name.split(/\s+/);
    user = await User.create({
      name: b.name,
      firstName: parts[0] || '',
      lastName: parts.slice(1).join(' '),
      email: b.email,
      phone,
      // They set their own password from the welcome email, or sign in with a WhatsApp code.
      password: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10),
      consentAt: new Date(),
      consentVersion: POLICY_VERSION,
      emailVerified: false,
      signupSource: 'guest-buy',
    });
    logEvent(req, 'buy.account', `Account made on the AI Digital Card page: ${b.name}`, { userId: user._id, email: b.email });
  } else {
    await User.updateOne({ _id: user._id }, { $set: { name: b.name, phone } });
  }

  await vCard.findOneAndUpdate(
    { userId: user._id },
    {
      $set: {
        userId: user._id,
        username,
        theme: FREE_THEME,
        'themeOptions.palette': b.palette,
        'personalInfo.name': b.name,
        'personalInfo.designation': b.designation,
        'personalInfo.company': b.company,
        'personalInfo.bio': b.bio,
        ...(profilePic ? { 'personalInfo.profilePic': profilePic } : {}),
        ...(bannerImage ? { 'personalInfo.bannerImage': bannerImage } : {}),
        dynamicLinks: [
          { fieldType: 'Mobile / Phone', title: 'Call', url: phone },
          { fieldType: 'WhatsApp', title: 'WhatsApp', url: phone },
          { fieldType: 'Email', title: 'Email', url: b.email },
        ],
      },
    },
    { upsert: true, new: true },
  );
  return { user, username, b };
}

const fail = (req, res, err, email) => {
  if (err.code === 11000) return res.status(409).json(EXISTS);
  logEvent(req, 'buy.error', err.message, { level: 'error', email });
  res.status(500).json({ msg: 'Could not make your card. Please try again.' });
};

// Free: the card goes live now on the 24-hour trial; they are signed in and get a welcome email
// with their card link and a set-password link.
router.post('/free', async (req, res) => {
  try {
    // The WhatsApp number must be proven with the code from /otp/send.
    const phone = indiaPhone(req.body?.phone);
    if (!phone) return res.status(400).json({ msg: INDIA_PHONE_MSG });
    const problem = await otpProblem(phone, req.body?.otp);
    if (problem) return res.status(400).json({ msg: problem, field: 'otp' });
    const out = await makeAccount(req);
    if (out.error) return res.status(out.error[0]).json(out.error[1]);
    await PhoneOtp.deleteOne({ phone });
    require('../services/guestBuy').welcome(out.user._id, { trial: true }).catch(() => {});
    res.json({ username: out.username, email: out.user.email, authToken: signIn(out.user) });
  } catch (err) {
    fail(req, res, err, req.body?.email);
  }
});

// Buy a plan now: the card as above, plus the Cashfree order.
router.post('/start', async (req, res) => {
  if (!priceFor(req.body?.planId, req.body?.billing)) return res.status(400).json({ msg: 'Please choose a valid plan.' });
  try {
    const out = await makeAccount(req);
    if (out.error) return res.status(out.error[0]).json(out.error[1]);
    const token = await newUpgradeToken(out.user);
    const order = await startOrder(req, out.user, {
      planId: out.b.planId,
      billing: out.b.billing,
      returnPath: `/ai-digital-card?t=${encodeURIComponent(token)}`,
      source: 'guest-buy',
    });
    if (order.status !== 200) return res.status(order.status).json(order.body);
    res.json({ ...order.body, token, username: out.username, authToken: signIn(out.user) });
  } catch (err) {
    fail(req, res, err, req.body?.email);
  }
});

// Back from Cashfree: checks the order (activates the plan when paid) and, once paid, signs the
// buyer in so "Open my dashboard" works straight away (only for an order made on this page).
router.post('/:token/verify', async (req, res) => {
  try {
    const user = await userForToken(req.params.token);
    if (!user || user.signupSource !== 'guest-buy') return res.status(404).json({ msg: 'This link is no longer valid. Sign in to see your card.' });
    const orderId = String(req.body.orderId || '');
    const out = await checkOrder(user._id, orderId);
    if (out.status !== 200) return res.status(out.status).json(out.body);
    const card = await vCard.findOne({ userId: user._id }).select('username').lean();
    const paid = out.body.status === 'PAID';
    res.json({
      status: out.body.status,
      username: card?.username || '',
      email: user.email,
      ...(paid ? { authToken: signIn(user) } : {}),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: 'Could not check the payment. Please refresh in a moment.' });
  }
});

module.exports = router;
