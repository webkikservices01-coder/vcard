import { useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Sparkles, Loader2, Link2, Lock } from 'lucide-react';
import { lookForIndustry, INDUSTRY_CHIPS, PALETTES } from '../utils/industryLook';
import { templateMeta } from '../webcard/templates/TemplatePicker';

const API = import.meta.env.VITE_API_URL;
const headers = () => ({ 'x-auth-token': localStorage.getItem('token') });

const firstLink = (card) => {
  const links = card?.dynamicLinks || [];
  const pick = (re) => links.find((l) => re.test(l.fieldType || '') && l.url)?.url;
  return pick(/website/i) || pick(/instagram|linkedin|facebook|youtube/i) || '';
};

// Template Studio: for a card that already exists, the AI picks the look from the
// business (industry and/or a link). It only changes the template + palette shown;
// the owner still presses Save, and the card's details are never touched here.
const AiThemePick = ({ card, allowed, dark, onPick }) => {
  const info = card?.personalInfo || {};
  const [industry, setIndustry] = useState(() => card?.industry || [info.designation, info.company].filter(Boolean).join(' · '));
  const [link, setLink] = useState(() => firstLink(card));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  const apply = (l, reason, best) => {
    onPick({ template: l.template, palette: l.palette ?? 0, mode: l.mode || '' });
    setResult({ ...l, reason, best });
  };

  const quick = (value) => {
    setIndustry(value);
    const l = lookForIndustry(value, allowed);
    if (l) apply(l, `Made for ${l.label.toLowerCase()} businesses.`, l.best);
  };

  const run = async () => {
    if (busy) return;
    if (industry.trim().length < 2 && !link.trim()) {
      toast.error('Type your industry or paste a link first.');
      return;
    }
    setBusy(true);
    try {
      const { data } = await axios.post(
        `${API}/api/ai/smart-start`,
        { name: info.name || '', industry: industry.trim(), link: link.trim() },
        { headers: headers(), timeout: 60000 },
      );
      if (!data?.look?.template) throw new Error('no look');
      if (!industry.trim() && data.industry) setIndustry(data.industry);
      apply(data.look, data.look.reason, data.best && data.best !== data.look.template ? data.best : null);
      toast.success('AI picked a theme. Check it, then press Save.');
    } catch (err) {
      const l = lookForIndustry(industry, allowed);
      if (l) {
        apply(l, `Made for ${l.label.toLowerCase()} businesses.`, l.best);
        toast('AI is busy, picked a theme from your industry.');
      } else toast.error(err.response?.data?.msg || 'AI could not pick a theme right now. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const field = `w-full rounded-xl border px-3 py-2.5 text-sm outline-none transition-colors ${
    dark ? 'bg-white/5 border-white/15 text-white placeholder:text-slate-500 focus:border-pink-400' : 'bg-white border-slate-300 text-slate-900 placeholder:text-slate-400 focus:border-pink-500'
  }`;
  const muted = dark ? 'text-slate-400' : 'text-slate-500';
  const paletteName = result && PALETTES[result.template]?.[result.palette]?.[0];

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 mb-6 ${dark ? 'border-pink-400/30 bg-pink-500/5' : 'border-pink-200 bg-gradient-to-br from-pink-50 to-violet-50'}`}>
      <div className="flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-pink-500" />
        <h3 className={`text-base font-bold ${dark ? 'text-white' : 'text-slate-900'}`}>Let AI pick your theme</h3>
      </div>
      <p className={`text-xs mt-0.5 mb-3 ${muted}`}>Tell us your business, or paste your website / Instagram. AI picks the template and colours that suit it.</p>

      <div className="grid gap-2.5 sm:grid-cols-2">
        <input
          className={field}
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && run()}
          placeholder="Your industry, e.g. Dental clinic"
          aria-label="Your industry"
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

      <div className="flex flex-wrap gap-1.5 mt-2.5">
        {INDUSTRY_CHIPS.slice(0, 6).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => quick(c)}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors ${
              dark ? 'border-white/15 text-slate-300 hover:bg-white/10' : 'border-slate-300 text-slate-600 bg-white hover:bg-slate-50'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={run}
        disabled={busy}
        className="mt-3 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-rose-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md disabled:opacity-60 cursor-pointer"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
        {busy ? 'AI is reading your business…' : 'Pick theme with AI'}
      </button>

      {result && (
        <div className={`mt-3 rounded-xl px-3 py-2.5 text-xs ${dark ? 'bg-white/5 text-slate-200' : 'bg-white text-slate-700 border border-slate-200'}`}>
          <b>{templateMeta(result.template)?.name}</b>
          {paletteName ? ` · ${paletteName}` : ''}
          {result.reason ? <span className={muted}> — {result.reason}</span> : null}
          {result.best && (
            <div className={`mt-1 flex items-center gap-1 ${muted}`}>
              <Lock className="w-3 h-3" /> Best match is {templateMeta(result.best)?.name}: unlock it with a plan.
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AiThemePick;
