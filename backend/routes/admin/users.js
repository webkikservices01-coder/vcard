// /api/admin/users: list, export, detail, block, remove, plans, credits.
const express = require('express');
const Plan = require('../../models/Plan');
const { requirePermission, exportReason } = require('../../middleware/admin/auth');
const { validate, z, idParams, objectId, paging, search } = require('../../middleware/admin/validate');
const svc = require('../../services/admin/users');
const { audit } = require('../../services/admin/audit');
const { sendCsv } = require('../../utils/csv');

const router = express.Router();

const listQuery = z.object({
  ...paging,
  q: search,
  status: z.enum(['', 'active', 'blocked', 'removed', 'all', 'test']).optional().default(''),
  plan: z.string().trim().max(40).optional().default(''),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: z.enum(['createdAt', 'name', 'email', 'planExpiry']).optional().default('createdAt'),
  order: z.enum(['asc', 'desc']).optional().default('desc'),
});
const reason = z.string().trim().max(500).optional().default('');
const days = z.coerce.number().int().min(1).max(3650);

const fmt = (d) => (d ? new Date(d).toISOString() : '');

router.get('/', requirePermission('users.view'), validate({ query: listQuery }), async (req, res) => {
  res.json(await svc.listUsers(req.v.query));
});

router.get('/export', requirePermission('export.csv'), exportReason, validate({ query: listQuery }), async (req, res) => {
  const rows = await svc.listUsers(req.v.query, { all: true });
  await audit(req, 'export.users', { summary: `Exported ${rows.length} users (CSV)`, meta: { filters: req.v.query } });
  sendCsv(res, 'aicardly-users', rows, [
    { header: 'Name', value: (u) => u.name },
    { header: 'Email', value: (u) => u.email },
    { header: 'Phone', value: (u) => u.phone },
    { header: 'Signed up', value: (u) => fmt(u.createdAt) },
    { header: 'Plan', value: (u) => u.planName },
    { header: 'Plan start', value: (u) => fmt(u.planStart) },
    { header: 'Plan expiry', value: (u) => fmt(u.planExpiry) },
    { header: 'Cards', value: (u) => u.cardsCount },
    { header: 'Total paid (INR)', value: (u) => u.totalPaid },
    { header: 'Free card credits', value: (u) => u.freeCardCredits || 0 },
    { header: 'Status', value: (u) => u.status },
    { header: 'Email verified', value: (u) => (u.emailVerified === false ? 'no' : 'yes') },
  ]);
});

// New account (admin+). Without a password, the user is emailed a link to set one.
router.post('/', requirePermission('users.create'), validate({
  body: z.object({
    name: z.string().trim().min(2, 'name is too short').max(80),
    email: z.string().trim().toLowerCase().email('not a valid email').max(200),
    phone: z.string().trim().max(30).optional().default(''),
    emailVerified: z.boolean().default(true),
    reason: z.string().trim().max(500).optional().default(''),
  }),
}), async (req, res) => {
  try {
    const { reason: why, ...fields } = req.v.body;
    const user = await svc.createUser(fields);
    let emailed = false;
    if (!fields.password) {
      const { sendResetLink } = require('../../services/accountEmails');
      emailed = await sendResetLink(user).catch(() => false);
    }
    await audit(req, 'user.create', { targetType: 'user', targetId: user._id, summary: `Created account ${user.email}${fields.password ? ' with a password' : emailed ? ' (set-password link emailed)' : ' (set-password email failed)'}`, meta: { reason: why } });
    res.status(201).json({
      id: String(user._id),
      msg: fields.password ? 'Account created. Share the password with them privately.' : emailed ? `Account created. ${user.email} got an email to set their password.` : 'Account created, but the email could not be sent. Use "Set password" on their page.',
    });
  } catch (err) {
    res.status(err.status || 500).json({ msg: err.status ? err.message : 'Could not create the account.' });
  }
});

// Bulk actions from the users list: block / unblock / remove / restore / delete permanently.
// Each user is handled (and audited) on its own; one failure doesn't stop the rest.
// Permanent delete needs the typed confirmation "DELETE <count>".
const BULK_PERM = { block: 'users.block', unblock: 'users.block', remove: 'users.delete', restore: 'users.delete', purge: 'users.purge' };
router.post('/bulk', validate({
  body: z.object({
    ids: z.array(objectId).min(1, 'choose at least one user').max(100, 'at most 100 users at a time'),
    action: z.enum(['block', 'unblock', 'remove', 'restore', 'purge']),
    reason: z.string().trim().max(500).optional().default(''),
    confirm: z.string().trim().max(40).optional().default(''),
  }),
}), async (req, res, next) => requirePermission(BULK_PERM[req.v.body.action])(req, res, next), async (req, res) => {
  const { ids, action, reason: why, confirm } = req.v.body;
  const unique = [...new Set(ids)];
  if (action === 'purge' && confirm !== `DELETE ${unique.length}`) return res.status(400).json({ msg: `Type DELETE ${unique.length} to confirm.` });
  if ((action === 'block' || action === 'remove' || action === 'purge') && why.length < 3) return res.status(400).json({ msg: 'Please give a reason.' });
  let done = 0;
  const failed = [];
  for (const id of unique) {
    try {
      if (action === 'purge') {
        const r = await svc.purgeUser(id);
        await audit(req, 'user.purge', { targetType: 'user', targetId: id, summary: `Permanently deleted ${r.email} (bulk)`, meta: { removed: r.removed, reason: why, bulk: unique.length } });
      } else {
        const user = action === 'block' || action === 'unblock' ? await svc.setBlocked(id, action === 'block', why) : await svc.setRemoved(id, action === 'remove');
        await audit(req, `user.${action}`, { targetType: 'user', targetId: user._id, summary: `${action[0].toUpperCase() + action.slice(1)} ${user.email} (bulk)`, meta: { reason: why, bulk: unique.length } });
      }
      done++;
    } catch (err) {
      failed.push({ id, msg: err.status ? err.message : 'failed' });
    }
  }
  const verb = { block: 'blocked', unblock: 'unblocked', remove: 'removed', restore: 'restored', purge: 'permanently deleted' }[action];
  res.json({ done, failed, msg: `${done} user${done === 1 ? '' : 's'} ${verb}${failed.length ? `, ${failed.length} failed` : ''}.` });
});

// GET /:id/export?reason=… → everything we hold about one user, as a JSON file (a data request
// under DPDP). Passwords, tokens and secrets are left out. Saved in the audit log with the reason.
router.get('/:id/export', requirePermission('export.csv'), exportReason, validate({ params: idParams }), async (req, res) => {
  const M = (n) => require(`../../models/${n}`);
  const User = M('User');
  const user = await User.findById(req.v.params.id).select('-password -verifyTokenHash -resetTokenHash -upgradeTokenHash').lean();
  if (!user) return res.status(404).json({ msg: 'User not found.' });
  const cards = await M('vCard').find({ userId: user._id }).lean();
  const cardIds = cards.map((c) => c._id);
  const byCard = { vcardId: { $in: cardIds } };
  const [settings, personas, products, portfolio, testimonials, gallery, sections, enquiries, transactions, plans, invites, tickets, cardOrders, nfcOrders] = await Promise.all([
    M('VcardSettings').find(byCard).lean(), M('AiPersona').find(byCard).lean(), M('Product').find(byCard).lean(), M('Portfolio').find(byCard).lean(),
    M('Testimonial').find(byCard).lean(), M('Gallery').find(byCard).lean(), M('CustomSection').find(byCard).lean(), M('Enquiry').find(byCard).lean(),
    M('Transaction').find({ userId: user._id }).select('-paymentSessionId').lean(), M('UserPlan').find({ user: user._id }).lean().catch(() => []),
    M('WeddingInvite').find({ userId: user._id }).lean(), M('SupportTicket').find({ userId: user._id }).lean().catch(() => []),
    M('CardOrder').find({ user: user._id }).lean(), M('NfcOrder').find({ user: user._id }).lean(),
  ]);
  const rsvps = invites.length ? await M('WeddingRsvp').find({ inviteId: { $in: invites.map((i) => i._id) } }).lean() : [];
  for (const k of Object.keys(user)) if (/token|secret|hash/i.test(k)) delete user[k];
  await audit(req, 'export.user', { targetType: 'user', targetId: user._id, summary: `Exported all data of ${user.email}` });
  const file = { exportedAt: new Date().toISOString(), exportedBy: req.admin.email, account: user, cards, cardSettings: settings, aiAssistant: personas, products, portfolio, reviews: testimonials, gallery, customSections: sections, enquiriesReceived: enquiries, payments: transactions, planHistory: plans, digitalInvites: invites, inviteReplies: rsvps, supportTickets: tickets, cardOrders, metalCardOrders: nfcOrders };
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="aicardly-data-${String(user.email || user._id).replace(/[^\w.-]+/g, '_')}.json"`);
  res.send(JSON.stringify(file, null, 2));
});

router.get('/:id', requirePermission('users.view'), validate({ params: idParams }), async (req, res) => {
  const detail = await svc.userDetail(req.v.params.id);
  if (!detail) return res.status(404).json({ msg: 'User not found.' });
  res.json(detail);
});

const act = (permission, schema, handler) => [
  requirePermission(permission),
  validate({ params: idParams, body: schema }),
  async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      res.status(err.status || 500).json({ msg: err.status ? err.message : 'Something went wrong.' });
    }
  },
];

router.post('/:id/block', ...act('users.block', z.object({ reason }), async (req, res) => {
  const user = await svc.setBlocked(req.v.params.id, true, req.v.body.reason);
  await audit(req, 'user.block', { targetType: 'user', targetId: user._id, summary: `Blocked ${user.email}`, meta: { reason: req.v.body.reason } });
  res.json({ msg: 'User blocked. They are signed out and cannot sign in or create cards.' });
}));

router.post('/:id/unblock', ...act('users.block', z.object({ reason }), async (req, res) => {
  const user = await svc.setBlocked(req.v.params.id, false);
  await audit(req, 'user.unblock', { targetType: 'user', targetId: user._id, summary: `Unblocked ${user.email}`, meta: { reason: req.v.body.reason } });
  res.json({ msg: 'User unblocked.' });
}));

router.post('/:id/remove', ...act('users.delete', z.object({ reason }), async (req, res) => {
  const user = await svc.setRemoved(req.v.params.id, true);
  await audit(req, 'user.remove', { targetType: 'user', targetId: user._id, summary: `Removed (soft delete) ${user.email}`, meta: { reason: req.v.body.reason } });
  res.json({ msg: 'User removed. Their account and public card are hidden; you can restore them.' });
}));

router.post('/:id/restore', ...act('users.delete', z.object({ reason }), async (req, res) => {
  const user = await svc.setRemoved(req.v.params.id, false);
  await audit(req, 'user.restore', { targetType: 'user', targetId: user._id, summary: `Restored ${user.email}`, meta: { reason: req.v.body.reason } });
  res.json({ msg: 'User restored.' });
}));

// Permanent delete (super admin): the body must repeat the user's email as confirmation.
router.delete('/:id', ...act('users.purge', z.object({ confirmEmail: z.string().trim().toLowerCase().max(200), reason }), async (req, res) => {
  const User = require('../../models/User');
  const user = await User.findById(req.v.params.id).select('email').lean();
  if (!user) return res.status(404).json({ msg: 'User not found.' });
  if (String(user.email).toLowerCase() !== req.v.body.confirmEmail) return res.status(400).json({ msg: "The email you typed doesn't match this user." });
  const result = await svc.purgeUser(req.v.params.id);
  await audit(req, 'user.purge', { targetType: 'user', targetId: req.v.params.id, summary: `Permanently deleted ${result.email}`, meta: { removed: result.removed, reason: req.v.body.reason } });
  res.json({ msg: 'User permanently deleted. Payment records were kept.', removed: result.removed });
}));

const activePlan = async (planId) => {
  const plan = await Plan.findById(planId);
  if (!plan) throw Object.assign(new Error('Plan not found.'), { status: 404 });
  if (!plan.isActive) throw Object.assign(new Error('This plan is disabled.'), { status: 400 });
  return plan;
};

router.post('/:id/plan/grant', ...act('users.plan', z.object({ planId: objectId, days: days.optional(), reason: z.string().trim().min(3, 'please give a reason').max(500), type: z.enum(['free', 'complimentary']).default('free') }), async (req, res) => {
  const { planId, days: d, reason: why, type } = req.v.body;
  const plan = await activePlan(planId);
  const user = await svc.grantPlan(req.v.params.id, plan, { days: d || plan.durationDays, reason: why, source: type === 'complimentary' ? 'complimentary' : 'admin_grant', adminId: req.admin.id });
  await audit(req, 'plan.grant', { targetType: 'user', targetId: user._id, summary: `Granted ${plan.name} (${d || plan.durationDays} days, ${type}) to ${user.email}`, meta: { planId, reason: why, until: user.planExpiry } });
  res.json({ msg: `${plan.name} granted until ${user.planExpiry.toDateString()}.` });
}));

// A payment received outside the site (e.g. a Cashfree link made in the Cashfree dashboard, or a
// bank transfer): records it as a completed payment with its line items, starts the plan (same as
// an online payment: services/payments.js markCompleted) and makes the invoice (Refrens, sent by
// email + WhatsApp; the PDF invoice in Payments otherwise). Amounts are before 18% GST; the total
// paid must match items + GST.
router.post('/:id/record-payment', ...act('users.plan', z.object({
  planId: objectId,
  days: days.optional(),
  items: z.array(z.object({ name: z.string().trim().min(2).max(100), amount: z.coerce.number().min(1).max(500000) })).min(1).max(6),
  amountPaid: z.coerce.number().min(1).max(600000),
  paymentRef: z.string().trim().max(120).optional().default(''),
  // false: the plan time was already given (e.g. granted before the money came), so only invoice it.
  addTime: z.boolean().optional().default(true),
  reason: z.string().trim().min(3, 'please give a reason').max(500),
}), async (req, res) => {
  const { planId, days: d, items, amountPaid, paymentRef, addTime, reason: why } = req.v.body;
  const plan = await activePlan(planId);
  const User = require('../../models/User');
  const Transaction = require('../../models/Transaction');
  const user = await User.findById(req.v.params.id);
  if (!user) return res.status(404).json({ msg: 'User not found.' });
  const base = Math.round(items.reduce((s, i) => s + i.amount, 0) * 100) / 100;
  const gst = Math.round(base * 0.18 * 100) / 100;
  const total = Math.round((base + gst) * 100) / 100;
  if (Math.abs(total - amountPaid) > 1) {
    return res.status(400).json({ msg: `Items ₹${base} + 18% GST ₹${gst} = ₹${total}, but the amount paid is ₹${amountPaid}. Check the amounts (they are before GST).` });
  }
  if (paymentRef && (await Transaction.exists({ paymentRef, status: 'completed' }))) {
    return res.status(400).json({ msg: 'A payment with this reference is already recorded.' });
  }
  const length = d || plan.durationDays || 365;
  const txn = await Transaction.create({
    userId: user._id, plan: plan.tier, amount: amountPaid, base, gst,
    billingType: length >= 365 ? 'Yearly' : 'Monthly', expireDays: length,
    source: 'admin-record', paymentRef, items,
  });
  await require('../../services/payments').markCompleted(txn, { activate: addTime });
  if (addTime && (plan.cardLimit || 1) > (user.cardLimit || 1)) await User.updateOne({ _id: user._id }, { $set: { cardLimit: plan.cardLimit } });
  const done = await Transaction.findById(txn._id).lean();
  const fresh = await User.findById(user._id).select('planExpiry').lean();
  await audit(req, 'payment.record', { targetType: 'user', targetId: user._id, summary: `Recorded ₹${amountPaid} paid by ${user.email} (${items.map((i) => `${i.name} ₹${i.amount}`).join(', ')} + GST) for ${plan.name}${addTime ? '' : ' (invoice only, no time added)'}`, meta: { reason: why, addTime, paymentRef, transactionId: txn._id, invoice: done.invoiceNumber } });
  res.json({
    msg: `Payment recorded (invoice ${done.invoiceNumber}). ${addTime ? '' : 'No time added: '}${plan.name} is active until ${new Date(fresh.planExpiry).toDateString()}. ${done.refrensLink ? 'The invoice was emailed and sent on WhatsApp.' : 'Download the invoice from Payments.'}`,
    transactionId: String(txn._id), invoiceNumber: done.invoiceNumber, invoiceLink: done.refrensLink || '',
  });
}));

router.post('/:id/plan/extend', ...act('users.plan', z.object({ days, reason: z.string().trim().min(3, 'please give a reason').max(500) }), async (req, res) => {
  const user = await svc.extendPlan(req.v.params.id, req.v.body.days);
  await audit(req, 'plan.extend', { targetType: 'user', targetId: user._id, summary: `Extended ${user.plan} by ${req.v.body.days} days for ${user.email}`, meta: { reason: req.v.body.reason, until: user.planExpiry } });
  res.json({ msg: `Plan extended until ${user.planExpiry.toDateString()}.` });
}));

router.post('/:id/plan/change', ...act('users.plan', z.object({ planId: objectId, days: days.optional(), reason: z.string().trim().min(3, 'please give a reason').max(500) }), async (req, res) => {
  const plan = await activePlan(req.v.body.planId);
  const user = await svc.changePlan(req.v.params.id, plan, { days: req.v.body.days, reason: req.v.body.reason, adminId: req.admin.id });
  await audit(req, 'plan.change', { targetType: 'user', targetId: user._id, summary: `Changed ${user.email} to ${plan.name}`, meta: { planId: req.v.body.planId, reason: req.v.body.reason, until: user.planExpiry } });
  res.json({ msg: `Plan changed to ${plan.name} (until ${user.planExpiry.toDateString()}).` });
}));

router.post('/:id/plan/revoke', ...act('users.plan', z.object({ reason: z.string().trim().min(3, 'please give a reason').max(500) }), async (req, res) => {
  const user = await svc.revokePlan(req.v.params.id);
  await audit(req, 'plan.revoke', { targetType: 'user', targetId: user._id, summary: `Revoked plan of ${user.email}`, meta: { reason: req.v.body.reason } });
  res.json({ msg: 'Plan revoked. Their card pauses until they choose a plan.' });
}));

// Lifetime account: the plan never expires (AI Agent Pro when the user has no paid plan).
router.post('/:id/lifetime', ...act('users.plan', z.object({ lifetime: z.boolean(), reason: z.string().trim().min(3, 'please give a reason').max(500) }), async (req, res) => {
  const User = require('../../models/User');
  const user = await User.findByIdAndUpdate(req.v.params.id, { $set: { lifetime: req.v.body.lifetime } }, { returnDocument: 'after' }).select('email lifetime');
  if (!user) return res.status(404).json({ msg: 'User not found.' });
  // Plan history: a "Lifetime" row while it is on, ended when it is switched off.
  const { ensureLifetimeRows, endLifetimeRow } = require('../../services/admin/planSync');
  if (req.v.body.lifetime) await ensureLifetimeRows();
  else await endLifetimeRow(user._id);
  await audit(req, req.v.body.lifetime ? 'plan.lifetime_on' : 'plan.lifetime_off', { targetType: 'user', targetId: user._id, summary: `${req.v.body.lifetime ? 'Made' : 'Removed'} lifetime ${req.v.body.lifetime ? 'for' : 'from'} ${user.email}`, meta: { reason: req.v.body.reason } });
  res.json({ msg: req.v.body.lifetime ? 'Lifetime on: this plan never expires.' : 'Lifetime off: the plan follows its expiry date again.', lifetime: user.lifetime });
}));

router.post('/:id/credits', ...act('users.credits', z.object({ credits: z.coerce.number().int().min(-100).max(100).default(0), cardLimit: z.coerce.number().int().min(0).max(1000).optional(), reason: z.string().trim().min(3, 'please give a reason').max(500) }), async (req, res) => {
  const { credits, cardLimit, reason: why } = req.v.body;
  if (!credits && cardLimit === undefined) return res.status(400).json({ msg: 'Nothing to change.' });
  const user = await svc.addCredits(req.v.params.id, { credits, cardLimit });
  await audit(req, 'user.credits', { targetType: 'user', targetId: user._id, summary: `Credits ${credits >= 0 ? '+' : ''}${credits} (now ${user.freeCardCredits})${cardLimit !== undefined ? `, card limit ${cardLimit}` : ''} for ${user.email}`, meta: { credits, cardLimit, reason: why } });
  res.json({ msg: 'Saved.', freeCardCredits: user.freeCardCredits, cardLimit: user.cardLimit });
}));

// Team / test account: kept, but left out of the dashboard numbers.
router.post('/:id/test', ...act('users.edit', z.object({ isTest: z.boolean(), reason }), async (req, res) => {
  const User = require('../../models/User');
  const user = await User.findByIdAndUpdate(req.v.params.id, { $set: { isTest: req.v.body.isTest } }, { returnDocument: 'after' }).select('email isTest');
  if (!user) return res.status(404).json({ msg: 'User not found.' });
  await audit(req, req.v.body.isTest ? 'user.test_on' : 'user.test_off', { targetType: 'user', targetId: user._id, summary: `${req.v.body.isTest ? 'Marked' : 'Unmarked'} ${user.email} as a test account`, meta: { reason: req.v.body.reason } });
  res.json({ msg: req.v.body.isTest ? 'Marked as a test account: left out of the dashboard numbers.' : 'No longer a test account.', isTest: user.isTest });
}));

// Upgrade link (24-hour trial): email with the choose-a-plan page + Cashfree SMS link, sent now.
router.post('/:id/upgrade-link', ...act('users.plan', z.object({}).passthrough(), async (req, res) => {
  const User = require('../../models/User');
  const { sendUpgradeLink } = require('../../services/trial');
  const user = await User.findById(req.v.params.id);
  if (!user) return res.status(404).json({ msg: 'User not found.' });
  const out = await sendUpgradeLink(user, { force: true, reason: 'admin' });
  await audit(req, 'user.upgrade_link', { targetType: 'user', targetId: user._id, summary: `Sent upgrade link to ${user.email}: email ${out.email}, SMS ${out.sms}`, meta: out });
  const smsNote = out.sms === 'sent' ? 'SMS sent' : out.sms === 'skipped' ? `no SMS (${out.error})` : `SMS failed (${out.error})`;
  res.json({ msg: `Upgrade link: email ${out.email}, ${smsNote}.`, ...out });
}));

// Card payment link (the card delivered on WhatsApp + email once paid): makes the order for the
// user's card if there is none and sends its link by email + WhatsApp. A still-valid link is sent
// again; a paid card is not charged twice; free card credits deliver the card with no link.
router.post('/:id/card-payment-link', ...act('payments.resend', z.object({}).passthrough(), async (req, res) => {
  const User = require('../../models/User');
  const cardOrders = require('../../services/cardOrders');
  const user = await User.findById(req.v.params.id);
  if (!user) return res.status(404).json({ msg: 'User not found.' });
  if (user.isBlocked || user.deletedAt) return res.status(400).json({ msg: 'This user is blocked or removed.' });
  const { order, created } = await cardOrders.getOrCreateOrder(user);
  if (order.status === 'PAID' && !created) return res.status(400).json({ msg: 'This card is already paid; nothing to send.' });
  // A new order sends its link by itself; an open one is sent again here.
  const sent = created ? [] : await cardOrders.sendPaymentLink(order, user);
  const what = order.status === 'PAID' ? `Card delivered free (card credit)` : `Payment link ₹${order.amount / 100} ${created ? 'created and sent' : 'sent again'}`;
  await audit(req, 'payment.link.send', { targetType: 'user', targetId: user._id, summary: `${what} to ${user.email}`, meta: { orderId: String(order._id), created, results: sent.map((n) => ({ channel: n.channel, status: n.status })) } });
  const wa = !user.phone ? 'no WhatsApp number' : require('../../utils/whatsapp').isWhatsAppConfigured() ? 'WhatsApp' : 'WhatsApp not set up, email only';
  res.json({ msg: `${what} (email; ${wa}).`, link: order.paymentLinkUrl || '' });
}));

// End the 24-hour trial now: the card pauses and the upgrade link goes out (unless already sent).
router.post('/:id/end-trial', ...act('users.plan', z.object({}).passthrough(), async (req, res) => {
  const User = require('../../models/User');
  const { endTrialNow } = require('../../services/trial');
  const user = await User.findById(req.v.params.id);
  if (!user) return res.status(404).json({ msg: 'User not found.' });
  const out = await endTrialNow(user);
  await audit(req, 'user.end_trial', { targetType: 'user', targetId: user._id, summary: `Ended the trial of ${user.email}`, meta: out });
  const s = out.sent || {};
  const linkNote = s.skipped ? `link not sent (${s.skipped})` : `link: email ${s.email}, SMS ${s.sms}${s.error ? ` (${s.error})` : ''}`;
  res.json({ msg: out.state.paused ? `Trial ended: the card is paused; ${linkNote}.` : `Nothing to end: ${s.skipped || 'this account has no trial'}.`, ...out });
}));

const why = z.string().trim().min(3, 'please give a reason').max(500);

router.post('/:id/profile', ...act('users.edit', z.object({
  name: z.string().trim().min(2, 'name is too short').max(80).optional(),
  email: z.string().trim().toLowerCase().email('not a valid email').max(200).optional(),
  phone: z.string().trim().max(30).optional(),
  emailVerified: z.boolean().optional(),
  reason: why,
}), async (req, res) => {
  const { reason: r, ...fields } = req.v.body;
  const { user, changes } = await svc.updateProfile(req.v.params.id, fields);
  const list = Object.entries(changes).map(([k, v]) => `${k}: ${v.from || '—'} → ${v.to || '—'}`).join(', ');
  await audit(req, 'user.edit', { targetType: 'user', targetId: user._id, summary: `Edited ${user.email} (${list})`, meta: { changes, reason: r } });
  res.json({ msg: 'Profile saved.' });
}));

// Admins never choose a user's password: they email the user a reset link (/:id/email-link).

router.post('/:id/signout', ...act('users.password', z.object({ reason }), async (req, res) => {
  const user = await svc.signOutEverywhere(req.v.params.id);
  await audit(req, 'user.signout', { targetType: 'user', targetId: user._id, summary: `Signed ${user.email} out everywhere`, meta: { reason: req.v.body.reason } });
  res.json({ msg: 'Signed out on every device.' });
}));

// Emails the user a password-reset link, or a verification link (kind: 'verify').
router.post('/:id/email-link', ...act('users.reset_link', z.object({ kind: z.enum(['reset', 'verify']), reason }), async (req, res) => {
  const User = require('../../models/User');
  const { sendResetLink, sendVerification } = require('../../services/accountEmails');
  const user = await User.findById(req.v.params.id);
  if (!user) return res.status(404).json({ msg: 'User not found.' });
  const { kind } = req.v.body;
  if (kind === 'verify' && user.emailVerified !== false) return res.status(400).json({ msg: 'This email is already verified.' });
  const sent = await (kind === 'verify' ? sendVerification(user) : sendResetLink(user));
  await audit(req, `user.${kind}_link`, { targetType: 'user', targetId: user._id, summary: `${kind === 'verify' ? 'Verification' : 'Password reset'} link ${sent ? 'emailed' : 'NOT sent (email failed)'} to ${user.email}`, meta: { reason: req.v.body.reason, sent } });
  if (!sent) return res.status(502).json({ msg: 'The email could not be sent. Check the SMTP settings.' });
  res.json({ msg: `${kind === 'verify' ? 'Verification' : 'Reset'} link emailed to ${user.email}.` });
}));

// "Sign in as this user": a one-time link (60 s) that opens the user's dashboard on the site.
router.post('/:id/impersonate', ...act('users.impersonate', z.object({ reason: why }), async (req, res) => {
  const { user, code } = await svc.createHandoff(req.v.params.id, req.admin.id);
  await audit(req, 'user.impersonate', { targetType: 'user', targetId: user._id, summary: `Signed in as ${user.email}`, meta: { reason: req.v.body.reason } });
  const site = (process.env.SITE_URL || 'https://aicardly.com').replace(/\/$/, '');
  res.json({ msg: 'Opening their dashboard…', url: `${site}/impersonate#code=${code}` });
}));

module.exports = router;
