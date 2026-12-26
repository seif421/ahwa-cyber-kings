import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  Crown,
  Flame,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import { GOVERNORATES_MAP } from '@shared/gameConfig';
import type { PvpRaidResponse, PvpTarget, PvpTargetsResponse } from '@shared/types';
import { ApiClientError, apiClient } from '../api/client';
import { useGameStore } from '../store/useGameStore';
import { formatDurationAr, formatNumber, getRemainingSec } from '../utils/format';
import { PvpBattleArena, type PvpBattleResolutionPayload } from './PvpBattleArena';

function estimateWinChancePct(playerPower: number, rivalPower: number): number {
  const ratio = playerPower / Math.max(1, playerPower + rivalPower);
  return Math.max(18, Math.min(92, Math.round(ratio * 100)));
}

export const PvpModal: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const closeModal = useGameStore((s) => s.closeModal);
  const player = useGameStore((s) => s.player);
  const computed = useGameStore((s) => s.computed);
  const launchPvpRaid = useGameStore((s) => s.launchPvpRaid);
  const pushToast = useGameStore((s) => s.pushToast);
  const serverTimeOffsetMs = useGameStore((s) => s.serverTimeOffsetMs);
  useGameStore((s) => s.tickMs);

  const [data, setData] = useState<PvpTargetsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active 3-Round Showdown target
  const [activeTarget, setActiveTarget] = useState<PvpTarget | null>(null);
  const [battleFinished, setBattleFinished] = useState(false);

  const loadTargets = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getPvpTargets();
      setData(res);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.messageAr : 'تعذر تحميل المنافسين حالياً',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeModal === 'pvp') {
      void loadTargets();
    } else {
      setActiveTarget(null);
      setBattleFinished(false);
    }
  }, [activeModal, loadTargets]);

  const handleResolveBattle = useCallback(
    async (payload: PvpBattleResolutionPayload): Promise<PvpRaidResponse> => {
      if (!activeTarget) {
        throw new Error('لم يتم تحديد المنافس');
      }
      const res = await launchPvpRaid({
        targetPlayerId: activeTarget.playerId,
        strategy: payload.strategy,
        tacticalBonus: payload.tacticalBonus,
        tactics: payload.tactics,
        playerLineup: payload.playerLineup,
        stakeCoins: payload.stakeCoins,
      });

      pushToast(
        res.won
          ? `فوز على ${activeTarget.username}! +${formatNumber(res.lootCoins)} ج 🏆`
          : `خسارة قدام ${activeTarget.username} — استرداد 50% + ${res.trophiesDelta} كأس`,
        res.won ? 'reward' : 'info',
      );

      return res;
    },
    [activeTarget, launchPvpRaid, pushToast],
  );

  const handleReturnToLobby = useCallback(() => {
    setActiveTarget(null);
    setBattleFinished(false);
    void loadTargets();
  }, [loadTargets]);

  const handleReturnToCafe = useCallback(() => {
    setActiveTarget(null);
    setBattleFinished(false);
    closeModal();
  }, [closeModal]);

  if (activeModal !== 'pvp' || !player || !computed) return null;

  const cooldownSec = getRemainingSec(data?.raidCooldownEndsAt, serverTimeOffsetMs);
  const canCloseModal = !activeTarget || battleFinished;

  function handleStartShowdown(target: PvpTarget) {
    if (activeTarget || cooldownSec > 0) return;
    if (data && data.dailyRaidsRemaining <= 0) {
      pushToast('استنفدت تحدياتك اليومية — ارجع بكرة لجولة جديدة!', 'info');
      return;
    }
    setErrorMsg(null);
    setBattleFinished(false);
    setActiveTarget(target);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={() => {
        if (canCloseModal) closeModal();
      }}
    >
      <div
        className="glass-panel flex max-h-[92vh] w-full max-w-xl flex-col rounded-t-3xl sm:rounded-3xl border border-rose-500/40 shadow-2xl animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div>
            <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <Swords className="h-5 w-5 text-rose-400" />
              <span>
                {activeTarget
                  ? 'تحدي القهوة والسايبر — 3 جولات مباشرة'
                  : 'ساحة التحديات المباشرة (PvP)'}
              </span>
            </h2>
            <p className="text-[11px] font-semibold text-slate-400">
              قوتك الإجمالية:{' '}
              <span className="text-cyan-300 font-black">
                {formatNumber(computed.totalPower)}
              </span>{' '}
              • كؤوسك:{' '}
              <span className="text-yellow-300 font-black">
                {formatNumber(player.trophies)}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {!activeTarget && (
              <button
                type="button"
                onClick={() => void loadTargets()}
                disabled={loading}
                className="rounded-xl bg-slate-800/80 p-2 text-slate-300 hover:text-white disabled:opacity-50"
                title="تحديث المنافسين"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={closeModal}
              disabled={!canCloseModal}
              className="rounded-xl bg-slate-800/80 p-2 text-slate-300 hover:text-white disabled:opacity-40"
              aria-label="إغلاق"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Active 3-Round Tactical Battle Arena OR Rival Scouting Lobby */}
        {activeTarget ? (
          <PvpBattleArena
            playerName={player.username}
            playerPower={computed.totalPower}
            playerVibe={computed.vibe}
            playerEsports={computed.esportsPower}
            playerGovernorate={player.governorate}
            target={activeTarget}
            onResolveBattle={handleResolveBattle}
            onBattleFinished={() => setBattleFinished(true)}
            onReturnToLobby={handleReturnToLobby}
            onReturnToCafe={handleReturnToCafe}
          />
        ) : (
          <div className="custom-scroll flex-1 overflow-y-auto p-4 space-y-3">
            {/* Status Strip & 3-Round Format Banner */}
            <div className="rounded-2xl bg-slate-950/75 border border-white/10 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                <span className="text-slate-300">
                  التحديات المتبقية اليوم:{' '}
                  <span className="text-amber-300 font-black">
                    {data?.dailyRaidsRemaining ?? '—'}
                  </span>
                </span>
                {cooldownSec > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 border border-rose-400/40 px-2 py-0.5 text-rose-200 tabular-nums">
                    <Clock className="h-3.5 w-3.5" />
                    تهدئة: {formatDurationAr(cooldownSec)}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <Sparkles className="h-3.5 w-3.5" />
                    جاهز للتحدي الآن!
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="rounded-xl border border-amber-400/25 bg-amber-950/30 px-2 py-1.5">
                  <div className="text-[11px] font-black text-amber-200">1. أجواء القهوة ☕</div>
                  <div className="text-[9px] font-semibold text-slate-400">كروت تكتيك</div>
                </div>
                <div className="rounded-xl border border-cyan-400/25 bg-cyan-950/30 px-2 py-1.5">
                  <div className="text-[11px] font-black text-cyan-200">2. بطولة السايبر 🎮</div>
                  <div className="text-[9px] font-semibold text-slate-400">خطة السكواد</div>
                </div>
                <div className="rounded-xl border border-rose-400/25 bg-rose-950/30 px-2 py-1.5">
                  <div className="text-[11px] font-black text-rose-200">3. ماتش القمة ⚡</div>
                  <div className="text-[9px] font-semibold text-slate-400">مؤشر الضربة القاضية</div>
                </div>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs font-bold text-rose-200">
                {errorMsg}
              </div>
            )}

            {loading && !data ? (
              <div className="py-10 text-center text-sm font-bold text-slate-400">
                جاري استكشاف قهاوي وسايبرات المحافظات...
              </div>
            ) : data && data.targets.length === 0 ? (
              <div className="py-10 text-center text-sm font-bold text-slate-400">
                لا يوجد منافسين متاحين حالياً — اضغط تحديث بعد لحظات
              </div>
            ) : (
              data?.targets.map((target) => {
                const gov = GOVERNORATES_MAP[target.governorate];
                const winChance = estimateWinChancePct(computed.totalPower, target.totalPower);
                const chanceTone =
                  winChance >= 60
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
                    : winChance >= 45
                      ? 'bg-amber-500/20 text-amber-300 border-amber-400/35'
                      : 'bg-rose-500/20 text-rose-300 border-rose-400/35';

                return (
                  <div
                    key={target.playerId}
                    className="rounded-2xl border border-white/10 bg-slate-900/85 p-3.5 hover:border-rose-400/45 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h4 className="text-sm sm:text-base font-black text-white truncate">
                            {target.username}
                          </h4>
                          {target.vipGoldBadge && (
                            <Crown className="h-4 w-4 text-amber-400 shrink-0" />
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                          <span
                            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] text-white"
                            style={{
                              backgroundColor: `${gov?.badgeColor ?? '#f59e0b'}33`,
                              border: `1px solid ${gov?.badgeColor ?? '#f59e0b'}88`,
                            }}
                          >
                            {gov?.nameAr ?? target.governorate}
                          </span>
                          <span className="text-slate-400">خزنة Lv.{target.hqLevel}</span>
                          <span className="inline-flex items-center gap-0.5 text-yellow-300">
                            <Trophy className="h-3 w-3" />
                            {formatNumber(target.trophies)}
                          </span>
                        </div>
                      </div>

                      <div className="text-left shrink-0">
                        <div
                          className={`rounded-lg border px-2 py-0.5 text-[10px] font-black ${chanceTone}`}
                        >
                          فرصة الفوز ~{winChance}%
                        </div>
                        <div className="mt-1 text-xs font-black text-amber-300">
                          غنيمة ~{formatNumber(target.estimatedLootCoins)} ج
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                      <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-bold text-slate-300">
                        <span className="flex items-center gap-1 text-cyan-300" title="قوة السايبر">
                          <Zap className="h-3.5 w-3.5" />
                          {formatNumber(target.esportsPower)}
                        </span>
                        <span className="flex items-center gap-1 text-amber-300" title="أجواء القهوة">
                          <Flame className="h-3.5 w-3.5" />
                          {formatNumber(target.vibe)}
                        </span>
                        <span className="text-white">
                          القوة: {formatNumber(target.totalPower)}
                        </span>
                      </div>

                      {target.hasShield ? (
                        <span className="inline-flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-sky-300">
                          <Shield className="h-3.5 w-3.5" />
                          محمي بدرع
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={cooldownSec > 0 || (data?.dailyRaidsRemaining ?? 0) <= 0}
                          onClick={() => handleStartShowdown(target)}
                          className="clash-btn-crimson inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black text-white disabled:opacity-45 shrink-0"
                        >
                          <span>تحدّي مباشر ⚔️</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};
