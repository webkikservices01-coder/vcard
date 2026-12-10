// Live AI calls from a public card: the visitor talks to the card's AI assistant by voice
// (Smart AI Card, AI Agent Pro) or in a video call where the AI also sees their camera
// (AI Agent Pro). Audio goes straight between the browser and OpenAI Realtime over WebRTC;
// this route only checks the plan and limits, writes the assistant's instructions from the
// card, and hands out a short-lived client secret (the API key never reaches the browser).
const express = require('express');
const router = express.Router();
const vCard = require('../models/vCard');
const User = require('../models/User');
const AiPersona = require('../models/AiPersona');
const AiCall = require('../models/AiCall');
const Product = require('../models/Product');
const Portfolio = require('../models/Portfolio');
const Testimonial = require('../models/Testimonial');
const Gallery = require('../models/Gallery');
const CustomSection = require('../models/CustomSection');
const { callFeatures } = require('../constants/plans');
const { aiCallLimiter, aiTurnLimiter } = require('../middleware/rateLimiter');
const { logEvent } = require('../utils/logger');
const { buildSystemPrompt, DEFAULT_PERSONA } = require('./ai');
const { voiceFor } = require('../services/voiceGender');
const background = require('../utils/background');
const { parseMeeting, recordMeeting, calendlyAuto, cleanBookingUrl, calendlyOf, MEETING_TOOL, meetingRules } = require('../services/meetings');
const calendlySvc = require('../services/calendly');
const { parseRequest, sendInfo, WHATSAPP_TOOL, whatsappRules } = require('../services/whatsappInfo');
const { callEngine, getLLM, useNvidia, nvidiaModel } = require('../utils/llm');

// The one tool the call AI has: write down a meeting the caller wants with the card owner. The
// browser runs it (POST /:username/meeting): services/meetings.js saves the lead, picks the link
// (the owner's booking page or a Jitsi room) and sends the emails.

const MODELS = {
  voice: process.env.AI_CALL_MODEL || 'gpt-realtime-mini',
  video: process.env.AI_VIDEO_CALL_MODEL || 'gpt-realtime', // takes camera pictures too
};
const MAX_SECONDS = Math.max(60, Math.min(1800, Number(process.env.AI_CALL_MAX_SECONDS) || 300));
const DAILY_MINUTES = Math.max(5, Number(process.env.AI_CALL_DAILY_MINUTES) || 60);

// 'llm' calls: the reply is spoken by the browser's text-to-speech voice.
const SPOKEN_TEXT_RULES = `- SPEECH: your reply is read aloud by a text-to-speech voice. Write Hinglish in Roman letters (never Devanagari), plain words only: no emojis, markdown, lists, symbols or links. Write times like "4 baje" or "4 PM", and amounts like "2,000 rupaye".
- The caller's words reach you through speech recognition, so they may contain small mistakes (a misheard word or digit). If something important looks wrong, ask once.`;

const cohortOf = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30) || 'live';
const startOfDay = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

// What a card offers right now: { voice, video } for this owner's plan and switches.
async function cardCalls(username) {
  const card = await vCard.findOne({ username });
  if (!card) return { card: null, calls: { voice: false, video: false } };
  const owner = await User.findById(card.userId);
  const persona = (await AiPersona.findOne({ vcardId: card._id })) || DEFAULT_PERSONA;
  if (!owner || owner.deletedAt || owner.isBlocked || persona.enabled === false) return { card, owner, persona, calls: { voice: false, video: false } };
  const plan = callFeatures(owner);
  const configured = !!callEngine();
  return {
    card,
    owner,
    persona,
    calls: {
      voice: configured && plan.voice && persona.voiceCall !== false,
      video: configured && plan.video && persona.videoCall !== false,
      engine: callEngine(),
    },
  };
}

// Seconds of AI calls this card has used today (an unfinished call counts at its limit).
async function usedToday(vcardId) {
  const calls = await AiCall.find({ vcardId, createdAt: { $gte: startOfDay() } }).select('seconds maxSeconds').lean();
  return calls.reduce((s, c) => s + (c.seconds ?? c.maxSeconds), 0);
}

function callInstructions(base, { mode, ownerName, greeting, aiName, booking, calendly, auto, gender }) {
  return `${base}

=== LIVE ${mode === 'video' ? 'VIDEO' : 'VOICE'} CALL — these rules override anything above ===
- You are speaking on a live ${mode === 'video' ? 'video' : 'phone'} call, as ${aiName || 'the AI assistant'} for ${ownerName}. Everything you say is spoken aloud.
- Start the call yourself with a short, warm hello, for example: "${String(greeting || `Hi! I'm ${ownerName}'s AI assistant. How can I help you?`).replace(/"/g, "'").slice(0, 200)}"
- Speak naturally in 1–3 short sentences, then let the caller talk. No lists, no markdown, no emojis.
- Never read out web links, markers like [[...]] or long numbers digit by digit unless asked (the caller's own number and email are the exception, see CONTACT DETAILS). Say "it's on the card" for links, projects, products and photos.
- Language: speak Hinglish by default, the natural mix of Hindi and English Indians use on calls (for example: "Haan ji, bilkul! Aap kis cheez ke baare mein jaanna chahte hain?"). If the caller speaks only English, reply in simple Indian English; if only Hindi, reply in Hindi. Switch when they switch. Pronounce Hindi words naturally, like a native Indian speaker, and say numbers and prices the Indian way (for example "do hazaar rupaye").
- Keep each reply short (one or two sentences) so the call feels quick, and stop as soon as the caller starts speaking.
${meetingRules(ownerName, { booking, spoken: true, calendly, auto })}
${whatsappRules(ownerName, { spoken: true })}
- CONTACT DETAILS (phone number and email are easy to mishear on a call, take your time):
  - Ask for one thing at a time, and ask them to say it slowly ("Apna WhatsApp number dheere dheere boliye").
  - Wait until they have finished. Numbers often come in pieces with pauses; never fill in or guess missing digits.
  - Phone: an Indian mobile number has 10 digits. Read it back in small groups, for example "98110 - 23456", and ask "Sahi hai?". If you heard fewer or more than 10 digits (12 with 91), say so and ask again.
  - Email: read it back slowly, spelling the part before @ letter by letter (for example "r-a-h-u-l, at the rate, gmail dot com") and ask "Sahi hai?". Spell unclear letters with words ("M for Mumbai").
  - Only after a clear yes, take it as final. If they correct you, use the corrected one and read it back again.
  - If it is still wrong after one correction, or the line is unclear, say: "Aap screen pe 'Type number / email' button se type kar dijiye." Text the caller typed on screen is exact: use it as is, no need to spell it back.
  - Never call save_meeting_request or send_whatsapp_info with a number or email the caller has not confirmed.
- TOOLS: things only happen when you call the tool (save_meeting_request, find_meeting_times, send_whatsapp_info). As soon as the caller says yes (or asks you to do it), call the tool in that same reply. Never just say "I am opening the calendar", "booking kar rahi hoon" or "ek second" and stop: if you say something like that, the tool call must come right after it in the same reply. Speak about the result only after the tool has answered.
- If they want to buy or talk to ${ownerName} personally right now, tell them how to reach ${ownerName} (the contact details above) and offer to answer anything else.
- If the caller is silent or unclear, ask one short question. If they say bye, say a short goodbye.${mode === 'video' ? `
- VIDEO: you sometimes receive a still picture from the caller's camera. Use it only when it helps (for example, they show you a product, a document or a place). Do not describe or comment on the caller's looks, and never guess who a person is, their age, religion, caste or health.` : ''}
- You speak with a ${gender === 'male' ? 'male' : 'female'} voice, so in Hindi use ${gender === 'male' ? 'masculine forms ("main bata sakta hoon", "main aapki help karta hoon")' : 'feminine forms ("main bata sakti hoon", "main aapki help karti hoon")'}.
- You are an AI assistant, not ${ownerName}. If asked, say so honestly.`;
}

// GET /api/ai-call/:username/status → { voice, video } (the card shows call buttons for these)
router.get('/:username/status', async (req, res) => {
  try {
    const { card, owner, persona, calls } = await cardCalls(req.params.username);
    // Work out the auto voice (male/female from the owner's name) now, so the call starts fast.
    if (calls.voice && persona?._id) background(voiceFor(persona, card.personalInfo?.name || owner?.name));
    res.json({ ...calls, maxSeconds: MAX_SECONDS });
  } catch {
    res.json({ voice: false, video: false });
  }
});

// POST /api/ai-call/:username/start  { mode: voice|video, consent: true, cohort }
router.post('/:username/start', aiCallLimiter, async (req, res) => {
  try {
    const mode = req.body.mode === 'video' ? 'video' : 'voice';
    if (req.body.consent !== true) return res.status(428).json({ msg: 'Please accept the call notice to continue.', needConsent: true });
    const { card, owner, persona, calls } = await cardCalls(req.params.username);
    if (!card) return res.status(404).json({ msg: 'Card not found' });
    if (!calls[mode]) {
      return res.status(403).json({ msg: mode === 'video' ? 'AI video calls are not available on this card.' : 'AI calls are not available on this card.' });
    }
    const used = await usedToday(card._id);
    const left = DAILY_MINUTES * 60 - used;
    if (left < 30) {
      logEvent(req, 'ai.call.limit', `AI calls on /${card.username} reached today's limit`, { level: 'warn', userId: card.userId });
      return res.status(429).json({ msg: `${card.personalInfo?.name || 'This card'}'s AI is busy on calls right now. Please try again later or use the chat.` });
    }
    const maxSeconds = Math.min(MAX_SECONDS, left);

    const [products, portfolio, testimonials, gallery, customSections] = await Promise.all([
      Product.find({ vcardId: card._id }).sort('order'),
      Portfolio.find({ vcardId: card._id }).sort('order'),
      Testimonial.find({ vcardId: card._id }),
      Gallery.find({ vcardId: card._id }).sort('order'),
      CustomSection.find({ vcardId: card._id }).sort('order'),
    ]);
    const ownerName = card.personalInfo?.name || owner.name || 'the card owner';
    // The voice matches the owner unless they picked one (male name -> male voice).
    const { voice, gender } = await voiceFor(persona, ownerName);
    // Calendly connected: the AI looks up free times and books them itself.
    const auto = !!(await calendlyAuto(card, persona));
    const instructions = callInstructions(buildSystemPrompt(persona, card, products, portfolio, testimonials, gallery, customSections), {
      mode,
      ownerName,
      greeting: persona.greeting,
      aiName: persona.aiName,
      booking: !!cleanBookingUrl(persona.bookingUrl),
      calendly: !!calendlyOf(persona),
      auto,
      gender,
    });
    // Browser speech + the text AI (NVIDIA): no OpenAI session; each turn goes to POST /turn.
    if (callEngine() === 'llm') {
      const call = await AiCall.create({
        vcardId: card._id, userId: card.userId, mode, model: useNvidia() ? nvidiaModel() : 'claude', engine: 'llm', maxSeconds,
        cohort: cohortOf(req.body.cohort), calendlyAuto: auto,
        instructions: `${instructions}\n${SPOKEN_TEXT_RULES}`,
      });
      logEvent(req, 'ai.call.start', `AI ${mode} call started on /${card.username} (${call.model})`, { userId: card.userId });
      return res.json({ callId: String(call._id), engine: 'llm', maxSeconds, gender });
    }
    const model = MODELS[mode];

    const r = await fetch('https://api.openai.com/v1/realtime/client_secrets', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        expires_after: { anchor: 'created_at', seconds: 120 }, // only to open the call
        session: {
          type: 'realtime',
          model,
          instructions,
          audio: {
            input: {
              // Phones and laptops on speaker: filter room noise and the AI's own echo, and only
              // treat clear speech as the caller talking (so the AI isn't cut off by noise).
              noise_reduction: { type: 'far_field' },
              // Semantic turn-taking: the AI answers when the caller has finished a thought and isn't
              // cut off by its own voice echoing from a speaker or by room noise (calls used to stall).
              // eagerness 'low': waits longer before answering, so a caller reading out a phone number
              // or spelling an email with pauses isn't cut off half-way (callers' feedback, Nov 2026).
              turn_detection: { type: 'semantic_vad', eagerness: 'low', create_response: true, interrupt_response: true },
            },
            output: { voice },
          },
          tools: [MEETING_TOOL, WHATSAPP_TOOL, ...(auto ? [calendlySvc.SLOTS_TOOL] : [])],
          tool_choice: 'auto',
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.value) {
      logEvent(req, 'ai.call.error', `Could not open an AI call on /${card.username}: ${r.status} ${data.error?.message || ''}`.slice(0, 400), { level: 'error', userId: card.userId });
      return res.status(502).json({ msg: 'The AI call could not start right now. Please try the chat instead.' });
    }
    const call = await AiCall.create({ vcardId: card._id, userId: card.userId, mode, model, maxSeconds, cohort: cohortOf(req.body.cohort) });
    logEvent(req, 'ai.call.start', `AI ${mode} call started on /${card.username}`, { userId: card.userId });
    res.json({ callId: String(call._id), clientSecret: data.value, model, maxSeconds, voice });
  } catch (err) {
    logEvent(req, 'ai.call.error', err.message, { level: 'error' });
    res.status(500).json({ msg: 'The AI call could not start right now. Please try again.' });
  }
});

// ─── The call AI's tools (run by POST /meeting, /slots, /whatsapp for OpenAI calls, where the
// browser relays them, and by POST /turn for 'llm' calls, where the server runs them itself) ───
const httpErr = (status, msg) => Object.assign(new Error(msg), { status });
const CALL_TTL = 2 * 3600 * 1000;

async function runMeeting({ req, card, call, args }) {
  if ((call.meetings || []).length >= 3) throw httpErr(429, 'Meetings already noted for this call.');
  const parsed = parseMeeting(args);
  if (parsed.error) throw httpErr(400, parsed.error);
  const persona = (await AiPersona.findOne({ vcardId: card._id }).select('bookingUrl calendly').lean()) || {};
  const out = await recordMeeting({ req, card, persona, m: parsed.m, source: `${call.mode} call`, cohort: call.cohort });
  await AiCall.updateOne({ _id: call._id }, { $push: { meetings: parsed.m } });
  (call.meetings ||= []).push(parsed.m);
  return { ok: true, ...out };
}

async function runSlots({ card, args }) {
  const persona = (await AiPersona.findOne({ vcardId: card._id }).select('calendly').lean()) || {};
  const cfg = await calendlyAuto(card, persona);
  if (!cfg) throw httpErr(400, 'Calendly is not connected.');
  return calendlySvc.freeSlots(cfg, { date: String(args.date || ''), partOfDay: String(args.part_of_day || '') });
}

async function runWhatsApp({ req, card, call, args }) {
  if ((call.whatsappSends || 0) >= 3) throw httpErr(429, 'Already sent on WhatsApp for this call.');
  const parsed = parseRequest(args);
  if (parsed.error) throw httpErr(400, parsed.error);
  await AiCall.updateOne({ _id: call._id }, { $inc: { whatsappSends: 1 } });
  call.whatsappSends = (call.whatsappSends || 0) + 1;
  return { ok: true, ...(await sendInfo({ req, card, r: parsed.r, source: `${call.mode} call`, cohort: call.cohort })) };
}

// The live call of this card (errors carry .status).
async function liveCall(username, callId, cardFields, callSelect = '') {
  const id = String(callId || '');
  if (!/^[a-f0-9]{24}$/.test(id)) throw httpErr(400, 'Bad call id');
  const card = await vCard.findOne({ username }).select(cardFields);
  const call = card && (await AiCall.findOne({ _id: id, vcardId: card._id }).select(callSelect));
  if (!call) throw httpErr(404, 'Call not found');
  if (Date.now() - call.createdAt.getTime() > CALL_TTL) throw httpErr(400, 'This call has ended.');
  return { card, call };
}
// dynamicLinks: the owner's WhatsApp for the meeting alert (services/whatsappInfo ownerWhatsApp).
const CARD_FIELDS = '_id userId username title personalInfo dynamicLinks services';
const sendErr = (req, res, err, event, msg, status = 500) => {
  if (err.status && err.status < 500) return res.status(err.status).json({ msg: err.message });
  logEvent(req, event, err.message, { level: 'error' });
  return res.status(status).json({ msg });
};

// POST /api/ai-call/:username/meeting  { callId, name, whatsapp, email, purpose, preferred_time, notes }
// Run by the browser when the (OpenAI) call AI calls save_meeting_request.
router.post('/:username/meeting', aiCallLimiter, async (req, res) => {
  try {
    const { card, call } = await liveCall(req.params.username, req.body.callId, CARD_FIELDS);
    res.json(await runMeeting({ req, card, call, args: req.body }));
  } catch (err) {
    sendErr(req, res, err, 'ai.call.meeting.error', 'Could not save the meeting.');
  }
});

// POST /api/ai-call/:username/slots  { callId, date, part_of_day } → free Calendly times (the call AI
// asked with find_meeting_times).
router.post('/:username/slots', aiCallLimiter, async (req, res) => {
  try {
    const { card } = await liveCall(req.params.username, req.body.callId, '_id userId username dynamicLinks', 'createdAt');
    res.json({ times: await runSlots({ card, args: req.body }) });
  } catch (err) {
    sendErr(req, res, err, 'ai.call.slots.error', `Calendly could not be reached (${String(err.message).slice(0, 120)}).`, 502);
  }
});

// POST /api/ai-call/:username/whatsapp  { callId, name, whatsapp, topic, summary }
// Run by the browser when the (OpenAI) call AI calls send_whatsapp_info.
router.post('/:username/whatsapp', aiCallLimiter, async (req, res) => {
  try {
    const { card, call } = await liveCall(req.params.username, req.body.callId, CARD_FIELDS);
    res.json(await runWhatsApp({ req, card, call, args: req.body }));
  } catch (err) {
    sendErr(req, res, err, 'ai.call.whatsapp.error', 'Could not send it on WhatsApp.');
  }
});

// ─── 'llm' calls: one turn ────────────────────────────────────────────────────────────────────
// POST /api/ai-call/:username/turn  { callId, messages: [{ role: user|assistant, text }], image? }
// The browser heard the caller (speech-to-text); this asks the text AI what to say, runs any tool
// it calls (meeting / free times / WhatsApp) and returns { reply, meeting?, waInfo? } for the
// browser to speak and show. messages = [] asks for the opening hello.
const toolDefs = (auto) => [MEETING_TOOL, WHATSAPP_TOOL, ...(auto ? [calendlySvc.SLOTS_TOOL] : [])].map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters }));
const cleanSpoken = (t) => String(t || '')
  .replace(/\[\[[^\]]*\]\]/g, '')
  .replace(/https?:\/\/\S+/g, '')
  .replace(/[*_#`>|]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

router.post('/:username/turn', aiTurnLimiter, async (req, res) => {
  try {
    const { card, call } = await liveCall(req.params.username, req.body.callId, CARD_FIELDS, '+instructions');
    if (call.engine !== 'llm') return res.status(400).json({ msg: 'Not a browser-voice call.' });
    if (call.endedAt) return res.status(400).json({ msg: 'This call has ended.' });
    const ai = getLLM();
    if (!ai) return res.status(503).json({ msg: 'The AI is not available right now.' });

    // The last 20 turns as plain text; must start with the caller and alternate (repeats merged).
    const history = (Array.isArray(req.body.messages) ? req.body.messages : [])
      .filter((m) => m && ['user', 'assistant'].includes(m.role) && typeof m.text === 'string' && m.text.trim())
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.text.trim().slice(0, 1500) }));
    let convo = [];
    for (const m of history) {
      const last = convo[convo.length - 1];
      if (last && last.role === m.role) last.content += `\n${m.content}`;
      else convo.push({ ...m });
    }
    if (!convo.length || convo[0].role !== 'user') convo.unshift({ role: 'user', content: '(The call has just connected. Greet the caller now.)' });
    if (convo[convo.length - 1].role !== 'user') convo.push({ role: 'user', content: '(continue)' });
    // Video: the caller's camera picture goes with their latest words.
    const img = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]{100,})$/.exec(String(req.body.image || ''));
    if (img && img[2].length < 400000) {
      const last = convo[convo.length - 1];
      last.content = [{ type: 'image', source: { type: 'base64', media_type: `image/${img[1]}`, data: img[2] } }, { type: 'text', text: `${last.content}\n(The picture is the caller's camera right now.)` }];
    }

    const tools = toolDefs(call.calendlyAuto);
    const out = { reply: '', meeting: null, waInfo: null };
    let completion;
    for (let round = 0; round < 4; round++) {
      completion = await ai.messages.create({ model: call.model, max_tokens: 350, system: call.instructions, messages: convo, tools, temperature: 0.5 });
      const uses = completion.content.filter((b) => b.type === 'tool_use');
      if (completion.stop_reason !== 'tool_use' || !uses.length) break;
      const results = [];
      for (const use of uses) {
        let result;
        try {
          if (use.name === 'save_meeting_request') {
            const m = await runMeeting({ req, card, call, args: use.input || {} });
            out.meeting = m;
            result = m.calendly
              ? { ok: true, booked: false, calendly_calendar_opened_on_screen: true }
              : m.scheduled
                ? { ok: true, booked: true, when: m.when, meeting_link_shown_on_screen: true, invite_emailed_to_caller: m.invited, ...(m.calendlyBooked ? { booked_in_calendly: true, invite_emailed_by_calendly: true } : {}) }
                : { ok: true, booked: false, link_shown_on_screen: true, booking_page: m.booking };
          } else if (use.name === 'find_meeting_times') {
            const times = await runSlots({ card, args: use.input || {} });
            result = times.length ? { ok: true, times } : { ok: true, times: [], note: 'No free times then. Ask for another day.' };
          } else if (use.name === 'send_whatsapp_info') {
            const w = await runWhatsApp({ req, card, call, args: use.input || {} });
            out.waInfo = w;
            result = { ok: true, sent: w.sent, owner_told: true, button_shown_on_screen: !w.sent && !!w.tapLink };
          } else result = { ok: false, error: 'Unknown tool' };
        } catch (err) {
          result = { ok: false, error: err.status && err.status < 500 ? err.message : 'Something went wrong. Tell the caller and offer to try again.' };
          if (!err.status || err.status >= 500) logEvent(req, 'ai.call.tool.error', `${use.name}: ${err.message}`, { level: 'error', userId: card.userId });
        }
        results.push({ type: 'tool_result', tool_use_id: use.id, content: JSON.stringify(result) });
      }
      convo = [...convo, { role: 'assistant', content: completion.content }, { role: 'user', content: results }];
    }
    out.reply = cleanSpoken(completion.content.filter((b) => b.type === 'text').map((b) => b.text).join(' ')) || 'Ji, bataiye, main aapki kya madad kar sakti hoon?';
    res.json(out);
  } catch (err) {
    sendErr(req, res, err, 'ai.call.turn.error', 'The AI could not answer just now. Please say that again.', 502);
  }
});

// POST /api/ai-call/:username/end  { callId, seconds }
router.post('/:username/end', async (req, res) => {
  try {
    const id = String(req.body.callId || '');
    if (!/^[a-f0-9]{24}$/.test(id)) return res.status(400).json({ msg: 'Bad call id' });
    const call = await AiCall.findById(id);
    if (!call || call.endedAt) return res.json({ ok: true });
    call.seconds = Math.max(0, Math.min(call.maxSeconds, Math.round(Number(req.body.seconds) || 0)));
    call.endedAt = new Date();
    await call.save();
    res.json({ ok: true });
  } catch {
    res.json({ ok: true });
  }
});

module.exports = router;
module.exports.cardCalls = cardCalls;
