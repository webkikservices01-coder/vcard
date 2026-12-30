// Cards made on the AI Digital Card page (routes/buy.js): the owner never made a password, so we
// email their live card link and a link to set one (valid 7 days), once when the free card is made
// ({ trial: true }) and again after a payment. They can also sign in any time with a WhatsApp code
// on the number they gave.
const crypto = require('crypto');
const User = require('../models/User');
const vCard = require('../models/vCard');
const { sha256, SITE } = require('./accountEmails');
const { sendMail, emailHtml, isMailConfigured } = require('../utils/mailer');
const { logEvent } = require('../utils/logger');

async function welcome(userId, { trial = false } = {}) {
  const user = await User.findById(userId);
  if (!user || user.signupSource !== 'guest-buy') return;
  const card = await vCard.findOne({ userId }).select('username').lean();
  const cardUrl = card?.username ? `${SITE}/${card.username}` : SITE;
  // They paid with this email, so it counts as theirs; the password link below proves it again.
  const token = crypto.randomBytes(32).toString('hex');
  // Paid with this email, so it counts as theirs; a free card waits for the password link.
  if (!trial) user.emailVerified = true;
  user.resetTokenHash = sha256(token);
  user.resetTokenExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await user.save();
  if (!isMailConfigured()) return;
  const link = `${SITE}/reset-password?email=${encodeURIComponent(user.email)}&token=${token}`;
  const first = user.firstName || user.name;
  try {
    await sendMail({
      to: user.email,
      subject: trial ? 'Your free Aicardly card is live' : 'Your Aicardly card is live',
      text: `Hi ${first},\n\n${trial ? 'Your free AI digital business card is live' : 'Thanks for your payment. Your AI digital business card is live'}:\n${cardUrl}\n\n${trial ? `It is on the Free plan, with no time limit. For more cards, themes and AI chats, see the plans: ${SITE}/dashboard/plans\n\n` : ''}Set a password for your dashboard (link valid for 7 days):\n${link}\n\nYou can also sign in at ${SITE}/login with a WhatsApp code sent to ${user.phone}.\n\n– Team Aicardly`,
      html: emailHtml({
        heading: trial ? 'Your free card is live' : 'Your card is live',
        paragraphs: [
          `Hi ${first}, ${trial ? 'your' : 'thanks for your payment. Your'} AI digital business card is live at <a href="${cardUrl}">${cardUrl.replace(/^https?:\/\//, '')}</a>.`,
          ...(trial ? [`It is on the Free plan, with no time limit. For more cards, themes and AI chats, pick a plan from your dashboard (from ₹300 a month + GST).`] : []),
          'Set a password to open your dashboard, where you can add your services, photos and links and set up your AI assistant. The link works for 7 days.',
          `You can also sign in any time with a WhatsApp code sent to ${user.phone}.`,
        ],
        button: { label: 'Set my password', url: link },
        footer: trial ? "Didn't make this card? Just ignore this email." : 'Your invoice comes in a separate email.',
      }),
    });
    logEvent(null, 'buy.welcome.sent', `Welcome email sent to ${user.email}`, { userId });
  } catch (err) {
    logEvent(null, 'buy.welcome.failed', err.message, { level: 'error', userId });
  }
}

module.exports = { welcome };
