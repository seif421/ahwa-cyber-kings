import React, { useState } from 'react';
import { MapPin, Phone, Store } from 'lucide-react';
import {
  GOVERNORATES,
  isValidEgyptPhone,
  isValidUsername,
} from '@shared/gameConfig';
import type { AuthOtpMode, GovernorateId } from '@shared/types';
import { ApiClientError, apiClient } from '../api/client';
import { useGameStore } from '../store/useGameStore';
import { SpriteImage } from './SpriteImage';

export const AuthScreen: React.FC = () => {
  const hydrateFromAuth = useGameStore((s) => s.hydrateFromAuth);
  const pushToast = useGameStore((s) => s.pushToast);

  const [mode, setMode] = useState<AuthOtpMode>('login');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [governorate, setGovernorate] = useState<GovernorateId>('cairo');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const phoneClean = phone.replace(/\s+/g, '');
  const phoneValid = isValidEgyptPhone(phoneClean);
  const usernameValid = isValidUsername(username);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!phoneValid) {
      setErrorMsg('اكتب رقم موبايل مصري صحيح (11 رقم)');
      return;
    }

    if (mode === 'register' && !usernameValid) {
      setErrorMsg('اسم القهوة لازم يكون من 3 لـ 24 حرف أو رقم');
      return;
    }

    setLoading(true);
    try {
      const res = await apiClient.phoneAuth({
        mode,
        phone: phoneClean,
        ...(mode === 'register' ? { username: username.trim(), governorate } : {}),
      });
      hydrateFromAuth(res.token, res.state);
      pushToast(
        res.isNewPlayer
          ? `أهلاً يا معلم ${res.state.player.username}!`
          : `نورت القهوة يا معلم ${res.state.player.username}!`,
        'reward',
      );
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.messageAr : 'حصل مشكلة، حاول تاني',
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-slate-950 px-4 py-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(245,158,11,0.14),_transparent_55%),radial-gradient(circle_at_bottom,_rgba(6,182,212,0.12),_transparent_55%)]" />

      <div className="relative z-10 w-full max-w-md rounded-3xl border border-amber-400/30 bg-slate-900/95 p-6 shadow-2xl backdrop-blur-md">
        {/* Logo & Title */}
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/40 bg-slate-950 shadow-lg">
            <SpriteImage
              spriteKey="app_icon"
              alt="قهوة وسايبر"
              className="h-12 w-12 object-contain"
            />
          </div>
          <h1 className="text-2xl font-black text-amber-300">قهوة وسايبر</h1>
          <p className="mt-1 text-xs font-bold text-slate-400">
            ادخل برقم موبايلك — الجهاز بيفتكرك تلقائي
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="mt-5 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
            }}
            className={`rounded-xl py-2.5 text-xs font-black transition ${
              mode === 'login'
                ? 'bg-amber-400 text-slate-950 shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            تسجيل الدخول
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
            }}
            className={`rounded-xl py-2.5 text-xs font-black transition ${
              mode === 'register'
                ? 'bg-amber-400 text-slate-950 shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            حساب جديد
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-slate-300">
              <Phone className="h-3.5 w-3.5 text-amber-400" />
              رقم الموبايل
            </label>
            <input
              type="tel"
              inputMode="numeric"
              dir="ltr"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="01012345678"
              maxLength={14}
              required
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 text-sm font-black text-white placeholder-slate-500 outline-none focus:border-amber-400 text-center tracking-wider"
            />
          </div>

          {mode === 'register' && (
            <>
              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-slate-300">
                  <Store className="h-3.5 w-3.5 text-amber-400" />
                  اسم القهوة / المعلم
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="مثلاً: قهوة المعلم"
                  maxLength={24}
                  required
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 text-sm font-bold text-white placeholder-slate-500 outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-extrabold text-slate-300">
                  <MapPin className="h-3.5 w-3.5 text-amber-400" />
                  المحافظة
                </label>
                <select
                  value={governorate}
                  onChange={(e) => setGovernorate(e.target.value as GovernorateId)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 text-sm font-bold text-white outline-none focus:border-amber-400"
                >
                  {GOVERNORATES.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.nameAr}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs font-bold text-rose-200 text-center">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full clash-btn-gold rounded-2xl py-3.5 text-sm font-black text-slate-950 shadow-lg disabled:opacity-60"
          >
            {loading
              ? 'جاري الدخول...'
              : mode === 'login'
                ? 'دخول القهوة'
                : 'افتح قهوتك'}
          </button>
        </form>
      </div>
    </div>
  );
};
