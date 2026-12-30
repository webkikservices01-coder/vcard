import { ADMIN_URL } from '../utils/adminUrl';
import { lazy, Suspense, useCallback, useState, useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Eye, Menu, Bell, User, ChevronDown, Settings, LogOut, ShieldCheck } from 'lucide-react';
import Sidebar from './Sidebar';
import VcardTabs from './VcardTabs';
import RequestProgress from './RequestProgress';
import JarvisWidget from './JarvisWidget';
import ThemeToggle from './ui/ThemeToggle';
import MeshBackground from './ui/MeshBackground';
import IconButton from './ui/IconButton';
import axios from 'axios';
import { hasDashboardAi, PRICING_ENABLED, planLabel } from '../utils/plan';
import { warmThemeStudio } from '../utils/themeStudioCache';
import { getImpersonating, setImpersonating, exitImpersonation } from '../utils/impersonation';
import { clearThemeCache } from '../utils/themeStudioCache';

const CardPreviewPanel = lazy(() => import('./CardPreviewPanel'));

const breadcrumbMap = {
  '/dashboard': 'Dashboard',
  '/dashboard/vcard/all': 'All Cards',
  '/dashboard/vcard/theme': 'Theme',
  '/dashboard/vcard/profile': 'Profile',
  '/dashboard/vcard/contact': 'Contact Details',
  '/dashboard/vcard/products': 'Products',
  '/dashboard/vcard/services': 'Services',
  '/dashboard/vcard/portfolio': 'Portfolio',
  '/dashboard/vcard/gallery': 'Gallery',
  '/dashboard/vcard/highlights': 'Highlights & Reels',
  '/dashboard/vcard/enquiries': 'Enquiries',
  '/dashboard/vcard/testimonials': 'Testimonials',
  '/dashboard/vcard/qr': 'QR Code',
  '/dashboard/vcard/custom': 'Custom Sections',
  '/dashboard/vcard/reorder': 'Reorder Sections',
  '/dashboard/vcard/advanced': 'Advanced Settings',
  '/dashboard/vcard/ai-persona': 'AI Persona Setup',
  '/dashboard/vcard/ai-insights': 'AI Insights',
  '/dashboard/plans': 'Plans',
  '/dashboard/transactions': 'Transactions',
  '/dashboard/support': 'Support',
  '/dashboard/get-card': 'Get my card',
  '/dashboard/invites': 'Digital Invite',
  '/dashboard/wedding': 'Digital Invite',  
  '/dashboard/profile': 'My Profile',
};

const DashboardLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [user, setUser] = useState({ name: '', plan: 'Free Trial' });
  const [cardSlug, setCardSlug] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLook, setPreviewLook] = useState(null);
  const closePreview = useCallback(() => setPreviewOpen(false), []);
  // Pages ask for the preview with a 'card:preview' event (detail: an unsaved look, or null).
  useEffect(() => {
    const open = (e) => {
      setPreviewLook(e.detail || null);
      setPreviewOpen(true);
    };
    window.addEventListener('card:preview', open);
    return () => window.removeEventListener('card:preview', open);
  }, []);
  const dropdownRef = useRef(null);

  const pageTitle = breadcrumbMap[location.pathname] || 'Dashboard';
  const isVcardSection = location.pathname.includes('/dashboard/vcard') && !location.pathname.includes('/dashboard/vcard/ai-persona');

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await axios.get(`${import.meta.env.VITE_API_URL}/api/stats`, {
          headers: { 'x-auth-token': token }
        });
        if (res.data?.user) setUser(res.data.user);
        if (res.data?.cardSlug) setCardSlug(res.data.cardSlug);

        const { vcardCount, cardName, cardSlug } = res.data || {};
        // A digital invite doesn't need a business card first.
        if ((!vcardCount || !cardName || !cardSlug) && !/^\/dashboard\/(wedding|invites)/.test(window.location.pathname)) {
          navigate('/onboarding', { replace: true });
        }
      } catch { /* ignore */ }
    };
    fetchUser();
  }, [navigate]);

  // Card templates are the heaviest part of the dashboard (Theme, previews): fetch them early.
  useEffect(() => {
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1200));
    idle(() => {
      import('../webcard/WebCard').catch(() => {});
      // Template Studio data too, so the Theme page opens instantly.
      warmThemeStudio();
    });
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = () => {
    if (impersonating) return exitImpersonation();
    localStorage.removeItem('token');
    setImpersonating(null);
    clearThemeCache();
    navigate('/login');
  };
  // Opened from the admin panel with "Sign in as user".
  const [impersonating] = useState(getImpersonating);


  const initials = user.name
    ? user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
    : 'U';

  return (
    <div className="flex h-screen w-full font-['Inter'] relative overflow-hidden" style={{ background: 'var(--surface-bg)' }}>
      <RequestProgress />
      <style>{`
        @keyframes lightingSlideRightToLeft {
          0% {
            opacity: 0;
            transform: translateX(12px);
          }
          /* End on "none": a leftover transform/filter would trap every page's fixed popups
             inside <main>, underneath the sticky vCard tab bar. */
          100% {
            opacity: 1;
            transform: none;
            filter: none;
          }
        }
        .animate-lighting-right-to-left {
          animation: lightingSlideRightToLeft 0.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
      `}</style>

      <MeshBackground fixed className="opacity-[0.18] -z-10" />

      {/* Sidebar fixed height */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} userPlan={user.plan} />

      {/* Right side container strictly scrollable */}
      <div className="flex-1 flex flex-col h-screen min-w-0 relative overflow-y-auto overflow-x-hidden">
        {/* Header */}
        <header className="sticky top-0 h-16 flex items-center justify-between gap-2 px-2 sm:px-4 md:px-6 shrink-0 z-40 border-b shadow-sm backdrop-blur-xl" style={{ background: 'color-mix(in srgb, var(--surface-bg) 94%, transparent)', borderColor: 'var(--surface-border)' }}>
          <div className="flex min-w-0 flex-1 items-center gap-1 sm:gap-3">
            <IconButton
              onClick={() => setSidebarOpen(true)}
              title="Open menu"
              className="lg:hidden hover:text-brand-500 hover:bg-brand-500/10"
            >
              <Menu className="w-5 h-5" />
            </IconButton>
            {/* Back to the previous dashboard page (hidden on the dashboard home). */}
            {location.pathname !== '/dashboard' && (
              <IconButton
                onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/dashboard'))}
                title="Back"
                aria-label="Go back"
                className="hover:text-brand-500 hover:bg-brand-500/10"
              >
                <ArrowLeft className="w-5 h-5" />
              </IconButton>
            )}
            <div className="min-w-0">
              <AnimatePresence mode="wait">
                <motion.h2
                  key={pageTitle}
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.18 }}
                  className="truncate text-base font-semibold"
                  style={{ color: 'var(--surface-text)' }}
                >
                  {pageTitle}
                </motion.h2>
              </AnimatePresence>
              <p className="text-xs hidden sm:block" style={{ color: 'var(--surface-text-2)' }}>
                {isVcardSection ? (
                  <><Link to="/dashboard/vcard/all" className="hover:text-[#c81155] hover:underline">All Cards</Link> / {pageTitle}</>
                ) : (
                  <>Dashboard / {pageTitle}</>
                )}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {/* Preview the live card from any dashboard page, in a side panel next to the form. */}
            {cardSlug && (
              <button
                type="button"
                onClick={() => { setPreviewLook(null); setPreviewOpen(true); }}
                title="Preview your live card"
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 sm:px-3 py-1.5 text-xs font-bold text-white bg-gradient-to-r from-brand-600 to-brand-700 shadow-md shadow-brand-600/25 hover:-translate-y-0.5 hover:shadow-lg transition-all"
              >
                <Eye className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Preview card</span>
              </button>
            )}
            <ThemeToggle />
            {user.isAdmin && (
              <a
                href={ADMIN_URL}
                className="hidden sm:flex items-center space-x-1.5 px-3 py-1.5 bg-gradient-to-r from-brand-600 to-brand-700 text-white text-xs font-bold rounded-lg hover:opacity-90 fast-transition"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin</span>
              </a>
            )}
            {/* Not enough room on phones: the page title comes first there. */}
            <span className="hidden sm:inline-flex">
              <IconButton title="Notifications" className="hover:text-brand-500 hover:bg-brand-500/10">
                <Bell className="w-5 h-5" />
              </IconButton>
            </span>

            {/* User dropdown */}
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setDropdownOpen(!dropdownOpen)}
                className="flex items-center space-x-2 p-1.5 hover:bg-brand-500/10 rounded-lg fast-transition cursor-pointer"
              >
                <div className="w-8 h-8 bg-gradient-to-br from-brand-500 to-brand-600 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0">
                  {initials}
                </div>
                <div className="hidden sm:block text-left">
                  <p className="text-xs font-semibold leading-tight" style={{ color: 'var(--surface-text)' }}>{user.name}</p>
                  {PRICING_ENABLED && <p className="text-[10px]" style={{ color: 'var(--surface-text-2)' }}>{planLabel(user.plan)}</p>}
                </div>
                <motion.span animate={{ rotate: dropdownOpen ? 180 : 0 }} transition={{ duration: 0.2 }} className="hidden sm:block">
                  <ChevronDown className="w-3.5 h-3.5" style={{ color: 'var(--surface-text-2)' }} />
                </motion.span>
              </button>

              <AnimatePresence>
                {dropdownOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.96 }}
                    transition={{ duration: 0.16 }}
                    className="glass absolute right-0 top-full mt-1 w-48 rounded-xl py-1 z-50 shadow-xl"
                    // Solid, so the page behind doesn't show through the menu (light mode).
                    style={{ background: 'var(--surface-1)' }}
                  >
                    <Link
                      to="/dashboard/profile"
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center space-x-2 px-4 py-2.5 text-sm hover:bg-brand-500/10 fast-transition"
                      style={{ color: 'var(--surface-text)' }}
                    >
                      <User className="w-4 h-4" />
                      <span>My Profile</span>
                    </Link>
                    {PRICING_ENABLED && (
                    <Link
                      to="/dashboard/plans"
                      onClick={() => setDropdownOpen(false)}
                      className="flex items-center space-x-2 px-4 py-2.5 text-sm hover:bg-brand-500/10 fast-transition"
                      style={{ color: 'var(--surface-text)' }}
                    >
                      <Settings className="w-4 h-4" />
                      <span>Plans</span>
                    </Link>
                    )}
                    {user.isAdmin && (
                      <>
                        <div style={{ borderTop: '1px solid var(--surface-border)' }} className="my-1" />
                        <a
                          href={ADMIN_URL}
                          className="flex items-center space-x-2 px-4 py-2.5 text-sm text-purple-500 hover:bg-purple-500/10 fast-transition"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>Admin Panel</span>
                        </a>
                      </>
                    )}
                    <div style={{ borderTop: '1px solid var(--surface-border)' }} className="my-1" />
                    <button
                      onClick={handleLogout}
                      className="flex items-center space-x-2 px-4 py-2.5 text-sm text-red-500 hover:bg-red-500/10 w-full text-left fast-transition cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Logout</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </header>

        {/* Card editor tabs (grouped, with drop-down menus). */}
        {isVcardSection && <VcardTabs />}

        {/* Main Content scrollable area */}
        {impersonating && (
          <div role="status" className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm font-medium text-white" style={{ background: 'linear-gradient(90deg,#be123c,#db2777)' }}>
            <span className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              Admin view: signed in as {impersonating.name} ({impersonating.email}). Changes are saved to their account.
            </span>
            <button type="button" onClick={exitImpersonation} className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold hover:bg-white/30">
              Exit admin view
            </button>
          </div>
        )}
        {/* Extra room at the bottom on phones / tablets so the last buttons can scroll clear of
            the floating "Live preview" and assistant buttons. */}
        <main className="flex-1 p-4 pb-28 md:p-6 md:pb-28 lg:pb-6 z-10 animate-lighting-right-to-left">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {hasDashboardAi(user.plan) && <JarvisWidget plan={user.plan} />}

      {/* Floating "Live preview" tab on the card-editing pages, so every step can be checked. */}
      {cardSlug && location.pathname.startsWith('/dashboard/vcard/') && !previewOpen && (
        <button
          type="button"
          onClick={() => { setPreviewLook(null); setPreviewOpen(true); }}
          className="fixed bottom-5 left-4 z-[140] inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-brand-600/30 bg-gradient-to-r from-brand-600 to-brand-700 hover:-translate-y-0.5 transition-transform lg:left-[18rem]"
        >
          <Eye className="w-4 h-4" /> Live preview
        </button>
      )}
      <Suspense fallback={null}>
        {cardSlug && <CardPreviewPanel open={previewOpen} onClose={closePreview} username={cardSlug} look={previewLook} />}
      </Suspense>
    </div>
  );
};

export default DashboardLayout;