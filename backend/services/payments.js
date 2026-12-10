// Turning a paid Cashfree order or payment link into an active plan (shared by the plans page,
// the upgrade page, payment links and the webhook).
const Transaction = require('../models/Transaction');
const User = require('../models/User');
const refrens = require('../utils/refrens');
const { sendTemplate, isWhatsAppConfigured } = require('../utils/whatsapp');
const { toE164 } = require('../utils/phone');
const { logEvent } = require('../utils/logger');
const { recordPlan } = require('./planHistory');

// Refrens' API only emails invoices, so the link goes out on WhatsApp from our own number.
// Best-effort: a WhatsApp failure is logged and never undoes the payment.
async function sendInvoiceOnWhatsApp(txn, user, link) {
  const to = toE164(user?.phone);
  if (!link || !to || !isWhatsAppConfigured()) return;
  try {
    const first = (user.name || 'there').split(' ')[0];
    await sendTemplate({ to, type: 'invoice', body: [first, txn.plan, Number(txn.amount).toLocaleString('en-IN'), link] });
    logEvent(null, 'invoice.whatsapp.sent', `Invoice link sent on WhatsApp to ${to}`, { userId: txn.userId, meta: { invoice: txn.invoiceNumber } });
  } catch (err) {
    logEvent(null, 'invoice.whatsapp.failed', err.message, { level: 'error', userId: txn.userId, meta: { invoice: txn.invoiceNumber } });
  }
}

const makeInvoiceNumber =(txn) => `INV-${new Date(txn.createdAt).getFullYear()}-${String(txn._id).slice(-6).toUpperCase()}`;

// Marks a transaction paid, activates the plan, and (best-effort) creates a Refrens invoice.
// Refrens failures never block payment confirmation; the local PDF invoice remains the fallback.
// Safe to call twice: a completed transaction is left alone.
// activate: false (admin "Record payment" for time already granted) marks it paid and invoices it
// without touching the plan.
async function markCompleted(txn, { activate = true } = {}) {
  // Claim it atomically, so the webhook and the browser's verify can't both activate the plan.
  const claimed = await Transaction.findOneAndUpdate(
    { _id: txn._id, status: { $ne: 'completed' } },
    { $set: { status: 'completed', invoiceNumber: makeInvoiceNumber(txn) } },
    { new: true }
  );
  if (!claimed) return false;
  txn = claimed;
  // A coupon used on this payment counts one use.
  await require('./coupons').countUse(txn).catch(() => {});

  if (!activate) {
    logEvent(null, 'payment.paid', `Paid ₹${txn.amount} for ${txn.plan} (${txn.billingType}); invoice only, plan time already given`, { userId: txn.userId, meta: { source: txn.source, invoice: txn.invoiceNumber } });
    await invoiceIt(txn);
    return true;
  }
  // Renewing the same plan early adds to the time left instead of restarting it.
  const user = await User.findById(txn.userId).select('plan planExpiry');
  const renewing = user && user.plan === txn.plan && user.planExpiry && new Date(user.planExpiry) > new Date();
  const expiry = renewing ? new Date(user.planExpiry) : new Date();
  expiry.setDate(expiry.getDate() + (txn.expireDays || 365));
  await User.findByIdAndUpdate(txn.userId, { $set: { plan: txn.plan, planExpiry: expiry } });
  // Plan history for the admin panel; never blocks the payment confirmation.
  recordPlan({
    userId: txn.userId, planName: txn.plan, tier: txn.plan, source: 'purchase',
    startAt: renewing ? new Date(user.planExpiry) : new Date(), endAt: expiry,
    amount: txn.amount, transactionId: txn._id,
  }).catch((err) => logEvent(null, 'plan.history.error', err.message, { level: 'error', userId: txn.userId }));
  logEvent(null, 'payment.paid', `Paid ₹${txn.amount} for ${txn.plan} (${txn.billingType}); plan active until ${expiry.toDateString()}`, { userId: txn.userId, meta: { orderId: txn.cfOrderId, linkId: txn.cfLinkId, source: txn.source, invoice: txn.invoiceNumber } });

  // Bought on the "design and buy" page: their card link and a set-password link by email.
  if (txn.source === 'guest-buy') {
    await require('./guestBuy').welcome(txn.userId).catch((err) => logEvent(null, 'buy.welcome.failed', err.message, { level: 'error', userId: txn.userId }));
  }
  await invoiceIt(txn);
  return true;
}

async function invoiceIt(txn) {
  if (refrens.isConfigured()) {
    try {
      const u = await User.findById(txn.userId);
      const invoice = await refrens.createInvoice(txn, u);
      txn.refrensInvoiceId = invoice.id;
      txn.refrensPdfUrl = invoice.pdfUrl;
      txn.refrensLink = invoice.link;
      await txn.save();
      await sendInvoiceOnWhatsApp(txn, u, invoice.link || invoice.pdfUrl);
    } catch (err) {
      logEvent(null, 'invoice.refrens.failed', err.message, { level: 'error', userId: txn.userId, meta: { orderId: txn.cfOrderId } });
    }
  }
}

module.exports = { markCompleted, makeInvoiceNumber };
