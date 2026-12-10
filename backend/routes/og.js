// Link previews (Open Graph + Twitter Card) for public cards.
// The React site can't set these for crawlers (they don't run JavaScript), so the Hostinger
// front door (public/og.php) asks this route for a card's tags and puts them into index.html.
const express = require('express');
const router = express.Router();
const vCard = require('../models/vCard');
const VcardSettings = require('../models/VcardSettings');
const { cardImage } = require('../utils/cardImage');
const { isPublicCard } = require('../utils/cardVisibility');
const User = require('../models/User');
const Product = require('../models/Product');
const { isPaid, PRICING_ENABLED } = require('../constants/plans');

const SITE = (process.env.SITE_URL || 'https://aicardly.com').replace(/\/$/, '');
const DEFAULT_IMAGE = `${SITE}/og-image.jpg`;

const esc = (s) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
// Cut at a word boundary, no ellipsis (for meta descriptions).
const cutWords = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const cut = t.slice(0, n + 1).replace(/\s+\S*$/, '');
  return cut.replace(/[,;:\s-]+$/, '');
};
// The city from a plain address on the card ("C-424, Lake Gardens, Kolkata - 700045" → "Kolkata").
const cityOf = (links) => {
  const loc = (links || []).find((l) => /location|address/i.test(`${l.fieldType} ${l.title}`) && l.url && !/^https?:|maps|goo\.gl/i.test(l.url));
  if (!loc) return '';
  const parts = loc.url.split(',').map((x) => x.replace(/[-–]?\s*\d{5,6}\b/g, '').replace(/\b(india)\b/i, '').trim()).filter(Boolean);
  const city = parts.reverse().find((x) => /^[A-Za-z .]{3,30}$/.test(x));
  return city || '';
};

const oneLine = (s, n) => {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};

// ─── GET /api/og/_sitemap → [{ u, t }] public cards for sitemap.xml ─────────
// Real, live cards only: a username and a name, owner not blocked/removed/admin, on a paid or
// lifetime plan (a trial card pauses after 24 hours), "Search Engine Indexing" on, and not a
// test-looking username (only digits, or test/demo/admin/qa/hlo).
const TEST_USERNAME = /^\d+$|(^|-)(test|testing|demo|admin|qa|hlo|dummy|sample)\d*(-|$)/i;
router.get('/_sitemap', async (req, res) => {
  try {
    const hidden = await VcardSettings.find({ seoIndexing: false }).distinct('vcardId');
    const cards = await vCard
      .find({ username: { $nin: [null, ''] }, 'personalInfo.name': { $nin: [null, ''] }, _id: { $nin: hidden }, adminHidden: { $ne: true } })
      .select('username updatedAt userId')
      .sort({ updatedAt: -1 })
      .limit(45000)
      .lean();
    const owners = new Map(
      (await User.find({ _id: { $in: cards.map((c) => c.userId) } })
        .select('plan planExpiry lifetime email isAdmin isBlocked deletedAt status')
        .lean()).map((u) => [String(u._id), u]),
    );
    const live = cards.filter((c) => {
      const u = owners.get(String(c.userId));
      if (!u || u.deletedAt || u.isBlocked || u.status === 'inactive' || u.isAdmin) return false;
      if (TEST_USERNAME.test(c.username)) return false;
      // A free-trial card pauses after 24 hours, so only paid / lifetime cards are listed.
      return !PRICING_ENABLED || isPaid(u);
    });
    res.set('Cache-Control', 'public, max-age=3600, s-maxage=3600');
    res.json(live.map((c) => ({ u: c.username, t: (c.updatedAt || new Date()).toISOString().slice(0, 10) })));
  } catch (err) {
    console.error('Sitemap error:', err.message);
    res.status(500).json({ msg: 'Could not build sitemap' });
  }
});

// The card drawn on the server (ssr/card.mjs, built from the frontend's card code by
// FRONTEND/scripts/build-card-ssr.mjs). Loaded once per server instance.
let renderer = null;
const cardRenderer = () => {
  renderer ||= import('../ssr/card.mjs').catch((err) => {
    renderer = null;
    throw err;
  });
  return renderer;
};

// The card's HTML as the app draws it, or '' (og.php puts it on the page so the card shows before
// the app's JavaScript has loaded). Never fails the request.
async function cardBody(username) {
  try {
    const [pc, ai] = await Promise.all([require('./vcard').publicCard(username), require('./ai').publicPersona(username)]);
    if (pc.status !== 200) return '';
    const { renderCard } = await cardRenderer();
    // The same JSON the browser gets from /api/vcard/public/:username.
    return await renderCard(JSON.parse(JSON.stringify(pc.body)), ai);
  } catch (err) {
    console.error('Card render error:', err.message);
    return '';
  }
}

// ProfilePage + the person or business behind the card (empty fields left out).
function profileSchema({ card, p, name, designation, title, url, city, services }) {
  const links = card.dynamicLinks || [];
  const first = (re) => links.find((l) => re.test(`${l.fieldType} ${l.title}`) && l.url)?.url?.trim();
  const phone = first(/phone|mobile|call/i);
  const email = first(/email/i);
  const website = first(/website/i);
  const sameAs = links.filter((l) => /linkedin|instagram|facebook|github|youtube|twitter|x\.com/i.test(`${l.fieldType} ${l.url}`) && /^https?:/i.test(l.url)).map((l) => l.url);
  // A person when there is a designation; otherwise the card is for a business.
  const isPerson = Boolean(designation) && name !== p.company;
  const entity = {
    '@type': isPerson ? 'Person' : 'Organization',
    '@id': `${url}#entity`,
    name,
    ...(isPerson && designation ? { jobTitle: designation } : {}),
    ...(isPerson && p.company ? { worksFor: { '@type': 'Organization', name: p.company, ...(website ? { url: website } : {}) } } : {}),
    ...(p.profilePic ? { image: p.profilePic } : {}),
    ...(phone ? { telephone: phone } : {}),
    ...(email ? { email } : {}),
    ...(website ? { url: /^https?:/i.test(website) ? website : `https://${website}` } : {}),
    ...(city ? { address: { '@type': 'PostalAddress', addressLocality: city, addressCountry: 'IN' } } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    ...(services.length ? { makesOffer: services.map((s) => ({ '@type': 'Offer', itemOffered: { '@type': 'Service', name: s } })) } : {}),
  };
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ProfilePage',
        '@id': `${url}#webpage`,
        url,
        name: title,
        isPartOf: { '@id': `${SITE}/#website` },
        ...(card.updatedAt ? { dateModified: new Date(card.updatedAt).toISOString() } : {}),
        mainEntity: { '@id': `${url}#entity` },
      },
      entity,
    ],
  };
}

// ─── GET /api/og/:username → { head } (meta tags for that card); ?body=1 adds { body } ──────
router.get('/:username', async (req, res) => {
  try {
    const username = String(req.params.username || '').toLowerCase();
    const card = await vCard.findOne({ username }).select('username personalInfo userId adminHidden dynamicLinks updatedAt').lean();
    if (!(await isPublicCard(card))) return res.status(404).json({ msg: 'Card not found' });
    // Owner's "Search Engine Indexing" switch (Advanced Settings).
    const settings = await VcardSettings.findOne({ vcardId: card._id }).select('seoIndexing').lean();
    // Search engines only see real, live cards: indexing on, a name and designation filled in, and
    // (while plans are on) a paid or lifetime owner (a trial card pauses after 24 hours).
    const owner = PRICING_ENABLED ? await User.findById(card.userId).select('plan planExpiry lifetime email').lean() : null;
    const indexable = settings?.seoIndexing !== false
      && Boolean(card.personalInfo?.name && card.personalInfo?.designation)
      && (!PRICING_ENABLED || (owner && isPaid(owner)));

    const p = card.personalInfo || {};
    const name = oneLine(p.name, 60) || card.username;
    const role = oneLine([p.designation, p.company].filter(Boolean).join(' · '), 70);
    const url = `${SITE}/${card.username}`;
    // Title and description from the card (Aicardly_SEO_AEO_GEO_Implementation.md, Part C):
    // "{name}, {designation} | Aicardly" if it fits in 58 characters, else "{name} | {designation}",
    // else "{name} Digital Business Card | Aicardly".
    // The role part only ("Founder, Educator · Promise Centre" → "Founder, Educator"); the company is separate.
    const designation = oneLine(String(p.designation || '').split(/\s+[·|]\s+/)[0], 90);
    const fit = (t) => (t.length <= 58 ? t : null);
    const title = (designation && (fit(`${name}, ${designation} | Aicardly`) || fit(`${name} | ${designation}`)))
      || `${name} Digital Business Card | Aicardly`;
    const city = cityOf(card.dynamicLinks);
    const services = (await Product.find({ vcardId: card._id }).sort('order').select('title').limit(3).lean())
      .map((x) => oneLine(x.title, 40)).filter(Boolean);
    const who = [name, designation].filter(Boolean).join(', ') + (city ? ` in ${city}` : '');
    // As many of the top services as fit in 158 characters; none, the general wording.
    const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs[0]);
    const options = [3, 2, 1].filter((n) => n <= services.length)
      .map((n) => `Connect with ${who}. Save contact, chat on WhatsApp or ask the AI about ${list(services.slice(0, n))}.`);
    options.push(`Connect with ${who}. Save the contact, chat on WhatsApp or call in one tap, and ask the AI assistant your questions.`,
      `Connect with ${who}. Save contact, chat on WhatsApp or ask the AI assistant.`);
    const description = options.find((t) => t.length <= 158)
      || cutWords(`Connect with ${who}. Save the contact, chat on WhatsApp or call in one tap, and ask the AI assistant your questions.`, 158);
    const generated = cardImage({ photo: p.profilePic, name, role, link: url.replace(/^https?:\/\//, '') });
    const image = generated || DEFAULT_IMAGE;
    const alt = `${name}'s digital business card on Aicardly`;

    const tags = [
      `<title>${esc(title)}</title>`,
      `<meta name="description" content="${esc(description)}" />`,
      `<meta name="robots" content="${indexable ? 'index, follow, max-image-preview:large' : 'noindex, follow'}" />`,
      `<link rel="canonical" href="${esc(url)}" />`,
      `<link rel="alternate" hreflang="en-IN" href="${esc(url)}" />`,
      `<link rel="alternate" hreflang="x-default" href="${esc(url)}" />`,
      `<meta property="og:type" content="profile" />`,
      `<meta property="og:site_name" content="Aicardly" />`,
      `<meta property="og:locale" content="en_IN" />`,
      `<meta property="og:url" content="${esc(url)}" />`,
      `<meta property="og:title" content="${esc(title)}" />`,
      `<meta property="og:description" content="${esc(description)}" />`,
      `<meta property="og:image" content="${esc(image)}" />`,
      `<meta property="og:image:secure_url" content="${esc(image)}" />`,
      `<meta property="og:image:type" content="image/jpeg" />`,
      `<meta property="og:image:width" content="1200" />`,
      `<meta property="og:image:height" content="630" />`,
      `<meta property="og:image:alt" content="${esc(alt)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${esc(title)}" />`,
      `<meta name="twitter:description" content="${esc(description)}" />`,
      `<meta name="twitter:image" content="${esc(image)}" />`,
      `<meta name="twitter:image:alt" content="${esc(alt)}" />`,
    ];
    if (indexable) tags.push(`<script type="application/ld+json">${JSON.stringify(profileSchema({ card, p, name, designation, title, url, city, services })).replace(/</g, '\\u003c')}</script>`);
    // Crawlers re-check often; a short shared cache keeps previews fresh after profile edits.
    res.set('Cache-Control', 'public, max-age=300, s-maxage=600');
    const body = req.query.body ? await cardBody(username) : undefined;
    res.json({ head: tags.join('\n    '), title, description, image, url, ...(body !== undefined ? { body } : {}) });
  } catch (err) {
    console.error('OG error:', err.message);
    res.status(500).json({ msg: 'Could not build preview' });
  }
});

// ─── GET /api/og/invite/:link → { head } for a wedding invitation (/invite/<link>) ──────────
// WhatsApp / Facebook previews show the couple's names, date, venue and their photo.
router.get('/invite/:link', async (req, res) => {
  try {
    const { publicInvite } = require('./wedding');
    const inv = await publicInvite(req.params.link);
    if (!inv) return res.status(404).json({ msg: 'Invitation not found' });
    const { OCCASIONS } = require('../constants/occasions');
    const { occasionOf } = require('../constants/weddingTemplates');
    const o = OCCASIONS[occasionOf(inv.template)] || OCCASIONS.wedding;
    const couple = oneLine(
      o.couple ? [inv.coupleOne, inv.coupleTwo].filter(Boolean).join(` ${inv.amp || '&'} `) : inv.coupleOne || '',
      80
    );
    const url = `${SITE}/invite/${inv.link}`;
    const title = o.rsvp ? `${couple} – ${o.label} Invitation` : `${o.label} from ${couple}`;
    const description = oneLine(
      o.rsvp
        ? [`You are invited to the ${o.event} of ${couple}`, inv.date, inv.venueName && `at ${inv.venueName}`].filter(Boolean).join(' · ') + '. Tap to see the details, venue and RSVP.'
        : [inv.tagline || `Warm wishes from ${couple}`, 'Tap to open your greeting.'].join(' · '),
      200
    );
    // Cloudinary photos are cut to the 1200×630 preview size.
    const photo = inv.image || '';
    const image = /res\.cloudinary\.com\/.+\/image\/upload\//.test(photo)
      ? photo.replace('/image/upload/', '/image/upload/c_fill,g_auto,w_1200,h_630,f_jpg,q_auto/')
      : photo || DEFAULT_IMAGE;
    const tags = [
      `<title>${esc(title)}</title>`,
      `<meta name="description" content="${esc(description)}" />`,
      `<meta name="robots" content="noindex, follow" />`,
      `<link rel="canonical" href="${esc(url)}" />`,
      `<meta property="og:type" content="website" />`,
      `<meta property="og:site_name" content="Aicardly" />`,
      `<meta property="og:locale" content="en_IN" />`,
      `<meta property="og:url" content="${esc(url)}" />`,
      `<meta property="og:title" content="${esc(title)}" />`,
      `<meta property="og:description" content="${esc(description)}" />`,
      `<meta property="og:image" content="${esc(image)}" />`,
      `<meta property="og:image:secure_url" content="${esc(image)}" />`,
      `<meta property="og:image:width" content="1200" />`,
      `<meta property="og:image:height" content="630" />`,
      `<meta property="og:image:alt" content="${esc(title)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
      `<meta name="twitter:title" content="${esc(title)}" />`,
      `<meta name="twitter:description" content="${esc(description)}" />`,
      `<meta name="twitter:image" content="${esc(image)}" />`,
    ];
    res.set('Cache-Control', 'public, max-age=300, s-maxage=600');
    res.json({ head: tags.join('\n    '), title, description, image, url });
  } catch (err) {
    console.error('OG invite error:', err.message);
    res.status(500).json({ msg: 'Could not build preview' });
  }
});

module.exports = router;
