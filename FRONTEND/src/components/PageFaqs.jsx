import { ChevronDown } from 'lucide-react';
import SEO from '../../public/seo-pages.json';

// A public page's FAQs from public/seo-pages.json: the same text as that page's FAQPage schema.
// Every answer is in the HTML (closed ones are only folded away), so search engines and AI
// crawlers read all of them without running JavaScript.
export function FaqList({ items }) {
  return (
    <div className="space-y-3">
      {items.map((f, i) => (
        <details
          key={f.q}
          open={i === 0}
          className="group rounded-2xl border overflow-hidden"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left [&::-webkit-details-marker]:hidden">
            <h3 className="text-sm font-semibold" style={{ color: 'var(--surface-text)' }}>{f.q}</h3>
            <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" style={{ color: 'var(--surface-text-2)' }} />
          </summary>
          <p className="px-5 pb-4 text-sm leading-relaxed" style={{ color: 'var(--surface-text-2)' }}>{f.a}</p>
        </details>
      ))}
    </div>
  );
}

export default function PageFaqs({ path, className = '' }) {
  const page = SEO.pages[path];
  if (!page?.faqs?.length) return null;
  return (
    <section className={`relative z-10 mx-auto max-w-3xl px-6 py-16 ${className}`}>
      <h2 className="mb-8 text-center text-3xl sm:text-4xl font-bold tracking-tight text-balance" style={{ color: 'var(--surface-text)' }}>
        {page.faqHeading}
      </h2>
      <FaqList items={page.faqs} />
    </section>
  );
}
