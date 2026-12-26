import React, { useEffect, useState } from 'react';
import {
  Coins,
  Crown,
  Download,
  Flame,
  Gem,
  Hammer,
  LogOut,
  Plus,
  Receipt,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { GOVERNORATES_MAP } from '@shared/gameConfig';
import {
  initAudioOnFirstGesture,
  isMuted,
  subscribeAudio,
  toggleMute,
} from '../game/ahwaAudio';
import { useGameStore } from '../store/useGameStore';
import { formatCompactNumber } from '../utils/format';

export const TopHud: React.FC = () => {
  const player = useGameStore((s) => s.player);
  const computed = useGameStore((s) => s.computed);
  const pendingCoins = useGameStore((s) => s.pendingCoins);
  const busyAction = useGameStore((s) => s.busyAction);
  const collectCoins = useGameStore((s) => s.collectCoins);
  const openModal = useGameStore((s) => s.openModal);
  const logout = useGameStore((s) => s.logout);
  const rushHourEndsAtMs = useGameStore((s) => s.rushHourEndsAtMs);
  const unpaidBill = useGameStore((s) => s.unpaidBill);
  const nextBillDueAt = useGameStore((s) => s.nextBillDueAt);
  const tickMs = useGameStore((s) => s.tickMs);

  const [muted, setMuted] = useState<boolean>(() => isMuted());
  const [isInstalledPwa, setIsInstalledPwa] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone)
    );
  });

  useEffect(() => {
    initAudioOnFirstGesture();
    const unsub = subscribeAudio(setMuted);
    const mq = window.matchMedia('(display-mode: standalone)');
    const onChange = (e: MediaQueryListEvent) => setIsInstalledPwa(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => {
      unsub();
      mq.removeEventListener?.('change', onChange);
    };
  }, []);

  if (!player || !computed) return null;

  const isRushActive = Boolean(rushHourEndsAtMs && rushHourEndsAtMs > tickMs);
  const gov = GOVERNORATES_MAP[player.governorate];
  const registerPct =
    computed.registerCap > 0
      ? Math.min(100, Math.round((pendingCoins / computed.registerCap) * 100))
      : 0;

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 px-2.5 sm:px-4 safe-top">
      <div className="mx-auto flex max-w-4xl flex-col gap-1.5">
        {/* Row 1: Café identity + Utility buttons */}
        <div className="pointer-events-auto flex items-center justify-between gap-2">
          {/* Café Identity Pill (Clickable -> Profile Modal) */}
          <button
            type="button"
            onClick={() => openModal('profile')}
            title="عرض ملفك الشخصي"
            className="glass-panel flex items-center gap-2 rounded-2xl border border-amber-400/35 px-3 py-1.5 min-h-[42px] shadow-lg min-w-0 text-right hover:border-amber-300 active:scale-[0.98] transition"
          >
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-slate-950 font-black text-xs shadow">
              <span>{computed.hqLevel}</span>
              <Crown className="absolute -top-2 -right-1.5 h-3.5 w-3.5 text-yellow-300 drop-shadow" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="truncate max-w-[120px] sm:max-w-[200px] text-xs sm:text-sm font-black text-white">
                  {player.username}
                </span>
                {player.vipGoldBadge && (
                  <span className="rounded-md bg-gradient-to-l from-amber-300 to-yellow-500 px-1.5 py-0.5 text-[9px] font-black text-slate-950">
                    VIP
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10px] font-bold text-slate-300">
                <span
                  className="inline-flex items-center gap-1 rounded-full px-1.5 py-0.2 text-[10px] font-extrabold text-white"
                  style={{
                    backgroundColor: `${gov?.badgeColor ?? '#f59e0b'}33`,
                    border: `1px solid ${gov?.badgeColor ?? '#f59e0b'}88`,
                  }}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: gov?.badgeColor ?? '#f59e0b' }}
                  />
                  {gov?.nameAr ?? player.governorate}
                </span>
                <span className="text-amber-300">+{formatCompactNumber(computed.coinsPerMin)}/د</span>
                {isRushActive && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-fuchsia-500/25 border border-fuchsia-400/60 px-1.5 py-0.2 text-[9px] font-black text-fuchsia-200 animate-pulse">
                    ⚡ ذروة
                  </span>
                )}
              </div>
            </div>
          </button>

          {/* Quick Utility Buttons (Music, Install, Admin, Logout) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => toggleMute()}
              title={muted ? 'تشغيل موسيقى القهوة' : 'كتم الموسيقى'}
              aria-label={muted ? 'تشغيل موسيقى القهوة' : 'كتم الموسيقى'}
              aria-pressed={!muted}
              className={`glass-panel flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold active:scale-95 transition ${
                muted
                  ? 'border-slate-700/80 text-slate-400 hover:border-amber-400/50 hover:text-amber-200'
                  : 'border-amber-400/45 text-amber-200 hover:border-amber-300'
              }`}
            >
              {muted ? (
                <VolumeX className="h-3.5 w-3.5 text-slate-400" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-amber-300" />
              )}
              <span className="hidden sm:inline">{muted ? 'صامت' : 'موسيقى'}</span>
            </button>
            {!isInstalledPwa && (
              <button
                type="button"
                onClick={() => openModal('install')}
                title="تثبيت التطبيق"
                className="glass-panel flex items-center gap-1 rounded-xl border border-cyan-400/35 px-2.5 py-1.5 text-[11px] font-extrabold text-cyan-200 hover:border-cyan-300 active:scale-95 transition"
              >
                <Download className="h-3.5 w-3.5 text-cyan-300" />
                <span className="hidden sm:inline">تثبيت</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => logout(false)}
              title="تسجيل الخروج"
              className="glass-panel flex items-center justify-center rounded-xl border border-slate-700/80 p-1.5 text-slate-300 hover:border-rose-400/50 hover:text-rose-300 active:scale-95 transition"
              aria-label="تسجيل الخروج"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Row 2: Main Resources (Coins + Quick Collect, Gems, Builders) */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 sm:gap-1.5 max-w-full">
          {/* Coins + Quick Collect */}
          <div className="glass-panel flex items-center gap-1.5 sm:gap-2 rounded-2xl border border-amber-400/40 px-2 sm:px-2.5 py-1 sm:py-1.5 shadow-md shrink-0">
            <div className="flex items-center gap-1 sm:gap-1.5">
              <Coins className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-amber-400 shrink-0" />
              <div className="leading-none">
                <div className="text-[11px] sm:text-sm font-black text-amber-200 tabular-nums">
                  {formatCompactNumber(player.coins)}
                </div>
                <div className="text-[8px] sm:text-[9px] font-bold text-amber-400/80">جنيه</div>
              </div>
            </div>

            {pendingCoins > 0 && (
              <button
                type="button"
                onClick={() => void collectCoins()}
                disabled={busyAction === 'collect'}
                className="clash-btn-emerald relative overflow-hidden rounded-xl px-2 py-1 text-[10px] sm:text-[11px] font-black text-slate-950 flex items-center gap-1 animate-pulse hover:animate-none disabled:opacity-60"
              >
                <span>تحصيل</span>
                <span className="tabular-nums">+{formatCompactNumber(pendingCoins)}</span>
                {registerPct >= 95 && <span className="hidden sm:inline text-[9px]">(مليان!)</span>}
              </button>
            )}
          </div>

          {/* Gems */}
          <button
            type="button"
            onClick={() => openModal('shop')}
            className="glass-panel flex items-center gap-1 sm:gap-1.5 rounded-2xl border border-fuchsia-400/40 px-2 sm:px-2.5 py-1 sm:py-1.5 shadow-md hover:border-fuchsia-300 active:scale-95 transition shrink-0"
          >
            <Gem className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-fuchsia-400 shrink-0" />
            <span className="text-[11px] sm:text-sm font-black text-fuchsia-100 tabular-nums">
              {formatCompactNumber(player.gems)}
            </span>
            <span className="flex h-3.5 w-3.5 sm:h-4 sm:w-4 items-center justify-center rounded-full bg-fuchsia-500/80 text-white">
              <Plus className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
            </span>
          </button>

          {/* Builders */}
          <div
            title="الصنايعية المتاحين للبناء والتطوير"
            className="glass-panel flex items-center gap-1 rounded-2xl border border-orange-400/35 px-2 sm:px-2.5 py-1 sm:py-1.5 shadow-md shrink-0"
          >
            <Hammer className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-orange-300 shrink-0" />
            <span className="text-[11px] sm:text-xs font-black text-orange-100 tabular-nums">
              {computed.builderSlots - computed.activeBuildersUsed}/{computed.builderSlots}
            </span>
          </div>

          {/* Trophies, Vibe & Esports Power compact stats */}
          <div className="glass-panel flex items-center gap-1.5 sm:gap-2.5 rounded-2xl border border-slate-700/70 px-2 sm:px-2.5 py-1 sm:py-1.5 text-[10px] sm:text-[11px] font-extrabold shadow-md shrink-0">
            <span className="flex items-center gap-0.5 sm:gap-1 text-yellow-300" title="الكؤوس">
              <Trophy className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
              <span className="tabular-nums">{formatCompactNumber(player.trophies)}</span>
            </span>
            <span className="h-3 w-px bg-slate-700" />
            <span className="flex items-center gap-0.5 sm:gap-1 text-amber-300" title="مزاج القهوة">
              <Flame className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
              <span className="tabular-nums">{formatCompactNumber(computed.vibe)}</span>
            </span>
            <span className="h-3 w-px bg-slate-700" />
            <span className="flex items-center gap-1 text-cyan-300" title="قوة السايبر">
              <Zap className="h-3.5 w-3.5 shrink-0" />
              <span className="tabular-nums">{formatCompactNumber(computed.esportsPower)}</span>
            </span>
          </div>

          {/* Rent & Utility Bill Countdown */}
          {unpaidBill ? (
            <div
              title="المعلم صبحي مستني الإيجار والفواتير — الشغل واقف!"
              className="glass-panel flex items-center gap-1.5 rounded-2xl border border-rose-400/70 bg-rose-950/70 px-2.5 py-1.5 text-[11px] font-black text-rose-200 shadow-md animate-pulse"
            >
              <Receipt className="h-3.5 w-3.5 text-rose-400 shrink-0" />
              <span>فاتورة {formatCompactNumber(unpaidBill.total)}</span>
            </div>
          ) : nextBillDueAt ? (
            (() => {
              const dueMs = new Date(nextBillDueAt).getTime();
              const remSec = Math.max(0, Math.ceil((dueMs - tickMs) / 1000));
              const mins = Math.floor(remSec / 60);
              const secs = remSec % 60;
              const isSoon = remSec <= 60;
              return (
                <div
                  title="الوقت المتبقي على فاتورة الإيجار والكهرباء والمياه والغاز"
                  className={`glass-panel flex items-center gap-1.5 rounded-2xl border px-2.5 py-1.5 text-[11px] font-extrabold shadow-md ${
                    isSoon
                      ? 'border-amber-400/70 text-amber-200'
                      : 'border-slate-700/70 text-slate-300'
                  }`}
                >
                  <Receipt
                    className={`h-3.5 w-3.5 shrink-0 ${isSoon ? 'text-amber-400' : 'text-slate-400'}`}
                  />
                  <span className="tabular-nums">
                    {mins}:{secs.toString().padStart(2, '0')}
                  </span>
                </div>
              );
            })()
          ) : null}
        </div>
      </div>
    </header>
  );
};
