import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Check, Link2, MapPin, MessageCircle, Nfc, PenLine, Phone, QrCode, Sparkles, Clock } from 'lucide-react';
import MeshBackground from '../components/ui/MeshBackground';
import PublicNav from '../components/PublicNav';
import PageFaqs from '../components/PageFaqs';
import PublicFooter, { COMPANY } from '../components/PublicFooter';
import { plans as paidPlans, FREE_PLAN, inr } from '../data/plans';

// Free (the 24-hour trial) first, then the paid plans.
const plans = [{ ...FREE_PLAN, price: { monthly: 0 }, free: true }, ...paidPlans];
import PAGES from '../data/landingPages.json';

// Keyword landing pages (/ai-digital-business-card, /ai-smart-nfc-card, /smart-digital-contactless-card,
// /nfc-digital-contactless-card, /digital-business-card-tagore-garden, /digital-business-card-west-delhi).
// The copy is in src/data/landingPages.json; title, description, FAQs and structured data are in
// public/seo-pages.json. Every page sends people to /ai-digital-card to make their card.
// Copy strings may hold **bold** and [anchor](/path) links. A section body is a list of
// paragraphs (strings) and blocks: { h3 }, { ul: [...] }, { ol: [...] }.

const STEPS = [
  { icon: Link2, title: 'Claim your link', text: 'Type your name and get aicardly.com/your-name.' },
  { icon: PenLine, title: 'Design your card', text: 'Add your photo, details, services and colours.' },
  { icon: Clock, title: 'Live free for 24 hours', text: 'Share it by tap, QR or link. Then pick a plan.' },
];

const fadeUp = { initial: { opacity: 0, y: 16 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, amount: 0.2 }, transition: { duration: 0.45 } };
const text = { color: 'var(--surface-text)' };
const text2 = { color: 'var(--surface-text-2)' };
const card = { borderColor: 'var(--surface-border)', background: 'var(--surface-1)' };

// Renders **bold** and [text](url) inside a copy string. Site paths use <Link>.
function Rich({ s }) {
  const parts = s.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g).filter(Boolean);
  return parts.map((t, i) => {
    const b = t.match(/^\*\*([^*]+)\*\*$/);
    if (b) return <strong key={i} style={text}>{b[1]}</strong>;
    const a = t.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (a) {
      const cls = 'font-semibold text-[#E70C65] underline-offset-2 hover:underline';
      return a[2].startsWith('/')
        ? <Link key={i} to={a[2]} className={cls}>{a[1]}</Link>
        : <a key={i} href={a[2]} target="_blank" rel="noopener noreferrer" className={cls}>{a[1]}</a>;
    }
    return t;
  });
}

function Block({ b }) {
  if (typeof b === 'string') return <p className="mt-3 leading-relaxed" style={text2}><Rich s={b} /></p>;
  if (b.h3) return <h3 className="mt-6 text-lg font-bold" style={text}>{b.h3}</h3>;
  if (b.ul) {
    return (
      <ul className="mt-4 space-y-2">
        {b.ul.map((t) => (
          <li key={t} className="flex gap-2 text-sm leading-relaxed" style={text2}><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" /> <span><Rich s={t} /></span></li>
        ))}
      </ul>
    );
  }
  if (b.ol) {
    return (
      <ol className="mt-4 space-y-3">
        {b.ol.map((t, i) => (
          <li key={t} className="flex gap-3 text-sm leading-relaxed" style={text2}>
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#E70C65]/10 text-xs font-bold text-[#E70C65]">{i + 1}</span>
            <span><Rich s={t} /></span>
          </li>
        ))}
      </ol>
    );
  }
  return null;
}

function CtaButtons({ center = false }) {
  return (
    <div className={`flex flex-wrap items-center gap-3 ${center ? 'justify-center' : ''}`}>
      <Link
        to="/ai-digital-card"
        className="group relative inline-flex items-center gap-2 overflow-hidden rounded-full bg-gradient-to-r from-[#E70C65] to-[#9F1C44] px-7 py-3.5 text-sm font-bold text-white shadow-xl shadow-[#E70C65]/30 transition hover:-translate-y-0.5"
      >
        <Sparkles className="h-4 w-4" /> Create your card free <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
      </Link>
      <Link to="/pricing" className="rounded-full border px-6 py-3.5 text-sm font-semibold transition hover:-translate-y-0.5" style={{ ...card, ...text }}>
        See plans
      </Link>
    </div>
  );
}

// A card-shaped visual for the hero: the three ways the card is shared.
function HeroVisual({ eyebrow }) {
  return (
    <motion.div initial={{ opacity: 0, y: 24, rotate: -3 }} animate={{ opacity: 1, y: 0, rotate: -3 }} transition={{ duration: 0.6 }} className="relative mx-auto w-full max-w-sm">
      <div className="pointer-events-none absolute -inset-6 rounded-[3rem] bg-gradient-to-br from-[#E70C65]/30 via-[#ff6b9d]/20 to-[#6366f1]/25 blur-2xl" aria-hidden="true" />
      <div className="relative aspect-[1.586] rounded-3xl bg-gradient-to-br from-[#1a0b16] via-[#3b0d2a] to-[#9F1C44] p-6 text-white shadow-2xl">
        <div className="flex items-start justify-between">
          <span className="text-sm font-bold tracking-wide">aicardly</span>
          <Nfc className="h-7 w-7 opacity-80" aria-hidden="true" />
        </div>
        <p className="mt-8 text-xl font-semibold">Your Name</p>
        <p className="text-xs text-white/70">{eyebrow}</p>
        <p className="absolute bottom-5 left-6 font-mono text-xs text-white/80">aicardly.com/your-name</p>
        <QrCode className="absolute bottom-5 right-6 h-10 w-10 text-white/85" aria-hidden="true" />
      </div>
      <div className="relative mt-5 flex justify-center gap-2 text-[11px] font-semibold" style={text2}>
        {['NFC tap', 'QR code', 'Your link', 'AI assistant'].map((t) => (
          <span key={t} className="rounded-full border px-2.5 py-1" style={card}>{t}</span>
        ))}
      </div>
    </motion.div>
  );
}

export default function SeoLanding() {
  const { pathname } = useLocation();
  const path = pathname.replace(/\/+$/, '');
  const p = PAGES[path];
  if (!p) return null;
  const local = p.local;

  return (
    <div className="relative min-h-screen overflow-x-hidden" style={{ background: 'var(--surface-bg)' }}>
      <MeshBackground fixed className="opacity-50" />
      <PublicNav />
      <main className="relative z-10">
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 pb-12 pt-8 lg:grid-cols-[1.15fr_1fr]">
          <div>
            <nav aria-label="Breadcrumb" className="mb-4 text-xs" style={text2}>
              <Link to="/" className="hover:underline">Home</Link> <span aria-hidden="true">/</span> <span>{p.crumb}</span>
            </nav>
            <span className="inline-flex items-center gap-2 rounded-full border border-[#E70C65]/20 bg-[#E70C65]/10 px-3.5 py-1.5 text-xs font-semibold text-[#E70C65]">
              {local ? <MapPin className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />} {p.eyebrow}
            </span>
            <h1 className="mt-4 text-balance text-4xl font-bold leading-tight tracking-tight sm:text-5xl" style={text}>{p.h1}</h1>
            <p className="mt-4 text-lg" style={text2}>{p.sub}</p>
            <div className="mt-7"><CtaButtons /></div>
            <p className="mt-4 text-xs font-medium" style={text2}>Free for 24 hours · no app needed · plans from ₹300/month + GST</p>
          </div>
          <HeroVisual eyebrow={p.eyebrow} />
        </section>

        {/* Intro */}
        <motion.section {...fadeUp} className="mx-auto max-w-3xl space-y-4 px-6 py-6 text-base leading-relaxed" style={text2}>
          {p.intro.map((t) => <p key={t.slice(0, 40)}><Rich s={t} /></p>)}
        </motion.section>

        {/* How it works */}
        <section className="mx-auto max-w-5xl px-6 py-10" aria-labelledby="how-h">
          <h2 id="how-h" className="text-center text-2xl font-bold sm:text-3xl" style={text}>How to get yours</h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-3">
            {STEPS.map(({ icon: Icon, title, text: t }, i) => (
              <motion.li key={title} {...fadeUp} transition={{ duration: 0.4, delay: i * 0.08 }} className="rounded-2xl border p-5 text-center" style={card}>
                <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-[#E70C65]/10 text-[#E70C65]"><Icon className="h-5 w-5" /></span>
                <p className="mt-3 font-bold" style={text}>{i + 1}. {title}</p>
                <p className="mt-1 text-sm" style={text2}>{t}</p>
              </motion.li>
            ))}
          </ol>
          <div className="mt-8"><CtaButtons center /></div>
        </section>

        {/* Page sections */}
        <div className="mx-auto max-w-3xl space-y-10 px-6 py-10">
          {p.sections.map((s) => (
            <motion.section key={s.h} {...fadeUp}>
              <h2 className="text-2xl font-bold" style={text}>{s.h}</h2>
              {s.body.map((b, i) => <Block key={i} b={b} />)}
            </motion.section>
          ))}
        </div>

        {/* Local: office + areas */}
        {local && (
          <section className="mx-auto max-w-5xl px-6 py-8" aria-labelledby="local-h">
            <div className="grid gap-6 rounded-3xl border p-6 shadow-xl sm:p-8 md:grid-cols-2" style={card}>
              <div>
                <h2 id="local-h" className="text-xl font-bold" style={text}>Aicardly in {local.place}</h2>
                <p className="mt-3 flex gap-2 text-sm" style={text2}>
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#E70C65]" />
                  <span>{COMPANY.name}, {COMPANY.addressLines.join(' ')}</span>
                </p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <a href={COMPANY.phoneHref} className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#E70C65] to-[#9F1C44] px-5 py-2.5 text-sm font-bold text-white">
                    <Phone className="h-4 w-4" /> {COMPANY.phone}
                  </a>
                  <a href={`https://wa.me/${COMPANY.whatsapp}?text=${encodeURIComponent(`Hi Aicardly, I want a digital business card in ${local.place}.`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-bold" style={{ ...card, ...text }}>
                    <MessageCircle className="h-4 w-4 text-emerald-500" /> WhatsApp us
                  </a>
                </div>
              </div>
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider" style={text2}>Areas we serve</h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {local.nearby.map((n) => (
                    <li key={n} className="rounded-full border px-3 py-1 text-xs font-medium" style={{ ...card, ...text }}>{n}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}

        {/* Plans teaser */}
        <section className="mx-auto max-w-5xl px-6 py-12" aria-labelledby="plans-h">
          <h2 id="plans-h" className="text-center text-2xl font-bold sm:text-3xl" style={text}>Plans</h2>
          <p className="mt-2 text-center text-sm" style={text2}>Try free for 24 hours. Prices per month, GST extra.</p>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {plans.map((pl) => (
              <div key={pl.id} className={`rounded-2xl border-2 p-5 ${pl.popular ? 'border-[#E70C65] shadow-xl shadow-[#E70C65]/15' : ''}`} style={{ background: 'var(--surface-1)', borderColor: pl.popular ? undefined : 'var(--surface-border)' }}>
                <p className="text-sm font-bold" style={text}>{pl.name}</p>
                <p className="mt-2 text-3xl font-bold" style={text}>{inr(pl.price.monthly)}<span className="text-sm font-medium" style={text2}>{pl.free ? ' for 24 hours' : '/month'}</span></p>
                <ul className="mt-3 space-y-1.5">
                  {pl.highlights.slice(0, 4).map((h) => (
                    <li key={h} className="flex gap-2 text-xs" style={text2}><Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" /> {h}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-8"><CtaButtons center /></div>
        </section>
      </main>

      <PageFaqs path={path} />

      {p.cta && (
        <section className="relative z-10 mx-auto max-w-4xl px-6 pb-14">
          <div className="rounded-3xl bg-gradient-to-br from-[#1a0b16] via-[#3b0d2a] to-[#9F1C44] p-8 text-center shadow-2xl sm:p-10">
            <p className="mx-auto max-w-2xl text-lg font-semibold leading-relaxed text-white sm:text-xl">{p.cta}</p>
            <Link
              to="/ai-digital-card"
              className="group mt-6 inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-sm font-bold text-[#9F1C44] shadow-xl transition hover:-translate-y-0.5"
            >
              <Sparkles className="h-4 w-4" /> Start your free 24-hour trial <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </section>
      )}

      {/* Related pages */}
      <nav aria-label="Related" className="relative z-10 mx-auto max-w-5xl px-6 pb-14">
        <h2 className="text-center text-sm font-bold uppercase tracking-wider" style={text2}>Also see</h2>
        <ul className="mt-4 flex flex-wrap justify-center gap-3">
          {p.related.map((r) => (
            <li key={r}>
              <Link to={r} className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-semibold text-[#E70C65] transition hover:-translate-y-0.5" style={card}>
                {PAGES[r].crumb} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <PublicFooter />
    </div>
  );
}
