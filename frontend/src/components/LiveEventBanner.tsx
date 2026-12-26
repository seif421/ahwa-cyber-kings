import React from 'react';
import { Clock, Home, ShieldAlert, Sparkles, Tv, Wifi, Zap } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { formatDurationAr, formatNumber, getRemainingSec } from '../utils/format';

export const LiveEventBanner: React.FC = () => {
  const activeEvent = useGameStore((s) => s.activeEvent);
  const unpaidBill = useGameStore((s) => s.unpaidBill);
  const player = useGameStore((s) => s.player);
  const isCustomerFightActive = useGameStore((s) => s.isCustomerFightActive);
  const serverTimeOffsetMs = useGameStore((s) => s.serverTimeOffsetMs);
  useGameStore((s) => s.tickMs);
  const busyAction = useGameStore((s) => s.busyAction);
  const resolveActiveEvent = useGameStore((s) => s.resolveActiveEvent);
  const breakCustomerFight = useGameStore((s) => s.breakCustomerFight);
  const payBills = useGameStore((s) => s.payBills);
  const openModal = useGameStore((s) => s.openModal);
  const placementMode = useGameStore((s) => s.placementMode);
  const moveMode = useGameStore((s) => s.moveMode);

  if (placementMode || moveMode) return null;

  if (unpaidBill && unpaidBill.total > 0) {
    const isPaying = busyAction === 'pay-bills';
    const canAfford = (player?.coins ?? 0) >= unpaidBill.total;
    return (
      <div className="pointer-events-none fixed inset-x-0 top-[116px] sm:top-[104px] z-30 px-3">
        <div className="pointer-events-auto mx-auto flex max-w-2xl flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border-2 border-amber-400/90 bg-gradient-to-l from-amber-950/96 via-slate-950/95 to-rose-950/95 px-3.5 py-2.5 shadow-[0_0_28px_rgba(245,158,11,0.4)] ring-2 ring-rose-500/35 backdrop-blur-md animate-pop-in">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-300/70 bg-amber-500/25 text-amber-200 animate-pulse">
              <Home className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs sm:text-sm font-black text-amber-100 leading-snug">
                  🏠 {unpaidBill.collectorNameAr} وصل! الإيجار والفواتير مستحقة
                </span>
                <span className="inline-flex items-center rounded-md bg-rose-500/35 border border-rose-300/50 px-1.5 py-0.5 text-[10px] font-black text-rose-100 shrink-0">
                  الشغل واقف
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-bold text-amber-200/90">
                <span className="whitespace-nowrap">🏠 إيجار: <b dir="ltr" className="tabular-nums">{formatNumber(unpaidBill.rent)}</b></span>
                <span className="whitespace-nowrap">⚡ كهرباء: <b dir="ltr" className="tabular-nums">{formatNumber(unpaidBill.electricity)}</b></span>
                <span className="whitespace-nowrap">💧 مياه: <b dir="ltr" className="tabular-nums">{formatNumber(unpaidBill.water)}</b></span>
                <span className="whitespace-nowrap">🔥 غاز: <b dir="ltr" className="tabular-nums">{formatNumber(unpaidBill.gas)}</b></span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canAfford ? (
              <button
                type="button"
                disabled={isPaying}
                onClick={() => void payBills()}
                className="clash-btn-gold w-full sm:w-auto rounded-xl px-3.5 py-2 text-xs font-black text-slate-950 shadow-lg transition active:scale-95 disabled:opacity-60 whitespace-nowrap"
              >
                {isPaying
                  ? 'جاري الدفع...'
                  : `💵 ادفع ${formatNumber(unpaidBill.total)} جنيه`}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openModal('shop')}
                className="clash-btn-gold w-full sm:w-auto rounded-xl px-3.5 py-2 text-xs font-black text-slate-950 shadow-lg transition active:scale-95 whitespace-nowrap"
              >
                💰 ناقصك كاش ({formatNumber(unpaidBill.total)}) — افتح الخزنة
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const remainingSec =
    activeEvent && !activeEvent.resolved
      ? getRemainingSec(activeEvent.endsAt, serverTimeOffsetMs)
      : 0;
  const isServerFight =
    Boolean(activeEvent && !activeEvent.resolved && activeEvent.type === 'customer_fight') &&
    remainingSec > 0;
  const showFightBanner = isCustomerFightActive || isServerFight;

  if (showFightBanner) {
    const isBreaking = busyAction === 'break-fight' || busyAction === 'event';
    return (
      <div className="pointer-events-none fixed inset-x-0 top-[116px] sm:top-[104px] z-30 px-3">
        <div className="pointer-events-auto mx-auto flex max-w-xl flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 rounded-2xl border-2 border-rose-400/90 bg-gradient-to-l from-rose-950/95 via-red-900/92 to-amber-950/95 px-3.5 py-2.5 shadow-[0_0_28px_rgba(244,63,94,0.45)] ring-2 ring-amber-400/40 backdrop-blur-md animate-pop-in">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-300/70 bg-rose-500/30 text-amber-200 animate-pulse shadow-inner">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs sm:text-sm font-black text-amber-100 leading-snug">
                  🥊 خناقة بين الزباين! الشغل واقف لحد ما تفضّها
                </span>
                {isServerFight && remainingSec > 0 ? (
                  <span className="inline-flex items-center gap-0.5 rounded-md bg-black/45 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 tabular-nums shrink-0">
                    <Clock className="h-2.5 w-2.5" />
                    {formatDurationAr(remainingSec)}
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-md bg-rose-500/35 border border-rose-300/50 px-1.5 py-0.5 text-[10px] font-black text-rose-100 animate-pulse shrink-0">
                    الشغل واقف
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] font-semibold text-amber-200/90 mt-0.5">
                {isServerFight && activeEvent?.descriptionAr
                  ? activeEvent.descriptionAr
                  : 'اضغط فض الخناقة أو المس الزباين على الخريطة عشان الشغل يكمل فوراً!'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isBreaking}
            onClick={() => void breakCustomerFight('banner')}
            className="clash-btn-gold w-full sm:w-auto shrink-0 rounded-xl px-3.5 py-2 text-xs font-black text-slate-950 shadow-lg transition active:scale-95 disabled:opacity-60 whitespace-nowrap"
          >
            {isBreaking ? 'جاري فض الخناقة...' : '🛑 فض الخناقة وكمل الشغل'}
          </button>
        </div>
      </div>
    );
  }

  if (!activeEvent || activeEvent.resolved || remainingSec <= 0) return null;

  const isPowerCut = activeEvent.type === 'power_cut';
  const isMatchRush = activeEvent.type === 'match_rush';
  const isInternetDrop = activeEvent.type === 'internet_drop';

  const style = isPowerCut
    ? {
        border: 'border-amber-400/75',
        bg: 'from-amber-950/92 via-rose-950/90 to-slate-950/92',
        icon: Zap,
        iconCls: 'text-yellow-300 bg-amber-500/20 border-amber-400/50',
        btnCls: 'clash-btn-gold text-slate-950',
        cta: 'شغّل المولد ⚡',
      }
    : isMatchRush
      ? {
          border: 'border-emerald-400/75',
          bg: 'from-emerald-950/92 via-slate-900/92 to-amber-950/90',
          icon: Tv,
          iconCls: 'text-emerald-300 bg-emerald-500/20 border-emerald-400/50',
          btnCls: 'clash-btn-emerald text-slate-950',
          cta: 'خدم الزباين ⚽',
        }
      : isInternetDrop
        ? {
            border: 'border-cyan-400/75',
            bg: 'from-cyan-950/92 via-slate-900/92 to-indigo-950/92',
            icon: Wifi,
            iconCls: 'text-cyan-300 bg-cyan-500/20 border-cyan-400/50',
            btnCls: 'clash-btn-cyan text-slate-950',
            cta: 'رستر الراوتر 📡',
          }
        : {
            border: 'border-fuchsia-400/75',
            bg: 'from-fuchsia-950/92 via-slate-900/92 to-amber-950/90',
            icon: Sparkles,
            iconCls: 'text-fuchsia-300 bg-fuchsia-500/20 border-fuchsia-400/50',
            btnCls: 'clash-btn-violet text-white',
            cta: 'استقبل الـ VIP ✨',
          };

  const Icon = style.icon;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[116px] sm:top-[104px] z-30 px-3">
      <div
        className={`pointer-events-auto mx-auto flex max-w-lg items-center justify-between gap-2.5 rounded-2xl border-2 bg-gradient-to-l px-3 py-2 shadow-2xl backdrop-blur-md animate-pop-in ${style.border} ${style.bg}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border animate-pulse ${style.iconCls}`}
          >
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="truncate text-xs sm:text-sm font-black text-white">
                {activeEvent.titleAr}
              </span>
              <span className="inline-flex items-center gap-0.5 rounded-md bg-black/40 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 tabular-nums shrink-0">
                <Clock className="h-2.5 w-2.5" />
                {formatDurationAr(remainingSec)}
              </span>
            </div>
            <p className="truncate text-[11px] font-semibold text-slate-200/90">
              {activeEvent.descriptionAr}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={busyAction === 'event'}
          onClick={() => void resolveActiveEvent()}
          className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-black transition active:scale-95 disabled:opacity-60 ${style.btnCls}`}
        >
          {busyAction === 'event' ? '...' : style.cta}
        </button>
      </div>
    </div>
  );
};
