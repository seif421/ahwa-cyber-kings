import React from 'react';
import {
  Building2,
  Coins,
  Crown,
  Flame,
  Gem,
  LogOut,
  MapPin,
  Phone,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { GOVERNORATES_MAP } from '@shared/gameConfig';
import { useGameStore } from '../store/useGameStore';
import { formatCompactNumber } from '../utils/format';

export const ProfileModal: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const closeModal = useGameStore((s) => s.closeModal);
  const player = useGameStore((s) => s.player);
  const computed = useGameStore((s) => s.computed);
  const stations = useGameStore((s) => s.stations);
  const logout = useGameStore((s) => s.logout);

  if (activeModal !== 'profile' || !player || !computed) return null;

  const gov = GOVERNORATES_MAP[player.governorate];
  const contactLabel = player.phone || player.email;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={closeModal}
    >
      <div
        className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-amber-400/35 bg-slate-900 shadow-2xl overflow-hidden animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4 bg-gradient-to-l from-amber-500/15 to-transparent">
          <div className="flex items-center gap-3">
            <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-600 text-slate-950 font-black text-lg shadow">
              <span>{computed.hqLevel}</span>
              <Crown className="absolute -top-2 -right-1.5 h-4 w-4 text-yellow-300 drop-shadow" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-white">{player.username}</h2>
                {player.vipGoldBadge && (
                  <span className="rounded-md bg-gradient-to-l from-amber-300 to-yellow-500 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                    VIP
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-xs font-bold text-slate-400">
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <MapPin className="h-3 w-3" />
                  {gov?.nameAr ?? player.governorate}
                </span>
                {contactLabel && (
                  <>
                    <span>•</span>
                    <span className="inline-flex items-center gap-1" dir="ltr">
                      <Phone className="h-3 w-3" />
                      {contactLabel}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={closeModal}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Stats Grid */}
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-amber-400/25 bg-slate-950/75 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                <Coins className="h-3.5 w-3.5 text-amber-400" />
                الرصيد
              </div>
              <div className="mt-1 text-base font-black text-amber-200 tabular-nums">
                {player.coins.toLocaleString('ar-EG')} ج
              </div>
            </div>

            <div className="rounded-2xl border border-fuchsia-400/25 bg-slate-950/75 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                <Gem className="h-3.5 w-3.5 text-fuchsia-400" />
                الجواهر
              </div>
              <div className="mt-1 text-base font-black text-fuchsia-200 tabular-nums">
                {player.gems.toLocaleString('ar-EG')}
              </div>
            </div>

            <div className="rounded-2xl border border-yellow-400/25 bg-slate-950/75 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                <Trophy className="h-3.5 w-3.5 text-yellow-300" />
                الكؤوس
              </div>
              <div className="mt-1 text-base font-black text-yellow-200 tabular-nums">
                {player.trophies.toLocaleString('ar-EG')}
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-400/25 bg-slate-950/75 p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                <Building2 className="h-3.5 w-3.5 text-emerald-400" />
                المباني / الدخل
              </div>
              <div className="mt-1 text-sm font-black text-emerald-200 tabular-nums">
                {stations.length} مباني • +{formatCompactNumber(computed.coinsPerMin)}/د
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs font-extrabold">
            <span className="flex items-center gap-1.5 text-amber-300">
              <Flame className="h-4 w-4" />
              مزاج القهوة: {formatCompactNumber(computed.vibe)}
            </span>
            <span className="flex items-center gap-1.5 text-cyan-300">
              <Zap className="h-4 w-4" />
              قوة السايبر: {formatCompactNumber(computed.esportsPower)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              closeModal();
              logout(false);
            }}
            className="w-full flex items-center justify-center gap-2 rounded-2xl border border-rose-500/40 bg-rose-500/15 py-3 text-xs font-black text-rose-200 hover:bg-rose-500/25 active:scale-[0.99] transition"
          >
            <LogOut className="h-4 w-4" />
            تسجيل الخروج
          </button>
        </div>
      </div>
    </div>
  );
};
