import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import ScanCard from '../components/ScanCard';
import toast from 'react-hot-toast';
import { Camera, User, Briefcase, Phone, Link2, ArrowRight, ArrowLeft, Check, CheckCircle2, Loader2, Sparkles, Store, Globe, Wand2, Sun, Moon, Lock } from 'lucide-react';
import SmartCardPreview from '../components/SmartCardPreview';
import { lookForIndustry, linksFromRead, INDUSTRY_CHIPS, PALETTES, NATIVE_MODE } from '../utils/industryLook';
import GlassCard from '../components/ui/GlassCard';
import Button from '../components/ui/Button';
import IconButton from '../components/ui/IconButton';
import ThemeToggle from '../components/ui/ThemeToggle';
import MeshBackground from '../components/ui/MeshBackground';
import Logo from '../components/ui/Logo';
import { PRICING_ENABLED } from '../utils/plan';
import { useUsernameCheck, toUsername } from '../utils/username';
import { TEMPLATE_META, TemplateThumb, templateMeta, DEFAULT_TEMPLATE_ID } from '../webcard/templates/TemplatePicker';

const API = `${import.meta.env.VITE_API_URL}/api`;
const headers = () => ({ 'x-auth-token': localStorage.getItem('token') });

const slugify = (s) => s
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/(^-|-$)/g, '');

const springy = { type: 'spring', stiffness: 380, damping: 28 };

const TemplateSwatch = ({ template, name, selected, onClick, index }) => (
  <motion.button
    type="button"
    onClick={onClick}
    initial={{ opacity: 0, y: 10 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.3, delay: index * 0.03 }}
    whileHover={{ y: -3 }}
    whileTap={{ scale: 0.96 }}
    className="relative text-left"
    title={template.name}
  >
    <TemplateThumb t={{ ...template, badge: null }} name={name || 'Your Name'} selected={selected} />
    <p className="mt-1 px-0.5 text-[10px] font-semibold truncate" style={{ color: 'var(--surface-text)' }}>{template.name}</p>
    <AnimatePresence>
      {selected && (
        <motion.span
          initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }}
          transition={springy}
          className="absolute top-1.5 right-1.5 w-[18px] h-[18px] rounded-full bg-brand-600 flex items-center justify-center shadow-sm"
        >
          <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />
        </motion.span>
      )}
    </AnimatePresence>
  </motion.button>
);

const SelectedTemplate = ({ template }) => (
  <AnimatePresence mode="wait">
    <motion.div
      key={template.id}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.2 }}
      className="rounded-2xl px-4 py-3 border"
      style={{ background: 'var(--surface-1)', borderColor: 'var(--surface-border)' }}
    >
      <p className="text-sm font-bold" style={{ color: 'var(--surface-text)' }}>{template.name}</p>
      <p className="text-xs mt-0.5" style={{ color: 'var(--surface-text-2)' }}>{template.mood} · Best for {template.for.charAt(0).toLowerCase() + template.for.slice(1)}</p>
    </motion.div>
  </AnimatePresence>
);

const DRAFT_KEY = 'aicardly-onboarding-draft';

const Onboarding = () => {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [step, setStep] = useState(1);
  const [photoPreview, setPhotoPreview] = useState(null);
  const [photoFile, setPhotoFile] = useState(null);

  const [form, setForm] = useState({ name: '', industry: '', link: '', designation: '', company: '', bio: '', phone: '', slug: '' });
  const [slugTouched, setSlugTouched] = useState(false);
  const slugCheck = useUsernameCheck(form.slug.replace(/-+$/, ''));
  // The card's look: template + palette (0-4) + mode ('' = the template's own).
  // lookByUser: they picked it themselves in step 2, so the AI no longer changes it.
  const [look, setLook] = useState({ template: DEFAULT_TEMPLATE_ID, palette: 0, mode: '' });
  const [lookByUser, setLookByUser] = useState(false);
  // The brand-new theme the AI designed for them (POST /api/ai/design-theme): { template, mode, custom }.
  const [aiDesign, setAiDesign] = useState(null);
  const themeId = look.template;
  // Templates the plan unlocks (free trial & Digital Card 1, Smart AI Card 3, AI Agent Pro 10);
  // the rest show a lock. null = everything (pricing switched off).
  const [allowedThemes, setAllowedThemes] = useState(PRICING_ENABLED ? [DEFAULT_TEMPLATE_ID] : null);
  const selectedTemplate = templateMeta(themeId);

  // AI smart start: what the AI guessed from the industry / link (see POST /api/ai/smart-start).
  // ai = { industry, look, best, source, read } · designationByUser: they typed it, AI keeps off.
  const [ai, setAi] = useState(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [designationByUser, setDesignationByUser] = useState(false);
  const aiReq = useRef(0);

  useEffect(() => {
    const fetchInitial = async () => {
      try {
        const res = await axios.get(`${API}/stats`, { headers: headers() });
        const { cardName, cardSlug, vcardCount, user } = res.data;
        if (PRICING_ENABLED && Array.isArray(res.data.allowedThemes)) setAllowedThemes(res.data.allowedThemes);

        if (vcardCount > 0 && cardName && cardSlug) {
          navigate('/dashboard', { replace: true });
          return;
        }

        // A half-filled form from before (autosaved in this browser) comes back.
        let draft = {};
        try {
          draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}');
        } catch {
          /* no draft */
        }
        setForm(f => ({
          ...f,
          name: draft.name || cardName || user?.name || '',
          designation: draft.designation || '',
          industry: draft.industry || '',
          link: draft.link || '',
          company: draft.company || '',
          bio: draft.bio || '',
          phone: draft.phone || user?.phone || '',
          slug: draft.slug || '',
        }));
        if (draft.slug) setSlugTouched(true);
      } catch {
        /* proceed with empty form */
      } finally {
        setChecking(false);
      }
    };
    fetchInitial();
  }, [navigate]);

  // Autosave: what's typed is kept in this browser until the card is made.
  useEffect(() => {
    if (checking) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(form));
    } catch {
      /* storage blocked */
    }
  }, [form, checking]);

  // Industry typed → its look shows at once (keyword match), before the AI answers.
  const setIndustry = (value) => {
    const industry = value.slice(0, 80);
    setForm((f) => ({ ...f, industry }));
    const l = !lookByUser && lookForIndustry(industry, allowedThemes);
    if (l) setLook({ template: l.template, palette: l.palette, mode: l.mode });
  };

  // Asks the AI: what this person does (designation, about line, services) and the best look.
  // With a link, it reads the page too (website, Aicardly card, Instagram…). Only the newest
  // answer counts; fields the user typed themselves are never replaced.
  const runAi = async ({ quiet = true } = {}) => {
    const industry = form.industry.trim();
    const link = form.link.trim();
    if (!industry && !link) return;
    const id = ++aiReq.current;
    setAiBusy(true);
    // At the same time the AI designs their own theme (colours, fonts, layout) for the business.
    const designing = axios
      .post(`${API}/ai/design-theme`, { name: form.name, industry, link }, { headers: headers(), timeout: 60000 })
      .then((r) => (r.data?.custom?.light ? r.data : null))
      .catch(() => null);
    try {
      const { data } = await axios.post(`${API}/ai/smart-start`, { name: form.name, industry, link }, { headers: headers(), timeout: 45000 });
      if (id !== aiReq.current) return;
      setAi(data);
      const d = data.read || {};
      if (!lookByUser && data.look) setLook({ template: data.look.template, palette: data.look.palette, mode: data.look.mode || '' });
      setForm((f) => {
        const name = f.name.trim() ? f.name : d.name || f.name;
        return {
          ...f,
          name,
          industry: f.industry.trim() ? f.industry : data.industry || f.industry,
          designation: designationByUser && f.designation.trim() ? f.designation : d.designation || f.designation,
          company: d.company || f.company,
          bio: d.tagline || f.bio,
          phone: f.phone.trim() ? f.phone : d.whatsapp || d.phones?.[0]?.number || f.phone,
          slug: slugTouched ? f.slug : slugify(name),
        };
      });
      const design = await designing;
      if (design && id === aiReq.current) {
        setAiDesign(design);
        if (!lookByUser) setLook({ template: design.template, palette: 5, mode: design.mode || '', custom: design.custom });
      }
      if (!quiet) {
        if (data.source && !data.source.read) toast('Link could not be read fully, so the AI guessed from the link and your industry. Please check the details.', { icon: 'ℹ️', duration: 5000 });
        else toast.success(`AI filled your card${data.industry ? ` for ${data.industry}` : ''}. Check the details below.`);
      }
    } catch (err) {
      if (id !== aiReq.current) return;
      if (!quiet) toast.error(err.response?.data?.msg || 'AI could not read that. Please fill the details yourself.');
    } finally {
      if (id === aiReq.current) setAiBusy(false);
    }
  };

  // After typing stops on the industry field, the AI refines the card (once per change).
  const lastAsked = useRef('');
  useEffect(() => {
    if (checking || step !== 1) return;
    const key = form.industry.trim().toLowerCase();
    if (key.length < 3 || key === lastAsked.current) return;
    const t = setTimeout(() => {
      lastAsked.current = key;
      runAi();
    }, 1300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.industry, checking, step]);

  const fetchFromLink = () => {
    if (!form.link.trim()) {
      toast.error('Paste your website, card or Instagram link first');
      return;
    }
    runAi({ quiet: false });
  };

  // A scanned visiting card fills the form (and has already saved the rest to the card).
  const [scanned, setScanned] = useState(false);
  const onScanned = (r) => {
    setScanned(true);
    const d = r.read || {};
    setForm((f) => ({
      ...f,
      name: d.name || f.name,
      designation: d.designation || f.designation,
      company: d.company || f.company,
      bio: d.tagline || f.bio,
      link: f.link || d.website || '',
      phone: d.whatsapp || d.phones?.[0] || f.phone,
      slug: r.username || f.slug,
    }));
    if (d.designation) setDesignationByUser(true);
    if (r.username) setSlugTouched(true);
  };

  const handleNameChange = (e) => {
    const name = e.target.value;
    setForm(f => ({ ...f, name, slug: slugTouched ? f.slug : slugify(name) }));
  };

  const handlePhotoPick = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
  };

  // A look chosen by hand in step 2 (the AI won't change it after this).
  const pickLook = (l) => {
    setLook(l);
    setLookByUser(true);
  };

  const goToTheme = () => {
    if (!form.name.trim() || !form.designation.trim() || !form.slug.trim()) {
      toast.error('Naam, designation aur username zaroori hai');
      return;
    }
    if (slugCheck.state === 'bad') {
      toast.error(slugCheck.msg || 'Yeh username available nahi hai');
      return;
    }
    setStep(2);
  };

  const handleSubmit = async () => {
    setSaving(true);
    try {
      const data = new FormData();
      data.append('username', form.slug.replace(/-+$/, ''));
      data.append('title', form.name);
      data.append('designation', form.designation);
      data.append('theme', themeId);
      if (photoFile) data.append('profileImage', photoFile);

      await axios.post(`${API}/vcard`, data, {
        headers: { ...headers(), 'Content-Type': 'multipart/form-data' },
      });

      // The look (palette, light/dark), the about line and the business name.
      await axios.post(`${API}/vcard`, {
        themeOptions: look.palette === 5 && look.custom ? { palette: 5, mode: look.mode || '', custom: look.custom } : { palette: look.palette, mode: look.mode || '' },
        ...(form.company.trim() ? { company: form.company.trim() } : {}),
        ...(form.bio.trim() ? { bio: form.bio.trim() } : {}),
      }, { headers: headers() });

      // After a scan the card already has its contact links (phone included): keep them.
      if (form.phone.trim() && !scanned) {
        await axios.post(`${API}/vcard`, {
          dynamicLinks: [{ fieldType: 'phone', title: 'Phone', url: form.phone.trim() }],
        }, { headers: headers() });
      }

      // What the AI found on their link (contacts that are on the page, services) goes on the
      // card the same way a scanned visiting card does. Typed fields are kept as they are.
      const d = ai?.read;
      if (d && (d.services?.length || d.phones?.length || d.emails?.length || d.website || d.whatsapp || d.instagram || d.linkedin || d.facebook || d.youtube || d.address)) {
        await axios.post(`${API}/ai/scan-card`, { read: d, overwrite: false }, { headers: headers() }).catch(() => {});
      }

      setSuccess(true);
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        /* storage blocked */
      }
      // With pricing switched off, new users go straight to their dashboard.
      setTimeout(() => navigate(PRICING_ENABLED ? '/dashboard/plans' : '/dashboard', { replace: true, state: { justOnboarded: true } }), 1100);
    } catch (err) {
      const msg = err.response?.data?.msg || '';
      if (/username|duplicate|E11000/i.test(msg)) {
        toast.error(/duplicate|E11000/i.test(msg) ? 'Yeh username already liya gaya hai, koi aur try karein' : msg);
        setStep(1);
      } else {
        toast.error(msg || 'Kuch gadbad hui, dobara try karein');
      }
      setSaving(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--surface-bg)' }}>
        <Loader2 className="w-6 h-6 text-brand-600 animate-spin" />
      </div>
    );
  }

  const previewProps = {
    look,
    name: form.name,
    designation: [form.designation, form.company].filter((x) => x && x.trim()).join(' · '),
    bio: form.bio,
    photo: photoPreview,
    links: linksFromRead(ai?.read, form.phone.trim()),
    services: ai?.read?.services || [],
  };
  const aiLook = look.palette === 5 && look.custom;
  const lookName = aiLook ? `✨ ${look.custom.name}` : PALETTES[look.template]?.[look.palette]?.[0];
  const lookReason = aiLook ? look.custom.reason : ai?.look?.reason;
  const lookCaption = (
    <p className="mt-3 text-center text-xs" style={{ color: 'var(--surface-text-2)' }}>
      {aiBusy ? (
        <span className="inline-flex items-center gap-1.5"><Loader2 className="h-3 w-3 animate-spin" /> AI is designing your card…</span>
      ) : (
        <>
          <span className="font-semibold">{templateMeta(look.template).name} · {lookName}</span>
          {lookReason && !lookByUser ? <span className="block mt-0.5 opacity-80">✨ {lookReason}</span> : null}
        </>
      )}
    </p>
  );

  return (
    <div className="min-h-screen flex font-['Inter'] relative" style={{ background: 'var(--surface-bg)' }}>
      <div className="lg:hidden absolute inset-0"><MeshBackground /></div>
      {/* Live preview of the card being made (desktop); on phones it shows under the form. */}
      <div className="relative hidden overflow-hidden bg-[#07090E] lg:sticky lg:top-0 lg:flex lg:h-screen lg:self-start lg:w-[46%] shrink-0 flex-col items-center justify-center border-r border-white/10 px-8 py-6">
        <div className="pointer-events-none absolute top-1/4 left-1/4 h-56 w-56 rounded-full bg-[#E70C65]/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-1/4 right-1/4 h-56 w-56 rounded-full bg-[#6366f1]/20 blur-3xl" />
        <p className="relative mb-4 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-[#ff6b9d]">
          <Wand2 className="h-3.5 w-3.5" /> Your card · live preview
        </p>
        <div className="relative w-full"><SmartCardPreview {...previewProps} height={600} /></div>
        <div className="relative [&_p]:!text-slate-300">{lookCaption}</div>
      </div>

      <ThemeToggle className="fixed top-5 right-5 z-20" />

      <div className="flex-1 flex items-center justify-center p-4 sm:p-8 overflow-y-auto relative z-10">
        <div className="w-full max-w-md py-8">
          <div className="lg:hidden flex flex-col items-center text-center mb-6">
            <Logo size={30} />
          </div>

          <GlassCard className="p-6 sm:p-7">
            <AnimatePresence mode="wait">
              {success ? (
                <motion.div
                  key="success"
                  initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
                  className="text-center py-16"
                >
                  <motion.div
                    initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', damping: 12, delay: 0.05 }}
                    className="w-16 h-16 bg-gradient-to-br from-brand-600 to-brand-700 rounded-full flex items-center justify-center mx-auto mb-4"
                  >
                    <CheckCircle2 className="w-8 h-8 text-white" />
                  </motion.div>
                  <h2 className="font-display text-xl font-bold mb-1" style={{ color: 'var(--surface-text)' }}>Card ready!</h2>
                  <p className="text-sm" style={{ color: 'var(--surface-text-2)' }}>{PRICING_ENABLED ? 'Ab plan choose karte hain...' : 'Dashboard khul raha hai...'}</p>
                </motion.div>
              ) : (
                <motion.div key={`step-${step}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  {/* Progress bar */}
                  <div className="flex items-center gap-2 mb-6">
                    <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--surface-2)' }}>
                      <motion.div
                        className="h-full bg-gradient-to-r from-brand-600 to-brand-700 rounded-full"
                        initial={false}
                        animate={{ width: step === 1 ? '50%' : '100%' }}
                        transition={springy}
                      />
                    </div>
                    <span className="text-[11px] font-semibold shrink-0" style={{ color: 'var(--surface-text-2)' }}>Step {step}/2</span>
                  </div>

                  <p className="text-xs font-semibold text-brand-500 uppercase tracking-wider mb-1.5 inline-flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Quick setup · 2 min
                  </p>
                  <h2 className="font-display text-2xl font-bold mb-1" style={{ color: 'var(--surface-text)' }}>
                    {step === 1 ? "Let's build your card" : 'Pick your look'}
                  </h2>
                  <p className="text-sm mb-6" style={{ color: 'var(--surface-text-2)' }}>
                    {step === 1
                      ? 'Basic details ab, baaki sab baad me dashboard se add kar sakte hain.'
                      : 'Ek theme choose karein — baad me kabhi bhi badal sakte hain.'}
                  </p>

                  <AnimatePresence mode="wait" initial={false}>
                    {step === 1 ? (
                      <motion.div
                        key="fields"
                        initial={{ opacity: 0, x: -24 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -24 }}
                        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                        className="space-y-4"
                      >
                        <ScanCard compact onDone={onScanned} />
                        <motion.div
                          initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.03 }}
                          className="flex items-center gap-4"
                        >
                          <motion.button
                            type="button"
                            whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}
                            onClick={() => fileInputRef.current?.click()}
                            className="relative w-16 h-16 rounded-full bg-brand-500/10 flex items-center justify-center overflow-hidden shrink-0"
                          >
                            {!photoPreview && (
                              <motion.span
                                className="absolute inset-0 rounded-full border-2 border-dashed border-brand-400/50"
                                animate={{ scale: [1, 1.08, 1], opacity: [0.7, 1, 0.7] }}
                                transition={{ duration: 2.2, repeat: Infinity, ease: 'easeInOut' }}
                              />
                            )}
                            {photoPreview
                              ? <img src={photoPreview} alt="" className="w-full h-full object-cover" />
                              : <Camera className="w-5 h-5 text-brand-400" />}
                          </motion.button>
                          <div className="text-xs" style={{ color: 'var(--surface-text-2)' }}>
                            <p className="font-semibold" style={{ color: 'var(--surface-text)' }}>Profile photo</p>
                            <p>Optional — baad me bhi add kar sakte hain</p>
                          </div>
                          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoPick} />
                        </motion.div>

                        {[
                          { key: 'name', label: 'Full Name / Business name', icon: User, type: 'text', placeholder: 'Shubham Khurana', onChange: handleNameChange },
                        ].map(({ key, label, icon: Icon, type, placeholder, onChange }) => (
                          <div key={key}>
                            <label className="block text-sm font-medium mb-1.5" style={{ color: 'var(--surface-text)' }}>{label}</label>
                            <div className="relative">
                              <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--surface-text-2)' }} />
                              <input
                                type={type} required value={form[key]} onChange={onChange} placeholder={placeholder}
                                className="w-full pl-10 pr-4 py-2.5 rounded-lg outline-none transition text-sm focus:ring-2 focus:ring-brand-400 fast-transition"
                                style={{ background: 'var(--surface-1)', border: '1px solid var(--surface-border)', color: 'var(--surface-text)' }}
                              />
                            </div>
                          </div>
                        ))}

                        {/* Industry → the theme changes as they type; the AI fills the rest. */}
                        <div>
                          <label className="block text-sm font-medium mb-1.5" style={{ color: 'var(--surface-text)' }}>
                            Your industry / kya kaam karte hain?
                          </label>
                          <div className="relative">
                            <Store className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--surface-text-2)' }} />
                            <input
                              type="text" value={form.industry}
                              onChange={(e) => setIndustry(e.target.value)}
                              placeholder="e.g. Dental clinic, Real estate, CA firm"
                              className="w-full pl-10 pr-10 py-2.5 rounded-lg outline-none transition text-sm focus:ring-2 focus:ring-brand-400 fast-transition"
                              style={{ background: 'var(--surface-1)', border: '1px solid var(--surface-border)', color: 'var(--surface-text)' }}
                            />
                            {aiBusy && <Loader2 className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-brand-500" />}
                          </div>
                          {!form.industry.trim() && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {INDUSTRY_CHIPS.map((c) => (
                                <button
                                  key={c} type="button"
                                  onClick={() => setIndustry(c)}
                                  className="rounded-full px-2.5 py-1 text-[11px] font-medium transition hover:border-brand-400"
                                  style={{ background: 'var(--surface-1)', border: '1px solid var(--surface-border)', color: 'var(--surface-text-2)' }}
                                >
                                  {c}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="block text-sm font-medium mb-1.5" style={{ color: 'var(--surface-text)' }}>
                            Website, card or Instagram link <span className="font-normal" style={{ color: 'var(--surface-text-2)' }}>(optional)</span>
                          </label>
                          <div className="flex gap-2">
                            <div className="relative flex-1">
                              <Globe className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--surface-text-2)' }} />
                              <input
                                type="text" inputMode="url" value={form.link}
                                onChange={(e) => setForm((f) => ({ ...f, link: e.target.value.slice(0, 300) }))}
                                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fetchFromLink(); } }}
                                placeholder="yourwebsite.com or @instagram"
                                className="w-full pl-10 pr-3 py-2.5 rounded-lg outline-none transition text-sm focus:ring-2 focus:ring-brand-400 fast-transition"
                                style={{ background: 'var(--surface-1)', border: '1px solid var(--surface-border)', color: 'var(--surface-text)' }}
                              />
                            </div>
                            <button
                              type="button" onClick={fetchFromLink} disabled={aiBusy}
                              className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-brand-600 to-brand-700 px-3 text-xs font-bold text-white disabled:opacity-60"
                            >
                              {aiBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />} Fetch
                            </button>
                          </div>
                          <p className="text-[11px] mt-1" style={{ color: 'var(--surface-text-2)' }}>AI reads it and fills your details, services and theme.</p>
                        </div>

                        {ai?.industry && (
                          <div className="rounded-xl px-3 py-2 text-xs" style={{ background: 'var(--surface-1)', border: '1px solid var(--surface-border)', color: 'var(--surface-text-2)' }}>
                            <span className="font-semibold text-brand-500">✨ AI:</span> {ai.industry}
                            {ai.read?.services?.length ? ` · ${ai.read.services.length} services found` : ''}
                            {ai.source?.title ? ` · from ${ai.source.title}` : ''}
                          </div>
                        )}

                        {[
                          { key: 'designation', label: 'Designation', icon: Briefcase, type: 'text', placeholder: 'Founder, Acme Studio', onChange: (e) => { setDesignationByUser(true); setForm((f) => ({ ...f, designation: e.target.value })); } },
                          { key: 'phone', label: 'Phone', icon: Phone, type: 'tel', placeholder: '+91 98765 43210' },
                        ].map(({ key, label, icon: Icon, type, placeholder, onChange }, i) => (
                          <motion.div
                            key={key}
                            initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }}
                            transition={{ duration: 0.3, delay: 0.06 + i * 0.05 }}
                          >
                            <label className="block text-sm font-medium mb-1.5" style={{ color: 'var(--surface-text)' }}>{label}</label>
                            <div className="relative">
                              <Icon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--surface-text-2)' }} />
                              <input
                                type={type}
                                required={key !== 'phone'}
                                value={form[key]}
                                onChange={onChange || ((e) => setForm(f => ({ ...f, [key]: e.target.value })))}
                                placeholder={placeholder}
                                className="w-full pl-10 pr-4 py-2.5 rounded-lg outline-none transition text-sm focus:ring-2 focus:ring-brand-400 fast-transition"
                                style={{ background: 'var(--surface-1)', border: '1px solid var(--surface-border)', color: 'var(--surface-text)' }}
                              />
                            </div>
                          </motion.div>
                        ))}

                        {form.bio && (
                          <div>
                            <label className="block text-sm font-medium mb-1.5" style={{ color: 'var(--surface-text)' }}>About line <span className="font-normal text-brand-500">✨ AI</span></label>
                            <textarea
                              rows={2} value={form.bio}
                              onChange={(e) => setForm((f) => ({ ...f, bio: e.target.value.slice(0, 300) }))}
                              className="w-full px-3 py-2 rounded-lg outline-none transition text-sm focus:ring-2 focus:ring-brand-400 resize-none"
                              style={{ background: 'var(--surface-1)', border: '1px solid var(--surface-border)', color: 'var(--surface-text)' }}
                            />
                          </div>
                        )}

                        <motion.div initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3, delay: 0.21 }}>
                          <label className="block text-sm font-medium mb-1.5" style={{ color: 'var(--surface-text)' }}>Card URL</label>
                          <div className="relative">
                            <Link2 className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: 'var(--surface-text-2)' }} />
                            <input
                              type="text" required value={form.slug}
                              onChange={(e) => { setSlugTouched(true); setForm(f => ({ ...f, slug: toUsername(e.target.value) })); }}
                              placeholder="shubham-khurana"
                              className="w-full pl-10 pr-4 py-2.5 rounded-lg outline-none transition text-sm focus:ring-2 focus:ring-brand-400 fast-transition"
                              style={{ background: 'var(--surface-1)', border: '1px solid var(--surface-border)', color: 'var(--surface-text)' }}
                            />
                          </div>
                          <p className="text-[11px] mt-1" style={{ color: 'var(--surface-text-2)' }}>{window.location.host}/{form.slug || 'your-name'}</p>
                          {slugCheck.state !== 'idle' && (
                            <p className={`text-[11px] mt-0.5 font-semibold ${slugCheck.state === 'ok' ? 'text-emerald-600' : slugCheck.state === 'bad' ? 'text-red-500' : ''}`} style={slugCheck.state === 'checking' ? { color: 'var(--surface-text-2)' } : undefined}>
                              {slugCheck.state === 'checking' ? 'Checking…' : slugCheck.msg}
                            </p>
                          )}
                        </motion.div>

                        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.26 }} className="pt-2">
                          <Button type="button" onClick={goToTheme} rightIcon={<ArrowRight className="w-4 h-4" />}>
                            Continue
                          </Button>
                        </motion.div>

                        <div className="lg:hidden pt-2">
                          <p className="mb-2 text-center text-[11px] font-semibold uppercase tracking-wider text-brand-500">Your card · live preview</p>
                          <SmartCardPreview {...previewProps} height={460} />
                          {lookCaption}
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key="theme"
                        initial={{ opacity: 0, x: 24 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 24 }}
                        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                        className="space-y-5"
                      >
                        <SelectedTemplate template={selectedTemplate} />

                        {lookReason && !lookByUser && (
                          <p className="-mt-2 text-xs" style={{ color: 'var(--surface-text-2)' }}>
                            <span className="font-semibold text-brand-500">✨ {aiLook ? `AI designed "${look.custom.name}" for ${ai?.industry || aiDesign?.industry || 'you'}.` : `AI picked this for ${ai?.industry || 'you'}.`}</span> {lookReason}
                          </p>
                        )}
                        {ai?.best && allowedThemes && !allowedThemes.includes(ai.best.template) && (
                          <p className="-mt-2 flex items-start gap-1.5 text-xs" style={{ color: 'var(--surface-text-2)' }}>
                            <Lock className="mt-0.5 h-3 w-3 shrink-0" />
                            <span>Best match for your industry: <b>{templateMeta(ai.best.template).name}</b> (on paid plans; you can switch to it after upgrading).</span>
                          </p>
                        )}

                        {/* Colours and light / dark of the chosen template. */}
                        <div className="flex items-center gap-3">
                          <div className="flex flex-1 flex-wrap gap-2">
                            {aiDesign && (
                              <button
                                type="button" title={`AI theme: ${aiDesign.custom.name}`} aria-label={`AI theme: ${aiDesign.custom.name}`}
                                onClick={() => pickLook({ template: aiDesign.template, palette: 5, mode: aiDesign.mode || '', custom: aiDesign.custom })}
                                className={`flex h-7 items-center gap-1 rounded-full border-2 pl-0.5 pr-2 text-[11px] font-semibold transition ${aiLook ? 'border-brand-500' : 'border-transparent'}`}
                                style={{ boxShadow: '0 0 0 1px var(--surface-border)', color: 'var(--surface-text)' }}
                              >
                                <span className="h-5 w-5 rounded-full" style={{ background: `linear-gradient(135deg, ${aiDesign.custom.seeds.primary}, ${aiDesign.custom.seeds.accent})` }} />
                                ✨ AI
                              </button>
                            )}
                            {(PALETTES[look.template] || []).map(([pName, swatch], i) => (
                              <button
                                key={pName} type="button" title={pName} aria-label={pName}
                                onClick={() => pickLook({ ...look, palette: i })}
                                className={`h-7 w-7 rounded-full border-2 transition ${look.palette === i ? 'scale-110 border-brand-500' : 'border-transparent'}`}
                                style={{ background: swatch, boxShadow: '0 0 0 1px var(--surface-border)' }}
                              />
                            ))}
                          </div>
                          <div className="flex rounded-lg p-0.5" style={{ background: 'var(--surface-2)' }}>
                            {[['light', Sun], ['dark', Moon]].map(([m, Icon]) => {
                              const on = (look.mode || NATIVE_MODE[look.template] || 'light') === m;
                              return (
                                <button
                                  key={m} type="button" title={m === 'light' ? 'Light' : 'Dark'} aria-label={m === 'light' ? 'Light' : 'Dark'}
                                  onClick={() => pickLook({ ...look, mode: m })}
                                  className={`rounded-md px-2 py-1 ${on ? 'bg-brand-600 text-white' : ''}`}
                                  style={on ? undefined : { color: 'var(--surface-text-2)' }}
                                >
                                  <Icon className="h-3.5 w-3.5" />
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="lg:hidden">
                          <SmartCardPreview {...previewProps} height={420} />
                          {lookCaption}
                        </div>

                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                          {TEMPLATE_META.map((t, i) => {
                            const locked = !!allowedThemes && !allowedThemes.includes(t.id);
                            return (
                              <div key={t.id} className="relative">
                                <TemplateSwatch template={t} name={form.name} index={i} selected={themeId === t.id} onClick={() => (locked ? toast('This template is on a higher plan: Smart AI Card has 3 templates and AI Agent Pro all 10. You can upgrade any time.', { icon: '🔒' }) : t.id !== look.template && pickLook({ template: t.id, palette: 0, mode: '' }))} />
                                {locked && <span className="pointer-events-none absolute right-1 top-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[9px] font-bold text-white">🔒 PRO</span>}
                              </div>
                            );
                          })}
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <IconButton
                            variant="solid" size="lg"
                            type="button"
                            title="Back"
                            onClick={() => setStep(1)}
                            className="hover:border-brand-400 hover:text-brand-500"
                          >
                            <ArrowLeft className="w-4 h-4" />
                          </IconButton>
                          <div className="flex-1">
                            <Button
                              type="button" onClick={handleSubmit} loading={saving}
                              rightIcon={<ArrowRight className="w-4 h-4" />}
                            >
                              {saving ? 'Saving...' : PRICING_ENABLED ? 'Continue to Pricing' : 'Create my card'}
                            </Button>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>
          </GlassCard>
        </div>
      </div>
    </div>
  );
};

export default Onboarding;
