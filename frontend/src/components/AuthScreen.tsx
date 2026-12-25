import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  Store,
  Wand2,
} from 'lucide-react';
import {
  GOVERNORATES,
  GOVERNORATES_MAP,
  isValidEgyptPhone,
  isValidEmail,
  isValidUsername,
} from '@shared/gameConfig';
import type { AuthOtpMode, GovernorateId } from '@shared/types';
import { ApiClientError, apiClient } from '../api/client';
import { useGameStore } from '../store/useGameStore';
import { SpriteImage } from './SpriteImage';

export const AuthScreen: React.FC = () => {
  const hydrateFromAuth = useGameStore((s) => s.hydrateFromAuth);
  const pushToast = useGameStore((s) => s.pushToast);

  const [mode, setMode] = useState<AuthOtpMode>('register');
  const [step, setStep] = useState<'form' | 'otp'>('form');

  // Form fields
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState<GovernorateId>('cairo');

  // OTP state
  const [otpCode, setOtpCode] = useState('');
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setInterval(() => {
      setResendCooldown((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearInterval(t);
  }, [resendCooldown]);

  const phoneClean = phone.replace(/\s+/g, '');
  const phoneTouched = phoneClean.length > 0;
  const phoneValid = isValidEgyptPhone(phoneClean);
  const emailValid = isValidEmail(email);
  const usernameValid = isValidUsername(username);

  const canRequestOtp =
    mode === 'login'
      ? emailValid
      : emailValid && phoneValid && usernameValid && Boolean(governorate);

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!emailValid) {
      setErrorMsg('من فضلك أدخل بريد إلكتروني صحيح');
      return;
    }

    if (mode === 'register') {
      if (!usernameValid) {
        setErrorMsg('اسم القهوة/المعلم يجب أن يكون من 3 إلى 24 حرف أو رقم');
        return;
      }
      if (!phoneValid) {
        setErrorMsg('أدخل رقم موبايل مصري صحيح مكون من 11 رقم (010 / 011 / 012 / 015)');
        return;
      }
    }

    setLoading(true);
    try {
      const res = await apiClient.requestOtp({
        mode,
        email: email.trim().toLowerCase(),
        ...(mode === 'register'
          ? {
              phone: phoneClean,
              username: username.trim(),
              governorate,
            }
          : {}),
      });
      setDevOtp(res.devOtp ?? null);
      setOtpCode('');
      setStep('otp');
      setResendCooldown(30);
      pushToast(res.messageAr || 'تم إرسال كود التفعيل على بريدك الإلكتروني', 'success');
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.messageAr
          : 'تعذر إرسال كود التفعيل، حاول مرة تانية';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const cleaned = otpCode.replace(/\D/g, '');
    if (cleaned.length !== 6) {
      setErrorMsg('أدخل كود التفعيل المكون من 6 أرقام');
      return;
    }

    setLoading(true);
    try {
      const res = await apiClient.verifyOtp({
        email: email.trim().toLowerCase(),
        code: cleaned,
      });
      hydrateFromAuth(res.token, res.state);
      pushToast(
        res.isNewPlayer
          ? `أهلاً بك يا معلم ${res.state.player.username}! قهوتك والسايبر جاهزين 🎉`
          : `نورت القهوة يا معلم ${res.state.player.username}! ☕🎮`,
        'reward',
      );
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.messageAr
          : 'كود التفعيل غير صحيح أو منتهي الصلاحية';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    if (resendCooldown > 0 || loading) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiClient.requestOtp({
        mode,
        email: email.trim().toLowerCase(),
        ...(mode === 'register'
          ? {
              phone: phoneClean,
              username: username.trim(),
              governorate,
            }
          : {}),
      });
      setDevOtp(res.devOtp ?? null);
      setResendCooldown(30);
      pushToast('تم إعادة إرسال كود التفعيل ✉️', 'info');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.messageAr : 'تعذر إعادة إرسال الكود',
      );
    } finally {
      setLoading(false);
    }
  }

  const selectedGov = GOVERNORATES_MAP[governorate];

  return (
    <div className="relative flex min-h-full w-full flex-col items-center justify-center overflow-y-auto bg-[#070b14] px-4 py-6">
      {/* Warm Cairo Ahwa + Cyber Neon ambient glow backdrop */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 -right-24 h-80 w-80 rounded-full bg-amber-500/20 blur-[110px]" />
        <div className="absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-cyan-500/20 blur-[110px]" />
        <div className="absolute top-1/2 left-1/2 h-64 w-64 -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-600/10 blur-[120px]" />
      </div>

      <div className="relative z-10 w-full max-w-md">
        {/* Emblem & Hero Title */}
        <div className="mb-5 flex flex-col items-center text-center">
          <div className="relative mb-3">
            <div className="absolute -inset-2 rounded-3xl bg-gradient-to-tr from-amber-500/45 via-rose-500/30 to-cyan-400/45 blur-md" />
            <SpriteImage
              spriteKey="app_icon"
              alt="شعار قهوة وسايبر"
              className="relative h-20 w-20 rounded-2xl border-2 border-amber-400/60 bg-slate-900 shadow-2xl"
              imgClassName="h-full w-full object-cover rounded-2xl"
            />
          </div>
          <h1 className="bg-gradient-to-l from-amber-300 via-yellow-200 to-cyan-300 bg-clip-text text-3xl font-black tracking-tight text-transparent drop-shadow">
            قهوة وسايبر
          </h1>
          <p className="mt-1 text-xs font-semibold text-slate-300">
            ابني إمبراطورية القهوة البلدي والسايبر وتحدى محافظات مصر! ☕🎮
          </p>
        </div>

        {/* Main Card */}
        <div className="glass-panel rounded-3xl border border-amber-500/25 p-5 shadow-2xl">
          {step === 'form' ? (
            <>
              {/* Register / Login Tabs */}
              <div className="mb-4 grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-950/75 p-1 border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setErrorMsg(null);
                  }}
                  className={`rounded-xl py-2.5 text-sm font-extrabold transition-all ${
                    mode === 'register'
                      ? 'bg-gradient-to-l from-amber-500 to-orange-500 text-slate-950 shadow-lg'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  حساب جديد
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                  }}
                  className={`rounded-xl py-2.5 text-sm font-extrabold transition-all ${
                    mode === 'login'
                      ? 'bg-gradient-to-l from-cyan-400 to-blue-500 text-slate-950 shadow-lg'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  تسجيل الدخول
                </button>
              </div>

              <form onSubmit={handleRequestOtp} className="space-y-3.5">
                {mode === 'register' && (
                  <div>
                    <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-amber-200">
                      <Store className="h-3.5 w-3.5 text-amber-400" />
                      <span>اسم القهوة / المعلم</span>
                    </label>
                    <input
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="مثال: قهوة المعلم شريف VIP"
                      maxLength={24}
                      required
                      className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm font-semibold text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25"
                    />
                    {username.length > 0 && !usernameValid && (
                      <p className="mt-1 text-[11px] text-rose-400">
                        الاسم من 3 إلى 24 حرف (عربي أو إنجليزي أو أرقام)
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-cyan-200">
                    <Mail className="h-3.5 w-3.5 text-cyan-400" />
                    <span>البريد الإلكتروني</span>
                  </label>
                  <input
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="moallem@example.com"
                    required
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-left text-sm font-semibold text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/25"
                  />
                </div>

                {mode === 'register' && (
                  <>
                    <div>
                      <label className="mb-1 flex items-center justify-between text-xs font-bold text-emerald-200">
                        <span className="flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 text-emerald-400" />
                          <span>رقم الموبايل المصري</span>
                        </span>
                        {phoneTouched && (
                          <span
                            className={`text-[11px] font-bold ${
                              phoneValid ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {phoneValid ? '✓ رقم صحيح' : '010 / 011 / 012 / 015 (11 رقم)'}
                          </span>
                        )}
                      </label>
                      <input
                        type="tel"
                        inputMode="numeric"
                        dir="ltr"
                        maxLength={11}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/[^\d]/g, ''))}
                        placeholder="01012345678"
                        required
                        className={`w-full rounded-xl border bg-slate-950/80 px-3.5 py-2.5 text-left text-sm font-bold tracking-wider text-white placeholder-slate-500 focus:outline-none focus:ring-2 ${
                          phoneTouched
                            ? phoneValid
                              ? 'border-emerald-500/70 focus:border-emerald-400 focus:ring-emerald-400/25'
                              : 'border-rose-500/70 focus:border-rose-400 focus:ring-rose-400/25'
                            : 'border-slate-700 focus:border-amber-400 focus:ring-amber-400/25'
                        }`}
                      />
                      <p className="mt-1 text-[11px] text-slate-400">
                        حساب واحد لكل إيميل ورقم موبايل لضمان نزاهة تحديات المحافظات
                      </p>
                    </div>

                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-amber-200">
                        <MapPin className="h-3.5 w-3.5 text-amber-400" />
                        <span>المحافظة</span>
                      </label>
                      <select
                        value={governorate}
                        onChange={(e) => setGovernorate(e.target.value as GovernorateId)}
                        className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm font-bold text-white focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/25"
                      >
                        {GOVERNORATES.map((gov) => (
                          <option key={gov.id} value={gov.id} className="bg-slate-900">
                            {gov.nameAr} — {gov.taglineAr}
                          </option>
                        ))}
                      </select>
                      {selectedGov && (
                        <div className="mt-1.5 flex items-center gap-2 rounded-lg bg-slate-950/60 px-2.5 py-1.5 text-[11px] text-slate-300 border border-white/5">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: selectedGov.badgeColor }}
                          />
                          <span>{selectedGov.taglineAr}</span>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {errorMsg && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs font-bold text-rose-200">
                    {errorMsg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || !canRequestOtp}
                  className={`w-full rounded-2xl py-3 px-4 text-base font-black text-slate-950 transition-all disabled:opacity-50 ${
                    mode === 'register' ? 'clash-btn-gold' : 'clash-btn-cyan'
                  }`}
                >
                  {loading
                    ? 'جاري إرسال كود التفعيل...'
                    : mode === 'register'
                      ? 'إرسال كود التفعيل وافتح القهوة 🚀'
                      : 'إرسال كود الدخول السريع ✉️'}
                </button>
              </form>
            </>
          ) : (
            /* Step 2: 6-Digit Email OTP Verification */
            <form onSubmit={handleVerifyOtp} className="space-y-4 animate-pop-in">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setStep('form');
                    setErrorMsg(null);
                  }}
                  className="flex items-center gap-1 rounded-xl bg-slate-800/80 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  <span>رجوع</span>
                </button>
                <span className="flex items-center gap-1 text-xs font-bold text-emerald-300">
                  <ShieldCheck className="h-4 w-4" />
                  <span>تأكيد البريد الإلكتروني</span>
                </span>
              </div>

              <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 text-center">
                <p className="text-xs text-slate-300">
                  أرسلنا كود التفعيل المكون من 6 أرقام إلى:
                </p>
                <p dir="ltr" className="mt-1 text-sm font-extrabold text-cyan-300">
                  {email.trim().toLowerCase()}
                </p>
              </div>

              {/* Local Dev Mode OTP Helper Box */}
              {devOtp && (
                <div className="rounded-2xl border border-amber-400/50 bg-amber-500/15 p-3 text-center">
                  <div className="flex items-center justify-center gap-1.5 text-xs font-extrabold text-amber-200">
                    <Sparkles className="h-4 w-4 text-amber-300" />
                    <span>وضع التجربة المحلي — كود التفعيل: {devOtp}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOtpCode(devOtp)}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-black text-slate-950 shadow hover:bg-amber-300"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    <span>تعبئة الكود تلقائياً</span>
                  </button>
                </div>
              )}

              <div>
                <label className="mb-1.5 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-200">
                  <KeyRound className="h-4 w-4 text-amber-400" />
                  <span>أدخل كود التفعيل (6 أرقام)</span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  maxLength={6}
                  autoFocus
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full rounded-2xl border-2 border-cyan-500/50 bg-slate-950/90 py-3.5 text-center text-2xl font-black tracking-[0.55em] text-white placeholder-slate-700 focus:border-amber-400 focus:outline-none"
                />
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs font-bold text-rose-200">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || otpCode.length !== 6}
                className="w-full clash-btn-emerald rounded-2xl py-3 px-4 text-base font-black text-slate-950 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <CheckCircle2 className="h-5 w-5" />
                <span>{loading ? 'جاري التحقق...' : 'تأكيد ودخول القهوة'}</span>
              </button>

              <div className="text-center">
                <button
                  type="button"
                  disabled={resendCooldown > 0 || loading}
                  onClick={() => void handleResend()}
                  className="text-xs font-bold text-cyan-300 hover:underline disabled:text-slate-500"
                >
                  {resendCooldown > 0
                    ? `إعادة إرسال الكود بعد ${resendCooldown} ثانية`
                    : 'لم يصلك الكود؟ إعادة الإرسال'}
                </button>
              </div>
            </form>
          )}
        </div>

        <p className="mt-4 text-center text-[11px] font-semibold text-slate-500">
          تعمل أونلاين بالكامل • بطولات محافظات مصر • شحن إنستاباي وفودافون كاش
        </p>
      </div>
    </div>
  );
};
