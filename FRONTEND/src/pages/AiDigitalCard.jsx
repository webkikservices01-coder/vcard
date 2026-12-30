import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft, ArrowRight, BarChart3, Bot, Check, CheckCircle2, Clock, Copy, Crown, EyeOff, ImagePlus, LayoutTemplate, Link2,
  Loader2, Lock, MessageCircle, Palette, PenLine, PhoneCall, ShieldCheck, Sparkles, Video, X, XCircle,
} from 'lucide-react';
import MeshBackground from '../components/ui/MeshBackground';
import PublicNav from '../components/PublicNav';
import PublicFooter from '../components/PublicFooter';
import PageFaqs from '../components/PageFaqs';
import AiCardGuide from '../components/AiCardGuide';
import { plans, withGst, inr } from '../data/plans';
import signupRules from '../data/signupRules.json';

// /ai-digital-card: make an AI digital business card without the sign-up form.
//   1. The visitor types their name: their card address aicardly.com/<name> appears at once
//      (editable, checked against GET /api/buy/username/:u).
//   2. They design the card with a live preview next to the form.
//   3. "Create my free card" asks for email + WhatsApp, then POST /api/buy/free makes the account
//      and card on the 24-hour free trial and signs them in (BACKEND/routes/buy.js).
//   4. The success screen pushes the plans: "keep my card live" buys one with Cashfree
//      (POST /api/buy/start). Cashfree brings the buyer back here (?t=…&order_id=…).
// Buying straight away (skipping the trial) stays possible lower on the page.
// The card code needs the browser (window), so it loads after the page is on screen, never in the
// build's prerender (scripts/prerender.mjs).
const WebCard = lazy(() => import('../webcard/WebCard'));
const ThemeControls = lazy(() => import('../webcard/components/ThemeSheet').then((m) => ({ default: m.ThemeControls })));
// false in the prerender and while the browser takes over its HTML, true after that.
const noop = () => () => {};
const useMounted = () => useSyncExternalStore(noop, () => true, () => false);
const API = `${import.meta.env.VITE_API_URL}/api/buy`;
const TEMPLATE = 'webkik-signature';
const DRAFT_KEY = 'aicardly-buy-card';
const DONE_KEY = 'aicardly-buy-done'; // { username, email, authToken, until } after /free
let cashfreePromise;
const getCashfree = () =>
  (cashfreePromise ??= import('@cashfreepayments/cashfree-js').then(({ load }) =>
    load({ mode: import.meta.env.VITE_CASHFREE_ENV === 'production' ? 'production' : 'sandbox' })));

const readStore = (key) => {
  try {
    return JSON.parse(sessionStorage.getItem(key)) || null;
  } catch {
    return null;
  }
};
const writeStore = (key, v) => {
  try {
    if (v) sessionStorage.setItem(key, JSON.stringify(v));
    else sessionStorage.removeItem(key);
  } catch {
    /* storage full or blocked */
  }
};

// "Priya Sharma" → "priya-sharma" (what the server accepts: a-z, 0-9 and dashes).
const slugify = (v) =>
  String(v || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 30);
const cleanSlug = (v) => slugify(v).replace(/-+$/, '');

// A picked photo made small in the browser (longest side 720px, JPEG), so the upload is quick.
const shrink = (file, max = 720) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });

const field =
  'w-full rounded-xl border px-4 py-3 text-sm outline-none transition focus:border-[#E70C65] focus:ring-2 focus:ring-[#E70C65]/15';
const fieldStyle = { borderColor: 'var(--surface-border)', background: 'var(--surface-1)', color: 'var(--surface-text)' };
const label = 'mb-1.5 block text-xs font-semibold';
const req = <span className="text-[#E70C65]"> *</span>;

// Phone is kept as the 10 digits after +91 (older drafts may hold "+91 98…", so we clean those).
const phone10 = (v) => {
  let digits = String(v || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length > 10 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
};
const fullPhone = (v) => (phone10(v) ? `+91${phone10(v)}` : '');
const showPhone = (v) => (phone10(v) ? `+91 ${phone10(v).replace(/^(\d{5})(\d+)$/, '$1 $2')}` : '');
const FREE_EMAIL = new Set(signupRules.freeEmailDomains);
// '' when the details are fine, else what to fix first.
const detailsProblem = (d) => {
  if (d.name.trim().length < 2) return 'Please enter your full name.';
  if (d.company.trim().length < 2) return 'Please enter your company name.';
  const email = d.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return 'Please enter a valid email address.';
  if (FREE_EMAIL.has(email.split('@')[1])) return 'Please use your official company email (like name@yourcompany.com). Gmail, Yahoo, Outlook and other personal emails are not accepted.';
  if (!/^[6-9]\d{9}$/.test(phone10(d.phone))) return 'Please enter a valid 10-digit Indian mobile number (starts with 6, 7, 8 or 9).';
  return '';
};

// +91 is fixed; the visitor types only the 10-digit number.
function PhoneField({ id, value, onChange }) {
  return (
    <div className="flex items-stretch overflow-hidden rounded-xl border focus-within:border-[#E70C65] focus-within:ring-2 focus-within:ring-[#E70C65]/15" style={fieldStyle}>
      <span className="grid select-none place-items-center border-r px-3 text-sm font-semibold" style={{ borderColor: 'var(--surface-border)', color: 'var(--surface-text-2)' }}>+91</span>
      <input
        id={id}
        required
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        pattern="[6-9][0-9]{9}"
        title="10-digit mobile number"
        maxLength={10}
        className="w-full min-w-0 bg-transparent px-3 py-3 text-sm outline-none"
        style={{ color: 'var(--surface-text)' }}
        value={phone10(value)}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 10))}
        placeholder="98765 43210"
      />
    </div>
  );
}
const primaryBtn =
  'group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-full bg-gradient-to-r from-[#E70C65] to-[#9F1C44] font-bold text-white shadow-2xl shadow-[#E70C65]/40 disabled:cursor-not-allowed disabled:opacity-50';
const Shine = () => (
  <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent transition-transform duration-700 group-hover:translate-x-full" aria-hidden="true" />
);
const planName = (p) => p.name.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase());

const STEPS = [
  { icon: Link2, title: 'Claim your link', text: 'Type your name: aicardly.com/you' },
  { icon: PenLine, title: 'Design it', text: 'Photo, bio and colours' },
  { icon: Clock, title: 'Live free for 24h', text: 'Then keep it with a plan' },
];

// What a plan adds to the card: shown locked while they design and after the free card is made,
// so the next step is always "unlock it".
const PREMIUM = [
  { icon: Bot, title: 'AI assistant on your card', text: 'Answers your visitors 24/7 and collects their details', plan: 'Smart AI Card' },
  { icon: BarChart3, title: 'Leads & analytics', text: 'See who viewed your card and tapped your links', plan: 'Smart AI Card' },
  { icon: PhoneCall, title: 'Live AI voice call', text: 'Visitors talk to your AI, it books meetings', plan: 'Smart AI Card' },
  { icon: EyeOff, title: 'Hide Aicardly branding', text: 'Your card, only your name on it', plan: 'Smart AI Card' },
  { icon: Video, title: 'AI video call', text: 'A face-to-face AI that represents you', plan: 'AI Agent Pro' },
  { icon: LayoutTemplate, title: 'All 10 premium designs', text: 'Up to 7 cards for your team or brands', plan: 'AI Agent Pro' },
];

function StepBar({ at }) {
  return (
    <ol className="mx-auto mt-8 grid max-w-3xl grid-cols-3 gap-2 sm:gap-4">
      {STEPS.map(({ icon: Icon, title, text }, i) => {
        const done = i < at;
        const now = i === at;
        return (
          <motion.li key={title} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.08 }} className={`flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3 text-center transition sm:flex-row sm:px-4 sm:text-left ${now ? 'border-[#E70C65] shadow-lg shadow-[#E70C65]/15' : ''} ${i > at ? 'opacity-60' : ''}`} style={{ borderColor: now ? undefined : 'var(--surface-border)', background: 'var(--surface-1)' }} aria-current={now ? 'step' : undefined}>
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-white ${done ? 'bg-emerald-500' : 'bg-gradient-to-br from-[#E70C65] to-[#9F1C44]'}`}>{done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}</span>
            <span>
              <span className="block text-xs font-bold sm:text-sm" style={{ color: 'var(--surface-text)' }}>{i + 1}. {title}</span>
              <span className="hidden text-[11px] sm:block" style={{ color: 'var(--surface-text-2)' }}>{text}</span>
            </span>
          </motion.li>
        );
      })}
    </ol>
  );
}

function PremiumFeatures({ onUnlock, compact = false }) {
  return (
    <div className={`grid gap-3 ${compact ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
      {PREMIUM.map(({ icon: Icon, title, text, plan }, i) => (
        <motion.button
          key={title}
          type="button"
          onClick={onUnlock}
          initial={{ opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ delay: i * 0.05 }}
          whileHover={{ y: -3 }}
          className="group relative flex items-start gap-3 rounded-2xl border p-3.5 text-left transition hover:border-[#E70C65]/50 hover:shadow-lg"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-bg)' }}
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#E70C65]/15 to-[#6366f1]/15 text-[#E70C65]"><Icon className="h-4.5 w-4.5" /></span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-sm font-bold" style={{ color: 'var(--surface-text)' }}>
              {title} <Lock className="h-3 w-3 shrink-0 text-amber-500" aria-label="Locked" />
            </span>
            <span className="mt-0.5 block text-xs" style={{ color: 'var(--surface-text-2)' }}>{text}</span>
            <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#E70C65] group-hover:underline">
              <Crown className="h-3 w-3" /> Unlock with {plan}
            </span>
          </span>
        </motion.button>
      ))}
    </div>
  );
}

// Step 1: only the name and the link. Nothing else until they have claimed their address.
function ClaimStep({ d, slug, check, setField, setSlug, ready, onClaim }) {
  return (
    <motion.section key="claim" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.4 }} className="relative mx-auto mt-10 max-w-xl">
      <div className="pointer-events-none absolute -inset-8 rounded-[3rem] bg-gradient-to-br from-[#E70C65]/20 via-[#ff6b9d]/10 to-[#6366f1]/20 blur-3xl" aria-hidden="true" />
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onClaim();
        }}
        className="relative rounded-[2rem] border p-6 shadow-2xl sm:p-9"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        aria-labelledby="claim-h"
      >
        <h2 id="claim-h" className="text-center text-2xl font-bold" style={{ color: 'var(--surface-text)' }}>Claim your card link</h2>
        <p className="mt-1 text-center text-sm" style={{ color: 'var(--surface-text-2)' }}>This is the link you will share on WhatsApp, Instagram, email and your QR code.</p>
        <div className="mt-6 space-y-4">
          <div>
            <label className={label} style={{ color: 'var(--surface-text)' }} htmlFor="c-name">Your full name</label>
            <input id="c-name" className={`${field} py-3.5 text-base font-semibold`} style={fieldStyle} value={d.name} onChange={setField('name', 60)} placeholder="e.g. Priya Sharma" autoComplete="name" />
          </div>
          <LinkField slug={slug} check={check} onChange={setSlug} />
        </div>
        <AnimatePresence>
          {ready && (
            <motion.p initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="mt-4 truncate rounded-2xl bg-gradient-to-r from-[#E70C65]/10 to-[#6366f1]/10 px-4 py-3 text-center font-mono text-lg font-bold text-[#E70C65]">
              aicardly.com/{cleanSlug(slug)}
            </motion.p>
          )}
        </AnimatePresence>
        <motion.button
          type="submit"
          disabled={!ready}
          whileHover={ready ? { scale: 1.03 } : undefined}
          whileTap={ready ? { scale: 0.97 } : undefined}
          className={`${primaryBtn} mt-6 w-full px-8 py-4 text-base`}
        >
          <Shine />
          Claim my link <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
        </motion.button>
        <p className="mt-3 text-center text-xs" style={{ color: 'var(--surface-text-2)' }}>Free for 24 hours · no sign-up · no payment</p>
      </form>
    </motion.section>
  );
}

function PhotoPick({ title, hint, value, onChange }) {
  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f || !f.type.startsWith('image/')) return;
    try {
      onChange(await shrink(f));
    } catch {
      /* not a readable image */
    }
  };
  return (
    <div>
      <span className={label} style={{ color: 'var(--surface-text)' }}>{title}</span>
      <div className="flex items-center gap-3">
        <label className="group grid h-16 w-16 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-2xl border-2 border-dashed transition hover:border-[#E70C65] hover:scale-105" style={{ borderColor: 'var(--surface-border)' }}>
          {value ? <img src={value} alt="" className="h-full w-full object-cover" /> : <ImagePlus className="h-5 w-5 text-[#E70C65]" aria-hidden="true" />}
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pick} aria-label={`Upload ${title.toLowerCase()}`} />
        </label>
        <span className="text-xs" style={{ color: 'var(--surface-text-2)' }}>{hint}</span>
        {value && (
          <button type="button" onClick={() => onChange('')} aria-label={`Remove ${title.toLowerCase()}`} className="ml-auto text-slate-400 hover:text-red-500">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

// Is aicardly.com/<slug> free? Asks the server 400 ms after the typing stops.
// Returns { status: 'idle' | 'checking' | 'ok' | 'taken', msg, suggestion }.
function useSlugCheck(slug) {
  const [res, setRes] = useState({ slug: '', available: false, msg: '', suggestion: '' });
  useEffect(() => {
    if (slug.length < 3) return undefined;
    let alive = true;
    const t = setTimeout(async () => {
      try {
        const { data } = await axios.get(`${API}/username/${encodeURIComponent(slug)}`);
        if (alive) setRes({ slug, ...data });
      } catch {
        if (alive) setRes({ slug, available: true, msg: '', suggestion: '' }); // the server checks again on submit
      }
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [slug]);
  if (slug.length < 3) return { status: 'idle', msg: slug ? 'At least 3 letters.' : '' };
  if (res.slug !== slug) return { status: 'checking' };
  return { status: res.available ? 'ok' : 'taken', msg: res.msg, suggestion: res.suggestion };
}

function LinkField({ slug, check, onChange }) {
  const icon = {
    checking: <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-hidden="true" />,
    ok: <CheckCircle2 className="h-4 w-4 text-emerald-500" aria-hidden="true" />,
    taken: <XCircle className="h-4 w-4 text-red-500" aria-hidden="true" />,
  }[check.status];
  return (
    <div>
      <label className={label} style={{ color: 'var(--surface-text)' }} htmlFor="c-link">Your card link</label>
      <div
        className={`flex items-center overflow-hidden rounded-xl border transition focus-within:ring-2 ${check.status === 'taken' ? 'border-red-400 focus-within:ring-red-400/15' : 'focus-within:border-[#E70C65] focus-within:ring-[#E70C65]/15'}`}
        style={{ borderColor: check.status === 'taken' ? undefined : 'var(--surface-border)', background: 'var(--surface-1)' }}
      >
        <span className="shrink-0 border-r py-3 pl-4 pr-2 text-sm font-semibold" style={{ borderColor: 'var(--surface-border)', color: 'var(--surface-text-2)', background: 'var(--surface-2)' }}>
          aicardly.com/
        </span>
        <input
          id="c-link"
          className="min-w-0 flex-1 bg-transparent px-2 py-3 font-mono text-sm font-semibold text-[#E70C65] outline-none"
          value={slug}
          onChange={(e) => onChange(slugify(e.target.value))}
          onBlur={() => onChange(cleanSlug(slug))}
          placeholder="your-name"
          spellCheck={false}
          autoCapitalize="none"
          aria-describedby="c-link-msg"
        />
        <span className="pr-3">{icon}</span>
      </div>
      <p id="c-link-msg" className="mt-1 min-h-[1rem] text-[11px]" aria-live="polite">
        {check.status === 'ok' && <span className="font-semibold text-emerald-600">Available! This will be your card's address.</span>}
        {check.status === 'taken' && (
          <span className="text-red-600">
            {check.msg || 'This address is taken.'}{' '}
            {check.suggestion && (
              <button type="button" onClick={() => onChange(check.suggestion)} className="font-bold underline">
                Use {check.suggestion}
              </button>
            )}
          </span>
        )}
        {check.status === 'idle' && <span style={{ color: 'var(--surface-text-2)' }}>{check.msg || 'Type your name above and your link appears here.'}</span>}
      </p>
    </div>
  );
}

function CardPreview({ d, look, slug }) {
  const mounted = useMounted();
  const data = useMemo(
    () => ({
      card: {
        username: '',
        theme: TEMPLATE,
        themeOptions: { palette: look.palette, mode: look.mode, counter: false },
        personalInfo: {
          name: d.name || 'Your Name',
          designation: d.designation || 'Your designation',
          company: d.company,
          bio: d.bio || 'A line or two about you and what you do. Visitors read this first.',
          profilePic: d.photo || '',
          bannerImage: d.banner || '',
        },
        dynamicLinks: [
          { fieldType: 'Mobile / Phone', title: 'Call', url: showPhone(d.phone) || '+91 98765 43210' },
          { fieldType: 'WhatsApp', title: 'WhatsApp', url: showPhone(d.phone) || '+91 98765 43210' },
          { fieldType: 'Email', title: 'Email', url: d.email || 'you@example.com' },
        ],
        services: [],
        extras: {},
      },
      products: [],
      portfolio: [],
      testimonials: [],
      gallery: [],
      customSections: [],
      settings: {},
    }),
    [d, look],
  );
  const spinner = (
    <div className="grid h-full place-items-center">
      <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#E70C65]/25 border-t-[#E70C65]" />
    </div>
  );
  return (
    <div className="relative mx-auto w-full max-w-[360px]">
      <div className="pointer-events-none absolute -inset-6 rounded-[3rem] bg-gradient-to-br from-[#E70C65]/30 via-[#ff6b9d]/20 to-[#6366f1]/25 blur-2xl" aria-hidden="true" />
      <motion.div
        initial={{ opacity: 0, y: 24, rotate: -2 }}
        animate={{ opacity: 1, y: 0, rotate: 0 }}
        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
        className="relative rounded-[2.4rem] border-[7px] border-slate-900 bg-slate-900 shadow-2xl"
      >
        <div className="absolute left-1/2 top-1.5 z-10 h-5 w-24 -translate-x-1/2 rounded-full bg-slate-900" aria-hidden="true" />
        {/* Address bar: the visitor sees their own link on the phone */}
        <div className="relative z-[5] mx-3 mb-1 mt-8 flex items-center gap-1.5 truncate rounded-full bg-slate-800 px-3 py-1.5 text-[11px] text-slate-300">
          <Lock className="h-3 w-3 shrink-0 text-emerald-400" aria-hidden="true" />
          <span className="truncate">aicardly.com/<b className="text-white">{slug || 'your-name'}</b></span>
        </div>
        <div className="relative h-[580px] overflow-y-auto overflow-x-hidden rounded-b-[1.9rem] rounded-t-xl bg-white" style={{ transform: 'translateZ(0)', scrollbarWidth: 'none' }}>
          {mounted ? (
            <Suspense fallback={spinner}>
              <WebCard template={TEMPLATE} palette={look.palette} mode={look.mode || undefined} counter={false} data={data} />
            </Suspense>
          ) : spinner}
        </div>
      </motion.div>
      <p className="mt-4 text-center text-xs" style={{ color: 'var(--surface-text-2)' }}>
        <span className="mr-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-500 align-middle" />
        Live preview · updates as you type
      </p>
    </div>
  );
}

// Starts a Cashfree payment for a plan. `auth` is the sign-in token from /free or an earlier
// /start: with it the server lets this browser carry on with the account it made.
async function startPayment(body, auth) {
  const { data } = await axios.post(`${API}/start`, body, auth ? { headers: { Authorization: `Bearer ${auth}` } } : undefined);
  const done = readStore(DONE_KEY);
  writeStore(DONE_KEY, { ...(done || {}), username: data.username, authToken: data.authToken, email: body.email, until: done?.until });
  const cashfree = await getCashfree();
  await cashfree.checkout({ paymentSessionId: data.paymentSessionId, redirectTarget: '_self' });
}

const cardBody = (d, look, slug) => ({
  name: d.name, email: d.email, phone: fullPhone(d.phone), designation: d.designation, company: d.company, bio: d.bio,
  username: slug || undefined, photo: d.photo || undefined, banner: d.banner || undefined, palette: look.palette || 0,
});

// Email + WhatsApp + terms, then either the free card (/free) or a plan payment (/start).
function DetailsDialog({ mode, d, look, slug, setField, setPhone, plan, billing, onClose, onCreated, onSlugTaken }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [agree, setAgree] = useState(false);
  // Free card: first the details, then the 6-digit WhatsApp code ('details' → 'code').
  const [stage, setStage] = useState('details');
  const [otp, setOtp] = useState('');
  const [note, setNote] = useState('');
  const [wait, setWait] = useState(0); // seconds until a new code can be asked for
  const free = mode === 'free';
  const price = plan ? withGst(plan.price[billing]) : 0;
  const auth = readStore(DONE_KEY)?.authToken;
  const authHeaders = auth ? { headers: { Authorization: `Bearer ${auth}` } } : undefined;

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const sendCode = async () => {
    const problem = detailsProblem(d);
    if (problem) return setError({ msg: problem });
    setError(null);
    setBusy(true);
    try {
      const { data } = await axios.post(`${API}/otp/send`, { phone: fullPhone(d.phone), name: d.name, company: d.company, email: d.email }, authHeaders);
      setNote(data.msg || 'Code sent on WhatsApp.');
      setOtp('');
      setStage('code');
      setWait(45);
    } catch (err) {
      const r = err.response?.data || {};
      setError({ msg: r.msg || 'Could not send the code. Please try again.', exists: r.code === 'PHONE_EXISTS' });
    }
    setBusy(false);
    return undefined;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (free && stage === 'details') return sendCode();
    const problem = detailsProblem(d);
    if (problem) return setError({ msg: problem });
    setError(null);
    setBusy(true);
    const body = { ...cardBody(d, look, slug), acceptTerms: agree };
    try {
      if (free) {
        const { data } = await axios.post(`${API}/free`, { ...body, otp }, authHeaders);
        onCreated({ ...data, until: Date.now() + 24 * 3600 * 1000 });
      } else {
        await startPayment({ ...body, planId: plan.id, billing }, auth);
      }
    } catch (err) {
      const r = err.response?.data || {};
      if (r.field === 'username') onSlugTaken();
      setError({ msg: r.msg || (free ? 'Could not make your card. Please try again.' : 'Could not start the payment. Please try again.'), exists: ['ACCOUNT_EXISTS', 'PHONE_EXISTS'].includes(r.code) });
      setBusy(false);
    }
    return undefined;
  };

  return (
    <motion.div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        initial={{ opacity: 0, y: 30, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 20, scale: 0.97 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
        className="relative max-h-[94vh] w-full max-w-md overflow-y-auto rounded-3xl border p-6 shadow-2xl sm:p-7"
        style={{ background: 'var(--surface-bg)', borderColor: 'var(--surface-border)' }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="buy-title"
      >
        <button type="button" onClick={onClose} className="absolute right-4 top-4 text-slate-400 hover:text-slate-600" aria-label="Close">
          <X className="h-5 w-5" />
        </button>
        <h2 id="buy-title" className="text-xl font-bold" style={{ color: 'var(--surface-text)' }}>{free ? 'Make my card live' : 'Almost there'}</h2>
        <p className="mt-1 text-sm" style={{ color: 'var(--surface-text-2)' }}>
          {free ? 'Free for 24 hours. No payment, no password. Just verify your WhatsApp number.' : 'Where should we send your card and invoice? No sign-up needed.'}
        </p>
        {slug && (
          <p className="mt-4 rounded-xl px-3 py-2 text-center font-mono text-sm font-semibold text-[#E70C65]" style={{ background: 'var(--surface-1)' }}>
            aicardly.com/{slug}
          </p>
        )}
        {stage === 'details' ? (
          <div className="mt-4 space-y-3.5">
            <div>
              <label className={label} style={{ color: 'var(--surface-text)' }} htmlFor="buy-name">Your name{req}</label>
              <input id="buy-name" required minLength={2} className={field} style={fieldStyle} value={d.name} onChange={setField('name', 60)} autoComplete="name" />
            </div>
            <div>
              <label className={label} style={{ color: 'var(--surface-text)' }} htmlFor="buy-company">Company name{req}</label>
              <input id="buy-company" required minLength={2} className={field} style={fieldStyle} value={d.company} onChange={setField('company')} placeholder="e.g. Clamora Studio" autoComplete="organization" />
            </div>
            <div>
              <label className={label} style={{ color: 'var(--surface-text)' }} htmlFor="buy-email">Official company email{req}</label>
              <input id="buy-email" required type="email" className={field} style={fieldStyle} value={d.email} onChange={setField('email')} placeholder="name@yourcompany.com" autoComplete="email" />
              <p className="mt-1 text-[11px]" style={{ color: 'var(--surface-text-2)' }}>Gmail, Yahoo, Outlook and other personal emails are not accepted.</p>
            </div>
            <div>
              <label className={label} style={{ color: 'var(--surface-text)' }} htmlFor="buy-phone">WhatsApp number{req}</label>
              <PhoneField id="buy-phone" value={d.phone} onChange={setPhone} />
              <p className="mt-1 text-[11px]" style={{ color: 'var(--surface-text-2)' }}>
                {free ? "We'll send a 6-digit code here on WhatsApp. It is also your card's Call and WhatsApp button." : 'Shown on your card for Call and WhatsApp. You can sign in with a WhatsApp code on it.'}
              </p>
            </div>
            <label className="flex items-start gap-2 text-xs" style={{ color: 'var(--surface-text-2)' }}>
              <input type="checkbox" className="mt-0.5" checked={agree} onChange={(e) => setAgree(e.target.checked)} required />
              <span>
                I agree to the <Link to="/terms-conditions" target="_blank" className="font-semibold text-[#E70C65] hover:underline">Terms</Link> and{' '}
                <Link to="/privacy-policy" target="_blank" className="font-semibold text-[#E70C65] hover:underline">Privacy Policy</Link>.
              </span>
            </label>
          </div>
        ) : (
          <div className="mt-5">
            <p className="flex items-start gap-2 rounded-xl bg-emerald-500/10 px-3 py-2.5 text-xs text-emerald-700">
              <MessageCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{note} Sent to <b>{showPhone(d.phone)}</b>.</span>
            </p>
            <label className={`${label} mt-4`} style={{ color: 'var(--surface-text)' }} htmlFor="buy-otp">6-digit code</label>
            <input
              id="buy-otp"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              className={`${field} text-center font-mono text-2xl font-bold tracking-[0.5em]`}
              style={fieldStyle}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              autoFocus
            />
            <div className="mt-2 flex items-center justify-between text-xs">
              <button type="button" onClick={() => { setStage('details'); setError(null); }} className="font-semibold text-[#E70C65] hover:underline">Change number</button>
              <button type="button" disabled={busy || wait > 0} onClick={sendCode} className="font-semibold text-[#E70C65] hover:underline disabled:text-slate-400 disabled:no-underline">
                {wait > 0 ? `Resend code in ${wait}s` : 'Resend code'}
              </button>
            </div>
          </div>
        )}
        {!free && (
          <div className="mt-5 flex items-center justify-between rounded-2xl px-4 py-3 text-sm" style={{ background: 'var(--surface-1)' }}>
            <span style={{ color: 'var(--surface-text-2)' }}>{planName(plan)} · {billing}</span>
            <span className="font-bold" style={{ color: 'var(--surface-text)' }}>{inr(price)} <span className="text-[11px] font-medium" style={{ color: 'var(--surface-text-2)' }}>incl. GST</span></span>
          </div>
        )}
        {error && (
          <p className="mt-3 rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-600" role="alert">
            {error.msg} {error.exists && <Link to="/login" className="font-bold underline">Sign in</Link>}
          </p>
        )}
        <button type="submit" disabled={busy} className={`${primaryBtn} mt-5 w-full px-6 py-3.5 text-sm transition-all hover:-translate-y-0.5`}>
          <Shine />
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : free ? <Sparkles className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
          {busy
            ? free ? (stage === 'details' ? 'Sending code…' : 'Making your card…') : 'Opening secure payment…'
            : free ? (stage === 'details' ? 'Send code on WhatsApp' : 'Verify & create my card') : `Pay ${inr(price)}`}
        </button>
        <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px]" style={{ color: 'var(--surface-text-2)' }}>
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
          {free ? 'No payment details asked. Pick a plan later to keep it live.' : 'Secure payment by Cashfree · UPI, cards, net banking'}
        </p>
      </motion.form>
    </motion.div>
  );
}

function BillingToggle({ billing, setBilling }) {
  return (
    <div className="inline-flex rounded-full p-1" style={{ background: 'var(--surface-2)' }}>
      {['monthly', 'yearly'].map((b) => (
        <button key={b} type="button" aria-pressed={billing === b} onClick={() => setBilling(b)} className={`rounded-full px-5 py-2 text-sm font-semibold capitalize transition ${billing === b ? 'bg-gradient-to-r from-[#E70C65] to-[#9F1C44] text-white shadow' : ''}`} style={billing === b ? undefined : { color: 'var(--surface-text-2)' }}>
          {b}{b === 'yearly' && <span className="ml-1.5 text-[10px] font-bold opacity-80">save more</span>}
        </button>
      ))}
    </div>
  );
}

// The plan cards. `onBuy(plan)` makes each card a buy button; otherwise they select `planId`.
function PlanGrid({ billing, planId, setPlanId, onBuy, busyId }) {
  return (
    <div className="mx-auto mt-8 grid max-w-3xl gap-5 md:grid-cols-2">
      {plans.map((p, i) => {
        const on = p.id === planId;
        return (
          <motion.div
            key={p.id}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: i * 0.08 }}
            whileHover={{ y: -4 }}
            className={`relative flex flex-col rounded-3xl border-2 p-5 text-left transition-shadow ${on ? 'border-[#E70C65] shadow-2xl shadow-[#E70C65]/20' : 'hover:shadow-lg'}`}
            style={{ background: 'var(--surface-1)', borderColor: on ? undefined : 'var(--surface-border)' }}
          >
            {p.popular && <span className="absolute -top-3 left-5 rounded-full bg-gradient-to-r from-[#E70C65] to-[#9F1C44] px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-white">Most popular</span>}
            <button type="button" onClick={() => setPlanId(p.id)} aria-pressed={on} className="text-left">
              {!onBuy && (
                <span className={`absolute right-4 top-4 grid h-6 w-6 place-items-center rounded-full border-2 ${on ? 'border-[#E70C65] bg-[#E70C65] text-white' : ''}`} style={on ? undefined : { borderColor: 'var(--surface-border)' }}>
                  {on && <Check className="h-3.5 w-3.5" />}
                </span>
              )}
              <span className="block text-sm font-bold tracking-wide" style={{ color: 'var(--surface-text)' }}>{p.name}</span>
              <span className="mt-1 block text-xs" style={{ color: 'var(--surface-text-2)' }}>{p.tagline}</span>
              <span className="mt-4 block text-3xl font-bold" style={{ color: 'var(--surface-text)' }}>
                {inr(p.price[billing])}
                <span className="text-sm font-medium" style={{ color: 'var(--surface-text-2)' }}>/{billing === 'yearly' ? 'year' : 'month'} + GST</span>
              </span>
              <ul className="mt-4 space-y-1.5">
                {p.highlights.slice(0, 5).map((h) => (
                  <li key={h} className="flex gap-2 text-xs" style={{ color: 'var(--surface-text-2)' }}>
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" /> {h}
                  </li>
                ))}
              </ul>
            </button>
            {onBuy && (
              <button type="button" onClick={() => onBuy(p)} disabled={!!busyId} className={`${primaryBtn} mt-5 w-full px-5 py-3 text-sm ${p.popular ? '' : 'opacity-90'}`}>
                <Shine />
                {busyId === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crown className="h-4 w-4" />}
                Get {planName(p)} · {inr(withGst(p.price[billing]))}
              </button>
            )}
          </motion.div>
        );
      })}
    </div>
  );
}

const hoursLeft = (until) => Math.max(0, Math.ceil((until - Date.now()) / 3600000));

// After /free: the card is live on the trial. Celebrate, sign in, and push the plans.
function FreeLive({ done, d, look, onRestart }) {
  const [billing, setBilling] = useState('yearly');
  const [planId, setPlanId] = useState('smart-ai-card');
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const link = `https://aicardly.com/${done.username}`;
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // Older browsers / no permission: select-and-copy fallback.
      const t = document.createElement('textarea');
      t.value = link;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const openDashboard = () => {
    try {
      localStorage.setItem('token', done.authToken);
    } catch {
      /* storage blocked */
    }
    window.location.href = '/dashboard';
  };
  const buy = async (p) => {
    setError('');
    setBusyId(p.id);
    setPlanId(p.id);
    try {
      await startPayment({ ...cardBody(d, look, done.username), email: done.email || d.email, acceptTerms: true, planId: p.id, billing }, done.authToken);
    } catch (err) {
      setError(err.response?.data?.msg || 'Could not start the payment. Please try again.');
      setBusyId('');
    }
  };

  return (
    <main className="relative z-10 mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6">
      <motion.section initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 18 }} className="mx-auto max-w-2xl text-center">
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.15, type: 'spring', stiffness: 260, damping: 14 }} className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-emerald-500/15">
          <CheckCircle2 className="h-11 w-11 text-emerald-500" />
        </motion.div>
        <h1 className="mt-6 text-3xl font-bold sm:text-4xl" style={{ color: 'var(--surface-text)' }}>Your card is live!</h1>
        <div className="mx-auto mt-5 flex max-w-md items-center gap-2 rounded-2xl border p-1.5 pl-4" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
          <a href={link} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-2 truncate font-mono text-base font-semibold text-[#E70C65] hover:underline">
            <Link2 className="h-4 w-4 shrink-0" /> <span className="truncate">aicardly.com/{done.username}</span>
          </a>
          <motion.button type="button" onClick={copy} whileTap={{ scale: 0.94 }} className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition ${copied ? 'bg-emerald-500' : 'bg-gradient-to-r from-[#E70C65] to-[#9F1C44]'}`} aria-live="polite">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? 'Copied!' : 'Copy link'}
          </motion.button>
        </div>
        <p className="mx-auto mt-4 inline-flex items-center gap-2 rounded-full bg-amber-500/15 px-4 py-1.5 text-sm font-semibold text-amber-700">
          <Clock className="h-4 w-4" /> Free for {hoursLeft(done.until)} more hours, then it pauses
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <a href={`https://wa.me/?text=${encodeURIComponent(`My digital business card: ${link}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full border px-6 py-3 text-sm font-bold" style={{ borderColor: 'var(--surface-border)', color: 'var(--surface-text)' }}>
            <MessageCircle className="h-4 w-4 text-emerald-500" /> Share on WhatsApp
          </a>
          <button type="button" onClick={openDashboard} className="inline-flex items-center gap-2 rounded-full border px-6 py-3 text-sm font-bold" style={{ borderColor: 'var(--surface-border)', color: 'var(--surface-text)' }}>
            Edit in my dashboard <ArrowRight className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-3 text-xs" style={{ color: 'var(--surface-text-2)' }}>
          We've emailed {done.email} your card link and a link to set your password.
        </p>
      </motion.section>

      <motion.section initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.5 }} className="mt-14 rounded-[2rem] border p-6 shadow-2xl sm:p-10" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }} aria-labelledby="keep-h">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#E70C65]/10 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider text-[#E70C65]">
            <Crown className="h-3.5 w-3.5" /> Keep your link
          </span>
          <h2 id="keep-h" className="mt-3 text-2xl font-bold sm:text-3xl" style={{ color: 'var(--surface-text)' }}>
            Don't lose aicardly.com/{done.username}
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm" style={{ color: 'var(--surface-text-2)' }}>
            Pick a plan now and your card stays live with no break, plus the AI assistant that answers your visitors 24/7, lead capture and analytics.
          </p>
        </div>
        <h3 className="mt-8 text-center text-sm font-bold uppercase tracking-wider" style={{ color: 'var(--surface-text-2)' }}>Unlock on your card</h3>
        <div className="mt-4">
          <PremiumFeatures onUnlock={() => document.getElementById('keep-plans')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />
        </div>
        <div id="keep-plans" className="mt-10 scroll-mt-24 text-center"><BillingToggle billing={billing} setBilling={setBilling} /></div>
        <PlanGrid billing={billing} planId={planId} setPlanId={setPlanId} onBuy={buy} busyId={busyId} />
        {error && <p className="mt-4 text-center text-sm text-red-600" role="alert">{error}</p>}
        <p className="mt-6 flex items-center justify-center gap-1.5 text-xs" style={{ color: 'var(--surface-text-2)' }}>
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Incl. 18% GST at checkout · secure payment by Cashfree · UPI, cards, net banking
        </p>
      </motion.section>

      <p className="mt-8 text-center text-xs" style={{ color: 'var(--surface-text-2)' }}>
        Not you, or want a fresh card?{' '}
        <button type="button" onClick={onRestart} className="font-semibold text-[#E70C65] hover:underline">Start again</button>
      </p>
    </main>
  );
}

// Back from Cashfree: check the payment, then show the live card and sign the buyer in.
function PaymentResult({ token, orderId }) {
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'checking' });
  useEffect(() => {
    let alive = true;
    let tries = 0;
    const check = async () => {
      try {
        const { data } = await axios.post(`${API}/${encodeURIComponent(token)}/verify`, { orderId });
        if (!alive) return;
        if (data.status === 'PAID') {
          writeStore(DRAFT_KEY, null);
          writeStore(DONE_KEY, null);
          setState({ status: 'paid', ...data });
        } else if (['ACTIVE', 'PENDING'].includes(data.status) && tries++ < 5) setTimeout(check, 3000);
        else setState({ status: 'failed' });
      } catch (err) {
        if (alive) setState({ status: 'error', msg: err.response?.data?.msg || 'Could not check the payment.' });
      }
    };
    check();
    return () => {
      alive = false;
    };
  }, [token, orderId]);

  const openDashboard = () => {
    try {
      localStorage.setItem('token', state.authToken);
    } catch {
      /* storage blocked */
    }
    window.location.href = '/dashboard';
  };

  return (
    <section className="relative z-10 mx-auto max-w-xl px-6 py-24 text-center">
      {state.status === 'checking' && (
        <>
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-[#E70C65]" />
          <h1 className="mt-5 text-2xl font-bold" style={{ color: 'var(--surface-text)' }}>Checking your payment…</h1>
        </>
      )}
      {state.status === 'paid' && (
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 18 }}>
          <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.15, type: 'spring', stiffness: 260, damping: 14 }} className="mx-auto grid h-20 w-20 place-items-center rounded-full bg-emerald-500/15">
            <CheckCircle2 className="h-11 w-11 text-emerald-500" />
          </motion.div>
          <h1 className="mt-6 text-3xl font-bold" style={{ color: 'var(--surface-text)' }}>Payment done. Your card is yours!</h1>
          <p className="mt-3 text-sm" style={{ color: 'var(--surface-text-2)' }}>
            We've emailed {state.email} your card link, your invoice and a link to set your password.
          </p>
          {state.username && (
            <a href={`/${state.username}`} target="_blank" rel="noopener noreferrer" className="mt-6 inline-block rounded-2xl border px-5 py-3 font-mono text-sm font-semibold text-[#E70C65]" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
              aicardly.com/{state.username}
            </a>
          )}
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={openDashboard} className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#E70C65] to-[#9F1C44] px-7 py-3.5 text-sm font-bold text-white shadow-xl shadow-[#E70C65]/30">
              Open my dashboard <ArrowRight className="h-4 w-4" />
            </button>
            {state.username && (
              <a href={`https://wa.me/?text=${encodeURIComponent(`My digital business card: https://aicardly.com/${state.username}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full border px-6 py-3.5 text-sm font-bold" style={{ borderColor: 'var(--surface-border)', color: 'var(--surface-text)' }}>
                <MessageCircle className="h-4 w-4 text-emerald-500" /> Share on WhatsApp
              </a>
            )}
          </div>
          <p className="mt-6 text-xs" style={{ color: 'var(--surface-text-2)' }}>In the dashboard you can add services, photos, links and set up your AI assistant.</p>
        </motion.div>
      )}
      {(state.status === 'failed' || state.status === 'error') && (
        <>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--surface-text)' }}>The payment didn't go through</h1>
          <p className="mt-3 text-sm" style={{ color: 'var(--surface-text-2)' }}>{state.msg || 'No money was taken. Your card and design are saved, so you can try again.'}</p>
          <button type="button" onClick={() => navigate('/ai-digital-card', { replace: true })} className="mt-6 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#E70C65] to-[#9F1C44] px-7 py-3.5 text-sm font-bold text-white">
            Try again
          </button>
        </>
      )}
    </section>
  );
}

export default function AiDigitalCard() {
  const [params] = useSearchParams();
  const token = params.get('t');
  const orderId = params.get('order_id');
  const [d, setD] = useState(() => ({ name: '', username: '', slugEdited: false, step: 'link', designation: '', company: '', bio: '', email: '', phone: '', photo: '', banner: '', ...readStore(DRAFT_KEY) }));
  const [look, setLook] = useState(() => ({ template: TEMPLATE, palette: readStore(DRAFT_KEY)?.look?.palette || 0, mode: readStore(DRAFT_KEY)?.look?.mode || '' }));
  const [done, setDone] = useState(() => readStore(DONE_KEY)?.until ? readStore(DONE_KEY) : null);
  const [billing, setBilling] = useState('yearly');
  const [planId, setPlanId] = useState('smart-ai-card');
  const [dialog, setDialog] = useState(''); // '' | 'free' | 'buy'
  const plan = plans.find((p) => p.id === planId) || plans[0];
  const mounted = useMounted();

  // The link follows the name until they edit it themselves.
  const slug = d.slugEdited ? d.username : cleanSlug(d.name);
  const check = useSlugCheck(cleanSlug(slug));

  // The design survives a reload or a failed payment (photos too: they are small).
  useEffect(() => {
    writeStore(DRAFT_KEY, { ...d, look });
  }, [d, look]);

  const setField = (k, max = 80) => (e) => setD((x) => ({ ...x, [k]: e.target.value.slice(0, max) }));
  const setPhoto = (k) => (v) => setD((x) => ({ ...x, [k]: v }));
  const setSlug = (v) => setD((x) => ({ ...x, username: v, slugEdited: true }));
  const ready = d.name.trim().length >= 2 && check.status !== 'taken' && cleanSlug(slug).length >= 3;
  const designing = d.step === 'design';
  const goTo = (step) => {
    setD((x) => (step === 'design' ? { ...x, step, username: cleanSlug(slug), slugEdited: true } : { ...x, step }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const toPlans = () => document.getElementById('plan-h')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const created = (data) => {
    writeStore(DONE_KEY, data);
    setDone(data);
    setDialog('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const restart = () => {
    writeStore(DONE_KEY, null);
    writeStore(DRAFT_KEY, null);
    setDone(null);
    setD({ name: '', username: '', slugEdited: false, step: 'link', designation: '', company: '', bio: '', email: '', phone: '', photo: '', banner: '' });
  };

  if (token && orderId) {
    return (
      <div className="relative min-h-screen overflow-x-hidden" style={{ background: 'var(--surface-bg)' }}>
        <MeshBackground fixed className="opacity-50" />
        <PublicNav />
        <PaymentResult token={token} orderId={orderId} />
        <PublicFooter />
      </div>
    );
  }

  if (done) {
    return (
      <div className="relative min-h-screen overflow-x-hidden" style={{ background: 'var(--surface-bg)' }}>
        <MeshBackground fixed className="opacity-50" />
        <PublicNav />
        <FreeLive done={done} d={d} look={look} onRestart={restart} />
        <PublicFooter />
      </div>
    );
  }

  return (
    <div className="relative min-h-screen overflow-x-hidden" style={{ background: 'var(--surface-bg)' }}>
      <MeshBackground fixed className="opacity-50" />
      <PublicNav />
      <main className="relative z-10 mx-auto max-w-6xl px-4 pb-16 pt-6 sm:px-6">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#E70C65]/20 bg-[#E70C65]/10 px-3.5 py-1.5 text-xs font-semibold text-[#E70C65]">
            <Sparkles className="h-3.5 w-3.5" /> 24 hours free · no sign-up · no payment
          </span>
          <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl" style={{ color: 'var(--surface-text)' }}>
            {designing ? <>Design your <span className="bg-gradient-to-r from-[#E70C65] via-[#ff6b9d] to-[#9F1C44] bg-clip-text text-transparent">AI digital card</span></> : <>Design Your Free <span className="bg-gradient-to-r from-[#E70C65] via-[#ff6b9d] to-[#9F1C44] bg-clip-text text-transparent">AI Digital Business Card</span></>}
          </h1>
          <p className="mx-auto mt-3 max-w-2xl" style={{ color: 'var(--surface-text-2)' }}>
            {designing
              ? 'Add your photo and details and watch your card come alive. It goes live free for 24 hours.'
              : 'Start with your own link like aicardly.com/your-name. Then design your card and it goes live free for 24 hours. Share it by QR, NFC tap or link.'}
          </p>
        </motion.div>

        <StepBar at={designing ? 1 : 0} />

        {!designing && <ClaimStep d={d} slug={slug} check={check} setField={setField} setSlug={setSlug} ready={ready} onClaim={() => goTo('design')} />}

        {designing && (
        <>

        <div className="mt-10 grid items-start gap-10 lg:grid-cols-[1fr_400px]">
          {/* Form */}
          <motion.section initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15, duration: 0.5 }} className="rounded-3xl border p-5 shadow-xl sm:p-7" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }} aria-labelledby="design-h">
            <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-emerald-500/10 px-4 py-3">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm" style={{ color: 'var(--surface-text)' }}>
                Your link: <b className="font-mono text-[#E70C65]">aicardly.com/{cleanSlug(slug)}</b>
              </span>
              <button type="button" onClick={() => goTo('link')} className="inline-flex items-center gap-1 text-xs font-semibold text-[#E70C65] hover:underline">
                <ArrowLeft className="h-3.5 w-3.5" /> Change
              </button>
            </div>
            {check.status === 'taken' && <p className="mt-2 text-xs text-red-600" role="alert">Someone just took this link. Please go back and pick another.</p>}
            <h2 id="design-h" className="mt-6 text-xl font-bold" style={{ color: 'var(--surface-text)' }}>Design your card</h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className={label} style={{ color: 'var(--surface-text)' }} htmlFor="c-name2">Name on the card</label>
                <input id="c-name2" className={field} style={fieldStyle} value={d.name} onChange={setField('name', 60)} autoComplete="name" />
              </div>
              <PhotoPick title="Your photo or logo" hint="Round photo on the card" value={d.photo} onChange={setPhoto('photo')} />
              <PhotoPick title="Cover image" hint="Banner at the top (optional)" value={d.banner} onChange={setPhoto('banner')} />
              <div>
                <label className={label} style={{ color: 'var(--surface-text)' }} htmlFor="c-role">Designation</label>
                <input id="c-role" className={field} style={fieldStyle} value={d.designation} onChange={setField('designation')} placeholder="e.g. Founder & CEO" autoComplete="organization-title" />
              </div>
              <div>
                <label className={label} style={{ color: 'var(--surface-text)' }} htmlFor="c-company">Company{req}</label>
                <input id="c-company" className={field} style={fieldStyle} value={d.company} onChange={setField('company')} placeholder="e.g. Clamora Studio" autoComplete="organization" />
              </div>
              <div className="sm:col-span-2">
                <label className={label} style={{ color: 'var(--surface-text)' }} htmlFor="c-phone">Phone / WhatsApp{req}</label>
                <PhoneField id="c-phone" value={d.phone} onChange={(v) => setD((x) => ({ ...x, phone: v }))} />
              </div>
              <div className="sm:col-span-2">
                <label className={label} style={{ color: 'var(--surface-text)' }} htmlFor="c-bio">Short bio</label>
                <textarea id="c-bio" rows={3} className={`${field} resize-none`} style={fieldStyle} value={d.bio} onChange={setField('bio', 400)} placeholder="What you do and who you help, in a line or two." />
                <p className="mt-1 text-right text-[11px]" style={{ color: 'var(--surface-text-2)' }}>{d.bio.length}/400</p>
              </div>
            </div>
            <div className="mt-4 border-t pt-5" style={{ borderColor: 'var(--surface-border)' }}>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--surface-text)' }}><Palette className="h-4 w-4 text-[#E70C65]" /> Colours</h3>
              {mounted && (
                <Suspense fallback={null}>
                  <ThemeControls value={look} onChange={(v) => setLook({ template: TEMPLATE, palette: v.palette, mode: v.mode })} />
                </Suspense>
              )}
            </div>

            <div className="mt-6 border-t pt-5" style={{ borderColor: 'var(--surface-border)' }}>
              <h3 className="mb-1 flex items-center gap-2 text-sm font-bold" style={{ color: 'var(--surface-text)' }}><Crown className="h-4 w-4 text-amber-500" /> Premium features</h3>
              <p className="mb-3 text-xs" style={{ color: 'var(--surface-text-2)' }}>Add these to your card with a plan, now or after your free 24 hours.</p>
              <PremiumFeatures compact onUnlock={toPlans} />
            </div>

            {/* The main call to action: the free card */}
            <div className="mt-7 flex flex-col items-center gap-2 border-t pt-6" style={{ borderColor: 'var(--surface-border)' }}>
              <motion.button
                type="button"
                disabled={!ready}
                onClick={() => setDialog('free')}
                whileHover={ready ? { scale: 1.03 } : undefined}
                whileTap={ready ? { scale: 0.97 } : undefined}
                animate={ready ? { boxShadow: ['0 0 0 0 rgba(231,12,101,0.45)', '0 0 0 14px rgba(231,12,101,0)'] } : undefined}
                transition={ready ? { boxShadow: { duration: 1.6, repeat: Infinity } } : undefined}
                className={`${primaryBtn} w-full px-8 py-4 text-base sm:w-auto`}
              >
                <Shine />
                <Sparkles className="h-5 w-5" /> Create my free card <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
              </motion.button>
              <p className="text-center text-xs" style={{ color: 'var(--surface-text-2)' }}>
                {ready ? <>Goes live at <b className="text-[#E70C65]">aicardly.com/{cleanSlug(slug)}</b> · free for 24 hours · no payment</> : 'Add your name above to continue'}
              </p>
            </div>
          </motion.section>

          {/* Live preview */}
          <div className="lg:sticky lg:top-24">
            <CardPreview d={d} look={look} slug={cleanSlug(slug)} />
          </div>
        </div>

        {/* Skip the trial: buy a plan now */}
        <motion.section initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.5 }} className="mt-20" aria-labelledby="plan-h">
          <div className="text-center">
            <h2 id="plan-h" className="scroll-mt-24 text-2xl font-bold sm:text-3xl" style={{ color: 'var(--surface-text)' }}>Want it for good? Pick a plan</h2>
            <p className="mx-auto mt-2 max-w-xl text-sm" style={{ color: 'var(--surface-text-2)' }}>Skip the trial and keep your card live from day one, with the AI assistant, lead capture and analytics.</p>
            <div className="mt-5"><BillingToggle billing={billing} setBilling={setBilling} /></div>
          </div>
          <PlanGrid billing={billing} planId={planId} setPlanId={setPlanId} />
          <div className="mt-10 flex flex-col items-center gap-3">
            <motion.button type="button" disabled={!ready} onClick={() => setDialog('buy')} whileHover={ready ? { scale: 1.04 } : undefined} whileTap={ready ? { scale: 0.97 } : undefined} className={`${primaryBtn} px-10 py-4 text-base`}>
              <Shine />
              Buy now · {inr(withGst(plan.price[billing]))} <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
            </motion.button>
            <p className="text-xs" style={{ color: 'var(--surface-text-2)' }}>
              {ready ? 'Incl. 18% GST · secure payment by Cashfree' : 'Add your name above to continue'}
            </p>
            <p className="text-xs" style={{ color: 'var(--surface-text-2)' }}>
              Already have an account? <Link to="/login" className="font-semibold text-[#E70C65] hover:underline">Sign in</Link> and pick a plan from your dashboard.
            </p>
          </div>
        </motion.section>
        </>
        )}
      </main>

      {!designing && <AiCardGuide onStart={() => { window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => document.getElementById('c-name')?.focus({ preventScroll: true }), 400); }} />}

      <PageFaqs path="/ai-digital-card" />
      <PublicFooter />

      <AnimatePresence>
        {dialog && (
          <DetailsDialog
            mode={dialog}
            d={d}
            look={look}
            slug={cleanSlug(slug)}
            setField={setField}
            setPhone={(v) => setD((x) => ({ ...x, phone: v }))}
            plan={plan}
            billing={billing}
            onClose={() => setDialog('')}
            onCreated={created}
            onSlugTaken={() => setD((x) => ({ ...x, username: cleanSlug(slug), slugEdited: true }))}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
