import { http } from '../utils/http';

/* =========================================================
   Browser-voice AI call ('llm' engine, no OpenAI): the browser listens (Web Speech API speech
   recognition), each finished sentence goes to POST /api/ai-call/:slug/turn (the server asks the
   text AI — NVIDIA — and runs any tool it calls), and the reply is spoken with the browser's
   text-to-speech voice. While the AI speaks we don't listen (no echo); tapping interrupt() stops
   it and listens again.
   ========================================================= */

const API = import.meta.env.VITE_API_URL;
const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export const browserVoiceSupported = () => !!Recognition && typeof window !== 'undefined' && 'speechSynthesis' in window;

// Caller details (numbers, emails) come with pauses: wait longer before answering then.
const SLOW = /\d|@|at the rate|dot com|gmail|email|number|nambar/i;
const ASKS_CONTACT = /\b(number|nambar|email|e-mail|mail id|gmail)\b/i;

// An Indian English voice reads Hinglish (Roman letters) best; then Hindi, then any English.
function pickVoice(gender) {
  const voices = window.speechSynthesis.getVoices();
  const female = /heera|neerja|swara|kalpana|female|woman|zira|samantha|google english/i;
  const male = /ravi|prabhat|madhur|hemant|male|man\b|david/i;
  const byLang = (re) => voices.filter((v) => re.test(v.lang));
  for (const group of [byLang(/^en[-_]IN/i), byLang(/^hi[-_]IN/i), byLang(/^en/i)]) {
    if (!group.length) continue;
    const want = gender === 'male' ? male : female;
    return group.find((v) => want.test(v.name)) || group[0];
  }
  return null;
}

// Chrome stops long utterances after ~15 s: speak sentence by sentence.
const sentences = (t) => String(t).match(/[^.!?।]+[.!?।]*\s*/g) || [String(t)];

export function startBrowserCall({ slug, callId, gender, getStill, on }) {
  const messages = [];
  let stopped = false;
  let muted = false;
  let speaking = false;
  let thinking = false;
  let listening = false;
  let rec = null;
  let heard = '';
  let silence = 0;
  let levelTimer = 0;

  const setState = (s) => on.state?.(s);

  // ── speaking ──
  const stopLevel = () => {
    clearInterval(levelTimer);
    on.level?.(0);
  };
  const speak = (text) =>
    new Promise((resolve) => {
      const synth = window.speechSynthesis;
      synth.cancel();
      const voice = pickVoice(gender);
      const parts = sentences(text);
      speaking = true;
      setState('ai');
      let t = 0;
      levelTimer = setInterval(() => on.level?.(0.35 + 0.45 * Math.abs(Math.sin((t += 0.6)))), 90);
      let left = parts.length;
      const done = () => {
        if (--left > 0) return;
        speaking = false;
        stopLevel();
        resolve();
      };
      parts.forEach((p) => {
        const u = new SpeechSynthesisUtterance(p.trim());
        if (voice) {
          u.voice = voice;
          u.lang = voice.lang;
        } else u.lang = 'en-IN';
        u.rate = 1.02;
        u.onend = done;
        u.onerror = done;
        synth.speak(u);
      });
      // Safety: some browsers never fire onend.
      setTimeout(() => {
        if (speaking && left > 0) {
          left = 1;
          done();
        }
      }, 4000 + text.length * 90);
    });

  // ── listening ──
  const listen = () => {
    if (stopped || muted || speaking || thinking || listening) return;
    heard = '';
    rec = new Recognition();
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      let finalText = '';
      let interim = '';
      for (let i = 0; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      heard = finalText;
      const all = `${finalText} ${interim}`.trim();
      if (all) setState('me');
      on.heard?.(all);
      clearTimeout(silence);
      silence = setTimeout(finish, SLOW.test(all) ? 2300 : 1300);
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        on.error?.('Please allow the microphone to talk to the AI.');
        stopped = true;
      }
    };
    rec.onend = () => {
      listening = false;
      // Chrome ends recognition after a pause: keep listening until the caller has said something.
      if (!stopped && !muted && !speaking && !thinking) setTimeout(listen, 150);
    };
    try {
      rec.start();
      listening = true;
      setState('idle');
    } catch {
      listening = false;
    }
  };
  const stopListening = () => {
    clearTimeout(silence);
    try {
      rec?.abort();
    } catch {
      /* already stopped */
    }
    rec = null;
    listening = false;
  };
  const finish = () => {
    const text = heard.trim();
    if (!text || thinking) return;
    stopListening();
    messages.push({ role: 'user', text });
    turn();
  };

  // ── one turn with the AI ──
  const turn = async () => {
    if (stopped) return;
    thinking = true;
    setState('thinking');
    let data;
    try {
      ({ data } = await http.post(`${API}/api/ai-call/${slug}/turn`, { callId, messages, image: getStill?.() || undefined }, { timeout: 45000 }));
    } catch (err) {
      data = { reply: err.response?.data?.msg || 'Sorry, network thoda slow hai. Kya aap dobara bol sakte hain?' };
    }
    thinking = false;
    if (stopped) return;
    if (data.meeting) on.meeting?.(data.meeting);
    if (data.waInfo) on.wa?.(data.waInfo);
    messages.push({ role: 'assistant', text: data.reply });
    on.reply?.(data.reply);
    if (ASKS_CONTACT.test(data.reply) && data.reply.includes('?')) on.askTyped?.();
    await speak(data.reply);
    setState('idle');
    listen();
  };

  // The AI says hello first.
  turn();

  return {
    // Typed text (number / email) or a note from the page (e.g. "booked on Calendly").
    sendText(text) {
      if (stopped || !text) return;
      window.speechSynthesis.cancel();
      speaking = false;
      stopLevel();
      stopListening();
      messages.push({ role: 'user', text });
      turn();
    },
    // Stop the AI talking and listen to the caller.
    interrupt() {
      if (!speaking) return;
      window.speechSynthesis.cancel();
      speaking = false;
      stopLevel();
      listen();
    },
    setMuted(m) {
      muted = m;
      if (m) stopListening();
      else listen();
    },
    stop() {
      stopped = true;
      stopListening();
      stopLevel();
      try {
        window.speechSynthesis.cancel();
      } catch {
        /* none */
      }
    },
  };
}
