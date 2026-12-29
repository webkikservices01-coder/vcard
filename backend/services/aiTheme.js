// AI theme designer: the AI designs a brand-new look for a card (its own colours, background,
// fonts, light/dark and layout) from the business: industry, card details and/or a link.
//
//   design({ name, industry, link, vibe, card, allowed, avoid }) → { custom, template, mode, industry }
//   buildCustom({ seeds, fonts, name, reason }) → custom   (also used when the card is saved)
//
// The AI only gives the brand's seed colours and font names. The full token set the card
// templates use (bg, surface, text, buttons, …, in light and dark) is computed here, and every
// text/fill pair is pushed to WCAG AA contrast, so an AI design can never be unreadable.
const { readLink, askJson, CATALOG } = require('./smartStart');

const IDS = CATALOG.map((t) => t[0]);
const NATIVE = Object.fromEntries(CATALOG.map((t) => [t[0], t[1]]));
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const clip = (s, n) => clean(s).slice(0, n);
const fail = (msg, status = 400) => Object.assign(new Error(msg), { status });

// Google Fonts the card can load (the AI may only pick from these).
const DISPLAY_FONTS = [
  'Playfair Display', 'Montserrat', 'Poppins', 'Sora', 'Space Grotesk', 'DM Serif Display', 'Cormorant Garamond', 'Archivo Black',
  'Outfit', 'Lora', 'Raleway', 'Bebas Neue', 'Fraunces', 'Syne', 'Manrope', 'Plus Jakarta Sans', 'Josefin Sans', 'Merriweather',
  'Unbounded', 'Cinzel', 'Lexend', 'Rubik', 'Urbanist', 'Libre Baskerville', 'Prata', 'Righteous', 'Abril Fatface', 'Quicksand',
];
const BODY_FONTS = ['Inter', 'DM Sans', 'Nunito Sans', 'Lato', 'Work Sans', 'Source Sans 3', 'Manrope', 'Poppins', 'Outfit', 'Lexend', 'Rubik', 'Open Sans'];
const pickFont = (f, list, dflt) => list.find((x) => x.toLowerCase() === clean(f).toLowerCase()) || dflt;

// ─── Colour maths ────────────────────────────────────────────────────────────
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const HEX = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i;
function rgb(hex) {
  let h = String(hex || '').trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
}
const hex = ({ r, g, b }) => '#' + [r, g, b].map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('').toUpperCase();
function hsl(c) {
  const { r, g, b } = rgb(c);
  const R = r / 255, G = g / 255, B = b / 255;
  const mx = Math.max(R, G, B), mn = Math.min(R, G, B), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d) {
    s = d / (1 - Math.abs(2 * l - 1));
    h = mx === R ? ((G - B) / d) % 6 : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s, l };
}
function fromHsl(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = clamp(s);
  l = clamp(l);
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return hex({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 });
}
const lum = (c) => {
  const f = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const { r, g, b } = rgb(c);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const x = lum(a), y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const mix = (a, b, t) => {
  const A = rgb(a), B = rgb(b);
  return hex({ r: A.r + (B.r - A.r) * t, g: A.g + (B.g - A.g) * t, b: A.b + (B.b - A.b) * t });
};
const normHex = (c, dflt) => (HEX.test(clean(c)) ? hex(rgb(clean(c))) : dflt);

// fg moved darker (on light backgrounds) or lighter (on dark ones) until it reaches `min` against every bg.
function ensure(fg, bgs, min) {
  const list = [].concat(bgs);
  const ok = (c) => list.every((b) => ratio(c, b) >= min);
  if (ok(fg)) return fg;
  const { h, s, l } = hsl(fg);
  const darker = lum(list[0]) > 0.18;
  for (let i = 1; i <= 50; i++) {
    const c = fromHsl(h, s, darker ? l - i * 0.02 : l + i * 0.02);
    if (ok(c)) return c;
  }
  return darker ? '#111111' : '#F5F5F5';
}
// Text on a filled colour: dark or white, whichever reads better; the fill is shifted if neither reaches 4.5.
function fillPair(fill) {
  const ink = '#0B0B10', white = '#FFFFFF';
  let f = fill;
  for (let i = 0; i < 30; i++) {
    const on = ratio(ink, f) >= ratio(white, f) ? ink : white;
    if (ratio(on, f) >= 4.5) return [f, on];
    const { h, s, l } = hsl(f);
    f = fromHsl(h, s, on === white ? l - 0.025 : l + 0.025);
  }
  return [f, ratio(ink, f) >= ratio(white, f) ? ink : white];
}

function lightTokens({ primary: P, secondary: S, accent: A, paper }) {
  const { h, s } = hsl(P);
  const pl = paper && hsl(paper).l >= 0.9 ? paper : fromHsl(h, Math.min(s, 0.6) * 0.55, 0.975);
  const bg = pl, surface = hsl(pl).l > 0.985 ? fromHsl(h, Math.min(s, 0.5) * 0.4, 0.995) : '#FFFFFF';
  const text = ensure(fromHsl(h, 0.28, 0.13), [bg, surface], 8);
  const muted = ensure(fromHsl(h, 0.1, 0.42), [bg, surface], 4.6);
  const [primaryFill, onPrimary] = fillPair(P);
  const [secondary, onSecondary] = fillPair(S);
  const aiMid = mix(P, A, 0.5);
  return {
    bg, surface,
    primary: P, primaryFill, onPrimary,
    primaryText: ensure(P, [bg, surface], 4.6),
    secondary, onSecondary,
    aiGradient: `linear-gradient(135deg, ${P}, ${A})`, aiA: P, aiB: A,
    onAi: ratio('#0B0B10', aiMid) >= ratio('#FFFFFF', aiMid) ? '#0B0B10' : '#FFFFFF',
    text, muted,
    border: fromHsl(h, Math.min(s, 0.4) * 0.35, 0.86),
    success: '#15803D',
    tint: fromHsl(h, Math.min(s, 0.8) * 0.7, 0.935),
  };
}

function darkTokens({ primary: P0, secondary: S0, accent: A0, ink }) {
  const { h, s } = hsl(P0);
  const bg = ink && hsl(ink).l <= 0.14 ? ink : fromHsl(h, Math.min(s, 0.6) * 0.45, 0.07);
  const surface = fromHsl(hsl(bg).h, Math.min(hsl(bg).s, 0.35), hsl(bg).l + 0.065);
  const P = ensure(P0, [bg, surface], 3.2);
  const S = ensure(S0, [bg, surface], 3.2);
  const A = ensure(A0, [bg], 3);
  const [primaryFill, onPrimary] = fillPair(P);
  const [secondary, onSecondary] = fillPair(S);
  const aiMid = mix(P, A, 0.5);
  return {
    bg, surface,
    primary: P, primaryFill, onPrimary,
    primaryText: ensure(P, [bg, surface], 4.6),
    secondary, onSecondary,
    aiGradient: `linear-gradient(135deg, ${P}, ${A})`, aiA: P, aiB: A,
    onAi: ratio('#0B0B10', aiMid) >= ratio('#FFFFFF', aiMid) ? '#0B0B10' : '#FFFFFF',
    text: ensure(fromHsl(h, 0.18, 0.94), [bg, surface], 10),
    muted: ensure(fromHsl(h, 0.1, 0.66), [bg, surface], 4.6),
    border: fromHsl(h, Math.min(s, 0.4) * 0.35, 0.25),
    success: '#4ADE80',
    tint: fromHsl(h, Math.min(s, 0.8) * 0.5, 0.17),
  };
}

// The saved form of an AI theme. Rebuilt from the seeds on every save, so the stored tokens are
// always ones this code made (a client cannot store arbitrary CSS through it).
function buildCustom({ seeds = {}, fonts = {}, name, reason, mood } = {}) {
  const primary = normHex(seeds.primary, null);
  if (!primary) throw fail('This AI theme has no main colour.');
  const sd = {
    primary,
    secondary: normHex(seeds.secondary, fromHsl(hsl(primary).h + 30, 0.6, 0.45)),
    accent: normHex(seeds.accent, fromHsl(hsl(primary).h - 40, 0.75, 0.55)),
    paper: normHex(seeds.paper, ''),
    ink: normHex(seeds.ink, ''),
  };
  return {
    v: 1,
    name: clip(name, 40) || 'My AI theme',
    reason: clip(reason, 160),
    mood: clip(mood, 60),
    swatch: sd.primary,
    seeds: sd,
    fonts: { display: pickFont(fonts.display, DISPLAY_FONTS, 'Poppins'), body: pickFont(fonts.body, BODY_FONTS, 'Inter') },
    light: lightTokens(sd),
    dark: darkTokens(sd),
  };
}

// ─── The AI ──────────────────────────────────────────────────────────────────
const SYSTEM = `You are a senior brand designer. Design a brand-new, original look for one person's or business's digital business card on Aicardly (India). It must feel made for THIS business: its industry, its audience, its price level and its personality.

Card layouts (id · best for):
${CATALOG.map(([id, , forWho]) => `- ${id} · ${forWho}`).join('\n')}

Display fonts: ${DISPLAY_FONTS.join(', ')}
Body fonts: ${BODY_FONTS.join(', ')}

Reply with ONLY one JSON object:
{"industry":"","name":"","mood":"","layout":"","mode":"light|dark","colors":{"primary":"#RRGGBB","secondary":"#RRGGBB","accent":"#RRGGBB","paper":"#RRGGBB","ink":"#RRGGBB"},"fonts":{"display":"","body":""},"reason":""}

Rules:
- industry: 1-4 words for what they do.
- name: an evocative 2-3 word name for this theme (e.g. "Saffron Studio", "Clinical Calm", "Midnight Gold").
- mood: 3-5 words describing the feel.
- layout: ONLY one of these allowed layouts: ALLOWED. Pick the one whose structure suits the business best.
- mode: light or dark, whichever suits the brand.
- colors: a distinctive palette, not a generic default. primary = the main brand colour (buttons, highlights); secondary = a supporting colour; accent = a contrasting pop colour used in gradients; paper = the light-mode page background (a very light, slightly tinted colour, e.g. warm cream, mint white, cool grey); ink = the dark-mode page background (a very dark tinted colour, e.g. deep navy, espresso, forest black). If the business has its own brand colours (from its website or logo text), build on them.
- fonts: one display font for names and headings and one body font, ONLY from the lists, matched to the personality (luxury → serif like Cormorant Garamond / Playfair Display, tech → Space Grotesk / Sora, playful → Righteous / Quicksand, corporate → Montserrat / Manrope).
- reason: max 18 words on why this design fits the business.
AVOID`;

async function design({ name, industry, link, vibe, card, allowed, avoid }) {
  name = clip(name, 80);
  industry = clip(industry, 80);
  vibe = clip(vibe, 120);
  const ok = (Array.isArray(allowed) ? allowed : IDS).filter((t) => IDS.includes(t));
  const allowedIds = ok.length ? ok : ['webkik-signature'];
  const p = card?.personalInfo || {};
  if (!industry && !clean(link) && !p.designation && !p.company && !p.bio) throw fail('Tell us your industry or paste a link.');

  const src = clean(link) ? await readLink(link) : null;
  const user = [
    `Name: ${name || p.name || '(not given)'}`,
    `Industry: ${industry || '(not given)'}`,
    p.designation || p.company ? `On their card: ${[p.designation, p.company].filter(Boolean).join(' at ')}` : '',
    p.bio ? `About them: ${clip(p.bio, 400)}` : '',
    vibe ? `The look they asked for: ${vibe}` : '',
    src ? `What was read from their link:\n"""\n${src.text.slice(0, 7000)}\n"""` : '',
  ].filter(Boolean).join('\n\n');
  const avoidLine = avoid?.length ? `- Make it clearly different from these earlier designs: ${avoid.slice(0, 5).map((a) => clip(a, 60)).join('; ')}.` : '';
  const r = await askJson(SYSTEM.replace('ALLOWED', allowedIds.join(', ')).replace('AVOID', avoidLine), user, { temperature: 0.9 });
  let j;
  try {
    j = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1));
  } catch {
    throw fail('The AI reply could not be read. Please try again.', 502);
  }
  const template = allowedIds.includes(j.layout) ? j.layout : allowedIds[0];
  const custom = buildCustom({ seeds: j.colors || {}, fonts: j.fonts || {}, name: j.name, reason: j.reason, mood: j.mood });
  return {
    custom,
    template,
    mode: ['light', 'dark'].includes(j.mode) ? j.mode : NATIVE[template],
    industry: clip(j.industry || industry, 60),
    model: r.model,
    usage: r.usage,
  };
}

module.exports = { design, buildCustom, DISPLAY_FONTS, BODY_FONTS };
