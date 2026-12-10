// Rules for the AI Digital Card sign-up (routes/buy.js). The frontend copy lives in
// FRONTEND/src/data/signupRules.json; keep the two lists the same.

// Personal / free mailbox domains. The AI Digital Card page asks for an official company email.
const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.in', 'yahoo.co.in', 'ymail.com', 'rocketmail.com',
  'hotmail.com', 'hotmail.in', 'outlook.com', 'outlook.in', 'live.com', 'live.in', 'msn.com',
  'icloud.com', 'me.com', 'mac.com', 'aol.com', 'protonmail.com', 'proton.me', 'pm.me',
  'zoho.com', 'zohomail.com', 'zohomail.in', 'mail.com', 'gmx.com', 'gmx.net', 'yandex.com', 'yandex.ru',
  'rediffmail.com', 'rediff.com', 'tutanota.com', 'tuta.io', 'hey.com', 'fastmail.com', 'inbox.com',
  'qq.com', '163.com', '126.com', 'sina.com', 'mail.ru', 'web.de', 'yopmail.com', 'mailinator.com',
  'guerrillamail.com', 'tempmail.com', 'temp-mail.org', '10minutemail.com', 'sharklasers.com', 'trashmail.com',
]);

const OFFICIAL_EMAIL_MSG = 'Please use your official company email (like name@yourcompany.com). Gmail, Yahoo, Outlook and other personal emails are not accepted.';

const isOfficialEmail = (email) => {
  const domain = String(email || '').trim().toLowerCase().split('@')[1] || '';
  return Boolean(domain) && !FREE_EMAIL_DOMAINS.has(domain);
};

// Indian mobile only: +91 followed by 10 digits starting 6–9. Returns +91XXXXXXXXXX or ''.
const INDIA_PHONE_MSG = 'Please enter a valid 10-digit Indian mobile number (starts with 6, 7, 8 or 9).';
const indiaPhone = (raw) => {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : '';
};

module.exports = { FREE_EMAIL_DOMAINS, OFFICIAL_EMAIL_MSG, isOfficialEmail, INDIA_PHONE_MSG, indiaPhone };
