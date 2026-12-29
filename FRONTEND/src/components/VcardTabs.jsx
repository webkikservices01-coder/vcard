import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  User, Phone, Palette, Layers, BarChart3, MoreHorizontal, ChevronDown, Wrench, ShoppingBag, Briefcase,
  Image as ImageIcon, Clapperboard, Star, Layout, Inbox, QrCode, ListOrdered, Settings2, FolderOpen,
} from 'lucide-react';

// Card editor navigation: five grouped tabs with drop-down menus instead of sixteen pills.
const VCARD_GROUPS = [
  { name: 'Profile', icon: User, items: [
    { name: 'Profile details', icon: User, path: '/dashboard/vcard/profile' },
    { name: 'Contact details', icon: Phone, path: '/dashboard/vcard/contact' },
  ] },
  { name: 'Theme', icon: Palette, path: '/dashboard/vcard/theme' },
  { name: 'Content', icon: Layers, items: [
    { name: 'Services', icon: Wrench, path: '/dashboard/vcard/services' },
    { name: 'Products', icon: ShoppingBag, path: '/dashboard/vcard/products' },
    { name: 'Portfolio', icon: Briefcase, path: '/dashboard/vcard/portfolio' },
    { name: 'Gallery', icon: ImageIcon, path: '/dashboard/vcard/gallery' },
    { name: 'Highlights & Reels', icon: Clapperboard, path: '/dashboard/vcard/highlights' },
    { name: 'Testimonials', icon: Star, path: '/dashboard/vcard/testimonials' },
    { name: 'Custom Sections', icon: Layout, path: '/dashboard/vcard/custom' },
  ] },
  { name: 'Activity', icon: BarChart3, items: [
    { name: 'Enquiries', icon: Inbox, path: '/dashboard/vcard/enquiries' },
    { name: 'AI Insights', icon: BarChart3, path: '/dashboard/vcard/ai-insights' },
  ] },
  { name: 'More', icon: MoreHorizontal, items: [
    { name: 'QR Code', icon: QrCode, path: '/dashboard/vcard/qr' },
    { name: 'Reorder Sections', icon: ListOrdered, path: '/dashboard/vcard/reorder' },
    { name: 'Advanced Settings', icon: Settings2, path: '/dashboard/vcard/advanced' },
    { name: 'All Cards', icon: FolderOpen, path: '/dashboard/vcard/all' },
  ] },
];

const PINK = '#c81155';

const VcardTabs = () => {
  const { pathname } = useLocation();
  const [open, setOpen] = useState('');
  const [left, setLeft] = useState(0);
  const wrapRef = useRef(null);
  const menuRef = useRef(null);
  const btnRefs = useRef({});

  const groupOf = (g) => (g.path ? g.path === pathname : g.items.some((i) => i.path === pathname));
  const current = VCARD_GROUPS.find(groupOf);
  const openGroup = VCARD_GROUPS.find((g) => g.name === open);

  // Close on outside click and Escape (menu links close it themselves).
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(''); };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      const was = open;
      setOpen('');
      btnRefs.current[was]?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  // Keep the menu under its tab without running off the right edge.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => {
      const btn = btnRefs.current[open];
      const wrap = wrapRef.current;
      const menu = menuRef.current;
      if (!btn || !wrap || !menu) return;
      const b = btn.getBoundingClientRect();
      const w = wrap.getBoundingClientRect();
      setLeft(Math.max(0, Math.min(b.left - w.left, w.width - menu.offsetWidth)));
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  const tabClass = 'relative inline-flex h-12 sm:h-[55px] shrink-0 items-center gap-1 sm:gap-2 whitespace-nowrap px-0.5 text-[13px] sm:text-sm font-bold transition-colors cursor-pointer';

  return (
    <nav
      aria-label="Card editor"
      className="sticky top-16 z-30 shrink-0 border-b"
      style={{ background: 'var(--surface-1)', borderColor: 'var(--surface-border)' }}
    >
      <div ref={wrapRef} className="relative mx-auto w-full max-w-7xl px-3 sm:px-6">
        <div className="flex items-center justify-between gap-0 sm:justify-start sm:gap-8 lg:gap-9">
          {VCARD_GROUPS.map((g) => {
            const active = g === current;
            const expanded = open === g.name;
            const color = active || expanded ? PINK : 'var(--surface-text-2)';
            const inner = (
              <>
                <g.icon className="hidden h-[18px] w-[18px] sm:block" strokeWidth={1.75} aria-hidden="true" />
                {g.name}
                {g.items && (
                  <ChevronDown
                    className={`h-3 w-3 sm:h-3.5 sm:w-3.5 transition-transform ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                )}
                {active && <span className="absolute inset-x-0 -bottom-px h-[3px] rounded-full" style={{ background: PINK }} />}
              </>
            );
            return g.path ? (
              <Link key={g.name} to={g.path} className={tabClass} style={{ color }} aria-current={active ? 'page' : undefined}>
                {inner}
              </Link>
            ) : (
              <button
                key={g.name}
                type="button"
                ref={(el) => { btnRefs.current[g.name] = el; }}
                onClick={() => setOpen(expanded ? '' : g.name)}
                className={`${tabClass} hover:!text-[#c81155]`}
                style={{ color }}
                aria-expanded={expanded}
                aria-haspopup="menu"
                aria-current={active ? 'page' : undefined}
              >
                {inner}
              </button>
            );
          })}
        </div>

        {openGroup?.items && (
          <div
            ref={menuRef}
            role="menu"
            className="absolute top-[calc(100%+7px)] z-50 max-h-[65vh] w-[242px] max-w-full overflow-auto rounded-[14px] border p-1.5 shadow-[0_12px_40px_#17233a1a]"
            style={{ left, background: 'var(--surface-1)', borderColor: 'var(--surface-border)' }}
          >
            {openGroup.items.map((item) => {
              const here = item.path === pathname;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  role="menuitem"
                  onClick={() => setOpen('')}
                  aria-current={here ? 'page' : undefined}
                  className={`flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm transition-colors hover:bg-[#fff1f6] hover:text-[#c81155] dark:hover:bg-[#c81155]/15 ${here ? 'bg-[#fff1f6] dark:bg-[#c81155]/15' : ''}`}
                  style={{ color: here ? PINK : 'var(--surface-text)' }}
                >
                  <item.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  {item.name}
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </nav>
  );
};

export default VcardTabs;
