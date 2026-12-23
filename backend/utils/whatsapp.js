// WhatsApp template messages. Template messages can be sent to anyone at any time (free-form text
// needs the customer to have messaged in the last 24h).
// Two providers:
//   - Anantya.ai (used when ANANTYA_API_KEY is set): POST /api/Campaign/SendSingleTemplateMessage,
//     template looked up by name, {{1}}… sent as Attribute1…, a document header as MediaFile.
//     Env: ANANTYA_API_KEY, ANANTYA_API_BASE (default https://apiv1.anantya.ai).
//   - Meta WhatsApp Cloud API directly. Env: WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID,
//     WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN, WHATSAPP_API_VERSION (default v21.0).
// WA_TEMPLATE_LANG (default en) is used by the Meta path.
const crypto = require('crypto');
const axios = require('axios');

const useAnantya = () => !!process.env.ANANTYA_API_KEY;
const isWhatsAppConfigured = () => useAnantya() || !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);

const TEMPLATES = {
  payment_link: () => process.env.WA_TEMPLATE_PAYMENT_LINK || 'payment_link_template',
  card_delivery: () => process.env.WA_TEMPLATE_CARD_DELIVERY || 'card_delivery_template',
  payment_reminder: () => process.env.WA_TEMPLATE_REMINDER || 'payment_reminder_template',
  // AI "send me your services on WhatsApp" (services/whatsappInfo.js):
  // card_info body: {{1}} visitor name, {{2}} owner name, {{3}} the details, {{4}} card link
  card_info: () => process.env.WA_TEMPLATE_CARD_INFO || 'card_info',
  // lead_alert body: {{1}} owner first name, {{2}} visitor name, {{3}} visitor number, {{4}} what they asked
  lead_alert: () => process.env.WA_TEMPLATE_LEAD_ALERT || 'lead_alert',
  // invoice body: {{1}} first name, {{2}} plan, {{3}} amount (no ₹, the template has it), {{4}} Refrens invoice link
  invoice: () => process.env.WA_TEMPLATE_INVOICE || 'invoice_linkk', // the approved Anantya template is spelled with two k's
  // meeting_link body: {{1}} visitor name, {{2}} card owner name, {{3}} when, {{4}} meeting / booking link
  // (Anantya's first "meeting_link" template was saved with "??" for its emojis; this one is right.)
  meeting_link: () => process.env.WA_TEMPLATE_MEETING || 'meeting_confirmation',
  // Sign-in code (Authentication category): {{1}} the 6-digit code.
  login_otp: () => process.env.WA_TEMPLATE_LOGIN_OTP || 'login_otp',
};

// type: payment_link | card_delivery | payment_reminder
// body: values for {{1}}, {{2}}, … in the template body.
// document: { link, filename } for a template with a DOCUMENT header.
// Returns the WhatsApp message id; throws with Meta's error message on failure.
async function sendTemplate({ to, type, body = [], document }) {
  if (!isWhatsAppConfigured()) throw new Error('WhatsApp is not configured');
  if (useAnantya()) return sendViaAnantya({ to, name: TEMPLATES[type](), body, document, contactName: type !== 'login_otp' });
  const components = [];
  if (document) components.push({ type: 'header', parameters: [{ type: 'document', document }] });
  if (body.length) components.push({ type: 'body', parameters: body.map((text) => ({ type: 'text', text: String(text) })) });
  // Authentication templates carry the code in their copy-code button too.
  if (type === 'login_otp') components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: String(body[0]) }] });
  const version = process.env.WHATSAPP_API_VERSION || 'v21.0';
  try {
    const { data } = await axios.post(
      // WHATSAPP_API_BASE only for local tests against a mock server.
      `${process.env.WHATSAPP_API_BASE || 'https://graph.facebook.com'}/${version}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: 'whatsapp',
        to: String(to).replace(/^\+/, ''),
        type: 'template',
        template: { name: TEMPLATES[type](), language: { code: process.env.WA_TEMPLATE_LANG || 'en' }, components },
      },
      { headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` }, timeout: 15000 }
    );
    return data.messages?.[0]?.id || '';
  } catch (err) {
    const e = err.response?.data?.error;
    throw new Error(e ? `WhatsApp ${e.code}: ${e.error_data?.details || e.message}` : err.message);
  }
}

// ── Anantya.ai ──
const anantyaBase = () => (process.env.ANANTYA_API_BASE || 'https://apiv1.anantya.ai').replace(/\/$/, '');
const anantyaHeaders = () => ({ 'X-Api-Key': process.env.ANANTYA_API_KEY, accept: '*/*' });

// Template name → Anantya's numeric id, from GetTemplates (cached 10 min; refreshed on a miss).
let templateIds = null;
let templateIdsAt = 0;
async function anantyaTemplateId(name, refresh = false) {
  if (refresh || !templateIds || Date.now() - templateIdsAt > 10 * 60 * 1000) {
    let data;
    try {
      ({ data } = await axios.get(`${anantyaBase()}/api/Campaign/GetTemplates`, { headers: anantyaHeaders(), timeout: 15000 }));
    } catch (err) {
      const s = err.response?.status;
      throw new Error(s === 401 || s === 403 ? `Anantya ${s}: the API key was rejected (check ANANTYA_API_KEY)` : `Anantya templates: ${err.message}`);
    }
    if (!data?.isSuccess) throw new Error(`Anantya templates: ${data?.message || 'request failed'}`);
    templateIds = new Map();
    for (const t of data.dataObj || []) {
      if (t.isActive && /accepted|approved/i.test(t.templateStatus || '')) templateIds.set(t.templateName, t.id);
    }
    templateIdsAt = Date.now();
  }
  if (templateIds.has(name)) return templateIds.get(name);
  if (!refresh) return anantyaTemplateId(name, true);
  throw new Error(`Anantya: no approved template named "${name}"`);
}

async function sendViaAnantya({ to, name, body, document, contactName = true }) {
  const templateId = await anantyaTemplateId(name);
  const form = new FormData();
  form.append('ContactNo', String(to).replace(/\D/g, ''));
  // Every template's {{1}} is the recipient's name; with it Anantya saves the contact, so the chat
  // shows in its Team Inbox.
  // (Not for a sign-in code: its {{1}} is the code, not a name.)
  if (contactName && body[0]) form.append('ContactName', String(body[0]));
  body.forEach((text, i) => form.append(`Attribute${i + 1}`, String(text)));
  if (document?.link) {
    // Anantya takes the document header as an uploaded file, so fetch it first.
    const file = await axios.get(document.link, { responseType: 'arraybuffer', timeout: 20000, maxContentLength: 15 * 1024 * 1024 });
    const filename = document.filename || 'document.pdf';
    form.append('MediaFile', new Blob([file.data], { type: file.headers['content-type'] || 'application/pdf' }), filename);
    form.append('MediaFileName', filename);
  }
  let data;
  try {
    ({ data } = await axios.post(`${anantyaBase()}/api/Campaign/SendSingleTemplateMessage`, form, {
      params: { templateId }, headers: anantyaHeaders(), timeout: 20000,
    }));
  } catch (err) {
    const d = err.response?.data;
    throw new Error(`Anantya ${err.response?.status || ''}: ${d?.message || (typeof d === 'string' ? d : '') || err.message}`.trim());
  }
  if (data && data.isSuccess === false) throw new Error(`Anantya: ${data.message || 'message not sent'}`);
  const obj = data?.dataObj;
  return String((obj && (obj.messageId || obj.msgId || obj.wamid || obj.id)) || '');
}

// X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(raw body, app secret).
function verifyWhatsAppSignature(rawBody, header) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret || !rawBody || !header) return false;
  const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(header));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { isWhatsAppConfigured, sendTemplate, verifyWhatsAppSignature };
