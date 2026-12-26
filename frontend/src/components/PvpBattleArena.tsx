import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Coins,
  Flame,
  Shield,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { GOVERNORATES_MAP } from '@shared/gameConfig';
import type {
  GovernorateId,
  PvpRaidResponse,
  PvpRaidStrategy,
  PvpTarget,
} from '@shared/types';
import { formatNumber } from '../utils/format';

export interface PvpBattleResolutionPayload {
  strategy: PvpRaidStrategy;
  tacticalBonus: number;
  tactics: string[];
}

interface PvpBattleArenaProps {
  playerName: string;
  playerPower: number;
  playerVibe: number;
  playerEsports: number;
  playerGovernorate?: GovernorateId;
  target: PvpTarget;
  onResolveBattle: (payload: PvpBattleResolutionPayload) => Promise<PvpRaidResponse>;
  onBattleFinished?: () => void;
  onReturnToLobby: () => void;
  onReturnToCafe: () => void;
}

interface PromoCampaign {
  id: string;
  labelAr: string;
  tagAr: string;
  icon: string;
  cooldownMs: number;
  minPull: number;
  maxPull: number;
  counters?: string;
  accent: string;
}

const MATCH_DURATION_SEC = 20;

const PROMO_CAMPAIGNS: PromoCampaign[] = [
  {
    id: 'ahwa_night',
    labelAr: 'ليلة القهوة',
    tagAr: 'شاي ومزاج',
    icon: '☕',
    cooldownMs: 2500,
    minPull: 2,
    maxPull: 5,
    counters: 'cyber_cup',
    accent: 'from-amber-500/25 to-slate-900 border-amber-400/50',
  },
  {
    id: 'cyber_cup',
    labelAr: 'بطولة السايبر',
    tagAr: 'تحدي PS5',
    icon: '🎮',
    cooldownMs: 3000,
    minPull: 2,
    maxPull: 6,
    counters: 'shisha_vip',
    accent: 'from-cyan-500/25 to-slate-900 border-cyan-400/50',
  },
  {
    id: 'shisha_vip',
    labelAr: 'قعدة تفاحتين',
    tagAr: 'جلسة VIP',
    icon: '💨',
    cooldownMs: 3200,
    minPull: 3,
    maxPull: 6,
    counters: 'ahwa_night',
    accent: 'from-rose-500/25 to-slate-900 border-rose-400/50',
  },
  {
    id: 'muallem_flash',
    labelAr: 'عرض المعلم',
    tagAr: 'خصم مفاجئ',
    icon: '🔥',
    cooldownMs: 5500,
    minPull: 4,
    maxPull: 8,
    accent: 'from-fuchsia-500/25 to-slate-900 border-fuchsia-400/50',
  },
];

export const PvpBattleArena: React.FC<PvpBattleArenaProps> = ({
  playerName,
  playerPower,
  playerGovernorate,
  target,
  onResolveBattle,
  onBattleFinished,
  onReturnToLobby,
  onReturnToCafe,
}) => {
  const [phase, setPhase] = useState<'playing' | 'resolving' | 'result' | 'error'>('playing');
  const [timeLeft, setTimeLeft] = useState<number>(MATCH_DURATION_SEC);
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activePlayerOffer, setActivePlayerOffer] = useState<PromoCampaign | null>(null);
  const [activeRivalOffer, setActiveRivalOffer] = useState<PromoCampaign | null>(null);
  const [finalScores, setFinalScores] = useState<{ player: number; rival: number }>({
    player: 0,
    rival: 0,
  });
  const [raidResult, setRaidResult] = useState<PvpRaidResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const playerFansRef = useRef(0);
  const rivalFansRef = useRef(0);
  const activeRivalIdRef = useRef<string | null>(null);
  const usedTacticsRef = useRef<string[]>([]);
  const resolvedOnceRef = useRef(false);

  const onResolveRef = useRef(onResolveBattle);
  const onFinishedRef = useRef(onBattleFinished);
  onResolveRef.current = onResolveBattle;
  onFinishedRef.current = onBattleFinished;

  const playerGovName = playerGovernorate
    ? GOVERNORATES_MAP[playerGovernorate]?.nameAr ?? ''
    : '';
  const rivalGovName = GOVERNORATES_MAP[target.governorate]?.nameAr ?? '';

  const finishMatch = useCallback(async () => {
    if (resolvedOnceRef.current) return;
    resolvedOnceRef.current = true;
    setPhase('resolving');

    const pFans = playerFansRef.current;
    const rFans = rivalFansRef.current;
    setFinalScores({ player: pFans, rival: rFans });

    const diff = pFans - rFans;
    const tacticalBonus = Math.max(-12, Math.min(25, Math.round(diff * 1.5)));

    try {
      const res = await onResolveRef.current({
        strategy: 'balanced',
        tacticalBonus,
        tactics: usedTacticsRef.current.slice(-6),
      });
      setRaidResult(res);
      setPhase('result');
      onFinishedRef.current?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إتمام التحدي');
      setPhase('error');
    }
  }, []);

  // Stable 100ms clock for cooldown progress bars
  useEffect(() => {
    if (phase !== 'playing') return;
    const t = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(t);
  }, [phase]);

  // Stable 1-second match countdown (never resets on parent re-renders)
  useEffect(() => {
    if (phase !== 'playing') return;
    const endAt = Date.now() + MATCH_DURATION_SEC * 1000;
    const t = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((endAt - Date.now()) / 1000));
      setTimeLeft(rem);
      if (rem <= 0) {
        window.clearInterval(t);
        void finishMatch();
      }
    }, 250);
    return () => window.clearInterval(t);
  }, [phase, finishMatch]);

  // Rival AI promo launches (hidden score, visible rival active offer)
  useEffect(() => {
    if (phase !== 'playing') return;
    const powerRatio = target.totalPower / Math.max(1, playerPower);
    const intervalMs = Math.max(
      2000,
      Math.min(3400, Math.round(2700 / Math.max(0.75, Math.min(1.35, powerRatio)))),
    );
    const t = window.setInterval(() => {
      const pick = PROMO_CAMPAIGNS[Math.floor(Math.random() * PROMO_CAMPAIGNS.length)];
      activeRivalIdRef.current = pick.id;
      setActiveRivalOffer(pick);
      const gain =
        pick.minPull + Math.floor(Math.random() * (pick.maxPull - pick.minPull + 1));
      rivalFansRef.current += gain;
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [phase, target.totalPower, playerPower]);

  const handleLaunchCampaign = (campaign: PromoCampaign) => {
    if (phase !== 'playing') return;
    const now = Date.now();
    if ((cooldowns[campaign.id] ?? 0) > now) return;

    setCooldowns((prev) => ({ ...prev, [campaign.id]: now + campaign.cooldownMs }));
    setActivePlayerOffer(campaign);
    usedTacticsRef.current.push(campaign.id);

    let gain =
      campaign.minPull + Math.floor(Math.random() * (campaign.maxPull - campaign.minPull + 1));
    // Hidden counter bonus when countering rival's active campaign
    if (campaign.counters && activeRivalIdRef.current === campaign.counters) {
      gain += 3;
    }
    playerFansRef.current += gain;
  };

  const timerPct = Math.max(0, Math.min(100, (timeLeft / MATCH_DURATION_SEC) * 100));

  return (
    <div className="space-y-3">
      {/* Clean Header: Matchup + Countdown Bar (Score hidden until end!) */}
      <div className="rounded-2xl border border-white/10 bg-slate-950/90 p-3.5 shadow-xl">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="min-w-0 text-right">
            <div className="truncate text-xs sm:text-sm font-black text-cyan-300">
              {playerName}
            </div>
            <div className="text-[10px] font-bold text-slate-400">
              {playerGovName} • قوة {formatNumber(playerPower)}
            </div>
          </div>

          <div className="flex flex-col items-center">
            <span
              className={`rounded-full border px-3 py-1 text-xs font-black tabular-nums ${
                timeLeft <= 5 && phase === 'playing'
                  ? 'border-rose-400 bg-rose-500/30 text-rose-100 animate-pulse'
                  : 'border-amber-400/50 bg-amber-500/20 text-amber-200'
              }`}
            >
              {phase === 'playing' ? `⏱ ${timeLeft}ث` : phase === 'resolving' ? '...' : 'انتهت'}
            </span>
          </div>

          <div className="min-w-0 text-left">
            <div className="truncate text-xs sm:text-sm font-black text-amber-300">
              {target.username}
            </div>
            <div className="text-[10px] font-bold text-slate-400">
              {rivalGovName} • قوة {formatNumber(target.totalPower)}
            </div>
          </div>
        </div>

        {phase === 'playing' && (
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full transition-all duration-300 ${
                timeLeft <= 5
                  ? 'bg-gradient-to-l from-rose-500 to-amber-400'
                  : 'bg-gradient-to-l from-amber-400 to-cyan-400'
              }`}
              style={{ width: `${timerPct}%` }}
            />
          </div>
        )}
      </div>

      {/* LIVE CAMPAIGN STAGE (No scores, no +3 popups!) */}
      {phase === 'playing' && (
        <div className="space-y-3">
          {/* Active Promos Comparison */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl border border-cyan-400/30 bg-slate-950/80 p-3 text-center">
              <div className="text-[10px] font-bold text-cyan-300">عرضك الحالي</div>
              {activePlayerOffer ? (
                <div className="mt-1.5 flex items-center justify-center gap-2">
                  <span className="text-2xl">{activePlayerOffer.icon}</span>
                  <span className="text-xs font-black text-white">{activePlayerOffer.labelAr}</span>
                </div>
              ) : (
                <div className="mt-2 text-xs font-bold text-slate-500">اختر عرضاً للبدء</div>
              )}
            </div>

            <div className="rounded-2xl border border-rose-400/30 bg-slate-950/80 p-3 text-center">
              <div className="text-[10px] font-bold text-rose-300">عرض المنافس</div>
              {activeRivalOffer ? (
                <div className="mt-1.5 flex items-center justify-center gap-2">
                  <span className="text-2xl">{activeRivalOffer.icon}</span>
                  <span className="text-xs font-black text-white">{activeRivalOffer.labelAr}</span>
                </div>
              ) : (
                <div className="mt-2 text-xs font-bold text-slate-500">بيجهّز عرضه...</div>
              )}
            </div>
          </div>

          {/* 4 Clean Promo Buttons (No numbers revealed!) */}
          <div className="grid grid-cols-2 gap-2.5">
            {PROMO_CAMPAIGNS.map((camp) => {
              const readyAt = cooldowns[camp.id] ?? 0;
              const remMs = Math.max(0, readyAt - nowMs);
              const onCd = remMs > 0;
              const cdPct = onCd ? Math.min(100, (remMs / camp.cooldownMs) * 100) : 0;

              return (
                <button
                  key={camp.id}
                  type="button"
                  disabled={onCd}
                  onClick={() => handleLaunchCampaign(camp)}
                  className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br p-3.5 text-right transition active:scale-95 disabled:opacity-65 ${camp.accent}`}
                >
                  {onCd && (
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 bg-slate-950/70"
                      style={{ width: `${cdPct}%` }}
                    />
                  )}
                  <div className="relative flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-2xl">{camp.icon}</span>
                      <div>
                        <div className="text-xs sm:text-sm font-black text-white">
                          {camp.labelAr}
                        </div>
                        <div className="text-[10px] font-bold text-slate-300">
                          {camp.tagAr}
                        </div>
                      </div>
                    </div>
                    {onCd && (
                      <span className="text-xs font-black text-amber-200 tabular-nums">
                        {(remMs / 1000).toFixed(1)}ث
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* RESOLVING */}
      {phase === 'resolving' && (
        <div className="rounded-2xl border border-amber-400/30 bg-slate-950/80 p-8 text-center space-y-2">
          <Sparkles className="h-7 w-7 text-amber-400 mx-auto animate-spin" />
          <div className="text-sm font-black text-white">جاري فرز النتيجة...</div>
        </div>
      )}

      {/* FINAL RESULT REVEAL */}
      {phase === 'result' && raidResult && (
        <div
          className={`rounded-3xl border-2 p-5 text-center space-y-4 animate-pop-in shadow-2xl ${
            raidResult.won
              ? 'border-amber-400 bg-gradient-to-b from-amber-500/20 via-emerald-950/65 to-slate-950'
              : 'border-rose-500/70 bg-gradient-to-b from-rose-950/75 via-slate-950 to-slate-950'
          }`}
        >
          <div className="space-y-1.5">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/20 bg-slate-950/70 text-3xl shadow-lg">
              {raidResult.won ? '🏆' : '😤'}
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-white">
              {raidResult.won ? 'فوز! 🏆' : 'خسارة 😤'}
            </h3>
            <div className="inline-flex items-center gap-2 rounded-full bg-slate-900/80 border border-white/10 px-3.5 py-1 text-xs font-black text-slate-200">
              <Flame className="h-3.5 w-3.5 text-amber-400" />
              النتيجة: {finalScores.player} — {finalScores.rival}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-slate-950/85 border border-amber-400/40 px-3 py-2.5">
              <div className="text-[10px] font-bold text-slate-400">الغنائم</div>
              <div className="mt-0.5 text-base font-black text-amber-300 flex items-center justify-center gap-1">
                <Coins className="h-4 w-4" />
                +{formatNumber(raidResult.lootCoins)} ج
              </div>
            </div>
            <div className="rounded-2xl bg-slate-950/85 border border-yellow-400/40 px-3 py-2.5">
              <div className="text-[10px] font-bold text-slate-400">الكؤوس</div>
              <div
                className={`mt-0.5 text-base font-black flex items-center justify-center gap-1 ${
                  raidResult.trophiesDelta >= 0 ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                <Trophy className="h-4 w-4" />
                {raidResult.trophiesDelta >= 0
                  ? `+${raidResult.trophiesDelta}`
                  : raidResult.trophiesDelta}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onReturnToLobby}
              className="clash-btn-gold rounded-2xl py-2.5 text-xs sm:text-sm font-black text-slate-950"
            >
              تحدي تاني
            </button>
            <button
              type="button"
              onClick={onReturnToCafe}
              className="rounded-2xl border border-white/15 bg-slate-800/90 py-2.5 text-xs sm:text-sm font-black text-white hover:bg-slate-700/90 transition"
            >
              رجوع للقهوة
            </button>
          </div>
        </div>
      )}

      {/* ERROR FALLBACK */}
      {phase === 'error' && (
        <div className="rounded-2xl border border-rose-500/50 bg-rose-950/60 p-4 text-center space-y-3">
          <div className="flex items-center justify-center gap-2 text-rose-200 font-black text-sm">
            <Shield className="h-5 w-5" />
            <span>تعذر إتمام التحدي</span>
          </div>
          <p className="text-xs font-bold text-rose-100/90">{errorMsg}</p>
          <button
            type="button"
            onClick={onReturnToLobby}
            className="clash-btn-crimson w-full rounded-xl py-2.5 text-xs font-black text-white"
          >
            رجوع للقائمة
          </button>
        </div>
      )}
    </div>
  );
};
