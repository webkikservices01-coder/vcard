import React, { createContext, useContext, useEffect, useReducer, useRef, useState, useCallback } from 'react';
import { useSpeechInput, speak, stopSpeaking } from '../components/platformChat/speech';
import { themeTree } from './theme/themeTree.js';
import { http } from '../utils/http';
import { QRCodeSVG } from 'qrcode.react';
import { CARD, saveContact, shareCard, scrollToSection } from './cardData.js';
import { getImageUrl, siteShot, cloudinarySrcSet, COVER_WIDTHS, COVER_SIZES } from '../utils/media';
import { openCalendly, CALENDLY_BOOKED } from './CalendlyOverlay';
import CameraCapture, { fileToJpeg } from '../components/CameraCapture';

export { saveContact, shareCard, scrollToSection };

// Tiny base class so each template's original logic runs unchanged.
export class DCLogic {
  constructor() {
    this.props = {};
    this.state = {};
  }
}

export function useDC(Logic, props) {
  const [, force] = useReducer((x) => x + 1, 0);
  const ref = useRef(null);
  if (!ref.current) {
    const inst = new Logic();
    inst.props = props || {};
    inst.setState = (u, cb) => {
      const next = typeof u === 'function' ? u(inst.state, inst.props) : u;
      inst.state = { ...inst.state, ...next };
      force();
      if (cb) cb();
    };
    inst.forceUpdate = () => force();
    ref.current = inst;
  }
  ref.current.props = props || {};
  useEffect(() => {
    const i = ref.current;
    if (i.componentDidMount) i.componentDidMount();
    return () => {
      if (i.componentWillUnmount) i.componentWillUnmount();
    };
  }, []);
  return ref.current.renderVals() || {};
}

// Chat sheet open/close, first-visit tooltip (auto-hides after 4s), keyboard detection, scroll state.
export function useLive() {
  const [chat, setChat] = useState(false);
  const [tip, setTip] = useState(() => {
    try {
      return !sessionStorage.getItem('wc-tip-seen');
    } catch {
      return false;
    }
  });
  const [kb, setKb] = useState(false);
  const [past, setPast] = useState(false);
  useEffect(() => {
    const onScroll = () => setPast(window.scrollY > 320);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useEffect(() => {
    if (!tip) return;
    const t = setTimeout(() => {
      setTip(false);
      try {
        sessionStorage.setItem('wc-tip-seen', '1');
      } catch {
        /* storage blocked */
      }
    }, 4000);
    return () => clearTimeout(t);
  }, [tip]);
  useEffect(() => {
    const onFocus = (e) => {
      if (e.target.matches && e.target.matches('input, textarea, [contenteditable]')) setKb(true);
    };
    const onBlur = () => setKb(false);
    const vv = window.visualViewport;
    const onVV = () => setKb(window.innerHeight - vv.height > 150);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', onBlur);
    if (vv) vv.addEventListener('resize', onVV);
    return () => {
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', onBlur);
      if (vv) vv.removeEventListener('resize', onVV);
    };
  }, []);
  useEffect(() => {
    if (!chat) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') setChat(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [chat]);
  return {
    chat,
    tip,
    kb,
    past,
    openChat: (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      setTip(false);
      setChat(true);
    },
    closeChat: () => setChat(false),
  };
}

const VIDEO_CHIP = 'Video call';
// Live AI calls (owner's plan): open the call screen (AiCallHost) instead of sending a message.
const AI_CALL_CHIP = '📞 AI voice call';
const AI_VIDEO_CHIP = '🎥 AI video call';
const API = import.meta.env.VITE_API_URL;

const store = {
  get(k) {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k, v) {
    try {
      sessionStorage.setItem(k, v);
    } catch {
      /* storage blocked */
    }
  },
};

// Dipstick test group: a card link with ?dipstick=<name> tags this visitor's chats and
// enquiries with that group for the whole visit, so the owner can compare it with live traffic.
export function visitorCohort() {
  const fromUrl = new URLSearchParams(window.location.search).get('dipstick');
  const clean = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 30);
  if (clean(fromUrl)) store.set('wc-cohort', clean(fromUrl));
  return clean(store.get('wc-cohort')) || 'live';
}

const newSessionId = () =>
  (window.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)).replace(/[^\w-]/g, '');

// Real AI conversation behind each template's chat sheet.
export function useChat() {
  const first = CARD.firstName || 'me';
  const greeting = CARD.ai?.greeting || `Hi! I'm ${first}'s AI assistant. Ask me about services, work, or how to get in touch.`;
  // Kept for this browser tab, so a reload or a tap on a link doesn't lose the conversation.
  const savedKey = 'wc-chat-' + (CARD.slug || '');
  const [messages, setMessages] = useState(() => {
    try {
      const saved = JSON.parse(store.get(savedKey) || 'null');
      if (saved && Array.isArray(saved.messages) && saved.messages.length) return saved.messages.slice(-40);
    } catch {
      /* nothing saved */
    }
    return [{ role: 'assistant', content: greeting }];
  });
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [sessionId] = useState(() => {
    try {
      return JSON.parse(store.get(savedKey) || 'null')?.sessionId || newSessionId();
    } catch {
      return newSessionId();
    }
  });
  useEffect(() => {
    if (CARD.slug && messages.some((m) => m.role === 'user')) store.set(savedKey, JSON.stringify({ sessionId, messages: messages.slice(-40) }));
  }, [messages, sessionId, savedKey]);
  // Booked on Calendly: confirm it in the chat.
  useEffect(() => {
    const booked = () =>
      setMessages((m) => [...m, { role: 'assistant', content: `Your meeting with ${first} is booked ✅ Calendly has emailed the invite with the time and meeting link to you both.` }]);
    window.addEventListener(CALENDLY_BOOKED, booked);
    return () => window.removeEventListener(CALENDLY_BOOKED, booked);
  }, [first]);
  const consentKey = 'wc-chat-consent-' + (CARD.slug || '');
  const [consented, setConsented] = useState(() => !!store.get(consentKey));
  // A question typed before the visitor accepted the notice; sent once they do.
  const [pending, setPending] = useState('');
  const [offer, setOffer] = useState('hidden'); // hidden | shown | clicked
  const [nps, setNps] = useState('hidden'); // hidden | ask | done

  const nicheChips = CARD.ai?.chips || [];
  const chips = [
    ...(nicheChips.length
      ? nicheChips
      : [CARD.services?.length ? 'What services do you offer?' : null, CARD.projects?.length ? 'Show recent projects' : null, 'How can I contact you?']),
    CARD.href?.WhatsApp ? 'Share contact on WhatsApp' : null,
    CARD.videoRoomUrl ? VIDEO_CHIP : null,
  ].filter(Boolean);
  if (CARD.slug && CARD.ai?.calls?.video) chips.unshift(AI_VIDEO_CHIP);
  if (CARD.slug && CARD.ai?.calls?.voice) chips.unshift(AI_CALL_CHIP);

  const ask = async (text, history) => {
    const next = [...history, { role: 'user', content: text }];
    setMessages(next);
    setInput('');
    busyRef.current = true;
    setBusy(true);
    try {
      const res = await http.post(`${API}/api/ai/chat/${CARD.slug}`, {
        messages: next.map(({ role, content }) => ({ role, content })),
        consent: true,
        sessionId,
        cohort: visitorCohort(),
      });
      const cards = Array.isArray(res.data.cards) ? res.data.cards.slice(0, 10) : [];
      const updated = [...next, { role: 'assistant', content: res.data.reply, ...(cards.length ? { cards } : {}) }];
      setMessages(updated);
      // The AI set up a meeting on the owner's Calendly: open the calendar (details filled in).
      if (res.data.meeting?.calendly && res.data.meeting.meetingUrl) setTimeout(() => openCalendly(res.data.meeting.meetingUrl), 600);
      if (res.data.showOffer && CARD.ai?.offer) setOffer((o) => (o === 'hidden' ? 'shown' : o));
      // Ask for a rating once the conversation has had a few real answers.
      const answers = updated.filter((m) => m.role === 'assistant').length - 1;
      if (CARD.ai?.nps && answers >= 3) setNps((n) => (n === 'hidden' ? 'ask' : n));
    } catch (err) {
      if (err.response?.data?.needConsent) {
        store.set(consentKey, '');
        setConsented(false);
        setPending(text);
        setMessages(history);
        return;
      }
      setMessages((m) => [...m, { role: 'assistant', content: err.response?.data?.msg || 'Sorry, something went wrong. Please try again.' }]);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const send = async (raw) => {
    const text = String(raw || '').trim().slice(0, 1000);
    if (!text || busyRef.current) return;
    if (text === AI_CALL_CHIP || text === AI_VIDEO_CHIP) {
      window.dispatchEvent(new CustomEvent('aicardly:call', { detail: { mode: text === AI_VIDEO_CHIP ? 'video' : 'voice' } }));
      return;
    }
    if (text === VIDEO_CHIP && CARD.videoRoomUrl) {
      window.open(CARD.videoRoomUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (!CARD.slug) {
      setMessages((m) => [
        ...m,
        { role: 'user', content: text },
        { role: 'assistant', content: 'The AI assistant answers on your live card once it is published.' },
      ]);
      setInput('');
      return;
    }
    if (!consented) {
      setPending(text);
      setInput('');
      return;
    }
    await ask(text, messages);
  };

  const accept = () => {
    store.set(consentKey, String(Date.now()));
    setConsented(true);
    const text = pending;
    setPending('');
    if (text) ask(text, messages);
  };

  const clickOffer = () => {
    setOffer('clicked');
    http.post(`${API}/api/ai/offer-click/${CARD.slug}`, { sessionId }).catch(() => {});
    const o = CARD.ai.offer;
    const go = o.url || CARD.href?.WhatsApp || CARD.href?.Call || '';
    if (go) openLink(go)();
    else scrollToSection('Contact');
    if (CARD.ai?.nps) setTimeout(() => setNps((n) => (n === 'hidden' ? 'ask' : n)), 1500);
  };

  const rate = async (score, comment) => {
    setNps('done');
    try {
      await http.post(`${API}/api/ai/feedback/${CARD.slug}`, { sessionId, score, comment });
    } catch {
      /* feedback is best-effort */
    }
  };

  return {
    messages,
    input,
    busy,
    chips,
    send,
    setInput,
    consented,
    pending,
    accept,
    offer,
    clickOffer,
    nps,
    rate,
    submit: (e) => {
      if (e && e.preventDefault) e.preventDefault();
      send(input);
    },
    onKeyDown: (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        send(input);
      }
    },
  };
}

// Small buttons inside chat bubbles; colours follow the bubble so every template keeps its look.
const chipBtn = {
  font: 'inherit',
  fontSize: '13px',
  fontWeight: 600,
  padding: '7px 12px',
  borderRadius: '999px',
  border: '1px solid currentColor',
  background: 'transparent',
  color: 'inherit',
  cursor: 'pointer',
};

function ConsentNote({ chat }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ fontWeight: 700 }}>Before we chat</div>
      <div style={{ fontSize: '13px', lineHeight: 1.5 }}>
        Your messages will be processed by an AI service to answer you on behalf of {CARD.fullName}.
        {CARD.ai?.sensitive ? ' Please don’t share health reports, ID numbers or other sensitive details here.' : ''} We don’t store your
        chat text. See our{' '}
        <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>
          Privacy Policy
        </a>{' '}
        and{' '}
        <a href="/ai-data-privacy" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>
          how the AI uses data
        </a>
        .
      </div>
      <div>
        <button type="button" onClick={chat.accept} style={chipBtn}>
          I agree, continue
        </button>
      </div>
    </div>
  );
}

function OfferNote({ chat }) {
  const o = CARD.ai.offer;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ fontWeight: 700 }}>{o.title}</div>
      <div>
        <button type="button" onClick={chat.clickOffer} style={chipBtn}>
          {o.cta || o.title} →
        </button>
      </div>
    </div>
  );
}

function NpsNote({ chat }) {
  const [score, setScore] = useState(null);
  const [comment, setComment] = useState('');
  if (chat.nps === 'done') return <div style={{ fontWeight: 600 }}>Thank you for the feedback! 🙏</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <div style={{ fontWeight: 700 }}>How likely are you to recommend {CARD.firstName || 'us'} to a friend?</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
        {Array.from({ length: 11 }, (_, n) => (
          <button
            key={n}
            type="button"
            aria-pressed={score === n}
            onClick={() => setScore(n)}
            style={{ ...chipBtn, padding: 0, width: '28px', height: '28px', fontSize: '12px', opacity: score === null || score === n ? 1 : 0.45, ...(score === n ? { outline: '2px solid currentColor', outlineOffset: '1px' } : {}) }}
          >
            {n}
          </button>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', opacity: 0.7 }}>
        <span>Not likely</span>
        <span>Very likely</span>
      </div>
      {score !== null && (
        <>
          <input
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={500}
            placeholder={score >= 9 ? 'What did you like most? (optional)' : 'What could be better? (optional)'}
            style={{ font: 'inherit', fontSize: '16px', padding: '8px 10px', borderRadius: '10px', border: '1px solid currentColor', background: 'transparent', color: 'inherit', outline: 'none' }}
          />
          <div>
            <button type="button" onClick={() => chat.rate(score, comment)} style={chipBtn}>
              Send feedback
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// Inline formatting for AI replies: **bold**, [links](url), bare URLs, emails. Colours follow the bubble.
function inline(str, keyBase) {
  return str.split(/(\[[^\]]+\]\([^)\s]+\)|\*\*[^*]+\*\*|https?:\/\/[^\s)>]+|[\w.+-]+@[\w-]+\.[a-z]{2,})/gi).map((part, i) => {
    const k = keyBase + '-' + i;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(part);
    if (link) {
      const internal = /^(tel|mailto):/.test(link[2]);
      return (
        <a
          key={k}
          href={link[2]}
          target={internal ? undefined : '_blank'}
          rel="noopener noreferrer"
          style={{ textDecoration: 'underline', fontWeight: 600 }}
        >
          {link[1]}
        </a>
      );
    }
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={k}>{part.slice(2, -2)}</strong>;
    if (/^https?:\/\//i.test(part))
      return (
        <a key={k} href={part} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline', wordBreak: 'break-all' }}>
          {part}
        </a>
      );
    if (/^[\w.+-]+@[\w-]+\.[a-z]{2,}$/i.test(part))
      return (
        <a key={k} href={`mailto:${part}`} style={{ textDecoration: 'underline' }}>
          {part}
        </a>
      );
    return <React.Fragment key={k}>{part}</React.Fragment>;
  });
}

export function ChatText({ text }) {
  if (React.isValidElement(text)) return text;
  const lines = String(text || '').split('\n');
  return lines.map((line, i) => {
    const t = line.trim();
    if (!t) return <div key={i} style={{ height: '6px' }} />;
    const bullet = /^([•*-]|\d+\.)\s+/.exec(t);
    if (bullet)
      return (
        <div key={i} style={{ display: 'flex', gap: '6px' }}>
          <span style={{ opacity: 0.6 }}>{/\d/.test(bullet[1]) ? bullet[1] : '•'}</span>
          <span>{inline(t.slice(bullet[0].length), i)}</span>
        </div>
      );
    return <div key={i}>{inline(t.replace(/^#{1,3}\s+/, ''), i)}</div>;
  });
}

// Copy and read-aloud buttons under an answer; they take the bubble's own text colour.
const toolBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: '4px',
  font: 'inherit',
  fontSize: '11.5px',
  fontWeight: 600,
  padding: '3px 8px',
  borderRadius: '999px',
  border: 'none',
  background: 'transparent',
  color: 'inherit',
  opacity: 0.65,
  cursor: 'pointer',
};

function AnswerTools({ text }) {
  const [copied, setCopied] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const canSpeakAloud = typeof window !== 'undefined' && !!window.speechSynthesis;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };
  const read = () => {
    if (speaking) {
      stopSpeaking();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    speak(text, () => setSpeaking(false));
  };
  useEffect(() => () => speaking && stopSpeaking(), [speaking]);
  return (
    <div style={{ display: 'flex', gap: '2px', marginTop: '6px', marginLeft: '-8px' }}>
      <button type="button" onClick={copy} style={toolBtn} aria-label="Copy answer">
        {copied ? '✓ Copied' : '⧉ Copy'}
      </button>
      {canSpeakAloud && (
        <button type="button" onClick={read} style={toolBtn} aria-label={speaking ? 'Stop reading' : 'Read answer aloud'}>
          {speaking ? '■ Stop' : '🔊 Listen'}
        </button>
      )}
    </div>
  );
}

// Mic next to the chat box in every template: speak the question (English or Hindi), it is typed
// in and sent when you stop. Hidden where the browser can't do speech input.
// AI voice / video call buttons for the top-right corner of every template's chat panel
// (next to close). They open AiCallHost; shown only when the card's plan offers the call.
const CALL_ICONS = {
  voice: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.8 19.8 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
  video: '<path d="m16 13 5.22 3.48a.5.5 0 0 0 .78-.42V7.94a.5.5 0 0 0-.76-.43L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
};
export function ChatCallButtons() {
  const calls = CARD.slug ? CARD.ai?.calls : null;
  const modes = ['video', 'voice'].filter((m) => calls?.[m]);
  if (!modes.length) return null;
  const open = (mode) => window.dispatchEvent(new CustomEvent('aicardly:call', { detail: { mode } }));
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
      {modes.map((mode) => (
        <button
          key={mode}
          type="button"
          onClick={() => open(mode)}
          aria-label={mode === 'video' ? 'AI video call' : 'AI voice call'}
          title={mode === 'video' ? 'AI video call' : 'AI voice call'}
          style={{
            width: '36px',
            height: '36px',
            borderRadius: '50%',
            border: 0,
            padding: 0,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            background: mode === 'video' ? 'linear-gradient(135deg,#F03276,#A9123F)' : 'linear-gradient(135deg,#10b981,#059669)',
            boxShadow: mode === 'video' ? '0 6px 16px rgba(169,18,63,.35)' : '0 6px 16px rgba(5,150,105,.35)',
          }}
        >
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: CALL_ICONS[mode] }} />
        </button>
      ))}
    </div>
  );
}

export function ChatMic({ chat }) {
  const [lang, setLang] = useState('en-IN');
  const onText = useCallback(
    (text, final) => {
      chat.setInput(text);
      if (final && text.trim()) setTimeout(() => chat.send(text), 250);
    },
    [chat]
  );
  const voice = useSpeechInput(onText);
  if (!voice.supported) return null;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0, marginRight: '4px' }}>
      <button
        type="button"
        onClick={() => (voice.listening ? voice.stop() : voice.start(lang))}
        aria-label={voice.listening ? 'Stop listening' : 'Ask by voice'}
        title={voice.listening ? 'Stop listening' : 'Ask by voice'}
        style={{
          width: '32px',
          height: '32px',
          borderRadius: '50%',
          border: 'none',
          display: 'grid',
          placeItems: 'center',
          cursor: 'pointer',
          color: 'inherit',
          background: voice.listening ? 'rgba(231,12,101,.9)' : 'transparent',
          opacity: voice.listening ? 1 : 0.75,
          animation: voice.listening ? 'wcMicPulse 1.2s ease-in-out infinite' : 'none',
        }}
      >
        {voice.listening ? (
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><rect width="12" height="12" rx="2" fill="#fff" /></svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="9" y="2" width="6" height="12" rx="3" />
            <path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4" />
          </svg>
        )}
      </button>
      <button
        type="button"
        onClick={() => setLang((l) => (l === 'en-IN' ? 'hi-IN' : 'en-IN'))}
        aria-label={`Voice language: ${lang === 'en-IN' ? 'English' : 'Hindi'}. Tap to switch.`}
        title="Voice language: English or Hindi"
        style={{ border: 'none', background: 'transparent', color: 'inherit', font: 'inherit', fontSize: '10px', fontWeight: 700, opacity: 0.6, padding: '2px', cursor: 'pointer' }}
      >
        {lang === 'en-IN' ? 'EN' : 'हिं'}
      </button>
    </span>
  );
}

// Projects / services / products the AI points at, as a swipeable row of photo cards under its
// answer (like the Essentia chatbot). Colours come from the chat's own text colour.
const CARD_KIND = { project: 'Project', service: 'Service', product: 'Product' };
function ChatCards({ cards }) {
  const tint = (pct) => `color-mix(in srgb, currentColor ${pct}%, transparent)`;
  const open = (c) => (e) => {
    if (c.link) openLink(c.link)(e);
    else enquire(c)(e);
  };
  return (
    <div
      data-wc-chat-cards=""
      role="list"
      aria-label="Suggested items"
      style={{ display: 'flex', gap: '10px', overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'thin', padding: '2px 2px 8px', margin: '-2px 0 4px', alignSelf: 'stretch', maxWidth: '100%', flexShrink: 0 }}
    >
      {cards.map((c, i) => {
        const img = getImageUrl(c.image) || siteShot(c.link);
        const label = c.kind === 'project' ? (c.link ? 'View project →' : 'Enquire →') : c.link ? 'Visit website ↗' : 'Enquire →';
        return (
          <div
            key={c.id || i}
            role="listitem"
            style={{ flex: '0 0 172px', scrollSnapAlign: 'start', display: 'flex', flexDirection: 'column', borderRadius: '14px', overflow: 'hidden', border: `1px solid ${tint(16)}`, background: tint(6) }}
          >
            <div style={{ position: 'relative', aspectRatio: '16 / 10', background: tint(10), overflow: 'hidden' }}>
              {img ? (
                <Fill src={img} alt={c.title} />
              ) : (
                <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: '26px', fontWeight: 800, opacity: 0.35 }}>{(c.title || '?').charAt(0).toUpperCase()}</div>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '9px 10px 10px', flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: '13px', fontWeight: 700, lineHeight: 1.3, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{c.title}</div>
              <div style={{ display: 'flex', gap: '6px', alignItems: 'center', fontSize: '10.5px', opacity: 0.7 }}>
                <span style={{ padding: '1px 7px', borderRadius: '999px', border: `1px solid ${tint(22)}` }}>{CARD_KIND[c.kind] || 'Item'}</span>
                {c.price ? <span style={{ fontWeight: 700 }}>{/^\d/.test(String(c.price)) ? `₹${c.price}` : c.price}</span> : null}
              </div>
              <button
                type="button"
                onClick={open(c)}
                style={{ marginTop: 'auto', font: 'inherit', fontSize: '12px', fontWeight: 700, padding: '7px 8px', borderRadius: '9px', border: 'none', cursor: 'pointer', color: 'inherit', background: tint(16) }}
              >
                {label}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Renders the conversation using the template's own bubble designs.
// The card's palette (null = the template's original colours). WebCard provides it; chat bubbles
// come from the templates' bot()/user() render functions, so ChatThread paints them here.
export const WcThemeCtx = createContext(null);

export function ChatThread({ chat, bot: rawBot, user: rawUser, typing }) {
  const th = useContext(WcThemeCtx);
  const paint = (el) => (th && React.isValidElement(el) ? themeTree(th, el) : el);
  const bot = (c, k) => paint(rawBot(c, k));
  const user = (c, k) => paint(rawUser(c, k));
  const end = useRef(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [chat.messages.length, chat.busy, chat.pending, chat.offer, chat.nps]);
  return (
    <>
      {chat.messages.map((m, i) =>
        m.role === 'user' ? (
          user(m.content, i)
        ) : (
          <React.Fragment key={i}>
            {bot(
              i === 0 ? m.content : (
                <>
                  <ChatText text={m.content} />
                  <AnswerTools text={m.content} />
                </>
              ),
              i
            )}
            {m.cards?.length ? <ChatCards cards={m.cards} /> : null}
          </React.Fragment>
        )
      )}
      {CARD.ai?.disclaimer ? bot(<div style={{ fontSize: '12.5px', opacity: 0.85 }}>ⓘ {CARD.ai.disclaimer}</div>, 'disclaimer') : null}
      {chat.pending ? user(chat.pending, 'pending') : null}
      {!chat.consented && chat.pending ? bot(<ConsentNote chat={chat} />, 'consent') : null}
      {chat.busy ? paint(typing) || bot('…', 'typing') : null}
      {chat.offer !== 'hidden' && CARD.ai?.offer ? bot(<OfferNote chat={chat} />, 'offer') : null}
      {chat.nps !== 'hidden' ? bot(<NpsNote chat={chat} />, 'nps') : null}
      <div ref={end} style={{ height: '1px', flexShrink: 0 }} />
    </>
  );
}

// Live phone settings: use the "full scroll" frame and switch on the live states.
export function liveFrame(frames, live, props) {
  const list = frames || [];
  const base = list.find((x) => x.key === 'full') || {};
  const dark = list.find((x) => x.key === 'dark');
  const ai = !!(CARD.ai && CARD.ai.enabled);
  return {
    ...base,
    h: 'auto',
    // The Call / WhatsApp / Save bar stays put at the bottom (out of the way only while typing).
    barHidden: live.kb,
    launchBottom: live.kb ? 24 : base.launchBottom || 100,
    chat: ai && live.chat,
    tip: ai && live.tip && !live.chat,
    launch: ai && !live.kb && !live.chat,
    ...(props && props.dark && dark ? { t: dark.t } : {}),
  };
}

const KEY_RE = /^t\d+-(av|logo|cover|proj-(\d+))/;

// The colour of an image's border when its edges are one plain colour (a logo on white, or on
// transparent: then white), else null. Read from a small copy; any failure (no CORS) gives null.
const plainCache = new Map();
function usePlainEdges(src) {
  const [seen, setSeen] = useState(null); // { src, value } once read
  useEffect(() => {
    if (!src || typeof window === 'undefined' || plainCache.has(src)) return undefined;
    let live = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      let out = null;
      try {
        const n = 48;
        const c = document.createElement('canvas');
        c.width = n; c.height = n;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0, n, n);
        const d = g.getImageData(0, 0, n, n).data;
        const px = [];
        for (let i = 0; i < n; i += 1) for (const [x, y] of [[0, i], [n - 1, i], [i, 0], [i, n - 1]]) {
          const k = (y * n + x) * 4;
          // transparent counts as white (shown on the white card frame)
          px.push(d[k + 3] < 40 ? [255, 255, 255] : [d[k], d[k + 1], d[k + 2]]);
        }
        const avg = [0, 1, 2].map((j) => Math.round(px.reduce((a, p) => a + p[j], 0) / px.length));
        const off = px.filter((p) => Math.abs(p[0] - avg[0]) + Math.abs(p[1] - avg[1]) + Math.abs(p[2] - avg[2]) > 36).length;
        if (off / px.length < 0.04) out = `rgb(${avg.join(',')})`;
      } catch {
        out = null;
      }
      plainCache.set(src, out);
      if (live) setSeen({ src, value: out });
    };
    img.onerror = () => { plainCache.set(src, null); };
    img.src = src;
    return () => { live = false; };
  }, [src]);
  if (!src) return null;
  return seen && seen.src === src ? seen.value : plainCache.get(src) || null;
}

// Replaces the design tool's image slot with the card's real images.
export function ImageSlot({ id, placeholder, shape, radius, style }) {
  // Ids carry the design's frame name (t4-proj-full-0); drop it to get the slot key.
  const m = String(id || '')
    .replace(/-(full|hero|small|chat|dark)(?=-|$)/, '')
    .match(KEY_RE);
  let src = null;
  if (m) {
    if (m[1] === 'av') src = CARD.avatar;
    else if (m[1] === 'logo') src = CARD.logo;
    else if (m[1] === 'cover') src = CARD.cover;
    else if (m[2] !== undefined) src = CARD.projects?.[+m[2]]?.image;
  }
  const r = shape === 'circle' ? '50%' : shape === 'rounded' ? `${radius || 8}px` : undefined;
  const plain = usePlainEdges(m && m[1] === 'av' ? src : null);
  const letters =
    m && m[1] === 'av' ? CARD.initials : m && m[1] === 'logo' ? (CARD.company || CARD.fullName || '').charAt(0).toUpperCase() : '';
  const showInitials = !src && !!letters;
  if (m && m[1] === 'cover' && src) {
    // eslint-disable-next-line no-unused-vars
    const { opacity, mixBlendMode, filter, ...box } = style || {};
    return <CoverFit src={src} alt={`${CARD.fullName} cover image`} style={box} />;
  }
  // Descriptive alt text for search engines and screen readers.
  const alt = !m
    ? ''
    : m[1] === 'av'
      ? [CARD.fullName, CARD.roleLine].filter(Boolean).join(' – ')
      : m[1] === 'logo'
        ? `${CARD.company || CARD.fullName} logo`
        : m[1] === 'cover'
          ? `${CARD.fullName} cover image`
          : CARD.projects?.[+m[2]]?.title || `${CARD.fullName} project`;
  return (
    <div
      aria-label={placeholder}
      style={{
        overflow: 'hidden',
        borderRadius: r,
        ...(showInitials ? { display: 'flex', alignItems: 'center', justifyContent: 'center' } : null),
        ...style,
      }}
    >
      {src ? (
        <img
          src={src}
          alt={alt}
          loading={m && m[1] === 'av' ? 'eager' : 'lazy'}
          style={{
            width: '100%',
            height: '100%',
            // A logo on a plain background (its edges one colour) is shown whole, on that colour:
            // cropping it to fill the box cuts off its lettering. Photos still fill the box.
            objectFit: plain ? 'contain' : 'cover',
            background: plain || undefined,
            // Portraits: keep the face (upper part) in the crop; website screenshots: keep the header.
            objectPosition: plain ? 'center' : /mshots/.test(src) ? 'top' : m && m[1] === 'av' ? 'center 22%' : undefined,
            display: 'block',
          }}
        />
      ) : showInitials ? (
        <span
          style={{
            fontWeight: 700,
            fontSize: m[1] === 'logo' ? '12px' : 'clamp(22px, 9cqi, 36px)',
            opacity: 0.75,
            color: m[1] === 'logo' ? '#1A1A1A' : undefined,
          }}
        >
          {letters}
        </span>
      ) : null}
    </div>
  );
}

// A cover / background image that always looks right, whatever its size or shape: photos that
// nearly match the area fill it; anything else is shown whole (never cut), over a blurred copy of
// itself. Wide banners span the full width; tall or square images and logos keep a margin.
export function CoverFit({ src, alt = '', style }) {
  const ref = useRef(null);
  // 'fill' | 'wide' | 'tall'. Starts as 'wide' (the whole picture over its blurred copy): right for
  // most banners and never cuts anything, and it is also how the server-drawn copy of the card
  // shows it (no JavaScript there to measure the picture), so the swap to the app's copy is seamless.
  const [fit, setFit] = useState(/\.svg(\?|$)/i.test(src) ? 'tall' : 'wide');
  const onLoad = (e) => {
    const img = e.currentTarget;
    const box = ref.current?.getBoundingClientRect();
    if (!box || !box.width || !box.height || !img.naturalWidth || !img.naturalHeight) return;
    const r = img.naturalWidth / img.naturalHeight / (box.width / box.height);
    // Even a small crop cuts logos and text off, so fill only when the shapes nearly match.
    setFit(/\.svg(\?|$)/i.test(src) || r < 0.87 ? 'tall' : r > 1.15 ? 'wide' : 'fill');
  };
  const whole = fit !== 'fill';
  const inset = fit === 'tall' ? '8% 6%' : 0;
  // The cover is the biggest thing at the top of the card (its LCP): fetched first, and at the
  // width the screen needs. Both copies use the same srcset and sizes, so they share one download.
  const srcSet = cloudinarySrcSet(src, COVER_WIDTHS) || undefined;
  const pick = { srcSet, sizes: srcSet ? COVER_SIZES : undefined, fetchPriority: 'high' };
  return (
    <div ref={ref} aria-hidden={alt ? undefined : true} style={{ position: 'absolute', inset: 0, overflow: 'hidden', ...style }}>
      {whole && (
        <img
          src={src}
          {...pick}
          alt=""
          aria-hidden="true"
          style={{ position: 'absolute', inset: '-12%', width: '124%', height: '124%', objectFit: 'cover', filter: 'blur(22px) saturate(1.2) brightness(.85)' }}
        />
      )}
      <img
        src={src}
        {...pick}
        alt={alt}
        onLoad={onLoad}
        style={{
          position: 'absolute',
          inset,
          width: fit === 'tall' ? '88%' : '100%',
          height: fit === 'tall' ? '84%' : '100%',
          objectFit: whole ? 'contain' : 'cover',
          objectPosition: 'center',
          display: 'block',
        }}
      />
    </div>
  );
}

// Cover image (when the owner uploaded a banner) laid over a template's designed cover background.
export function CoverImage({ style }) {
  if (!CARD.cover) return null;
  return <CoverFit src={CARD.cover} alt={`${CARD.fullName} cover image`} style={style} />;
}

// Image inside a styled placeholder box (projects, portfolio tiles, reels).
export function Fill({ src, alt, style }) {
  // A website screenshot that isn't made yet comes back as mShots' 400x300 "generating" picture:
  // ask again a few times until the real one is there.
  const [attempt, setAttempt] = useState(0);
  if (!src) return null;
  const shot = /mshots\/v1\//.test(src);
  const onLoad = (e) => {
    const img = e.currentTarget;
    if (shot && img.naturalWidth === 400 && img.naturalHeight === 300 && attempt < 6) setTimeout(() => setAttempt((a) => a + 1), 3000);
  };
  return (
    <img
      src={shot && attempt ? `${src}${src.includes('?') ? '&' : '?'}r=${attempt}` : src}
      alt={alt || `${CARD.fullName || 'Aicardly'} – work sample`}
      loading="lazy"
      onLoad={onLoad}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        objectPosition: /mshots/.test(src) ? 'top' : undefined, // website screenshots: keep the header in view
        display: 'block',
        ...style,
      }}
    />
  );
}

// Minimum widths the Instagram / Facebook embeds lay themselves out for; smaller boxes scale them down.
const EMBED_BASE = { instagram: 326, facebook: 320 };

// Instagram's embed draws its own header (name, "View profile") above the video and a footer
// ("View more on Instagram", likes) below. Measured: the header is 54px and the video is 4:5 at any
// width. This shows only the video, filling the box like a reel tile.
const IG_W = 326;
const IG_HEAD = 57; // 54 + a little, so no line of the header peeks in when scaled up
export function IgFrame({ src, title, style }) {
  const box = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const media = IG_W * 1.25;
  const s = size.w && size.h ? Math.max(size.w / IG_W, size.h / media) : 1;
  return (
    <div ref={box} style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: '#000', ...style }}>
      {size.w > 0 && (
        <iframe
          src={src}
          title={title}
          scrolling="no"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
          allowFullScreen
          style={{
            position: 'absolute',
            border: 0,
            width: `${IG_W}px`,
            height: `${IG_HEAD + media + 200}px`,
            left: `${(size.w - IG_W * s) / 2}px`,
            top: `${-IG_HEAD * s - (media * s - size.h) / 2}px`,
            transform: `scale(${s})`,
            transformOrigin: '0 0',
          }}
        />
      )}
    </div>
  );
}

// Plays a reel inside its card: YouTube and video files start muted when scrolled into view,
// Instagram and Facebook use their official embed players.
export function ReelMedia({ reel, index = 0, openable = true }) {
  const box = useRef(null);
  const [visible, setVisible] = useState(false);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '120px' });
    io.observe(el);
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => {
      io.disconnect();
      ro.disconnect();
    };
  }, []);
  // Inline players stop while the full-screen viewer is open.
  const [viewerOpen, setViewerOpen] = useState(reelStore.index >= 0);
  useEffect(() => {
    const l = () => setViewerOpen(reelStore.index >= 0);
    reelStore.listeners.add(l);
    return () => reelStore.listeners.delete(l);
  }, []);
  if (!reel) return null;
  const fill = { position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, display: 'block' };
  let media = null;
  if (viewerOpen && openable) {
    media = reel.thumb ? <img src={reel.thumb} alt={reel.title || 'Video thumbnail'} style={{ ...fill, objectFit: 'cover' }} /> : null;
  } else if (reel.kind === 'file') {
    media = (
      <video
        src={reel.src}
        poster={reel.thumb || undefined}
        autoPlay
        muted
        loop
        playsInline
        controls
        style={{ ...fill, objectFit: 'cover', background: '#000' }}
      />
    );
  } else if (reel.kind === 'youtube') {
    media = visible ? (
      <iframe
        src={reel.embed}
        title={reel.title || 'YouTube video'}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
        allowFullScreen
        style={{ ...fill, background: '#000' }}
      />
    ) : (
      <img src={reel.thumb} alt={reel.title || 'Video thumbnail'} style={{ ...fill, objectFit: 'cover' }} />
    );
  } else if (reel.kind === 'instagram') {
    media = visible ? (
      <IgFrame src={reel.embed} title={reel.title || 'Instagram reel'} />
    ) : reel.thumb ? (
      <img src={reel.thumb} alt={reel.title || 'Video thumbnail'} style={{ ...fill, objectFit: 'cover' }} />
    ) : null;
  } else if (reel.kind === 'facebook') {
    const base = EMBED_BASE[reel.kind];
    const scale = size.w ? Math.min(1, size.w / base) : 1;
    media = visible ? (
      <div style={{ ...fill, overflow: 'hidden', background: '#fff' }}>
        <iframe
          src={reel.embed}
          title={reel.title || `${reel.platform} reel`}
          scrolling="no"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
          allowFullScreen
          style={{ border: 0, width: `${base}px`, height: `${size.h / scale}px`, transform: `scale(${scale})`, transformOrigin: '0 0' }}
        />
      </div>
    ) : reel.thumb ? (
      <img src={reel.thumb} alt={reel.title || 'Video thumbnail'} style={{ ...fill, objectFit: 'cover' }} />
    ) : null;
  } else if (reel.thumb) {
    media = <img src={reel.thumb} alt={reel.title || 'Video thumbnail'} style={{ ...fill, objectFit: 'cover' }} />;
  }
  const playable = reel.kind !== 'external';
  return (
    <div ref={box} style={{ position: 'absolute', inset: 0, zIndex: media && playable ? 2 : 0 }}>
      {media}
      {playable && openable ? (
        // Taps go to the viewer instead of the small inline player.
        <button
          type="button"
          aria-label={`Open ${reel.platform} reel`}
          onClick={(e) => {
            e.stopPropagation();
            // the viewer only lists playable reels
            openReel((CARD.reels || []).slice(0, index).filter((x) => x.kind !== 'external').length);
          }}
          style={{ position: 'absolute', inset: 0, zIndex: 3, border: 0, padding: 0, background: 'transparent', cursor: 'pointer' }}
        />
      ) : null}
    </div>
  );
}

// ── Reel viewer: one per page, opened from any reel card ─────────────────────
const reelStore = { index: -1, listeners: new Set() };
export const openReel = (i) => {
  reelStore.index = typeof i === 'number' ? i : 0;
  reelStore.listeners.forEach((l) => l());
};
const closeReel = () => openReel(-1);

export function ReelViewer() {
  const [index, setIndex] = useState(reelStore.index);
  useEffect(() => {
    const l = () => setIndex(reelStore.index);
    reelStore.listeners.add(l);
    return () => reelStore.listeners.delete(l);
  }, []);
  const reels = (CARD.reels || []).filter((r) => r.kind !== 'external');
  const open = index >= 0 && reels.length > 0;
  const i = open ? Math.min(index, reels.length - 1) : 0;
  const go = (d) => openReel((i + d + reels.length) % reels.length);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') closeReel();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  });
  if (!open) return null;
  const r = reels[i];
  const frame = { width: '100%', height: '100%', border: 0, display: 'block', background: '#000' };
  let media;
  if (r.kind === 'file') media = <video key={r.src} src={r.src} autoPlay controls playsInline style={{ ...frame, objectFit: 'contain' }} />;
  else if (r.kind === 'instagram') media = <IgFrame key={r.full} src={r.full} title={r.title || 'Instagram reel'} />;
  else
    media = (
      <iframe
        key={r.full}
        src={r.full}
        title={r.title || `${r.platform} reel`}
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write"
        allowFullScreen
        style={{ ...frame, background: r.kind === 'youtube' ? '#000' : '#fff' }}
      />
    );
  const arrow = (side) => ({
    position: 'absolute',
    top: '50%',
    [side]: '8px',
    transform: 'translateY(-50%)',
    width: '44px',
    height: '44px',
    borderRadius: '50%',
    border: 0,
    background: 'rgba(255,255,255,.14)',
    color: '#fff',
    fontSize: '26px',
    lineHeight: '44px',
    cursor: 'pointer',
    zIndex: 2,
  });
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${r.platform} reel`}
      onClick={closeReel}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(0,0,0,.92)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
        fontFamily: "'Inter',sans-serif",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}
      >
        <div
          style={{
            position: 'relative',
            height: 'min(78vh, calc((100vw - 32px) * 16 / 9))',
            aspectRatio: '9/16',
            borderRadius: '16px',
            overflow: 'hidden',
            boxShadow: '0 20px 60px rgba(0,0,0,.5)',
          }}
        >
          {media}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: '#fff', fontSize: '14px', maxWidth: '100%' }}>
          <span style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {r.title || r.platform}
          </span>
          {reels.length > 1 ? <span style={{ opacity: 0.6 }}>{`${i + 1} / ${reels.length}`}</span> : null}
          <a
            href={r.href}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#fff', opacity: 0.8, textDecoration: 'underline', whiteSpace: 'nowrap' }}
          >
            {`Open on ${r.platform} ↗`}
          </a>
        </div>
      </div>
      {reels.length > 1 ? (
        <>
          <button
            type="button"
            aria-label="Previous reel"
            onClick={(e) => {
              e.stopPropagation();
              go(-1);
            }}
            style={arrow('left')}
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next reel"
            onClick={(e) => {
              e.stopPropagation();
              go(1);
            }}
            style={arrow('right')}
          >
            ›
          </button>
        </>
      ) : null}
      <button
        type="button"
        aria-label="Close"
        onClick={closeReel}
        style={{
          position: 'absolute',
          top: '12px',
          right: '12px',
          width: '44px',
          height: '44px',
          borderRadius: '50%',
          border: 0,
          background: 'rgba(255,255,255,.14)',
          color: '#fff',
          fontSize: '22px',
          cursor: 'pointer',
          zIndex: 2,
        }}
      >
        ✕
      </button>
    </div>
  );
}

const rowStep = (row) => {
  const card = row.firstElementChild;
  return card ? card.getBoundingClientRect().width + parseFloat(getComputedStyle(row).columnGap || '10') : row.clientWidth * 0.6;
};

// Holds off the auto-slide after someone steps through a row themselves.
const pauseRow = (row) => (row.dataset.wcPause = String(Date.now() + 8000));

// Services as a slider of photo cards, like the projects row (arrows, dots, auto-slide, drag).
// Used by every template. Colours come from the section's own text colour (currentColor), so the
// cards fit each template and palette. A service without its own picture shows a screenshot of
// its web page; tapping a card with a link opens it.
// pad: the section's side padding, so the row can run edge to edge like the projects row.
export function ServiceSlides({ items, pad = 16, accent }) {
  const list = items || [];
  if (!list.length) return null;
  const tint = (pct) => `color-mix(in srgb, currentColor ${pct}%, transparent)`;
  return (
    <SwipeRow
      label="Services"
      itemLabel="Service"
      style={{
        display: 'flex',
        alignItems: 'stretch',
        gap: '12px',
        overflowX: 'auto',
        scrollSnapType: 'x mandatory',
        scrollbarWidth: 'none',
        margin: `0 -${pad}px`,
        padding: '0 16px 6px',
        scrollPadding: '0 16px',
      }}
    >
      {list.map((sv, i) => (
        <div
          key={i}
          {...serviceLink(sv)}
          data-wc-svc-slide=""
          style={{
            flex: '0 0 78%',
            maxWidth: '340px',
            scrollSnapAlign: 'start',
            minWidth: 0,
            display: 'flex',
            flexDirection: 'column',
            borderRadius: '18px',
            overflow: 'hidden',
            border: `1px solid ${tint(14)}`,
            background: tint(5),
          }}
        >
          <div style={{ position: 'relative', aspectRatio: '16 / 10', overflow: 'hidden', background: tint(8) }}>
            {sv.image ? (
              <Fill src={sv.image} alt={sv.title} />
            ) : (
              <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: '34px', fontWeight: 800, opacity: 0.35 }}>
                {(sv.title || '?').charAt(0).toUpperCase()}
              </div>
            )}
            {sv.price ? (
              <span
                style={{
                  position: 'absolute',
                  left: '10px',
                  bottom: '10px',
                  padding: '4px 10px',
                  borderRadius: '999px',
                  background: 'rgba(0,0,0,.62)',
                  color: '#fff',
                  fontSize: '12px',
                  fontWeight: 700,
                  backdropFilter: 'blur(6px)',
                }}
              >
                {/^\d/.test(String(sv.price)) ? `₹${sv.price}` : sv.price}
              </span>
            ) : null}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', padding: '12px 14px 14px', flex: 1 }}>
            <div style={{ fontSize: '15.5px', fontWeight: 700, lineHeight: 1.3 }}>{sv.title}</div>
            {sv.desc ? (
              <div style={{ fontSize: '13px', lineHeight: 1.45, opacity: 0.72, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                {sv.desc}
              </div>
            ) : null}
            <a
              role="button"
              href="#contact"
              onClick={enquire(sv)}
              style={{ marginTop: 'auto', paddingTop: '8px', fontSize: '13.5px', fontWeight: 700, color: accent || 'inherit', textDecoration: 'none' }}
            >
              {enquireLabel(sv, 'Enquire →')}
            </a>
          </div>
        </div>
      ))}
    </SwipeRow>
  );
}

export function ProductCatalog({ items }) {
  const list = items || [];
  if (!list.length) return null;
  const tint = (pct) => `color-mix(in srgb, currentColor ${pct}%, transparent)`;
  return (
    <section id="products" aria-labelledby="wc-products-heading" style={{ padding: '28px 16px 0', scrollMarginTop: '16px' }}>
      <h2 id="wc-products-heading" style={{ margin: '0 0 12px', fontSize: '19px', fontWeight: 800 }}>
        Products
      </h2>
      <SwipeRow
        label="Products"
        itemLabel="Product"
        style={{
          display: 'flex',
          alignItems: 'stretch',
          gap: '12px',
          overflowX: 'auto',
          scrollSnapType: 'x mandatory',
          scrollbarWidth: 'none',
          margin: '0 -16px',
          padding: '0 16px 6px',
          scrollPadding: '0 16px',
        }}
      >
        {list.map((product, i) => {
          const content = (
            <>
              <div style={{ position: 'relative', aspectRatio: '4 / 3', overflow: 'hidden', background: tint(8) }}>
                {product.image ? (
                  <Fill src={product.image} alt={product.title} />
                ) : (
                  <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: '34px', fontWeight: 800, opacity: 0.35 }}>
                    {(product.title || '?').charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', padding: '12px', flex: 1 }}>
                <div style={{ fontSize: '15px', fontWeight: 700, lineHeight: 1.3 }}>{product.title}</div>
                {product.desc ? (
                  <div style={{ fontSize: '13px', lineHeight: 1.45, opacity: 0.72, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {product.desc}
                  </div>
                ) : null}
                {product.price ? <div style={{ marginTop: 'auto', paddingTop: '4px', fontSize: '13px', fontWeight: 700 }}>{/^\d/.test(String(product.price)) ? `₹${product.price}` : product.price}</div> : null}
                {product.link ? <span style={{ paddingTop: '4px', fontSize: '13px', fontWeight: 700 }}>View product ↗</span> : null}
              </div>
            </>
          );
          const style = {
            minWidth: 0,
            flex: '0 0 78%',
            maxWidth: '340px',
            scrollSnapAlign: 'start',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            borderRadius: '16px',
            border: `1px solid ${tint(14)}`,
            background: tint(5),
            color: 'inherit',
            textDecoration: 'none',
          };
          return product.link ? (
            <a key={i} href={product.link} target="_blank" rel="noopener noreferrer" style={style}>
              {content}
            </a>
          ) : (
            <div key={i} style={style}>
              {content}
            </div>
          );
        })}
      </SwipeRow>
    </section>
  );
}

// Client reviews as a slider (arrows, dots, auto-slide, drag), shown right after Services.
// Colours come from the section's own text colour, so it fits every template and palette.
export function TestimonialSlides({ items, pad = 16 }) {
  const list = (items || []).filter((t) => t && t.q);
  if (!list.length) return null;
  const tint = (pct) => `color-mix(in srgb, currentColor ${pct}%, transparent)`;
  return (
    <SwipeRow
      label="Testimonials"
      itemLabel="Review"
      style={{ display: 'flex', alignItems: 'stretch', gap: '12px', overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'none', margin: `0 -${pad}px`, padding: '0 16px 6px', scrollPadding: '0 16px' }}
    >
      {list.map((t, i) => (
        <figure
          key={i}
          data-wc-review=""
          style={{ flex: '0 0 82%', maxWidth: '360px', scrollSnapAlign: 'start', margin: 0, display: 'flex', flexDirection: 'column', gap: '12px', padding: '18px 18px 16px', borderRadius: '18px', border: `1px solid ${tint(14)}`, background: tint(5), minWidth: 0 }}
        >
          {t.kind === 'story' ? (
            // A case story the owner wrote: headline + story, no stars or quote marks.
            <>
              <span style={{ fontSize: '11px', fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', opacity: 0.6 }}>Client story</span>
              {t.h ? <p style={{ margin: 0, fontSize: '16px', fontWeight: 700, lineHeight: 1.35 }}>{t.h}</p> : null}
              <p style={{ margin: 0, flex: 1, fontSize: '14px', lineHeight: 1.6, opacity: 0.85, display: '-webkit-box', WebkitLineClamp: 6, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{t.q}</p>
            </>
          ) : (
            <>
              <div aria-label={`${t.rating || 5} out of 5 stars`} style={{ display: 'flex', gap: '2px', color: '#F5B400', fontSize: '15px', letterSpacing: '1px' }}>
                {'★★★★★'.slice(0, Math.max(1, Math.min(5, t.rating || 5)))}
                <span style={{ opacity: 0.25 }}>{'★★★★★'.slice(0, 5 - Math.max(1, Math.min(5, t.rating || 5)))}</span>
              </div>
              <blockquote style={{ margin: 0, flex: 1, fontSize: '14px', lineHeight: 1.6, opacity: 0.88, display: '-webkit-box', WebkitLineClamp: 7, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                “{t.q}”
              </blockquote>
            </>
          )}
          <figcaption style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <span style={{ width: '36px', height: '36px', borderRadius: '50%', flexShrink: 0, overflow: 'hidden', display: 'grid', placeItems: 'center', fontSize: '13px', fontWeight: 800, background: tint(14) }}>
              {t.photo ? <img src={t.photo} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : t.i || '★'}
            </span>
            <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
              <span style={{ fontSize: '14px', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.n || 'Client'}</span>
              {t.c ? <span style={{ fontSize: '12px', opacity: 0.65, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.c}</span> : null}
            </span>
          </figcaption>
        </figure>
      ))}
    </SwipeRow>
  );
}

// Gallery photos as a slider (arrows, dots, auto-slide, drag), like projects and services.
// pad: the section's side padding, so the row can run edge to edge.
export function PhotoSlides({ items, pad = 16 }) {
  const list = (items || []).filter((p) => p && p.src);
  if (!list.length) return null;
  const tint = (pct) => `color-mix(in srgb, currentColor ${pct}%, transparent)`;
  return (
    <SwipeRow
      label="Photos"
      itemLabel="Photo"
      style={{
        display: 'flex',
        gap: '10px',
        overflowX: 'auto',
        scrollSnapType: 'x mandatory',
        scrollbarWidth: 'none',
        margin: `0 -${pad}px`,
        padding: '0 16px 6px',
        scrollPadding: '0 16px',
      }}
    >
      {list.map((ph, i) => (
        <div
          key={i}
          role="button"
          tabIndex={0}
          aria-label={`Open photo ${i + 1}`}
          onClick={openLink(ph.src)}
          onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && openLink(ph.src)(e)}
          data-wc-photo-slide=""
          style={{
            position: 'relative',
            flex: '0 0 72%',
            maxWidth: '320px',
            aspectRatio: '4 / 3',
            scrollSnapAlign: 'start',
            borderRadius: '16px',
            overflow: 'hidden',
            cursor: 'zoom-in',
            border: `1px solid ${tint(12)}`,
            background: tint(8),
          }}
        >
          <Fill src={ph.thumb || ph.src} alt={`${CARD.fullName || 'Gallery'} – photo ${i + 1}`} />
        </div>
      ))}
    </SwipeRow>
  );
}

// A horizontal swipe row of project cards with dots, plus prev/next arrows on mouse devices.
// The row itself keeps the template's style; useReelCarousel below auto-slides it.
export function SwipeRow({ style, children, label = 'Projects', itemLabel = 'Project' }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ i: 0, n: 0, start: true, end: true });
  const count = React.Children.count(children);
  useEffect(() => {
    const row = ref.current;
    if (!row) return;
    const update = () => {
      const n = row.children.length;
      const max = row.scrollWidth - row.clientWidth;
      const end = row.scrollLeft >= max - 4;
      const i = end ? n - 1 : Math.min(n - 1, Math.round(row.scrollLeft / rowStep(row)));
      setPos((p) =>
        p.i === i && p.n === n && p.start === row.scrollLeft < 4 && p.end === end ? p : { i, n, start: row.scrollLeft < 4, end },
      );
    };
    // At most once a frame, in the frame itself: reading the row's size straight from a scroll
    // event (dozens a second while the row auto-slides) or while the card is still being drawn
    // made the browser lay out the whole page again each time.
    let frame = 0;
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; update(); });
    };
    schedule();
    row.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      row.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [count]);
  const go = (to) => {
    const row = ref.current;
    pauseRow(row);
    const max = row.scrollWidth - row.clientWidth;
    row.scrollTo({ left: Math.max(0, Math.min(max, to * rowStep(row))), behavior: 'smooth' });
  };
  const arrow = (dir) => (
    <button
      type="button"
      className="wc-swipe-arrow"
      aria-label={dir < 0 ? 'Previous project' : 'Next project'}
      onClick={() => go(pos.i + dir)}
      disabled={dir < 0 ? pos.start : pos.end}
      style={{ [dir < 0 ? 'left' : 'right']: '4px' }}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={dir < 0 ? 'm15 18-6-6 6-6' : 'm9 18 6-6-6-6'} />
      </svg>
    </button>
  );
  return (
    <>
      <div style={{ position: 'relative' }}>
        <div ref={ref} data-wc-projects="1" style={style}>
          {children}
        </div>
        {pos.n > 1 && arrow(-1)}
        {pos.n > 1 && arrow(1)}
      </div>
      {pos.n > 1 && (
        <div className="wc-swipe-dots" role={pos.n <= 10 ? 'tablist' : undefined} aria-label={label}>
          {pos.n <= 10 ? (
            Array.from({ length: pos.n }, (_, k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-label={`${itemLabel} ${k + 1}`}
                aria-selected={k === pos.i}
                className={k === pos.i ? 'on' : ''}
                onClick={() => go(k)}
              />
            ))
          ) : (
            <span>{`${pos.i + 1} / ${pos.n}`}</span>
          )}
        </div>
      )}
    </>
  );
}

// Reel and project rows (marked data-wc-reels / data-wc-projects) slide one card every few
// seconds and loop; touching a row pauses it. Touch swipes natively; a mouse can drag the row.
export function useReelCarousel(root) {
  useEffect(() => {
    const pausedUntil = new WeakMap();
    const lastTarget = new WeakMap();
    const pause = (e) => pausedUntil.set(e.currentTarget, Date.now() + 8000);

    // Mouse drag-to-scroll. Snapping is off while dragging, then the row settles on the nearest card.
    let drag = null;
    let suppressClick = false;
    const onMove = (e) => {
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 5) drag.moved = true;
      drag.row.scrollLeft = drag.left - dx;
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      const { row, moved, snap } = drag;
      drag = null;
      row.style.cursor = 'grab';
      row.style.userSelect = '';
      if (moved) {
        suppressClick = true;
        setTimeout(() => (suppressClick = false), 50);
        const step = rowStep(row);
        const max = row.scrollWidth - row.clientWidth;
        row.scrollTo({ left: Math.min(max, Math.round(row.scrollLeft / step) * step), behavior: 'smooth' });
      }
      setTimeout(() => (row.style.scrollSnapType = snap), moved ? 450 : 0);
    };
    const onDown = (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const row = e.currentTarget;
      drag = { row, x: e.clientX, left: row.scrollLeft, moved: false, snap: row.style.scrollSnapType };
      row.style.scrollSnapType = 'none';
      row.style.cursor = 'grabbing';
      row.style.userSelect = 'none';
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp, { once: true });
    };
    // A drag shouldn't also open the card it ended on.
    const onClick = (e) => {
      if (!suppressClick) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const noNativeDrag = (e) => e.preventDefault();

    let rows = [];
    // Only rows on screen slide (one off screen would scroll, and make the phone work, for nothing).
    const onScreen = new WeakSet();
    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => entries.forEach((en) => (en.isIntersecting ? onScreen.add(en.target) : onScreen.delete(en.target))))
      : null;
    const bind = () => {
      const found = [...(root.current?.querySelectorAll('[data-wc-reels], [data-wc-projects]') || [])];
      found
        .filter((r) => !rows.includes(r))
        .forEach((r) => {
          r.addEventListener('pointerdown', pause, { passive: true });
          r.addEventListener('wheel', pause, { passive: true });
          r.addEventListener('mouseenter', pause);
          r.addEventListener('pointerdown', onDown);
          r.addEventListener('click', onClick, true);
          r.addEventListener('dragstart', noNativeDrag);
          r.style.cursor = 'grab';
          r.style.overscrollBehaviorX = 'contain';
          if (io) io.observe(r);
          else onScreen.add(r);
        });
      rows = found;
    };
    const tick = () => {
      bind();
      if (reelStore.index >= 0 || document.hidden) return;
      for (const row of rows) {
        if (!onScreen.has(row) || drag || Math.max(pausedUntil.get(row) || 0, +row.dataset.wcPause || 0) > Date.now()) continue;
        const max = row.scrollWidth - row.clientWidth;
        if (max < 8) continue;
        const step = rowStep(row);
        // If the previous smooth scroll is still on its way, continue from where it was heading.
        const cur = row.scrollLeft;
        const last = lastTarget.get(row);
        const base = last != null && cur < last && cur >= last - step - 2 ? last : cur;
        const left = base >= max - 8 ? 0 : Math.min(max, base + step);
        lastTarget.set(row, left);
        row.scrollTo({ left, behavior: 'smooth' });
      }
    };
    const t = setInterval(tick, 3500);
    return () => {
      clearInterval(t);
      io?.disconnect();
      rows.forEach((r) => {
        r.removeEventListener('pointerdown', pause);
        r.removeEventListener('wheel', pause);
        r.removeEventListener('mouseenter', pause);
        r.removeEventListener('pointerdown', onDown);
        r.removeEventListener('click', onClick, true);
        r.removeEventListener('dragstart', noNativeDrag);
      });
      window.removeEventListener('pointermove', onMove);
    };
  }, [root]);
}

export function CardQR({ color = '#111111', bg = 'transparent', style }) {
  return (
    <div className="wc-qr" style={{ width: '100%', height: '100%', ...style }}>
      <QRCodeSVG
        value={CARD.cardUrl || window.location.href}
        size={256}
        bgColor={bg}
        fgColor={color}
        level="M"
        title="QR code for this card"
        style={{ width: '100%', height: '100%', display: 'block' }}
      />
    </div>
  );
}

// Read by the palette/mode recolouring (theme/themeTree.js): the QR's box always stays white.
CardQR.keepQr = true;

export function downloadQR(e) {
  if (e && e.preventDefault) e.preventDefault();
  const svg = document.querySelector('.wc-root .wc-qr svg');
  if (!svg) return;
  const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image();
  img.onload = () => {
    const size = 1024;
    const pad = 64;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size + pad * 2;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, pad, pad, size, size);
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${(CARD.fullName || 'card').replace(/\s+/g, '-')}-QR.png`;
    a.click();
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
}

// PDFs (portfolio attachments) open in the card's own viewer instead of a download.
export const isPdfUrl = (href) => /\.pdf($|[?#])/i.test(href || '') || /\/raw\/upload\//.test(href || '');

export const openLink = (href) => (e) => {
  if (e && e.preventDefault) e.preventDefault();
  if (!href) return;
  if (isPdfUrl(href)) openPdf(href);
  else if (/^(tel|mailto):/.test(href)) window.location.href = href;
  else window.open(href, '_blank', 'noopener,noreferrer');
};

// A key-numbers tile that has a link (followers → that profile): tap / Enter opens it.
export const statLink = (st) =>
  st?.href
    ? {
        role: 'link',
        tabIndex: 0,
        className: 'wc-stat-link',
        'aria-label': `${st.v} ${st.l}: open profile`,
        onClick: openLink(st.href),
        onKeyDown: (e) => (e.key === 'Enter' || e.key === ' ') && openLink(st.href)(e),
      }
    : {};

// ── PDF viewer: one per page ────────────────────────────────────────────────
const pdfStore = { url: '', listeners: new Set() };
export const openPdf = (url) => {
  pdfStore.url = url || '';
  pdfStore.listeners.forEach((l) => l());
};

export function PdfViewer() {
  const [url, setUrl] = useState(pdfStore.url);
  useEffect(() => {
    const l = () => setUrl(pdfStore.url);
    pdfStore.listeners.add(l);
    return () => pdfStore.listeners.delete(l);
  }, []);
  useEffect(() => {
    if (!url) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => e.key === 'Escape' && openPdf('');
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [url]);
  if (!url) return null;
  // Phones can't show a PDF inside a frame, so they get Google's viewer (needs a public URL).
  const isPublic = /^https:\/\//.test(url) && !/localhost|127\.0\.0\.1/.test(url);
  const touch = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const src = touch && isPublic ? `https://docs.google.com/gview?embedded=1&url=${encodeURIComponent(url)}` : url;
  const name = decodeURIComponent(url.split('/').pop().split('?')[0] || 'document.pdf');
  const btn = {
    height: '36px',
    padding: '0 12px',
    borderRadius: '10px',
    display: 'inline-flex',
    alignItems: 'center',
    fontSize: '13px',
    fontWeight: 600,
    color: '#fff',
    background: 'rgba(255,255,255,.14)',
    border: 0,
    cursor: 'pointer',
    textDecoration: 'none',
  };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="PDF document"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(0,0,0,.9)',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: "'Inter',sans-serif",
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px', color: '#fff' }}>
        <span
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: '14px',
            fontWeight: 700,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {name}
        </span>
        <a href={url} target="_blank" rel="noopener noreferrer" style={btn}>
          {'New tab ↗'}
        </a>
        <a href={url} download style={btn}>
          {'Download'}
        </a>
        <button
          type="button"
          aria-label="Close"
          onClick={() => openPdf('')}
          style={{ ...btn, width: '36px', padding: 0, justifyContent: 'center', fontSize: '18px' }}
        >
          ✕
        </button>
      </div>
      <iframe key={src} src={src} title={name} style={{ flex: 1, width: '100%', border: 0, background: '#fff' }} />
    </div>
  );
}

// "Enquire" on a service: open its link if it has one, else jump to the contact form.
export const enquire = (item) => (e) => {
  if (e && e.preventDefault) e.preventDefault();
  if (e && e.stopPropagation) e.stopPropagation();
  if (item && item.link) openLink(item.link)();
  else if (CARD.showEnquiry) scrollToSection('Contact');
  else if (CARD.href.WhatsApp) openLink(CARD.href.WhatsApp)();
  else if (CARD.href.Call) openLink(CARD.href.Call)();
};

// Button text on a service: services with a website link say so, the rest keep the design's
// own "Enquire" wording.
export const enquireLabel = (item, label) => {
  if (!item || !item.link) return label;
  return /^enquire\(\)/.test(label) ? 'visit() ↗' : 'Visit website ↗';
};

// Makes a whole service card open its website when tapped (only when it has a link).
// Spread on the card's outer element: <div {...serviceLink(sv)} style={...}>. webcard.css adds
// the pointer and a small ↗ in the corner.
export const serviceLink = (item) => {
  if (!item || !item.link) return {};
  const go = (e) => {
    if (e && e.stopPropagation) e.stopPropagation();
    openLink(item.link)(e);
  };
  return {
    role: 'link',
    tabIndex: 0,
    'data-wc-svc-link': '',
    'aria-label': `${item.title || 'Service'}: open website`,
    onClick: go,
    onKeyDown: (e) => {
      if (e.key === 'Enter' || e.key === ' ') go(e);
    },
  };
};

// Real enquiry form, styled by the template that renders it.
// fieldStyle/placeholderColor/buttonStyle copy the look of the design's placeholder fields.
export function EnquiryForm({
  fieldStyle,
  placeholderColor,
  buttonStyle,
  buttonClass,
  buttonLabel = 'Send message',
  gap = '10px',
  messageHeight = '100px',
}) {
  const [form, setForm] = useState({ name: '', mobile: '', email: '', message: '' });
  const [agree, setAgree] = useState(false);
  const [status, setStatus] = useState('idle');
  const [errMsg, setErrMsg] = useState('');
  const set = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));
  // "Scan my visiting card": the visitor's own card fills name, phone and email (nothing is saved
  // until they send the form).
  const [cam, setCam] = useState(false);
  const [scan, setScan] = useState({ state: 'idle', msg: '' }); // idle | busy | done | error
  const cameraInput = useRef(null);
  // "Hi, I'm Prankul Jain, Founder at Medical Management." / "Hi, this is Global Healthline."
  const introLine = (d) => {
    const co = String(d.company || '').replace(/\.+$/, '');
    if (d.kind !== 'person' || !d.designation) return `Hi, this is ${d.name || co}${d.kind === 'person' && co && co !== d.name ? ` from ${co}` : ''}. `;
    return `Hi, I'm ${d.name}, ${d.designation}${co ? ` at ${co}` : ''}. `;
  };
  const readCard = async (images) => {
    setScan({ state: 'busy', msg: 'Reading your card…' });
    try {
      const { data: d } = await http.post(`${import.meta.env.VITE_API_URL}/api/ai/scan-card/public/${CARD.slug}`, { images }, { timeout: 90000 });
      setForm((p) => ({
        ...p,
        name: d.name || p.name,
        mobile: d.mobile || p.mobile,
        email: d.email || p.email,
        message: p.message || introLine(d),
      }));
      setScan({ state: 'done', msg: 'Filled from your card. Check the details, add your message and send.' });
    } catch (err) {
      setScan({ state: 'error', msg: err.response?.data?.msg || 'Could not read the card. Please type your details.' });
    }
  };
  const pickPhoto = async (e) => {
    const files = [...(e.target.files || [])].slice(0, 3);
    e.target.value = '';
    if (!files.length) return;
    try {
      await readCard(await Promise.all(files.map(fileToJpeg)));
    } catch (err) {
      setScan({ state: 'error', msg: err.message });
    }
  };
  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.message.trim() || !CARD.slug || !agree) return;
    setStatus('sending');
    try {
      await http.post(`${import.meta.env.VITE_API_URL}/api/vcard/public/${CARD.slug}/enquiry`, {
        ...form,
        consent: true,
        cohort: visitorCohort(),
      });
      setStatus('sent');
      setForm({ name: '', mobile: '', email: '', message: '' });
    } catch (err) {
      setErrMsg(err.response?.data?.msg || '');
      setStatus('error');
    }
  };
  const input = {
    width: '100%',
    boxSizing: 'border-box',
    padding: '0 14px',
    font: 'inherit',
    fontSize: '16px',
    outline: 'none',
    color: 'inherit',
    border: 'none',
    borderRadius: 0,
    background: 'transparent',
    ...fieldStyle,
  };
  if (status === 'sent') {
    return (
      <div style={{ ...input, height: 'auto', padding: '18px 14px', textAlign: 'center' }}>
        <div style={{ fontWeight: 700 }}>Thanks! Your message was sent.</div>
        <button
          type="button"
          onClick={() => setStatus('idle')}
          style={{
            marginTop: '6px',
            background: 'none',
            border: 'none',
            color: 'inherit',
            textDecoration: 'underline',
            cursor: 'pointer',
            font: 'inherit',
            fontSize: '14px',
          }}
        >
          Send another
        </button>
      </div>
    );
  }
  return (
    <form onSubmit={submit} className="wc-form" style={{ display: 'flex', flexDirection: 'column', gap, '--wc-ph': placeholderColor }}>
      {CARD.slug ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px', fontSize: '13px', opacity: 0.95 }}>
          <span style={{ flex: '1 1 160px' }}>Have a visiting card? Fill this form from it:</span>
          <button type="button" disabled={scan.state === 'busy'} onClick={() => setCam(true)} style={{ border: '1px solid currentColor', background: 'transparent', color: 'inherit', borderRadius: '999px', padding: '7px 13px', font: 'inherit', fontSize: '13px', fontWeight: 600, cursor: 'pointer' }}>
            📷 Take photo
          </button>
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" hidden onChange={pickPhoto} aria-label="Take a photo of your visiting card" />
          {scan.state !== 'idle' && (
            <span role="status" style={{ flexBasis: '100%', fontSize: '12.5px', color: scan.state === 'error' ? '#DC2626' : 'inherit', opacity: scan.state === 'error' ? 1 : 0.85 }}>
              {scan.msg}
            </span>
          )}
          <CameraCapture open={cam} onClose={() => setCam(false)} onCapture={readCard} onFallback={() => cameraInput.current?.click()} title="Scan your visiting card" />
        </div>
      ) : null}
      <input required placeholder="Name" value={form.name} onChange={set('name')} style={input} />
      <input type="tel" placeholder="Phone" value={form.mobile} onChange={set('mobile')} style={input} />
      <input type="email" placeholder="Email" value={form.email} onChange={set('email')} style={input} />
      <textarea
        required
        placeholder="Message"
        value={form.message}
        onChange={set('message')}
        style={{ ...input, height: messageHeight, padding: '14px', resize: 'none' }}
      />
      <label style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', fontSize: '12.5px', lineHeight: 1.45, opacity: 0.85, cursor: 'pointer' }}>
        <input
          type="checkbox"
          required
          checked={agree}
          onChange={(e) => setAgree(e.target.checked)}
          style={{ width: '16px', height: '16px', marginTop: '1px', flexShrink: 0, accentColor: 'currentColor' }}
        />
        <span>
          I agree to share these details with {CARD.fullName || 'the card owner'} so they can reply to me.{' '}
          <a href="/privacy-policy" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>
            Privacy Policy
          </a>
        </span>
      </label>
      {status === 'error' && <div style={{ fontSize: '13px', color: '#DC2626' }}>{errMsg || 'Could not send. Please try again.'}</div>}
      <button type="submit" disabled={status === 'sending'} className={buttonClass} style={{ cursor: 'pointer', ...buttonStyle }}>
        {status === 'sending' ? 'Sending…' : buttonLabel}
      </button>
    </form>
  );
}

// Owner's custom HTML sections, rendered in a shadow root so their CSS can't leak.
function SafeHtml({ html }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current) return;
    const shadow = ref.current.shadowRoot || ref.current.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>:host{display:block;color:inherit;font:inherit;overflow-wrap:anywhere}img,video,iframe{max-width:100%;height:auto;border-radius:8px}.w{width:100%;overflow-x:auto}</style><div class="w">${html || ''}</div>`;
  }, [html]);
  return <div ref={ref} />;
}

export function CustomSections({ headStyle, boxStyle, pad = '28px 16px 0' }) {
  const list = CARD.customSections || [];
  if (!list.length) return null;
  return list.map((s) => (
    <div key={s._id || s.title} style={{ padding: pad }}>
      <h2 style={{ margin: '0 0 12px', fontSize: '19px', fontWeight: 700, ...headStyle }}>{s.title}</h2>
      {s.content && s.content.trim() ? (
        <div style={{ fontSize: '15px', lineHeight: 1.6, ...boxStyle }}>
          <SafeHtml html={s.content} />
        </div>
      ) : null}
      {s.files?.length ? <DocList files={s.files} boxStyle={boxStyle} /> : null}
    </div>
  ));
}

// Documents attached to a custom section. PDFs open in the card's viewer, Office files in
// Microsoft's online viewer, anything else in a new tab.
const DOC_ICON = [
  [/\.pdf$/i, '📄', 'PDF'],
  [/\.(docx?|odt|rtf|txt)$/i, '📝', 'Document'],
  [/\.(pptx?|odp)$/i, '📽️', 'Presentation'],
  [/\.(xlsx?|ods|csv)$/i, '📊', 'Spreadsheet'],
  [/\.(jpe?g|png|webp|gif|svg)$/i, '🖼️', 'Image'],
  [/\.(mp3|mp4)$/i, '🎬', 'Media'],
  [/\.zip$/i, '🗜️', 'ZIP'],
];
const docKind = (name) => DOC_ICON.find(([re]) => re.test(name || '')) || [null, '📎', 'File'];
const fmtSize = (b) => (!b ? '' : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function openDoc(f) {
  const url = f.url && !/^https?:/.test(f.url) ? `${import.meta.env.VITE_API_URL}${f.url}` : f.url;
  if (/\.pdf$/i.test(f.name || url)) return openPdf(url);
  if (/\.(docx?|pptx?|xlsx?)$/i.test(f.name || url) && /^https:/.test(url)) {
    return window.open(`https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(url)}`, '_blank', 'noopener');
  }
  window.open(url, '_blank', 'noopener');
}

function DocList({ files, boxStyle }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px' }}>
      {files.map((f, i) => {
        const [, icon, kind] = docKind(f.name);
        return (
          <button
            key={i}
            type="button"
            onClick={() => openDoc(f)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              width: '100%',
              padding: '12px 14px',
              borderRadius: '14px',
              border: '1px solid rgba(128,128,128,.25)',
              background: 'rgba(128,128,128,.08)',
              color: 'inherit',
              font: 'inherit',
              textAlign: 'left',
              cursor: 'pointer',
              ...boxStyle,
            }}
          >
            <span style={{ fontSize: '22px', lineHeight: 1 }} aria-hidden="true">
              {icon}
            </span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: 'block', fontWeight: 600, fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</span>
              <span style={{ display: 'block', fontSize: '12px', opacity: 0.7 }}>{[kind, fmtSize(f.size)].filter(Boolean).join(' · ')}</span>
            </span>
            <span style={{ fontSize: '12px', fontWeight: 700, opacity: 0.8 }}>Open ↗</span>
          </button>
        );
      })}
    </div>
  );
}
