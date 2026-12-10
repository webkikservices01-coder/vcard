const mongoose = require('mongoose');

// A WhatsApp code that proves a number belongs to the person making a card on /ai-digital-card
// (routes/buy.js). One per number; the code itself is never stored, only a hash. Mongo deletes
// the row on its own once it expires.
const phoneOtpSchema = new mongoose.Schema({
  phone: { type: String, required: true, unique: true }, // E.164, e.g. +919876543210
  hash: { type: String, default: '' },
  tries: { type: Number, default: 0 },
  sentAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
});
phoneOtpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = mongoose.models.PhoneOtp || mongoose.model('PhoneOtp', phoneOtpSchema);
