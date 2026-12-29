import { useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Sparkles, Loader2, Link2, RefreshCw, Wand2 } from 'lucide-react';
import { INDUSTRY_CHIPS } from '../utils/industryLook';
import { templateMeta } from '../webcard/templates/TemplatePicker';

const API = import.meta.env.VITE_API_URL;
const headers = () => ({ 'x-auth-token': localStorage.getItem('token') });
const VIBES = ['Premium & dark', 'Clean & minimal', 'Bold & colourful', 'Warm & friendly', 'Elegant & classic'];

const firstLink = (card) => {
  const links = card?.dynamicLinks || [];
  const pick = (re) => links.find((l) => re.test(l.fieldType || '') && l.url)?.url;
  return pick(/website/i) || pick(/instagram|linkedin|facebook|youtube/i) || '';
};

// Template Studio: the AI designs a brand-new theme for the business (its own colours,
// background, fonts, light/dark and layout). It only changes what the preview shows; the
// owner still presses Save. The card's details are never touched here.
const AiThemePick = ({ card, dark, current, onDesign }) => {
  const info = card?.personalInfo || {};
  const [industry, setIndustry] = useState(() => card?.industry || [info.designation, info.company].filter(Boolean).join(' · '));
  const [link, setLink] = useState(() => firstLink(card));
  const [vibe, setVibe] = useState('');
  const [busy, setBusy] = useState(false);
  // Designs made in this visit, so the owner can go back to an earlier one.
  const [history, setHistory] = useState([]);
  const shown = current || null;

  const run = async () => {
    if (busy) return;
    if (industry.trim().length < 2 && !link.trim()) {
      toast.error('Type your business or paste a link first.');
      return;
    }
    setBusy(true);
    try {
      const { data } = await axios.post(
        `${API}/api/ai/design-theme`,
        { name: info.name || '', industry: industry.trim(), link: link.trim(), vibe: vibe.trim(), avoid: history.map((h) => `${h.custom.name} (${h.custom.seeds?.primary})`) },
        { headers: headers(), timeout: 60000 },
      );
      if (!data?.custom?.light) throw new Error('no theme');
      if (!industry.trim() && data.industry) setIndustry(data.industry);
      setHistory((h) => [data, ...h].slice(0, 6));
      onDesign(data);
      toast.success(`"${data.custom.name}" is ready. Check it, then press Save.`);
    } catch (err) {
      toast.error(err.response?.data?.msg || 'AI could not design a theme right now. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const field = `w-full rounded-xl border px-3 py-2.5 text-sm outline-none transition-colors ${
    dark ? 'bg-white/5 border-white/15 text-white placeholder:text-slate-500 focus:border-pink-400' : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-pink-500'
  }`;
  const muted = dark ? 'text-slate-400' : 'text-slate-500';
  const chip = (on) =>
    `rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
      on ? 'border-pink-500 bg-pink-500 text-white' : dark ? 'border-white/15 text-slate-300 hover:bg-white/10' : 'border-slate-300 text-slate-600 bg-white hover:bg-slate-50'
    }`;

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 mb-6 ${dark ? 'border-pink-400/30 bg-pink-500/5' : 'border-pink-200 bg-gradient-to-br from-pink-50 via-white to-violet-50'}`}>
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-pink-600 to-violet-600 text-white shadow">
          <Wand2 className="w-4 h-4" />
        </span>
        <div>
          <h3 className={`text-base font-bold leading-tight ${dark ? 'text-white' : 'text-slate-900'}`}>AI Theme Designer</h3>
          <p className={`text-xs ${muted}`}>AI designs a brand-new theme just for your business: its own colours, fonts and style.</p>
        </div>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2 mt-4">
        <input
          className={field}
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && run()}
          placeholder="Your business, e.g. Dental clinic"
          aria-label="Your business"
        />
        <div className="relative">
          <Link2 className={`absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 ${muted}`} />
          <input
            className={`${field} pl-9`}
            value={link}
            onChange={(e) => setLink(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && run()}
            placeholder="Website or @instagram (optional)"
            aria-label="Website or social link"
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        {INDUSTRY_CHIPS.slice(0, 6).map((c) => (
          <button key={c} type="button" onClick={() => setIndustry(c)} className={chip(industry === c)}>
            {c}
          </button>
        ))}
      </div>

      <input
        className={`${field} mt-3`}
        value={vibe}
        onChange={(e) => setVibe(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && run()}
        placeholder="Style you like (optional), e.g. dark & gold, my logo is orange"
        aria-label="Style you like"
      />
      <div className="flex flex-wrap gap-1.5 mt-2">
        {VIBES.map((v) => (
          <button key={v} type="button" onClick={() => setVibe(vibe === v ? '' : v)} className={chip(vibe === v)}>
            {v}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md disabled:opacity-60 cursor-pointer"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : history.length ? <RefreshCw className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
        {busy ? 'AI is designing your theme…' : history.length ? 'Design another' : 'Design my theme with AI'}
      </button>

      {shown && (
        <div className={`mt-4 rounded-xl p-3.5 ${dark ? 'bg-white/5' : 'bg-white border border-slate-200 shadow-sm'}`}>
          <div className="flex items-start gap-3">
            <div className="flex shrink-0 overflow-hidden rounded-lg border border-black/10">
              {[shown.seeds?.primary, shown.seeds?.secondary, shown.seeds?.accent, shown.light?.bg, shown.dark?.bg].filter(Boolean).map((c, i) => (
                <span key={`${c}${i}`} className="h-10 w-5" style={{ background: c }} title={c} />
              ))}
            </div>
            <div className="min-w-0">
              <div className={`text-sm font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>✨ {shown.name}</div>
              {shown.mood && <div className={`text-[11px] capitalize ${muted}`}>{shown.mood}</div>}
            </div>
          </div>
          {shown.fonts && (
            <div className={`mt-2.5 text-[11px] ${muted}`}>
              Fonts: <span style={{ fontFamily: `'${shown.fonts.display}'` }} className={`text-sm ${dark ? 'text-white' : 'text-slate-800'}`}>{shown.fonts.display}</span> ·{' '}
              <span style={{ fontFamily: `'${shown.fonts.body}'` }}>{shown.fonts.body}</span>
            </div>
          )}
          {shown.reason && <p className={`mt-1.5 text-xs ${dark ? 'text-slate-300' : 'text-slate-600'}`}>{shown.reason}</p>}
        </div>
      )}

      {history.length > 1 && (
        <div className="mt-3">
          <div className={`text-[11px] mb-1.5 ${muted}`}>Your designs: tap to go back</div>
          <div className="flex flex-wrap gap-1.5">
            {history.map((h) => (
              <button
                key={h.custom.name + h.custom.seeds?.primary}
                type="button"
                onClick={() => onDesign(h)}
                className={`${chip(shown?.name === h.custom.name)} inline-flex items-center gap-1.5`}
                title={templateMeta(h.template)?.name}
              >
                <span className="h-3 w-3 rounded-full border border-white/70" style={{ background: h.custom.seeds?.primary }} />
                {h.custom.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default AiThemePick;
