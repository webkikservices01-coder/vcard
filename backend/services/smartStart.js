// Onboarding "smart start": from a name, an industry and/or a link (website, Aicardly card,
// Instagram, LinkedIn…) the AI guesses what the person does and picks the card's look.
//
//   guess({ name, industry, link, allowed }) → { read, industry, look, best, source }
//     read   the details in the card-scan shape (services/cardScan.parse), so onboarding can save
//            them through POST /api/ai/scan-card { read } like a scanned visiting card
//     look   { template, palette, mode, name, reason }: one of the 100 ready looks (10 templates
//            × 5 palettes × light/dark, all contrast-checked), only from the allowed templates
//     best   the ideal template for the industry when it is not in `allowed` (shown locked)
//
// Contact details (phones, emails, social links) are kept only if they are really on the page
// that was read. Designation, bio and services may be inferred: that is the point of the guess.
const { parse: parseHtml } = require('node-html-parser');
const axios = require('axios');
const { fetchPage } = require('../utils/safeFetch');
const { getLLM } = require('../utils/llm');
const scan = require('./cardScan');

// Templates and their 5 palettes (FRONTEND/src/webcard/theme/palettes.js, same order).
const CATALOG = [
  ['webkik-signature', 'light', 'Clean modern all-rounder, any profession', ['Webkik Pink', 'Berry', 'Violet Wave', 'Teal Fresh', 'Ocean Blue']],
  ['aurora-ai', 'dark', 'Futuristic: tech founders, AI/SaaS, startups', ['Violet Pulse', 'Ocean Cyan', 'Emerald Mint', 'Sunset Coral', 'Mono Graphite']],
  ['minimal-pro', 'light', 'Swiss, trustworthy: consultants, CAs, lawyers, corporate', ['Royal Blue', 'Midnight Navy', 'Forest Ledger', 'Burgundy Counsel', 'Graphite']],
  ['neo-brutal', 'light', 'Bold, playful: designers, agencies, marketers, food brands', ['Tangerine Pop', 'Bubblegum', 'Acid Lime', 'Electric Blue', 'Mint Crush']],
  ['luxe-noir', 'dark', 'Elegant, cinematic: real estate, jewellery, luxury, premium brands', ['Gilded Noir', 'Rose Gold', 'Platinum', 'Emerald Velvet', 'Sapphire Night']],
  ['split-hero-corporate', 'light', 'Structured, credible: sales, B2B, bankers, insurance, industry', ['Treasury Green', 'Ocean Trust', 'Slate Steel', 'Crimson Board', 'Royal Plum']],
  ['soft-bento-wellness', 'light', 'Warm, gentle: doctors, clinics, coaches, wellness, beauty', ['Sage Clinic', 'Blush Care', 'Lavender Calm', 'Sunny Peach', 'Ocean Breeze']],
  ['creator-reel', 'dark', 'Energetic: influencers, creators, photographers, fitness, events', ['Hot Sunset', 'Neon Violet', 'Electric Lime', 'Ice Blue', 'Golden Hour']],
  ['dev-terminal', 'dark', 'Code style: software developers, IT, engineers', ['GitHub Dark', 'Dracula', 'Solarized', 'Monokai', 'Nord']],
  ['editorial-architect', 'light', 'Magazine style: architects, interiors, writers, boutiques', ['Terracotta', 'Olive Studio', 'Ink Blue', 'Clay Rose', 'Charcoal']],
];
const IDS = CATALOG.map((t) => t[0]);
const NATIVE = Object.fromEntries(CATALOG.map((t) => [t[0], t[1]]));

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const clip = (s, n) => clean(s).slice(0, n);
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });

// ─── Reading the link ────────────────────────────────────────────────────────
const toUrl = (raw) => {
  let s = clean(raw);
  if (!s) return null;
  if (/^@[\w.]{2,30}$/.test(s)) s = `https://instagram.com/${s.slice(1)}`;
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return /\./.test(u.hostname) ? u : null;
  } catch {
    return null;
  }
};

// An Aicardly card link: read the card from the database (no web request needed).
const OWN_HOSTS = /(^|\.)(aicardly\.com|mycardlink\.site)$/i;
async function readOwnCard(u) {
  const username = u.pathname.split('/').filter(Boolean)[0];
  if (!username) return null;
  const vCard = require('../models/vCard');
  const Product = require('../models/Product');
  const card = await vCard.findOne({ username: username.toLowerCase(), adminHidden: { $ne: true } }).lean();
  if (!card) return null;
  const items = await Product.find({ vcardId: card._id }).select('title description kind').limit(12).lean();
  const p = card.personalInfo || {};
  const lines = [
    `Name: ${p.name || ''}`, `Designation: ${p.designation || ''}`, `Company: ${p.company || ''}`, `About: ${p.bio || ''}`,
    ...(card.dynamicLinks || []).map((l) => `${l.fieldType}: ${l.url}`),
    ...items.map((i) => `${i.kind === 'service' ? 'Service' : 'Product'}: ${i.title}${i.description ? ` - ${i.description}` : ''}`),
  ];
  const text = lines.join('\n');
  return { url: u.href, title: p.name || username, text, hay: text };
}

// What a page says about its owner: title, descriptions, headings, contact links and text.
function pageFacts(html, url) {
  const root = parseHtml(html);
  const meta = (sel) => clean(root.querySelector(sel)?.getAttribute('content'));
  const contacts = new Set();
  for (const a of root.querySelectorAll('a[href]')) {
    const h = a.getAttribute('href') || '';
    if (/^(tel:|mailto:|https?:\/\/(wa\.me|api\.whatsapp\.com|(www\.)?(instagram|facebook|linkedin|youtube|x|twitter)\.com)\/)/i.test(h)) contacts.add(h.slice(0, 200));
  }
  const ld = root.querySelectorAll('script[type="application/ld+json"]').map((s) => s.text).join(' ').slice(0, 3000);
  const heads = root.querySelectorAll('h1,h2,h3').map((h) => clean(h.text)).filter(Boolean).slice(0, 25);
  root.querySelectorAll('script,style,noscript,svg,iframe').forEach((n) => n.remove());
  const body = clean(root.querySelector('body')?.text || root.text).slice(0, 7000);
  const title = clean(root.querySelector('title')?.text);
  const text = [
    `URL: ${url}`, `Title: ${title}`,
    `Description: ${meta('meta[name="description"]') || meta('meta[property="og:description"]')}`,
    `Site name: ${meta('meta[property="og:site_name"]')} ${meta('meta[property="og:title"]')}`,
    `Headings: ${heads.join(' | ')}`,
    contacts.size ? `Contact links: ${[...contacts].join(' ')}` : '',
    ld ? `Structured data: ${clean(ld)}` : '',
    `Page text: ${body}`,
  ].filter(Boolean).join('\n');
  return { title, text, hay: html };
}

async function readLink(raw) {
  const u = toUrl(raw);
  if (!u) return { error: "That doesn't look like a link." };
  try {
    if (OWN_HOSTS.test(u.hostname)) {
      const own = await readOwnCard(u);
      if (own) return own;
    }
    const r = await fetchPage(u.href, { timeoutMs: 9000 });
    const facts = pageFacts(r.html, r.url);
    // Social sites show a login wall to bots: then only the link itself is a clue.
    if (facts.text.length < 250 || /log ?in|sign ?up/i.test(facts.title) && facts.text.length < 900) {
      return { url: u.href, title: facts.title, text: `${facts.text}\n(The page showed little: use the link itself as a clue.)`, hay: r.html, thin: true };
    }
    return { url: r.url, ...facts };
  } catch (err) {
    return { url: u.href, text: `URL: ${u.href}\n(The page could not be opened: use the link itself as a clue, e.g. the handle or domain name.)`, hay: '', error: err.message, thin: true };
  }
}

// ─── The AI ──────────────────────────────────────────────────────────────────
const SYSTEM = `You set up a digital business card for a new user of Aicardly (India). From their name, their industry and/or what was read from a link they gave, work out what they do and pick the card's look.

Templates (id · native mode · best for · palettes 0-4):
${CATALOG.map(([id, native, forWho, pals]) => `- ${id} · ${native} · ${forWho} · ${pals.map((p, i) => `${i} ${p}`).join(', ')}`).join('\n')}

Reply with ONLY one JSON object:
{"industry":"", "name":"", "designation":"", "company":"", "tagline":"", "services":[{"title":"","description":""}], "phones":[{"number":"","label":""}], "whatsapp":"", "emails":[""], "website":"", "address":"", "linkedin":"", "instagram":"", "facebook":"", "twitter":"", "youtube":"", "best":{"template":"","palette":0,"mode":"light|dark"}, "look":{"template":"","palette":0,"mode":"light|dark","name":"","reason":""}}

Rules:
- industry: 1-4 words, e.g. "Dental clinic", "Real estate", "Digital marketing agency". Infer it from everything given.
- name: the person's name if the link shows one, else the name given (keep it as typed). company: the business / brand name.
- designation: their likely title, e.g. "Dentist", "Founder & CEO", "Property Consultant", "Chartered Accountant". When unsure, a sensible title for that industry.
- tagline: one warm line about what they offer, max 18 words, in English, first person or brand voice.
- services: 3-6 things they most likely offer (title max 5 words, description max 14 words). Use the page's own services when it lists them.
- phones, whatsapp, emails, website, address, social links: ONLY when they appear in the link's text. Never invent contact details. Phones in international form (+91 98765 43210).
- best: the ideal template + palette + mode for this industry among ALL templates.
- look: the best choice among ONLY these allowed templates: ALLOWED. Pick the palette whose colour fits the industry (e.g. clinic → green/teal/blue, law → navy/burgundy, beauty → rose/berry, luxury → gold, tech → violet/cyan). mode: light or dark, whichever suits the industry. name: a 2-3 word name for the look; reason: max 14 words on why it fits.`;

// OpenAI first when its key is set (fast, JSON mode), else the configured AI (NVIDIA / Claude).
async function askJson(system, user, opts = {}) {
  if (process.env.OPENAI_API_KEY) {
    try {
      const model = process.env.OPENAI_TEXT_MODEL || process.env.OPENAI_SCAN_MODEL || 'gpt-4.1-mini';
      const { data } = await axios.post(
        'https://api.openai.com/v1/chat/completions',
        { model, max_tokens: 1200, temperature: opts.temperature ?? 0.3, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] },
        { headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` }, timeout: 30000 },
      );
      return { text: data.choices?.[0]?.message?.content || '', model: data.model || model, usage: { input_tokens: data.usage?.prompt_tokens || 0, output_tokens: data.usage?.completion_tokens || 0 } };
    } catch (err) {
      if (!getLLM()) throw new Error(`OpenAI ${err.response?.status || ''}: ${err.response?.data?.error?.message || err.message}`);
      console.error(JSON.stringify({ event: 'smart_start.openai_failed', msg: err.message }));
    }
  }
  const llm = getLLM();
  if (!llm) throw fail('AI is not set up on the server yet.', 503);
  const r = await llm.messages.create({ model: 'claude-sonnet-5', max_tokens: 1200, system, messages: [{ role: 'user', content: user }] });
  return { text: r.content.filter((b) => b.type === 'text').map((b) => b.text).join(''), model: r.model, usage: r.usage };
}

const pickLook = (l, allowed) => {
  const template = allowed.includes(l?.template) ? l.template : null;
  if (!template) return null;
  const palette = Math.max(0, Math.min(4, parseInt(l.palette, 10) || 0));
  const mode = ['light', 'dark'].includes(l.mode) ? l.mode : NATIVE[template];
  return { template, palette, mode, name: clip(l.name, 40), reason: clip(l.reason, 140) };
};

// Keeps only contact details that are really on the page (digits / text found in its HTML).
function onPage(d, hay) {
  const digits = String(hay || '').replace(/\D/g, '');
  const low = String(hay || '').toLowerCase();
  const has10 = (n) => {
    const x = String(n || '').replace(/\D/g, '').slice(-10);
    return x.length >= 8 && digits.includes(x);
  };
  const hasText = (v) => {
    const k = String(v || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    return k.length > 3 && low.includes(k);
  };
  d.phones = d.phones.filter((p) => has10(p.number));
  d.phoneNumbers = d.phones.map((p) => p.number);
  if (!has10(d.whatsapp)) d.whatsapp = '';
  d.emails = d.emails.filter(hasText);
  if (!hasText(d.address.slice(0, 25))) d.address = '';
  for (const k of ['website', 'linkedin', 'instagram', 'facebook', 'twitter', 'youtube']) if (d[k] && !hasText(d[k])) d[k] = '';
  return d;
}

async function guess({ name, industry, link, allowed }) {
  name = clip(name, 80);
  industry = clip(industry, 80);
  const ok = (Array.isArray(allowed) ? allowed : IDS).filter((t) => IDS.includes(t));
  const allowedIds = ok.length ? ok : ['webkik-signature'];
  if (!industry && !clean(link)) throw fail('Tell us your industry or paste a link.');

  const src = clean(link) ? await readLink(link) : null;
  const user = [
    `Name given: ${name || '(not given)'}`,
    `Industry given: ${industry || '(not given)'}`,
    src ? `What was read from their link:\n"""\n${src.text.slice(0, 9000)}\n"""` : 'No link given.',
  ].join('\n\n');
  const r = await askJson(SYSTEM.replace('ALLOWED', allowedIds.join(', ')), user);
  let j;
  try {
    j = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1));
  } catch {
    throw fail('The AI reply could not be read. Please try again.', 502);
  }
  // The card-scan shape, so the same saving code puts it on the card.
  const read = onPage(scan.parse(JSON.stringify({ ...j, isCard: true, kind: 'person' })), src?.hay || '');
  if (!src || src.thin) read.name = name || read.name; // the typed name wins unless a real page named them
  if (!read.name) read.name = name;
  // The link they gave goes on the card too: as their Instagram / LinkedIn / … or website.
  if (src?.url && !src.error) {
    const host = new URL(src.url).hostname.replace(/^www\./, '');
    const social = { 'instagram.com': 'instagram', 'linkedin.com': 'linkedin', 'facebook.com': 'facebook', 'youtube.com': 'youtube', 'x.com': 'twitter', 'twitter.com': 'twitter' }[host];
    if (social) read[social] = read[social] || src.url;
    else if (!OWN_HOSTS.test(host)) read.website = read.website || src.url;
  } else if (src?.url && /answered with an error/i.test(src.error || '') && !/instagram|linkedin|facebook|youtube|twitter|x\.com/i.test(src.url)) {
    read.website = read.website || src.url; // the site blocked us, but it is still their website
  }
  const look = pickLook(j.look, allowedIds) || pickLook({ ...j.best }, allowedIds) || { template: allowedIds[0], palette: 0, mode: NATIVE[allowedIds[0]], name: '', reason: '' };
  const bestT = IDS.includes(j.best?.template) ? j.best.template : null;
  const best = bestT && bestT !== look.template ? pickLook(j.best, IDS) : null;
  return {
    read,
    industry: clip(j.industry || industry, 60),
    look,
    best,
    source: src ? { url: src.url, title: clip(src.title, 100), read: !src.thin } : null,
    model: r.model,
    usage: r.usage,
  };
}

module.exports = { guess, readLink, askJson, CATALOG };
