import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Clock,
  Coffee,
  Coins,
  Flame,
  Gamepad2,
  Gem,
  RotateCcw,
  Sparkles,
  Wifi,
  Wind,
  Zap,
} from 'lucide-react';
import type { CustomerOrderType } from '@shared/types';
import { apiClient } from '../api/client';
import { useGameStore } from '../store/useGameStore';
import { formatCompactNumber, formatDurationAr, getRemainingSec } from '../utils/format';

export interface ServedOrderFeedback {
  id: number;
  orderType: CustomerOrderType;
  rewardCoins: number;
  rewardXp: number;
  rewardGems: number;
  combo: number;
  rushHourActive: boolean;
}

interface ActiveGameplayHudProps {
  lastServedFeedback?: ServedOrderFeedback | null;
}

const COMBO_WINDOW_MS = 15_000;
const RUSH_DEFAULT_DURATION_SEC = 60;

const ORDER_META: Record<
  CustomerOrderType,
  { labelAr: string; icon: React.ComponentType<{ className?: string }>; accent: string }
> = {
  tea: { labelAr: 'شاي بالنعناع', icon: Coffee, accent: 'text-amber-300' },
  shisha: { labelAr: 'فحم شيشة', icon: Wind, accent: 'text-orange-300' },
  gaming: { labelAr: 'شحن PS5', icon: Gamepad2, accent: 'text-cyan-300' },
  router: { labelAr: 'إصلاح الراوتر', icon: Wifi, accent: 'text-emerald-300' },
  vip_snack: { labelAr: 'ضيافة VIP', icon: Sparkles, accent: 'text-fuchsia-300' },
};

export const ActiveGameplayHud: React.FC<ActiveGameplayHudProps> = ({
  lastServedFeedback = null,
}) => {
  const player = useGameStore((s) => s.player);
  const stations = useGameStore((s) => s.stations);
  const pendingCoins = useGameStore((s) => s.pendingCoins);
  const activeEvent = useGameStore((s) => s.activeEvent);
  const serverTimeOffsetMs = useGameStore((s) => s.serverTimeOffsetMs);
  const placementMode = useGameStore((s) => s.placementMode);
  const moveMode = useGameStore((s) => s.moveMode);
  const selectedStationId = useGameStore((s) => s.selectedStationId);
  const activeModal = useGameStore((s) => s.activeModal);
  const busyAction = useGameStore((s) => s.busyAction);
  const tickMs = useGameStore((s) => s.tickMs);

  const orderCombo = useGameStore((s) => s.orderCombo);
  const ordersServedSession = useGameStore((s) => s.ordersServedSession);
  const lastOrderServedAtMs = useGameStore((s) => s.lastOrderServedAtMs);
  const rushHourEndsAtMs = useGameStore((s) => s.rushHourEndsAtMs);
  const rushHourCooldownEndsAtMs = useGameStore((s) => s.rushHourCooldownEndsAtMs);

  const triggerHypeBoost = useGameStore((s) => s.triggerHypeBoost);
  const collectCoins = useGameStore((s) => s.collectCoins);
  const openModal = useGameStore((s) => s.openModal);

  // Smooth combo countdown bar (runs only while combo is active)
  const [comboNowMs, setComboNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    if (orderCombo <= 0 || lastOrderServedAtMs <= 0) return;
    setComboNowMs(Date.now());
    const id = window.setInterval(() => {
      setComboNowMs(Date.now());
    }, 120);
    return () => window.clearInterval(id);
  }, [orderCombo, lastOrderServedAtMs]);

  // Brief floating reward badge after serving a customer
  const [visibleFeedback, setVisibleFeedback] = useState<ServedOrderFeedback | null>(null);
  useEffect(() => {
    if (!lastServedFeedback) return;
    setVisibleFeedback(lastServedFeedback);
    const t = window.setTimeout(() => {
      setVisibleFeedback((cur) => (cur?.id === lastServedFeedback.id ? null : cur));
    }, 3400);
    return () => window.clearTimeout(t);
  }, [lastServedFeedback]);

  // Collapsible Shift Checklist ("مهام الوردية") state
  const [checklistOpen, setChecklistOpen] = useState(false);
  const [shiftNumber, setShiftNumber] = useState(1);
  const [shiftStartServed, setShiftStartServed] = useState(0);
  const [maxComboShift, setMaxComboShift] = useState(0);
  const [rushTriggeredShift, setRushTriggeredShift] = useState(false);
  const [economyActionDoneShift, setEconomyActionDoneShift] = useState(false);

  const prevPendingRef = useRef<number>(pendingCoins);
  const prevStationCountRef = useRef<number>(stations.length);

  // Track max combo reached in current shift
  useEffect(() => {
    if (orderCombo > maxComboShift) {
      setMaxComboShift(orderCombo);
    }
  }, [orderCombo, maxComboShift]);

  // Track Rush Hour activation in current shift
  useEffect(() => {
    if (rushHourEndsAtMs && rushHourEndsAtMs > tickMs) {
      setRushTriggeredShift(true);
    }
  }, [rushHourEndsAtMs, tickMs]);

  // Track coin collection or build/upgrade action in current shift
  useEffect(() => {
    const hasWorkingStation = stations.some(
      (st) => st.status === 'building' || st.status === 'upgrading',
    );
    const collectedFromRegister =
      prevPendingRef.current >= 5 && pendingCoins < prevPendingRef.current;
    const builtNewStation = stations.length > prevStationCountRef.current;

    if (hasWorkingStation || collectedFromRegister || builtNewStation) {
      setEconomyActionDoneShift(true);
    }
    prevPendingRef.current = pendingCoins;
    prevStationCountRef.current = stations.length;
  }, [pendingCoins, stations]);

  // Compute live timers
  const nowMs = Math.max(tickMs, Date.now());
  const rushRemainingSec =
    rushHourEndsAtMs && rushHourEndsAtMs > nowMs
      ? Math.ceil((rushHourEndsAtMs - nowMs) / 1000)
      : 0;
  const isRushActive = rushRemainingSec > 0;

  const cooldownRemainingSec =
    !isRushActive && rushHourCooldownEndsAtMs && rushHourCooldownEndsAtMs > nowMs
      ? Math.ceil((rushHourCooldownEndsAtMs - nowMs) / 1000)
      : 0;
  const isRushReady = !isRushActive && cooldownRemainingSec === 0;
  const rushPct = isRushActive
    ? Math.min(100, Math.max(4, Math.round((rushRemainingSec / RUSH_DEFAULT_DURATION_SEC) * 100)))
    : 0;

  // Combo progress
  const comboRemainingMs =
    orderCombo > 0 && lastOrderServedAtMs > 0
      ? Math.max(0, COMBO_WINDOW_MS - (comboNowMs - lastOrderServedAtMs))
      : 0;
  const showComboBadge = orderCombo > 0 && comboRemainingMs > 0;
  const comboPct = Math.min(100, Math.max(0, (comboRemainingMs / COMBO_WINDOW_MS) * 100));

  // Detect if LiveEventBanner is currently visible so we don't overlap it
  const hasLiveEventBanner = Boolean(
    activeEvent &&
      !activeEvent.resolved &&
      getRemainingSec(activeEvent.endsAt, serverTimeOffsetMs) > 0,
  );

  // Shift mini-goals
  const servedInShift = Math.max(0, ordersServedSession - shiftStartServed);
  const serveTarget = 5 + (shiftNumber - 1) * 3;
  const comboTarget = Math.min(8, 4 + (shiftNumber - 1));

  const goals = useMemo(
    () => [
      {
        id: 'serve',
        labelAr: `اخدم ${serveTarget} زباين على الخريطة`,
        current: Math.min(servedInShift, serveTarget),
        target: serveTarget,
        done: servedInShift >= serveTarget,
        hintAr: 'اضغط على فقاعات الطلبات',
      },
      {
        id: 'combo',
        labelAr: `وصل لسلسلة x${comboTarget}`,
        current: Math.min(maxComboShift, comboTarget),
        target: comboTarget,
        done: maxComboShift >= comboTarget,
        hintAr: 'اخدم بسرعة قبل ما العداد يخلص',
      },
      {
        id: 'rush',
        labelAr: 'شغّل ساعة الذروة ⚡',
        current: rushTriggeredShift ? 1 : 0,
        target: 1,
        done: rushTriggeredShift,
        hintAr: 'طلبات أسرع ومكافآت x1.5',
      },
      {
        id: 'economy',
        labelAr: 'اجمع الأرباح أو طوّر محطة',
        current: economyActionDoneShift ? 1 : 0,
        target: 1,
        done: economyActionDoneShift,
        hintAr: 'حصّل الدرج أو ابني/طوّر',
      },
    ],
    [
      serveTarget,
      servedInShift,
      comboTarget,
      maxComboShift,
      rushTriggeredShift,
      economyActionDoneShift,
    ],
  );

  const completedGoalsCount = goals.filter((g) => g.done).length;
  const allGoalsDone = completedGoalsCount === goals.length;
  const checklistPct = Math.round((completedGoalsCount / goals.length) * 100);

  const applyGameState = useGameStore((s) => s.applyGameState);
  const pushToast = useGameStore((s) => s.pushToast);
  const [claimingShift, setClaimingShift] = useState(false);
  const [shiftRefreshUntilMs, setShiftRefreshUntilMs] = useState<number | null>(() => {
    try {
      const raw = Number(localStorage.getItem('ahwa_shift_next_refresh_ms') || '0');
      return Number.isFinite(raw) && raw > Date.now() ? raw : null;
    } catch {
      return null;
    }
  });

  const shiftCooldownRemainingSec =
    shiftRefreshUntilMs && shiftRefreshUntilMs > nowMs
      ? Math.ceil((shiftRefreshUntilMs - nowMs) / 1000)
      : 0;

  // Auto-refresh shift tasks when the 2-hour timer expires
  useEffect(() => {
    if (shiftRefreshUntilMs && nowMs >= shiftRefreshUntilMs) {
      setShiftRefreshUntilMs(null);
      try {
        localStorage.removeItem('ahwa_shift_next_refresh_ms');
      } catch {
        // ignore
      }
      setShiftNumber((n) => n + 1);
      setShiftStartServed(ordersServedSession);
      setMaxComboShift(0);
      setRushTriggeredShift(false);
      setEconomyActionDoneShift(false);
    }
  }, [shiftRefreshUntilMs, nowMs, ordersServedSession]);

  const handleClaimShift = async () => {
    if (claimingShift || shiftCooldownRemainingSec > 0) return;
    setClaimingShift(true);
    try {
      const res = await apiClient.claimShiftReward();
      applyGameState(res.state);
      const nextMs = Date.now() + res.cooldownSec * 1000;
      setShiftRefreshUntilMs(nextMs);
      try {
        localStorage.setItem('ahwa_shift_next_refresh_ms', String(nextMs));
      } catch {
        // ignore
      }
      pushToast(res.messageAr, 'reward');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'تعذر استلام مكافأة الوردية حالياً',
        'error',
      );
    } finally {
      setClaimingShift(false);
    }
  };

  if (!player) return null;

  // Keep map completely unobstructed while placing/moving/inspecting or when a modal is open
  const hideSideControls = Boolean(
    placementMode || moveMode || selectedStationId || activeModal,
  );

  const comboTierStyle =
    orderCombo >= 5
      ? 'border-fuchsia-400/80 bg-gradient-to-l from-fuchsia-950/92 via-amber-950/92 to-slate-950/92 shadow-[0_0_24px_rgba(232,121,249,0.45)]'
      : orderCombo >= 3
        ? 'border-orange-400/80 bg-gradient-to-l from-orange-950/92 via-amber-950/92 to-slate-950/92 shadow-[0_0_20px_rgba(251,146,60,0.4)]'
        : 'border-amber-400/75 bg-gradient-to-l from-amber-950/92 to-slate-950/92 shadow-[0_0_16px_rgba(251,191,36,0.3)]';

  const topOffsetClass = hasLiveEventBanner
    ? 'top-[184px] sm:top-[172px]'
    : 'top-[116px] sm:top-[104px]';

  const FeedbackIcon = visibleFeedback ? ORDER_META[visibleFeedback.orderType].icon : Coffee;

  return (
    <>
      {/* 1. Floating Combo Streak & Rush Active Banner (Top-Center, non-blocking) */}
      {!placementMode && !moveMode && (showComboBadge || visibleFeedback || isRushActive) && (
        <div
          className={`pointer-events-none fixed inset-x-0 ${topOffsetClass} z-20 flex flex-col items-center gap-1.5 px-3 transition-all duration-200`}
        >
          {/* Rush Hour active micro-banner */}
          {isRushActive && (
            <div className="flex items-center gap-2 rounded-full border border-fuchsia-400/70 bg-gradient-to-l from-fuchsia-950/90 via-amber-950/90 to-cyan-950/90 px-3 py-1 text-[11px] font-black text-amber-100 shadow-lg backdrop-blur-md animate-pop-in">
              <Zap className="h-3.5 w-3.5 text-yellow-300 animate-pulse shrink-0" />
              <span>ساعة الذروة شغالة! اضغط على طلبات الزباين</span>
              <span className="rounded-full bg-black/45 px-1.5 py-0.5 text-[10px] text-fuchsia-200 tabular-nums">
                {formatDurationAr(rushRemainingSec)}
              </span>
            </div>
          )}

          {/* Floating Order Reward Pill */}
          {visibleFeedback && (
            <div
              key={visibleFeedback.id}
              className="flex items-center gap-2 rounded-full border border-emerald-400/50 bg-slate-950/88 px-3 py-1 text-[11px] font-black text-white shadow-lg backdrop-blur-md animate-pop-in"
            >
              <FeedbackIcon
                className={`h-3.5 w-3.5 shrink-0 ${ORDER_META[visibleFeedback.orderType].accent}`}
              />
              <span className="text-slate-200">
                {ORDER_META[visibleFeedback.orderType].labelAr}
              </span>
              <span className="text-amber-300 tabular-nums">
                +{formatCompactNumber(visibleFeedback.rewardCoins)} ج
              </span>
            </div>
          )}
        </div>
      )}

      {/* 2. Bottom-Side Active Gameplay Controls (Above BottomDock, edges only) */}
      {!hideSideControls && (
        <>
          {/* Right Edge (RTL start): Interactive Rush Hour ("ساعة الذروة ⚡") Button */}
          <div className="pointer-events-none fixed bottom-[96px] sm:bottom-[100px] right-2.5 sm:right-4 z-20">
            <button
              type="button"
              disabled={busyAction === 'hype-boost' || isRushActive || cooldownRemainingSec > 0}
              onClick={() => void triggerHypeBoost()}
              className={`pointer-events-auto group relative flex flex-col items-center overflow-hidden rounded-2xl border px-3 py-2 shadow-xl backdrop-blur-md transition-all active:scale-95 ${
                isRushActive
                  ? 'border-fuchsia-400/80 bg-gradient-to-br from-fuchsia-950/92 via-amber-950/90 to-slate-950/92 shadow-[0_0_22px_rgba(232,121,249,0.45)]'
                  : isRushReady
                    ? 'border-amber-300/80 bg-gradient-to-br from-amber-500/95 via-orange-500/95 to-fuchsia-600/95 text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.45)] hover:brightness-110'
                    : 'glass-panel border-slate-700/80 text-slate-300 opacity-90 cursor-not-allowed'
              }`}
              title="شغّل ساعة الذروة لزيادة سرعة طلبات الزباين ومضاعفة الأرباح"
            >
              <div className="flex items-center gap-1.5">
                <Zap
                  className={`h-4 w-4 shrink-0 ${
                    isRushActive
                      ? 'text-yellow-300 animate-bounce'
                      : isRushReady
                        ? 'text-slate-950 animate-pulse'
                        : 'text-slate-400'
                  }`}
                />
                <span
                  className={`text-xs font-black whitespace-nowrap ${
                    isRushReady ? 'text-slate-950' : 'text-white'
                  }`}
                >
                  {isRushActive
                    ? `ذروة ${formatDurationAr(rushRemainingSec)}`
                    : isRushReady
                      ? 'ساعة الذروة'
                      : formatDurationAr(cooldownRemainingSec)}
                </span>
              </div>

              <span
                className={`mt-0.5 text-[9px] font-extrabold whitespace-nowrap ${
                  isRushActive
                    ? 'text-fuchsia-200'
                    : isRushReady
                      ? 'text-slate-950/85'
                      : 'text-slate-400 flex items-center gap-0.5'
                }`}
              >
                {isRushActive ? (
                  'طلبات x2 • أرباح x1.5'
                ) : isRushReady ? (
                  busyAction === 'hype-boost' ? (
                    'جاري التشغيل...'
                  ) : (
                    'اضغط لتنشيط الزباين ⚡'
                  )
                ) : (
                  <>
                    <Clock className="h-2.5 w-2.5 inline" /> تجهيز الذروة
                  </>
                )}
              </span>

              {/* Active Rush progress bar along bottom edge */}
              {isRushActive && (
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-black/40">
                  <div
                    className="h-full rounded-full bg-gradient-to-l from-yellow-300 via-fuchsia-400 to-cyan-300 transition-all duration-500"
                    style={{ width: `${rushPct}%` }}
                  />
                </div>
              )}
            </button>
          </div>

          {/* Left Edge (RTL end): Collapsible Shift Mini-Goals Pill ("مهام الوردية") */}
          <div className="pointer-events-none fixed bottom-[96px] sm:bottom-[100px] left-2.5 sm:left-4 z-20 flex flex-col items-end">
            {/* Expanded Checklist Popover (opens upward) */}
            {checklistOpen && (
              <div className="pointer-events-auto mb-2 w-[240px] sm:w-[264px] rounded-2xl glass-panel border border-cyan-400/40 p-3 shadow-2xl animate-slide-up">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                  <div className="flex items-center gap-1.5">
                    <ClipboardList className="h-4 w-4 text-cyan-300 shrink-0" />
                    <span className="text-xs font-black text-white">
                      مهام الوردية #{shiftNumber}
                    </span>
                  </div>
                  <span className="rounded-full bg-cyan-500/20 border border-cyan-400/40 px-2 py-0.5 text-[10px] font-black text-cyan-200 tabular-nums">
                    {completedGoalsCount}/{goals.length}
                  </span>
                </div>

                <div className="mt-2 space-y-2">
                  {goals.map((g) => {
                    const pct = Math.min(100, Math.round((g.current / g.target) * 100));
                    return (
                      <div
                        key={g.id}
                        className={`rounded-xl border px-2.5 py-1.5 transition ${
                          g.done
                            ? 'border-emerald-400/40 bg-emerald-950/35'
                            : 'border-white/10 bg-slate-900/55'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <CheckCircle2
                              className={`h-3.5 w-3.5 shrink-0 ${
                                g.done ? 'text-emerald-400' : 'text-slate-600'
                              }`}
                            />
                            <span
                              className={`truncate text-[11px] font-bold ${
                                g.done ? 'text-emerald-200 line-through opacity-85' : 'text-slate-100'
                              }`}
                            >
                              {g.labelAr}
                            </span>
                          </div>
                          <span className="text-[10px] font-black text-amber-300 tabular-nums shrink-0">
                            {g.current}/{g.target}
                          </span>
                        </div>

                        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              g.done
                                ? 'bg-emerald-400'
                                : 'bg-gradient-to-l from-cyan-400 to-amber-400'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        {/* Quick contextual action for economy goal */}
                        {!g.done && g.id === 'economy' && (
                          <div className="mt-1.5 flex items-center gap-1.5">
                            {pendingCoins > 0 && (
                              <button
                                type="button"
                                onClick={() => void collectCoins()}
                                className="flex items-center gap-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-extrabold text-emerald-200 hover:bg-emerald-500/30"
                              >
                                <Coins className="h-3 w-3" />
                                <span>حصّل الدرج</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setChecklistOpen(false);
                                openModal('build');
                              }}
                              className="rounded-lg bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-extrabold text-amber-200 hover:bg-amber-500/30"
                            >
                              افتح البناء
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {shiftCooldownRemainingSec > 0 ? (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-2.5 py-2">
                    <span className="text-[11px] font-black text-emerald-200">
                      ✅ استلمت +10 💎 هدية!
                    </span>
                    <span className="text-[10px] font-bold text-slate-300 tabular-nums">
                      تتجدد بعد {formatDurationAr(shiftCooldownRemainingSec)}
                    </span>
                  </div>
                ) : allGoalsDone ? (
                  <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 px-2.5 py-2">
                    <span className="text-[11px] font-black text-amber-200">
                      🎁 هديتك جاهزة!
                    </span>
                    <button
                      type="button"
                      disabled={claimingShift}
                      onClick={() => void handleClaimShift()}
                      className="clash-btn-gold flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-black text-slate-950 disabled:opacity-50"
                    >
                      <Gem className="h-3.5 w-3.5" />
                      <span>{claimingShift ? 'جاري...' : 'استلم +10 💎'}</span>
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 text-center text-[10px] font-bold text-fuchsia-200/90">
                    🎁 خلّص المهام واكسب +10 جواهر هدية (تتجدد كل ساعتين)
                  </div>
                )}
              </div>
            )}

            {/* Compact Collapsible Trigger Pill */}
            <button
              type="button"
              onClick={() => setChecklistOpen((o) => !o)}
              className={`pointer-events-auto glass-panel flex flex-col rounded-2xl border px-3 py-2 shadow-xl transition active:scale-95 ${
                allGoalsDone
                  ? 'border-emerald-400/75 shadow-[0_0_16px_rgba(52,211,153,0.35)]'
                  : 'border-cyan-400/45 hover:border-cyan-300/75'
              }`}
              aria-expanded={checklistOpen}
            >
              <div className="flex items-center gap-1.5">
                <ClipboardList
                  className={`h-4 w-4 shrink-0 ${
                    allGoalsDone ? 'text-emerald-300' : 'text-cyan-300'
                  }`}
                />
                <span className="text-xs font-black text-white whitespace-nowrap">
                  مهام الوردية
                </span>
                <span
                  className={`rounded-full px-1.5 py-0.2 text-[10px] font-black tabular-nums ${
                    allGoalsDone
                      ? 'bg-emerald-500/25 text-emerald-200'
                      : 'bg-cyan-500/20 text-cyan-200'
                  }`}
                >
                  {completedGoalsCount}/{goals.length}
                </span>
                {checklistOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-300" />
                ) : (
                  <ChevronUp className="h-3.5 w-3.5 text-slate-300" />
                )}
              </div>
              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    allGoalsDone
                      ? 'bg-emerald-400'
                      : 'bg-gradient-to-l from-cyan-400 to-amber-400'
                  }`}
                  style={{ width: `${Math.max(8, checklistPct)}%` }}
                />
              </div>
            </button>
          </div>
        </>
      )}
    </>
  );
};
