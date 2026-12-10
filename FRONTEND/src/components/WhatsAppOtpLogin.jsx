import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Loader2, ArrowRight, AlertCircle, MessageCircle, CheckCircle2 } from 'lucide-react';

const API = `${import.meta.env.VITE_API_URL}/api/auth/otp`;

// Sign in with a 6-digit code sent on WhatsApp (to the number saved on the account).
// Step 1: number → POST /otp/send. Step 2: code → POST /otp/verify → token.
export default function WhatsAppOtpLogin({ isDark, onToken, onUnverified, onLinkRequest }) {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState('phone'); // phone | code
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [noAccount, setNoAccount] = useState(false); // the number isn't saved on any account
  const [note, setNote] = useState('');
  const [wait, setWait] = useState(0); // seconds before "Resend"
  const codeRef = useRef(null);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const send = async (e) => {
    e?.preventDefault();
    setError('');
    setNoAccount(false);
    setLoading(true);
    try {
      const { data } = await axios.post(`${API}/send`, { phone });
      setNote(data.msg || 'Code sent on WhatsApp.');
      setStep('code');
      setWait(45);
      setTimeout(() => codeRef.current?.focus(), 50);
    } catch (err) {
      if (err.response?.data?.code === 'NO_ACCOUNT_FOR_PHONE') {
        setNoAccount(true);
        return;
      }
      setError(err.response?.data?.msg || 'Could not send the code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { data } = await axios.post(`${API}/verify`, { phone, code });
      onToken(data.token);
    } catch (err) {
      if (err.response?.data?.code === 'EMAIL_NOT_VERIFIED') return onUnverified?.(err.response.data.email);
      setError(err.response?.data?.msg || 'Wrong code. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const input = `w-full rounded-xl border py-2.5 px-3.5 text-xs sm:text-sm shadow-inner outline-none transition-all duration-300 ${
    isDark
      ? 'border-white/10 bg-white/[0.04] text-white placeholder-slate-500 focus:border-[#25D366] focus:bg-white/[0.07]'
      : 'border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 focus:border-[#25D366] focus:bg-white'
  }`;
  const label = `block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`;
  const btn = 'inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] py-3 text-sm font-bold text-white shadow-lg shadow-[#25D366]/30 transition hover:-translate-y-0.5 disabled:opacity-60';

  return (
    <div className="mt-7 space-y-4">
      {step === 'phone' ? (
        <form onSubmit={send} className="space-y-4">
          <div>
            <label className={label} htmlFor="otp-phone">WhatsApp number</label>
            <input
              id="otp-phone"
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="98xxxxxx10"
              className={input}
            />
            <p className={`mt-1.5 text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Use the number saved on your Aicardly account.</p>
          </div>
          {error && <Err text={error} />}
          {noAccount && (
            <div role="alert" className={`rounded-xl border px-3.5 py-3 text-xs ${isDark ? 'border-amber-400/30 bg-amber-400/10 text-amber-100' : 'border-amber-300 bg-amber-50 text-amber-900'}`}>
              <p className="font-semibold">This number isn&apos;t linked to an Aicardly account yet.</p>
              <p className="mt-1 opacity-90">Sign in once with your email or Google and we&apos;ll link it. After that, WhatsApp OTP works every time.</p>
              <button type="button" onClick={() => onLinkRequest?.(phone)} className="mt-2.5 rounded-full bg-[#E70C65] px-4 py-2 text-xs font-bold text-white">
                Link this number to my account
              </button>
            </div>
          )}
          <button type="submit" disabled={loading} className={btn}>
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <><MessageCircle className="h-4 w-4" /> Send code on WhatsApp</>}
          </button>
        </form>
      ) : (
        <form onSubmit={verify} className="space-y-4">
          {note && (
            <p className={`flex items-start gap-2 rounded-xl px-3.5 py-2 text-xs ${isDark ? 'bg-[#25D366]/10 text-emerald-200' : 'bg-emerald-50 text-emerald-800'}`}>
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> {note}
            </p>
          )}
          <div>
            <label className={label} htmlFor="otp-code">6-digit code</label>
            <input
              id="otp-code"
              ref={codeRef}
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              className={`${input} text-center tracking-[0.5em] text-lg font-bold`}
            />
          </div>
          {error && <Err text={error} />}
          <button type="submit" disabled={loading || code.length !== 6} className={btn}>
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <>Sign in <ArrowRight className="h-4 w-4" /></>}
          </button>
          <div className={`flex items-center justify-between text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            <button type="button" onClick={() => { setStep('phone'); setCode(''); setError(''); }} className="hover:underline">Change number</button>
            <button type="button" disabled={wait > 0 || loading} onClick={send} className="font-semibold text-[#E70C65] hover:underline disabled:opacity-50 disabled:no-underline">
              {wait > 0 ? `Resend in ${wait}s` : 'Resend code'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

const Err = ({ text }) => (
  <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-500">
    <AlertCircle className="h-4 w-4 shrink-0" /> {text}
  </div>
);
