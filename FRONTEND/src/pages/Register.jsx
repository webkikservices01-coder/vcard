import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { User, Mail, Phone, Lock, ArrowRight, AlertCircle, Loader2, Sparkles } from 'lucide-react';
import axios from 'axios';
import GoogleSignIn from '../components/GoogleSignIn';
import AuthBrandPanel from '../components/AuthBrandPanel';
import ThemeToggle from '../components/ui/ThemeToggle';
import BackButton from '../components/BackButton';
import Logo from '../components/ui/Logo';
import { useTheme } from '../context/ThemeContext';
import PasswordEye from '../components/PasswordEye';
import AuthTabs from '../components/AuthTabs';
import VerifyEmailNotice from '../components/VerifyEmailNotice';
import { toE164 } from '../utils/phone';

const containerVariants = {
  hidden: { opacity: 0, scale: 0.94, y: 15 },
  visible: {
    opacity: 1,
    scale: 1,
    y: 0,
    transition: {
      duration: 0.6,
      ease: [0.16, 1, 0.3, 1],
      staggerChildren: 0.1,
      delayChildren: 0.15,
    },
  },
};

const slideFromLeft = {
  hidden: { opacity: 0, x: -35, filter: 'blur(4px)' },
  visible: {
    opacity: 1,
    x: 0,
    filter: 'blur(0px)',
    transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] },
  },
};

const slideFromRight = {
  hidden: { opacity: 0, x: 35, filter: 'blur(4px)' },
  visible: {
    opacity: 1,
    x: 0,
    filter: 'blur(0px)',
    transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] },
  },
};

const slideFromBottom = {
  hidden: { opacity: 0, y: 16, filter: 'blur(4px)' },
  visible: {
    opacity: 1,
    y: 0,
    filter: 'blur(0px)',
    transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] },
  },
};

export const Register = () => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  // Name and phone typed in the homepage "Try it free" card carry over here.
  const [form, setForm] = useState(() => {
    let t = {};
    try {
      t = JSON.parse(sessionStorage.getItem('aicardly-try-card')) || {};
    } catch {
      /* storage blocked */
    }
    return { name: t.name || '', email: '', phone: (t.phone || '').replace(/[^\d+]/g, ''), password: '', confirm: '', accept: false };
  });
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  // After sign-up, when the email has to be verified first: { email, sent }.
  const [verify, setVerify] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const navigate = useNavigate();

  const mismatch = !!form.confirm && form.confirm !== form.password;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setErrorCode('');
    if (form.password !== form.confirm) { 
      setError('Passwords do not match.'); 
      return; 
    }
    if (form.password.length < 8) { 
      setError('Password must be at least 8 characters.'); 
      return; 
    }
    if (!form.accept) {
      setError('Please accept the Terms & Conditions and Privacy Policy.');
      return;
    }
    const phone = toE164(form.phone);
    if (!phone) {
      setError('Please enter a valid WhatsApp number, e.g. +91 98123 45678.');
      return;
    }
    setLoading(true);
    try {
      const res = await axios.post(`${import.meta.env.VITE_API_URL}/api/auth/register`, {
        name: form.name.trim(), email: form.email.trim().toLowerCase(), phone,
        password: form.password, confirm: form.confirm, acceptTerms: true
      });
      if (res.data.verify) {
        setVerify({ email: res.data.email, sent: res.data.sent !== false });
        return;
      }
      localStorage.setItem('token', res.data.token);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.msg || 'Registration failed. Please check your internet and try again.');
      setErrorCode(err.response?.data?.code || '');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`relative min-h-screen lg:flex font-['Inter'] transition-colors duration-500 overflow-hidden ${
      isDark ? 'bg-[#07090E] text-slate-100' : 'bg-[#faf8f9] text-slate-900'
    }`}>
      
      <style>{`
        @keyframes borderSpin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        @keyframes buttonShimmer {
          0% { background-position: 0% 50%; }
          50% { background-position: 100% 50%; }
          100% { background-position: 0% 50%; }
        }
        
        .clean-border-beam {
          position: relative;
          border-radius: 26px;
          padding: 1.5px;
          overflow: hidden;
        }
        .clean-border-beam::before {
          content: '';
          position: absolute;
          inset: -150%;
          background: conic-gradient(from 0deg, transparent 0 320deg, #E70C65 345deg, #ff6b9d 360deg);
          animation: borderSpin 5s linear infinite;
        }

        .shimmer-btn {
          background-size: 200% 200%;
          animation: buttonShimmer 4s ease infinite;
        }
      `}</style>

      {/* Theme Toggle Aligned With Header Baseline */}
      <div className="fixed top-8 right-6 sm:top-10 sm:right-10 z-50 flex items-center gap-2">
        <BackButton />
        <ThemeToggle />
      </div>

      {/* Left Brand Panel */}
      <AuthBrandPanel />

      {/* Right Form Area */}
      <div className="relative flex flex-1 min-h-screen items-center justify-center overflow-hidden px-4 pt-20 pb-8 sm:px-8">
        
        {/* Dot Matrix Grid */}
        <div 
          className="pointer-events-none absolute inset-0 opacity-[0.25]"
          style={{
            backgroundImage: `radial-gradient(${isDark ? 'rgba(231, 12, 101, 0.35)' : 'rgba(231, 12, 101, 0.2)'} 1px, transparent 1px)`,
            backgroundSize: '28px 28px'
          }}
        />

        {/* Ambient Glow */}
        <div className={`pointer-events-none absolute -right-20 -top-20 h-[450px] w-[450px] rounded-full blur-[110px] transition-all duration-700 ${
          isDark ? 'bg-gradient-to-br from-[#E70C65]/20 via-[#6366f1]/15 to-transparent' : 'bg-gradient-to-br from-[#ffb8d2]/40 via-[#e0e7ff]/30 to-transparent'
        }`} />
        <div className={`pointer-events-none absolute -left-20 -bottom-20 h-[450px] w-[450px] rounded-full blur-[110px] transition-all duration-700 ${
          isDark ? 'bg-gradient-to-tr from-[#9F1C44]/20 via-[#E70C65]/10 to-transparent' : 'bg-gradient-to-tr from-[#ffd1e1]/40 to-transparent'
        }`} />

        {/* Outer Precision Laser Ring Card */}
        <div className={`clean-border-beam relative z-10 w-full max-w-[500px] transition-all duration-500 ${
          isDark ? 'bg-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.8)]' : 'bg-[#E70C65]/15 shadow-[0_20px_50px_rgba(231,12,101,0.08)]'
        }`}>
          <motion.div
            variants={containerVariants}
            initial="hidden"
            animate="visible"
            className={`relative rounded-[25px] p-6 sm:p-8 backdrop-blur-2xl transition-colors duration-500 ${
              isDark ? 'bg-[#0c101a]/95' : 'bg-white/95 border border-pink-100/60'
            }`}
          >
            {/* Mobile Logo */}
            <motion.div variants={slideFromBottom} className="lg:hidden mb-5 flex justify-center">
              <Logo size={32} />
            </motion.div>

            {verify ? (
              <VerifyEmailNotice email={verify.email} isDark={isDark} sent={verify.sent} onBack={() => navigate('/login')} />
            ) : (
            <>
            <AuthTabs active="register" isDark={isDark} />

            {/* 2. Informational Eyebrow Label (No Button Border/False Affordance) */}
            <motion.div variants={slideFromBottom} className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#ff6b9d]">
              <Sparkles className="h-3.5 w-3.5 text-[#E70C65]" />
              <span>Begin your journey</span>
            </motion.div>

            <motion.h1 variants={slideFromBottom} className={`mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight transition-colors ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}>
              Create Your Free Digital Business Card
            </motion.h1>

            <motion.p variants={slideFromBottom} className={`mt-1 text-xs sm:text-sm transition-colors ${
              isDark ? 'text-slate-300' : 'text-slate-600'
            }`}>
              24-hour free trial · no credit card · live in about 60 seconds
            </motion.p>

            {/* Form Fields */}
            <form onSubmit={handleSubmit} className="mt-6 space-y-3.5">
              
              <div className="grid gap-3 sm:grid-cols-2">
                {/* Full Name */}
                <motion.div variants={slideFromLeft}>
                  <label className={`block text-[11px] font-semibold mb-1 transition-colors ${
                    isDark ? 'text-slate-300' : 'text-slate-700'
                  }`} htmlFor="reg-name">Full name</label>
                  <div className="relative group">
                    <User className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 transition-colors ${
                      isDark ? 'text-slate-400 group-focus-within:text-[#ff6b9d]' : 'text-slate-400 group-focus-within:text-[#E70C65]'
                    }`} />
                    <input
                      id="reg-name"
                      required
                      autoComplete="name"
                      maxLength={80}
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      placeholder="Ava Lindgren"
                      className={`w-full rounded-xl border py-2.5 pl-10 pr-3 text-xs sm:text-sm shadow-inner outline-none transition-all duration-300 ${
                        isDark 
                          ? 'border-white/10 bg-white/[0.04] text-white placeholder-slate-500 focus:border-[#E70C65] focus:bg-white/[0.07] focus:shadow-[0_0_15px_rgba(231,12,101,0.3)]' 
                          : 'border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 focus:border-[#E70C65] focus:bg-white focus:shadow-[0_0_15px_rgba(231,12,101,0.15)]'
                      }`}
                    />
                  </div>
                </motion.div>

                {/* Phone Number */}
                <motion.div variants={slideFromRight}>
                  <label className={`block text-[11px] font-semibold mb-1 transition-colors ${
                    isDark ? 'text-slate-300' : 'text-slate-700'
                  }`} htmlFor="reg-phone">WhatsApp number</label>
                  <div className="relative group">
                    <Phone className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 transition-colors ${
                      isDark ? 'text-slate-400 group-focus-within:text-[#ff6b9d]' : 'text-slate-400 group-focus-within:text-[#E70C65]'
                    }`} />
                    <input
                      id="reg-phone"
                      required
                      maxLength={16}
                      pattern="\+?[0-9 ]{10,15}"
                      title="10-digit mobile number, or with country code, e.g. +91 98123 45678"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={form.phone}
                      onChange={(e) => setForm({ ...form, phone: e.target.value })}
                      placeholder="+91 98765 43210"
                      className={`w-full rounded-xl border py-2.5 pl-10 pr-3 text-xs sm:text-sm shadow-inner outline-none transition-all duration-300 ${
                        isDark 
                          ? 'border-white/10 bg-white/[0.04] text-white placeholder-slate-500 focus:border-[#E70C65] focus:bg-white/[0.07] focus:shadow-[0_0_15px_rgba(231,12,101,0.3)]' 
                          : 'border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 focus:border-[#E70C65] focus:bg-white focus:shadow-[0_0_15px_rgba(231,12,101,0.15)]'
                      }`}
                    />
                  </div>
                </motion.div>
              </div>

              {/* Email */}
              <motion.div variants={slideFromLeft}>
                <label className={`block text-[11px] font-semibold mb-1 transition-colors ${
                  isDark ? 'text-slate-300' : 'text-slate-700'
                }`} htmlFor="reg-email">Email address</label>
                <div className="relative group">
                  <Mail className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 transition-colors ${
                    isDark ? 'text-slate-400 group-focus-within:text-[#ff6b9d]' : 'text-slate-400 group-focus-within:text-[#E70C65]'
                  }`} />
                  <input
                    id="reg-email"
                    required
                    type="email"
                    autoComplete="email"
                    maxLength={120}
                    inputMode="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="ava@company.com"
                    className={`w-full rounded-xl border py-2.5 pl-10 pr-3 text-xs sm:text-sm shadow-inner outline-none transition-all duration-300 ${
                      isDark 
                        ? 'border-white/10 bg-white/[0.04] text-white placeholder-slate-500 focus:border-[#E70C65] focus:bg-white/[0.07] focus:shadow-[0_0_15px_rgba(231,12,101,0.3)]' 
                        : 'border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 focus:border-[#E70C65] focus:bg-white focus:shadow-[0_0_15px_rgba(231,12,101,0.15)]'
                    }`}
                  />
                </div>
              </motion.div>

              <div className="grid gap-3 sm:grid-cols-2">
                {/* Password */}
                <motion.div variants={slideFromLeft}>
                  <label className={`block text-[11px] font-semibold mb-1 transition-colors ${
                    isDark ? 'text-slate-300' : 'text-slate-700'
                  }`} htmlFor="reg-password">Password</label>
                  <div className="relative group">
                    <Lock className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 transition-colors ${
                      isDark ? 'text-slate-400 group-focus-within:text-[#ff6b9d]' : 'text-slate-400 group-focus-within:text-[#E70C65]'
                    }`} />
                    <input
                      id="reg-password"
                      required
                      type={showPwd ? 'text' : 'password'}
                      value={form.password}
                      onChange={(e) => setForm({ ...form, password: e.target.value })}
                      placeholder="Min. 8 chars"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={128}
                      className={`w-full rounded-xl border py-2.5 pl-10 pr-10 text-xs sm:text-sm shadow-inner outline-none transition-all duration-300 ${
                        isDark 
                          ? 'border-white/10 bg-white/[0.04] text-white placeholder-slate-500 focus:border-[#E70C65] focus:bg-white/[0.07] focus:shadow-[0_0_15px_rgba(231,12,101,0.3)]' 
                          : 'border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 focus:border-[#E70C65] focus:bg-white focus:shadow-[0_0_15px_rgba(231,12,101,0.15)]'
                      }`}
                    />
                    <PasswordEye shown={showPwd} onToggle={() => setShowPwd((v) => !v)} className={isDark ? 'text-slate-300' : 'text-slate-500'} />
                  </div>
                </motion.div>

                {/* Confirm Password */}
                <motion.div variants={slideFromRight}>
                  <label className={`block text-[11px] font-semibold mb-1 transition-colors ${
                    isDark ? 'text-slate-300' : 'text-slate-700'
                  }`} htmlFor="reg-confirm">Confirm password</label>
                  <div className="relative group">
                    <Lock className={`pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 transition-colors ${
                      isDark ? 'text-slate-400 group-focus-within:text-[#ff6b9d]' : 'text-slate-400 group-focus-within:text-[#E70C65]'
                    }`} />
                    <input
                      id="reg-confirm"
                      required
                      autoComplete="new-password"
                      maxLength={128}
                      type={showPwd ? 'text' : 'password'}
                      value={form.confirm}
                      onChange={(e) => setForm({ ...form, confirm: e.target.value })}
                      placeholder="••••••••"
                      aria-invalid={mismatch}
                      aria-describedby={mismatch ? 'pwd-mismatch' : undefined}
                      className={`w-full rounded-xl border py-2.5 pl-10 pr-10 text-xs sm:text-sm shadow-inner outline-none transition-all duration-300 ${mismatch ? '!border-red-500 ' : ''}${
                        isDark 
                          ? 'border-white/10 bg-white/[0.04] text-white placeholder-slate-500 focus:border-[#E70C65] focus:bg-white/[0.07] focus:shadow-[0_0_15px_rgba(231,12,101,0.3)]' 
                          : 'border-slate-200 bg-slate-50/70 text-slate-900 placeholder-slate-400 focus:border-[#E70C65] focus:bg-white focus:shadow-[0_0_15px_rgba(231,12,101,0.15)]'
                      }`}
                    />
                    <PasswordEye shown={showPwd} onToggle={() => setShowPwd((v) => !v)} className={isDark ? 'text-slate-300' : 'text-slate-500'} />
                  </div>
                  {mismatch && (
                    <p id="pwd-mismatch" role="alert" className="mt-1 flex items-center gap-1 text-[11px] font-medium text-red-500">
                      <AlertCircle className="h-3.5 w-3.5" /> Passwords do not match
                    </p>
                  )}
                  {!mismatch && form.confirm && form.confirm === form.password && (
                    <p className="mt-1 text-[11px] font-medium text-emerald-500">✓ Passwords match</p>
                  )}
                </motion.div>
              </div>

              {/* DPDP consent */}
              <label className={`flex items-start gap-2.5 text-[11px] sm:text-xs leading-relaxed cursor-pointer ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                <input
                  type="checkbox"
                  checked={form.accept}
                  onChange={(e) => setForm({ ...form, accept: e.target.checked })}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#E70C65] cursor-pointer"
                />
                <span>
                  I agree to the{' '}
                  <Link to="/terms-conditions" target="_blank" className="font-semibold text-[#E70C65] hover:underline">Terms &amp; Conditions</Link>
                  {' '}and{' '}
                  <Link to="/privacy-policy" target="_blank" className="font-semibold text-[#E70C65] hover:underline">Privacy Policy</Link>
                  , and consent to Aicardly processing my details to create and run my card.
                </span>
              </label>

              {/* Error Notification */}
              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, height: 0, y: -6 }}
                    animate={{ opacity: 1, height: 'auto', y: 0 }}
                    exit={{ opacity: 0, height: 0, y: -6 }}
                    className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-500 overflow-hidden backdrop-blur-md"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
                    <span>
                      {error}
                      {errorCode === 'EMAIL_EXISTS' && (
                        <>
                          {' '}
                          <Link to="/login" className="font-bold underline">Sign in</Link>
                          {' · '}
                          <Link to={`/forgot-password?email=${encodeURIComponent(form.email.trim())}`} className="font-bold underline">Reset password</Link>
                        </>
                      )}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Submit Button */}
              <motion.div variants={slideFromBottom} className="pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="shimmer-btn group relative inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#E70C65] via-[#ff6b9d] to-[#9F1C44] py-3 text-sm font-bold text-white shadow-lg shadow-[#E70C65]/35 transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-xl hover:shadow-[#E70C65]/55 active:translate-y-0 disabled:opacity-60"
                >
                  {loading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <>
                      <span>Create account</span>
                      <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                    </>
                  )}
                </button>
              </motion.div>
            </form>
            <GoogleSignIn isDark={isDark} mode="signup" onError={setError} />

            {/* 3. High Prominence & Contrast Sign-In Secondary Action */}
            <motion.div variants={slideFromBottom} className="mt-6 pt-2 text-center text-sm">
              <p className={isDark ? 'text-slate-300' : 'text-slate-600'}>
                Already have an account?{' '}
                <Link 
                  to="/login" 
                  className="font-semibold text-[#E70C65] hover:text-[#ff6b9d] hover:underline underline-offset-4 transition-colors"
                >
                  Sign in
                </Link>
              </p>
            </motion.div>
            </>
            )}
          </motion.div>
        </div>
      </div>
    </div>
  );
};

export default Register;