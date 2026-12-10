import { Link } from 'react-router-dom';
import MeshBackground from '../../components/ui/MeshBackground';
import GlassCard from '../../components/ui/GlassCard';
import PublicNav from '../../components/PublicNav';
import PublicFooter from '../../components/PublicFooter';
import { FaqList } from '../../components/PageFaqs';
import SEO from '../../../public/seo-pages.json';

// The questions and answers live in public/seo-pages.json ("/faqs"), the same text as this page's
// FAQPage schema. Here they are grouped by topic (each question appears once).
const ALL = SEO.pages['/faqs'].faqs;
const GROUPS = [
  ['Getting started', ['What is an AI digital business card?', 'How does an NFC business card work?', 'Do visitors need to install an app?', 'How long does it take to create a card?', 'Can I edit my card after sharing it?', 'Can I get a custom link like aicardly.com/yourname?', 'Can I see who viewed my card?']],
  ['Pricing & plans', ['Is there a free trial?', 'How much does Aicardly cost?', 'Is GST included in the price?']],
  ['AI assistant', ['How does the AI chat widget work?']],
  ['About Aicardly', ['Who uses Aicardly?', 'Is Aicardly made in India?']],
  ['Privacy & data', ['How is my data used by the AI?']],
].map(([title, qs]) => [title, ALL.filter((f) => qs.includes(f.q))]);
// A question added to seo-pages.json but not to a group above still shows, at the end.
const grouped = new Set(GROUPS.flatMap(([, items]) => items.map((f) => f.q)));
const rest = ALL.filter((f) => !grouped.has(f.q));
if (rest.length) GROUPS.push(['More questions', rest]);

const Faqs = () => (
  <div className="relative min-h-screen overflow-x-hidden" style={{ background: 'var(--surface-bg)' }}>
    <MeshBackground fixed className="opacity-60" />
    <PublicNav />

    <section className="relative z-10 mx-auto max-w-3xl px-6 pt-12 pb-24">
      <div className="text-center mx-auto max-w-2xl">
        <span className="badge-glass mb-4 text-crimson-700">
          <span className="h-1.5 w-1.5 rounded-full bg-magenta-500" />
          Support
        </span>
        <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-balance" style={{ color: 'var(--surface-text)' }}>Digital Business Card FAQs</h1>
        <p className="mt-4 text-lg leading-relaxed text-balance" style={{ color: 'var(--surface-text-2)' }}>
          Getting started, pricing and plans, the AI assistant, and privacy and data.
        </p>
      </div>

      {GROUPS.map(([title, items]) => (
        <div key={title} className="mt-12">
          <h2 className="mb-4 text-xl font-bold tracking-tight" style={{ color: 'var(--surface-text)' }}>{title}</h2>
          <FaqList items={items} />
        </div>
      ))}

      <GlassCard className="mt-10 p-6 text-center">
        <p className="text-sm" style={{ color: 'var(--surface-text-2)' }}>
          Still have a question? <Link to="/contact-us" className="text-crimson-700 font-semibold hover:underline">Contact our team</Link>.
        </p>
      </GlassCard>
    </section>

    <PublicFooter />
  </div>
);

export default Faqs;
