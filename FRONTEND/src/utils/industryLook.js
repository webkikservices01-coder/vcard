// Instant look for an industry while the user types (no AI call): the template + palette that
// suit it, and the Aicardly Signature palette to use when the plan allows only that template.
// The AI (POST /api/ai/smart-start) refines this a moment later.
// Palette numbers follow FRONTEND/src/webcard/theme/palettes.js (0-4 per template).
const RULES = [
  [/dent|tooth|ortho/i, ['soft-bento-wellness', 4], 3, 'Dental'],
  [/doctor|dr\.?\s|clinic|hospital|physio|ayurved|homeo|pharma|chemist|medical|health|nurs|diagnos|lab\b|pathology|surgeon|pediatric|gyn|cardio|derma|eye|ent\b|vet/i, ['soft-bento-wellness', 0], 3, 'Healthcare'],
  [/salon|spa\b|beauty|makeup|make-up|skin|cosmet|bridal|nail|hair|mehendi|mehndi|parlou?r/i, ['soft-bento-wellness', 1], 1, 'Beauty'],
  [/yoga|coach|counsel|therap|psycholog|nutrition|diet|wellness|life ?coach|meditat|mindful/i, ['soft-bento-wellness', 2], 2, 'Wellness'],
  [/gym|fitness|trainer|crossfit|zumba|sports|athlet|martial/i, ['creator-reel', 2], 3, 'Fitness'],
  [/lawyer|advocate|legal|law ?firm|attorney|notary|solicitor/i, ['minimal-pro', 3], 1, 'Legal'],
  [/\bca\b|chartered|account|tax|audit|gst|bookkeep|finance|wealth|invest|stock|mutual fund|trading/i, ['minimal-pro', 2], 3, 'Finance'],
  [/bank|insurance|loan|lic\b|credit|nbfc|fintech/i, ['split-hero-corporate', 1], 4, 'Banking'],
  [/real ?estate|propert|realtor|builder|broker|developer of|plots?|flats?|villa/i, ['luxe-noir', 0], 1, 'Real estate'],
  [/jewel|diamond|gold|luxury|premium|watch|perfume/i, ['luxe-noir', 0], 1, 'Luxury'],
  [/interior|architect|furniture|decor|landscap/i, ['editorial-architect', 0], 1, 'Design'],
  [/software|developer|programm|coder|coding|\bit\b|devops|web dev|app dev|engineer/i, ['dev-terminal', 0], 4, 'Software'],
  [/\bai\b|saas|startup|tech|robot|cyber|cloud|data|blockchain|crypto/i, ['aurora-ai', 0], 2, 'Tech'],
  [/design|agency|marketing|brand|advertis|seo|social media|digital|pr\b|media/i, ['neo-brutal', 3], 2, 'Marketing'],
  [/influenc|creator|youtub|blog|vlog|music|dj\b|singer|artist|actor|model|dance|event|entertain/i, ['creator-reel', 0], 0, 'Creator'],
  [/photo|video|film|studio|wedding/i, ['creator-reel', 4], 0, 'Photography'],
  [/restaurant|cafe|café|bakery|cake|food|cater|chef|kitchen|sweets|dhaba|cloud kitchen|bar\b/i, ['neo-brutal', 0], 0, 'Food'],
  [/fashion|boutique|cloth|apparel|garment|textile|saree|designer wear|tailor/i, ['editorial-architect', 3], 1, 'Fashion'],
  [/school|teach|tutor|educat|coaching|academy|institute|training|professor|trainer/i, ['split-hero-corporate', 4], 2, 'Education'],
  [/travel|tour|holiday|hotel|resort|homestay|visa|immigration/i, ['aurora-ai', 1], 4, 'Travel'],
  [/auto|car\b|cars|bike|mechanic|garage|manufactur|industr|factory|construct|contractor|logistic|transport|cargo|machin|steel|electric|plumb|solar/i, ['split-hero-corporate', 2], 4, 'Industry'],
  [/consult|corporate|sales|b2b|hr\b|recruit|staffing|business|ceo|founder|manager|export|import|trade|whole ?sale|distribut/i, ['split-hero-corporate', 0], 3, 'Business'],
  [/ngo|charity|foundation|trust|social work/i, ['soft-bento-wellness', 0], 3, 'Non-profit'],
  [/shop|store|retail|mart|electronics|mobile/i, ['neo-brutal', 4], 0, 'Retail'],
];

// { template, palette, mode: '', label } for this industry among the allowed templates
// (allowed = null: all). null when nothing matches (the template stays as it is).
export function lookForIndustry(industry, allowed) {
  const s = String(industry || '').trim();
  if (s.length < 2) return null;
  const hit = RULES.find(([re]) => re.test(s));
  if (!hit) return null;
  const [, [template, palette], sig, label] = hit;
  if (!allowed || allowed.includes(template)) return { template, palette, mode: '', label };
  if (allowed.includes('webkik-signature')) return { template: 'webkik-signature', palette: sig, mode: '', label, best: template };
  return { template: allowed[0], palette: 0, mode: '', label, best: template };
}

// Quick picks under the industry field.
export const INDUSTRY_CHIPS = ['Doctor / Clinic', 'Real estate', 'CA / Finance', 'Lawyer', 'Salon & Beauty', 'Digital marketing', 'Software / IT', 'Restaurant / Cafe', 'Fitness coach', 'Photographer'];

// The 5 palettes of each template: [name, swatch] (from webcard/theme/palettes.js, same order).
export const PALETTES = {
  'aurora-ai': [['Violet Pulse', '#7C5CFF'], ['Ocean Cyan', '#0891B2'], ['Emerald Mint', '#059669'], ['Sunset Coral', '#E11D48'], ['Mono Graphite', '#374151']],
  'minimal-pro': [['Royal Blue', '#0F172A'], ['Midnight Navy', '#1E3A8A'], ['Forest Ledger', '#14532D'], ['Burgundy Counsel', '#881337'], ['Graphite', '#1F2937']],
  'neo-brutal': [['Tangerine Pop', '#FF5C39'], ['Bubblegum', '#FF4FA3'], ['Acid Lime', '#B8F02E'], ['Electric Blue', '#3D5AFE'], ['Mint Crush', '#3DDC97']],
  'luxe-noir': [['Gilded Noir', '#8C6B2F'], ['Rose Gold', '#8E5A48'], ['Platinum', '#4B4B4B'], ['Emerald Velvet', '#1F6B4E'], ['Sapphire Night', '#2C4E80']],
  'split-hero-corporate': [['Treasury Green', '#0E7C66'], ['Ocean Trust', '#1D4ED8'], ['Slate Steel', '#334155'], ['Crimson Board', '#B91C1C'], ['Royal Plum', '#6D28D9']],
  'soft-bento-wellness': [['Sage Clinic', '#3AA17E'], ['Blush Care', '#D65F7C'], ['Lavender Calm', '#7C6FD6'], ['Sunny Peach', '#E07A3A'], ['Ocean Breeze', '#2F86B0']],
  'creator-reel': [['Hot Sunset', '#FF3D77'], ['Neon Violet', '#A855F7'], ['Electric Lime', '#A3E635'], ['Ice Blue', '#38BDF8'], ['Golden Hour', '#F59E0B']],
  'dev-terminal': [['GitHub Dark', '#1A7F37'], ['Dracula', '#7C3AED'], ['Solarized', '#8A6A00'], ['Monokai', '#4D7C0F'], ['Nord', '#2E6B7E']],
  'editorial-architect': [['Terracotta', '#B5573B'], ['Olive Studio', '#5E6B2F'], ['Ink Blue', '#2F4A6D'], ['Clay Rose', '#A8505F'], ['Charcoal', '#3A3A3A']],
  'webkik-signature': [['Webkik Pink', '#ED2460'], ['Berry', '#BE185D'], ['Violet Wave', '#7C3AED'], ['Teal Fresh', '#0F766E'], ['Ocean Blue', '#2563EB']],
};
export const NATIVE_MODE = { 'aurora-ai': 'dark', 'luxe-noir': 'dark', 'creator-reel': 'dark', 'dev-terminal': 'dark' };

// Contact links in the card's own shape from a smart-start / scan reading.
export function linksFromRead(read, phone) {
  const out = [];
  const seen = new Set();
  const add = (fieldType, url, title) => {
    const k = `${fieldType}|${String(url || '').toLowerCase().replace(/[\s()-]/g, '')}`;
    if (!url || seen.has(k)) return;
    seen.add(k);
    out.push({ fieldType, title: title || fieldType, url });
  };
  if (phone) add('Mobile / Phone', phone, 'Call me');
  if (read) {
    (read.phones || []).forEach((p) => add('Mobile / Phone', p.number, p.label || 'Call me'));
    add('WhatsApp', read.whatsapp, 'WhatsApp me');
    (read.emails || []).forEach((e) => add('Email', e, 'Email me'));
    add('Website', read.website && (/^https?:\/\//i.test(read.website) ? read.website : `https://${read.website}`), 'Website');
    add('Location', read.address, 'Our office');
    [['linkedin', 'LinkedIn'], ['instagram', 'Instagram'], ['facebook', 'Facebook'], ['youtube', 'YouTube']].forEach(([k, t]) => add(t, read[k], t));
  }
  return out;
}
