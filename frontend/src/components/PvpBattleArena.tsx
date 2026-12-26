import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Coins,
  Flame,
  Shield,
  Sparkles,
  Trophy,
  Users,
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

interface PromoOffer {
  id: string;
  labelAr: string;
  icon: string;
  pullCount: number;
  cooldownMs: number;
  stunsRivalMs?: number;
  accent: string;
}

interface StreetVip {
  id: number;
  icon: string;
  xPct: number;
  yPct: number;
  bonus: number;
}

const MATCH_DURATION_SEC = 25;

const PROMO_OFFERS: PromoOffer[] = [
  {
    id: 'free_tea',
    labelAr: 'شاي ببلاش',
    icon: '☕',
    pullCount: 2,
    cooldownMs: 2000,
    accent: 'from-amber-500/30 to-orange-900/50 border-amber-400/60 text-amber-100',
  },
  {
    id: 'ps5_half',
    labelAr: 'PS5 بنص التمن',
    icon: '🎮',
    pullCount: 3,
    cooldownMs: 3200,
    accent: 'from-cyan-500/30 to-blue-950/60 border-cyan-400/60 text-cyan-100',
  },
  {
    id: 'vip_shisha',
    labelAr: 'تفاحتين VIP',
    icon: '💨',
    pullCount: 4,
    cooldownMs: 4200,
    accent: 'from-rose-500/30 to-amber-950/60 border-rose-400/60 text-rose-100',
  },
  {
    id: 'muallem_deal',
    labelAr: 'عرض المعلم 50%',
    icon: '🔥',
    pullCount: 7,
    cooldownMs: 7000,
    stunsRivalMs: 2200,
    accent: 'from-fuchsia-500/35 to-purple-950/65 border-fuchsia-400/70 text-fuchsia-100',
  },
];

const VIP_ICONS = ['👑', '☕', '🎮', '⚽', '🎧'];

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
  const [playerFans, setPlayerFans] = useState<number>(0);
  const [rivalFans, setRivalFans] = useState<number>(0);
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [streetVips, setStreetVips] = useState<StreetVip[]>([]);
  const [rivalStunnedUntil, setRivalStunnedUntil] = useState<number>(0);
  const [lastBurst, setLastBurst] = useState<{ id: number; text: string; side: 'player' | 'rival' } | null>(null);
  const [raidResult, setRaidResult] = useState<PvpRaidResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const playerFansRef = useRef(0);
  const rivalFansRef = useRef(0);
  const usedTacticsRef = useRef<string[]>([]);
  const resolvedOnceRef = useRef(false);
  const vipIdRef = useRef(1);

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
    const diff = pFans - rFans;
    // Map Promo War performance into server tacticalBonus (-12 to +25)
    const tacticalBonus = Math.max(-12, Math.min(25, Math.round(diff * 1.6)));

    try {
      const res = await onResolveBattle({
        strategy: 'balanced',
        tacticalBonus,
        tactics: usedTacticsRef.current.slice(-6),
      });
      setRaidResult(res);
      setPhase('result');
      onBattleFinished?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إتمام التحدي');
      setPhase('error');
    }
  }, [onResolveBattle, onBattleFinished]);

  // Smooth 100ms UI clock for cooldown bars
  useEffect(() => {
    if (phase !== 'playing') return;
    const t = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(t);
  }, [phase]);

  // 1-second match countdown
  useEffect(() => {
    if (phase !== 'playing') return;
    const t = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(t);
          void finishMatch();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [phase, finishMatch]);

  // Rival AI promo ticks (scales slightly with rival power)
  useEffect(() => {
    if (phase !== 'playing') return;
    const powerRatio = target.totalPower / Math.max(1, playerPower);
    const intervalMs = Math.max(1600, Math.min(3200, Math.round(2500 / Math.max(0.7, Math.min(1.4, powerRatio)))));
    const t = window.setInterval(() => {
      if (Date.now() < rivalStunnedUntil) return;
      const pull = Math.random() < 0.25 ? 4 : Math.random() < 0.6 ? 3 : 2;
      rivalFansRef.current += pull;
      setRivalFans(rivalFansRef.current);
      setLastBurst({ id: Date.now(), text: `+${pull}`, side: 'rival' });
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [phase, target.totalPower, playerPower, rivalStunnedUntil]);

  // Spawn clickable golden VIP customers on the street every 3.2s
  useEffect(() => {
    if (phase !== 'playing') return;
    const t = window.setInterval(() => {
      const id = vipIdRef.current++;
      const vip: StreetVip = {
        id,
        icon: VIP_ICONS[id % VIP_ICONS.length],
        xPct: 14 + Math.floor(Math.random() * 72),
        yPct: 18 + Math.floor(Math.random() * 60),
        bonus: 3,
      };
      setStreetVips((prev) => [...prev.slice(-2), vip]);
      window.setTimeout(() => {
        setStreetVips((prev) => prev.filter((v) => v.id !== id));
      }, 2800);
    }, 3200);
    return () => window.clearInterval(t);
  }, [phase]);

  const handleFireOffer = (offer: PromoOffer) => {
    if (phase !== 'playing') return;
    const now = Date.now();
    if ((cooldowns[offer.id] ?? 0) > now) return;

    setCooldowns((prev) => ({ ...prev, [offer.id]: now + offer.cooldownMs }));
    playerFansRef.current += offer.pullCount;
    setPlayerFans(playerFansRef.current);
    usedTacticsRef.current.push(offer.id);
    setLastBurst({ id: now, text: `+${offer.pullCount}`, side: 'player' });

    if (offer.stunsRivalMs) {
      setRivalStunnedUntil(now + offer.stunsRivalMs);
    }
  };

  const handleCatchVip = (vip: StreetVip) => {
    if (phase !== 'playing') return;
    setStreetVips((prev) => prev.filter((v) => v.id !== vip.id));
    playerFansRef.current += vip.bonus;
    setPlayerFans(playerFansRef.current);
    setLastBurst({ id: Date.now(), text: `+${vip.bonus} VIP`, side: 'player' });
  };

  const totalFans = Math.max(1, playerFans + rivalFans);
  const playerSharePct =
    playerFans === 0 && rivalFans === 0
      ? 50
      : Math.max(12, Math.min(88, Math.round((playerFans / totalFans) * 100)));

  const isRivalStunned = useMemo(() => nowMs < rivalStunnedUntil, [nowMs, rivalStunnedUntil]);

  return (
    <div className="space-y-3">
      {/* Top Scoreboard & Crowd Tug-of-War */}
      <div className="rounded-2xl border border-white/10 bg-slate-950/90 p-3.5 shadow-xl">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          {/* Player */}
          <div className="min-w-0 text-right">
            <div className="truncate text-xs sm:text-sm font-black text-cyan-300">
              {playerName}
            </div>
            <div className="text-[10px] font-bold text-slate-400">
              {playerGovName} • قوة {formatNumber(playerPower)}
            </div>
          </div>

          {/* Center Score & Timer */}
          <div className="flex flex-col items-center">
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-black tabular-nums ${
                timeLeft <= 5 && phase === 'playing'
                  ? 'border-rose-400 bg-rose-500/30 text-rose-100 animate-pulse'
                  : 'border-amber-400/50 bg-amber-500/20 text-amber-200'
              }`}
            >
              {phase === 'playing' ? `⏱ ${timeLeft}ث` : phase === 'resolving' ? '...' : 'انتهت'}
            </span>
            <div className="mt-1 flex items-center gap-2 text-lg font-black tabular-nums">
              <span className="text-cyan-300">{playerFans}</span>
              <Users className="h-4 w-4 text-amber-400" />
              <span className="text-rose-400">{rivalFans}</span>
            </div>
          </div>

          {/* Rival */}
          <div className="min-w-0 text-left">
            <div className="truncate text-xs sm:text-sm font-black text-amber-300">
              {target.username}
            </div>
            <div className="text-[10px] font-bold text-slate-400">
              {rivalGovName} • قوة {formatNumber(target.totalPower)}
            </div>
          </div>
        </div>

        {/* Tug-of-War Crowd Bar */}
        <div className="mt-3">
          <div
            dir="ltr"
            className="relative h-3 w-full overflow-hidden rounded-full border border-white/15 bg-rose-600/80"
          >
            <div
              className="h-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all duration-300"
              style={{ width: `${playerSharePct}%` }}
            />
          </div>
        </div>
      </div>

      {/* LIVE STREET ARENA */}
      {phase === 'playing' && (
        <div className="space-y-3">
          {/* Interactive Street Zone (Catch VIPs!) */}
          <div className="relative h-36 sm:h-40 w-full overflow-hidden rounded-2xl border border-amber-400/25 bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900">
            <div className="pointer-events-none absolute inset-x-0 top-2 flex items-center justify-between px-3 text-[10px] font-black">
              <span className="text-cyan-300">← محلك</span>
              <span className="text-amber-300/80">اضغط على الزباين الـ VIP!</span>
              <span className="text-rose-300">المنافس →</span>
            </div>

            {isRivalStunned && (
              <div className="pointer-events-none absolute left-3 bottom-2 rounded-full bg-fuchsia-500/30 border border-fuchsia-400/60 px-2.5 py-0.5 text-[10px] font-black text-fuchsia-200 animate-pulse">
                ⚡ المنافس متوقف!
              </div>
            )}

            {lastBurst && (
              <div
                key={lastBurst.id}
                className={`pointer-events-none absolute bottom-2 right-3 rounded-full px-2.5 py-0.5 text-xs font-black animate-bounce ${
                  lastBurst.side === 'player'
                    ? 'bg-emerald-500/25 text-emerald-300'
                    : 'bg-rose-500/25 text-rose-300'
                }`}
              >
                {lastBurst.side === 'player' ? `سحبت ${lastBurst.text} زباين!` : `المنافس سحب ${lastBurst.text}`}
              </div>
            )}

            {/* Clickable Street VIPs */}
            {streetVips.map((vip) => (
              <button
                key={vip.id}
                type="button"
                onClick={() => handleCatchVip(vip)}
                style={{ left: `${vip.xPct}%`, top: `${vip.yPct}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 rounded-full border-2 border-amber-300 bg-amber-500/30 px-2.5 py-1.5 text-xs font-black text-white shadow-lg shadow-amber-500/30 animate-bounce active:scale-90 transition"
              >
                <span className="text-base">{vip.icon}</span>
                <span>+{vip.bonus}</span>
              </button>
            ))}
          </div>

          {/* 4 Fast Promo Buttons */}
          <div className="grid grid-cols-2 gap-2.5">
            {PROMO_OFFERS.map((offer) => {
              const readyAt = cooldowns[offer.id] ?? 0;
              const remMs = Math.max(0, readyAt - nowMs);
              const onCd = remMs > 0;
              const cdPct = onCd ? Math.min(100, (remMs / offer.cooldownMs) * 100) : 0;

              return (
                <button
                  key={offer.id}
                  type="button"
                  disabled={onCd}
                  onClick={() => handleFireOffer(offer)}
                  className={`relative overflow-hidden rounded-2xl border bg-gradient-to-br p-3 text-right transition active:scale-95 disabled:opacity-65 ${offer.accent}`}
                >
                  {onCd && (
                    <div
                      className="pointer-events-none absolute inset-y-0 left-0 bg-slate-950/65"
                      style={{ width: `${cdPct}%` }}
                    />
                  )}
                  <div className="relative flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">{offer.icon}</span>
                      <div>
                        <div className="text-xs sm:text-sm font-black text-white">
                          {offer.labelAr}
                        </div>
                        <div className="text-[10px] font-bold text-emerald-300">
                          +{offer.pullCount} زباين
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
          <div className="text-sm font-black text-white">جاري حساب النتيجة...</div>
        </div>
      )}

      {/* RESULT SCREEN (Short & Clean) */}
      {phase === 'result' && raidResult && (
        <div
          className={`rounded-3xl border-2 p-5 text-center space-y-4 animate-pop-in shadow-2xl ${
            raidResult.won
              ? 'border-amber-400 bg-gradient-to-b from-amber-500/20 via-emerald-950/65 to-slate-950'
              : 'border-rose-500/70 bg-gradient-to-b from-rose-950/75 via-slate-950 to-slate-950'
          }`}
        >
          <div className="space-y-1">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/20 bg-slate-950/70 text-3xl shadow-lg">
              {raidResult.won ? '🏆' : '😤'}
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-white">
              {raidResult.won ? 'فوز! 🏆' : 'خسارة 😤'}
            </h3>
            <div className="inline-flex items-center gap-2 rounded-full bg-slate-900/80 border border-white/10 px-3 py-1 text-xs font-black text-slate-200">
              <Flame className="h-3.5 w-3.5 text-amber-400" />
              زباينك {playerFans} — {rivalFans} المنافس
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
