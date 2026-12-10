// Adds Dr. Soma Goho's services, contact links and "Associates & Awards" to her EXISTING Aicardly
// card, through the live site's normal API (the same calls the dashboard makes). Content:
// scripts/soma-goho-card.json. Nothing already on the card is deleted or overwritten: services
// with the same name and links with the same type + value are skipped.
//
// Sign in as her account, either way:
//   LIVE_EMAIL=... LIVE_PASSWORD=... node scripts/update-soma-goho.js
//   LIVE_TOKEN=<token> node scripts/update-soma-goho.js   (Admin → Users → her → "Sign in as user",
//                                                          then in the browser console: localStorage.token)
// Add --dry to only show what would change.
const LIVE_API = (process.env.LIVE_API || 'https://backend-nine-omega-26.vercel.app').replace(/\/$/, '');
const DATA = require('./soma-goho-card.json');
const DRY = process.argv.includes('--dry');
let token = process.env.LIVE_TOKEN || '';

async function api(method, url, body) {
  const res = await fetch(`${LIVE_API}${url}`, {
    method,
    headers: { ...(token ? { 'x-auth-token': token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${data?.msg || text}`.slice(0, 300));
  return data;
}
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '').replace(/\/$/, '');

(async () => {
  if (!token) {
    if (!process.env.LIVE_EMAIL || !process.env.LIVE_PASSWORD) throw new Error('Set LIVE_TOKEN, or LIVE_EMAIL and LIVE_PASSWORD (her account).');
    token = (await api('POST', '/api/auth/login', { email: process.env.LIVE_EMAIL, password: process.env.LIVE_PASSWORD })).token;
  }
  const card = await api('GET', '/api/vcard/me');
  console.log(`Card: ${card.username} (${card.personalInfo?.name || ''})`);
  if (!/soma|goho/i.test(`${card.username} ${card.personalInfo?.name}`)) throw new Error('This account\'s card is not Dr. Soma Goho\'s. Stopped.');

  // 1. Services (Products page, kind "service").
  const have = new Set((await api('GET', '/api/products')).map((p) => norm(p.title)));
  const services = DATA.services.filter((s) => !have.has(norm(s.title)));
  console.log(`Services: ${services.length} to add, ${DATA.services.length - services.length} already there`);
  if (!DRY && services.length) console.log('  ', await api('POST', '/api/products/import', { kind: 'service', items: services }));

  // 2. Contact links, added after the ones already on the card.
  const links = card.dynamicLinks || [];
  const key = (l) => `${l.fieldType}|${norm(l.url).replace(/^\+?91/, '')}`;
  const seen = new Set(links.map(key));
  const newLinks = DATA.links.filter((l) => !seen.has(key(l)));
  console.log(`Links: ${newLinks.length} to add (${newLinks.map((l) => l.fieldType).join(', ') || 'none'})`);
  if (!DRY && newLinks.length) {
    await api('POST', '/api/vcard', { dynamicLinks: [...links.map(({ fieldType, title, url }) => ({ fieldType, title, url })), ...newLinks] });
  }

  // 3. "Associates & Awards" section.
  const sections = await api('GET', '/api/custom-sections');
  const hasSection = sections.some((s) => norm(s.title) === norm(DATA.section.title));
  console.log(`Section "${DATA.section.title}": ${hasSection ? 'already there' : 'to add'}`);
  if (!DRY && !hasSection) await api('POST', '/api/custom-sections', DATA.section);

  console.log(DRY ? '\nDry run: nothing changed.' : `\nDone: https://aicardly.com/${card.username}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
