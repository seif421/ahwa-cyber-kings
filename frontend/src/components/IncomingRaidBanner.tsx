import React from 'react';
import { Swords, X } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { formatNumber } from '../utils/format';

export const IncomingRaidBanner: React.FC = () => {
  const lastIncomingRaid = useGameStore((s) => s.lastIncomingRaid);
  const startRevengeRaid = useGameStore((s) => s.startRevengeRaid);
  const dismissIncomingRaid = useGameStore((s) => s.dismissIncomingRaid);

  if (!lastIncomingRaid) return null;

  return (
    <div
      className="fixed top-[68px] sm:top-[74px] inset-x-0 z-40 px-3 pointer-events-none flex justify-center"
      dir="rtl"
    >
      <div className="pointer-events-auto w-full max-w-xl rounded-2xl border border-rose-400/60 bg-gradient-to-l from-rose-950/95 via-slate-950/95 to-amber-950/90 px-3.5 py-2.5 shadow-2xl shadow-rose-500/20 backdrop-blur-md flex items-center justify-between gap-2.5 animate-slide-up">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/25 border border-rose-400/50 text-rose-300">
            <Swords className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-black text-rose-200 truncate">
              ⚔️ {lastIncomingRaid.attackerUsername} عمل عليك تحدي PvP!
            </div>
            <div className="text-[11px] font-bold text-slate-200 leading-snug">
              سحب زباين من قهوتك وخسّرك{' '}
              <span dir="ltr" className="inline-block font-black text-amber-300 tabular-nums">
                {formatNumber(lastIncomingRaid.coinsLost)}
              </span>{' '}
              جنيه
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={startRevengeRaid}
            className="clash-btn-rose rounded-xl px-3 py-1.5 text-xs font-black text-white shadow-lg active:scale-95 transition whitespace-nowrap"
          >
            🔥 انتقم الآن
          </button>
          <button
            type="button"
            onClick={dismissIncomingRaid}
            className="rounded-xl bg-slate-800/85 p-1.5 text-slate-300 hover:text-white transition"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
