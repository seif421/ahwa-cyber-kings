import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Coins,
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
import type {
  PvpRaidResponse,
  PvpRaidStrategy,
  PvpTarget,
  PvpTargetsResponse,
} from '@shared/types';
import { ApiClientError, apiClient } from '../api/client';
import { useGameStore } from '../store/useGameStore';
import { formatDurationAr, formatNumber, getRemainingSec } from '../utils/format';

interface BattleLine {
  timeSec: number;
  textAr: string;
  side: 'attacker' | 'defender' | 'neutral';
}

function buildPlayByPlayLines(
  attackerName: string,
  target: PvpTarget,
  result: PvpRaidResponse,
  strategy: PvpRaidStrategy,
): BattleLine[] {
  const govName = GOVERNORATES_MAP[target.governorate]?.nameAr ?? target.governorate;
  const opening =
    strategy === 'esports_rush'
      ? `⚡ كابتن تامر أطلق هجوم السايبر السريع بأقصى فريمات ضد "${target.username}"!`
      : strategy === 'ahwa_charm'
        ? `☕ بلية وعبده ولعة خطفوا زباين "${target.username}" بأحلى شاي وتفاحتين!`
        : `⚔️ بدأت المواجهة الشاملة بين "${attackerName}" و"${target.username}" (${govName})!`;

  return [
    { timeSec: 0, textAr: opening, side: 'neutral' },
    {
      timeSec: 1.1,
      textAr: `🎮 جولة البلايستيشن والـ PC: قوتك ${formatNumber(result.attackerPower)} في مواجهة ${formatNumber(result.defenderPower)}!`,
      side: result.attackerPower >= result.defenderPower ? 'attacker' : 'defender',
    },
    {
      timeSec: 2.3,
      textAr: result.won
        ? '🔥 كريم فيفا وشادي فريمات قلبوا الطاولة وحسموا الراند الحاسم!'
        : '🛡️ دفاعات القهوة المنافسة صمدت قدام الهجمة وصدّت المحاولة!',
      side: result.won ? 'attacker' : 'defender',
    },
    {
      timeSec: 3.6,
      textAr: result.won
        ? `💰 المعلم حنفي بيلمّ الغنيمة (+${formatNumber(result.lootCoins)} جنيه) وسط هتاف المحافظة!`
        : '☕ رجعنا القهوة نتعلم من الجولة — طوّر أجهزة السايبر وارجع أقوى!',
      side: result.won ? 'attacker' : 'defender',
    },
    {
      timeSec: 4.8,
      textAr: result.summaryAr || (result.won ? '🏆 انتصار ساحق في تحدي المحافظات!' : 'انتهت المواجهة لصالح المنافس'),
      side: result.won ? 'attacker' : 'defender',
    },
  ];
}

const STRATEGIES: Array<{ id: PvpRaidStrategy; labelAr: string; hintAr: string }> = [
  { id: 'balanced', labelAr: 'تكتيك متوازن', hintAr: 'سايبر + قهوة' },
  { id: 'esports_rush', labelAr: 'هجوم سايبر ⚡', hintAr: 'قوة الأجهزة' },
  { id: 'ahwa_charm', labelAr: 'سحر القهوة ☕', hintAr: 'قوة المزاج' },
];

export const PvpModal: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const closeModal = useGameStore((s) => s.closeModal);
  const player = useGameStore((s) => s.player);
  const computed = useGameStore((s) => s.computed);
  const applyGameState = useGameStore((s) => s.applyGameState);
  const pushToast = useGameStore((s) => s.pushToast);
  const serverTimeOffsetMs = useGameStore((s) => s.serverTimeOffsetMs);
  useGameStore((s) => s.tickMs);

  const [data, setData] = useState<PvpTargetsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [strategy, setStrategy] = useState<PvpRaidStrategy>('balanced');

  // Active animated 5-second battle state
  const [raidingTarget, setRaidingTarget] = useState<PvpTarget | null>(null);
  const [raidResult, setRaidResult] = useState<PvpRaidResponse | null>(null);
  const [battleLines, setBattleLines] = useState<BattleLine[]>([]);
  const [visibleLinesCount, setVisibleLinesCount] = useState(0);
  const [battleProgress, setBattleProgress] = useState(0);
  const [battleFinished, setBattleFinished] = useState(false);

  const timersRef = useRef<number[]>([]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
      window.clearInterval(id);
    }
    timersRef.current = [];
  }, []);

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
      clearTimers();
      setRaidingTarget(null);
      setRaidResult(null);
      setBattleFinished(false);
    }
    return () => clearTimers();
  }, [activeModal, loadTargets, clearTimers]);

  if (activeModal !== 'pvp' || !player || !computed) return null;

  const cooldownSec = getRemainingSec(data?.raidCooldownEndsAt, serverTimeOffsetMs);

  async function handleStartRaid(target: PvpTarget) {
    if (raidingTarget || cooldownSec > 0) return;
    if (data && data.dailyRaidsRemaining <= 0) {
      pushToast('استنفدت تحدياتك اليومية — ارجع بكرة لجولة جديدة!', 'info');
      return;
    }

    setErrorMsg(null);
    setRaidingTarget(target);
    setRaidResult(null);
    setBattleFinished(false);
    setBattleProgress(5);
    setVisibleLinesCount(1);
    setBattleLines([
      {
        timeSec: 0,
        textAr: `⚔️ جاري الاشتباك مع "${target.username}"... استعد!`,
        side: 'neutral',
      },
    ]);

    try {
      const res = await apiClient.launchPvpRaid({
        targetPlayerId: target.playerId,
        strategy,
      });

      const lines = buildPlayByPlayLines(player!.username, target, res, strategy);
      setRaidResult(res);
      setBattleLines(lines);
      setVisibleLinesCount(1);

      // Smooth 5-second progress bar & play-by-play reveal
      const startedAt = Date.now();
      const totalMs = 5000;
      const intervalId = window.setInterval(() => {
        const elapsed = Date.now() - startedAt;
        const pct = Math.min(100, Math.round((elapsed / totalMs) * 100));
        setBattleProgress(pct);
      }, 80);
      timersRef.current.push(intervalId);

      lines.forEach((line, idx) => {
        if (idx === 0) return;
        const tId = window.setTimeout(() => {
          setVisibleLinesCount(idx + 1);
        }, Math.round(line.timeSec * 1000));
        timersRef.current.push(tId);
      });

      const doneId = window.setTimeout(() => {
        window.clearInterval(intervalId);
        setBattleProgress(100);
        setVisibleLinesCount(lines.length);
        setBattleFinished(true);
        applyGameState(res.state);
        pushToast(
          res.won
            ? `انتصرت على ${target.username}! +${formatNumber(res.lootCoins)} جنيه 🏆`
            : `خسرت الجولة قدام ${target.username} (${res.trophiesDelta} كأس)`,
          res.won ? 'reward' : 'info',
        );
      }, totalMs);
      timersRef.current.push(doneId);
    } catch (err) {
      clearTimers();
      setRaidingTarget(null);
      setRaidResult(null);
      setErrorMsg(
        err instanceof ApiClientError ? err.messageAr : 'تعذر بدء التحدي حالياً',
      );
    }
  }

  function closeBattleView() {
    clearTimers();
    setRaidingTarget(null);
    setRaidResult(null);
    setBattleFinished(false);
    void loadTargets();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={() => {
        if (!raidingTarget || battleFinished) closeModal();
      }}
    >
      <div
        className="glass-panel flex max-h-[90vh] w-full max-w-xl flex-col rounded-t-3xl sm:rounded-3xl border border-rose-500/40 shadow-2xl animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Swords className="h-5 w-5 text-rose-400" />
              <span>تحدي السايبر والقهوة (PvP)</span>
            </h2>
            <p className="text-[11px] font-semibold text-slate-400">
              قوتك الإجمالية: <span className="text-cyan-300 font-black">{formatNumber(computed.totalPower)}</span> • كؤوسك:{' '}
              <span className="text-yellow-300 font-black">{formatNumber(player.trophies)}</span>
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {!raidingTarget && (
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
              disabled={Boolean(raidingTarget && !battleFinished)}
              className="rounded-xl bg-slate-800/80 p-2 text-slate-300 hover:text-white disabled:opacity-40"
              aria-label="إغلاق"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Animated 5-Second Battle Sequence */}
        {raidingTarget ? (
          <div className="custom-scroll flex-1 overflow-y-auto p-4 space-y-4">
            {/* VS Header */}
            <div className="rounded-2xl border border-rose-500/35 bg-gradient-to-l from-rose-950/60 via-slate-900 to-cyan-950/60 p-4">
              <div className="grid grid-cols-3 items-center gap-2 text-center">
                <div>
                  <div className="text-xs font-black text-cyan-300 truncate">{player.username}</div>
                  <div className="mt-0.5 text-[11px] font-bold text-slate-300">
                    قوة {formatNumber(raidResult?.attackerPower ?? computed.totalPower)}
                  </div>
                </div>
                <div className="flex flex-col items-center">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-rose-500/25 border border-rose-400/60 text-rose-300 animate-pulse">
                    <Swords className="h-5 w-5" />
                  </div>
                  <span className="mt-1 text-[10px] font-black text-amber-300">
                    {battleFinished ? 'انتهت المعركة' : 'مواجهة مباشرة'}
                  </span>
                </div>
                <div>
                  <div className="text-xs font-black text-amber-300 truncate">
                    {raidingTarget.username}
                  </div>
                  <div className="mt-0.5 text-[11px] font-bold text-slate-300">
                    قوة {formatNumber(raidResult?.defenderPower ?? raidingTarget.totalPower)}
                  </div>
                </div>
              </div>

              {/* 5s Progress Bar */}
              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-l from-amber-400 via-rose-500 to-cyan-400 transition-all duration-100"
                  style={{ width: `${battleProgress}%` }}
                />
              </div>
            </div>

            {/* Play-by-play Live Feed */}
            <div className="space-y-2">
              {battleLines.slice(0, visibleLinesCount).map((line, i) => (
                <div
                  key={i}
                  className={`rounded-2xl border px-3.5 py-2.5 text-xs sm:text-sm font-bold animate-pop-in ${
                    line.side === 'attacker'
                      ? 'border-emerald-400/40 bg-emerald-950/50 text-emerald-100'
                      : line.side === 'defender'
                        ? 'border-rose-400/40 bg-rose-950/50 text-rose-100'
                        : 'border-amber-400/40 bg-slate-900/90 text-amber-100'
                  }`}
                >
                  {line.textAr}
                </div>
              ))}
            </div>

            {/* Final Result Banner */}
            {battleFinished && raidResult && (
              <div
                className={`rounded-3xl border-2 p-4 text-center animate-pop-in ${
                  raidResult.won
                    ? 'border-amber-400 bg-gradient-to-b from-amber-500/20 to-emerald-950/70'
                    : 'border-rose-500/70 bg-gradient-to-b from-rose-950/70 to-slate-950'
                }`}
              >
                <div className="text-2xl font-black text-white">
                  {raidResult.won ? '🏆 انتصار ساحق يا معلم!' : '😤 الجولة دي راحت عليهم!'}
                </div>
                <p className="mt-1 text-xs font-bold text-slate-200">{raidResult.summaryAr}</p>

                <div className="mt-3 flex items-center justify-center gap-3">
                  <div className="rounded-2xl bg-slate-950/80 border border-amber-400/40 px-4 py-2">
                    <div className="text-[10px] font-bold text-slate-400">غنائم الفلوس</div>
                    <div className="text-base font-black text-amber-300 flex items-center justify-center gap-1">
                      <Coins className="h-4 w-4" />+{formatNumber(raidResult.lootCoins)}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-slate-950/80 border border-yellow-400/40 px-4 py-2">
                    <div className="text-[10px] font-bold text-slate-400">الكؤوس</div>
                    <div
                      className={`text-base font-black flex items-center justify-center gap-1 ${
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

                <button
                  type="button"
                  onClick={closeBattleView}
                  className="mt-4 w-full clash-btn-gold rounded-2xl py-2.5 text-sm font-black text-slate-950"
                >
                  العودة لقائمة المنافسين
                </button>
              </div>
            )}
          </div>
        ) : (
          /* Rival Targets List */
          <div className="custom-scroll flex-1 overflow-y-auto p-4 space-y-3">
            {/* Status Strip & Strategy Picker */}
            <div className="rounded-2xl bg-slate-950/70 border border-white/10 p-3 space-y-2.5">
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
                    جاهز للهجوم الآن!
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {STRATEGIES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setStrategy(st.id)}
                    className={`rounded-xl border px-2 py-1.5 text-center transition ${
                      strategy === st.id
                        ? 'border-amber-400 bg-amber-500/20 text-white'
                        : 'border-white/10 bg-slate-900/70 text-slate-400 hover:text-white'
                    }`}
                  >
                    <div className="text-[11px] font-black">{st.labelAr}</div>
                    <div className="text-[9px] font-semibold opacity-80">{st.hintAr}</div>
                  </button>
                ))}
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs font-bold text-rose-200">
                {errorMsg}
              </div>
            )}

            {loading && !data ? (
              <div className="py-10 text-center text-sm font-bold text-slate-400">
                جاري البحث عن قهاوي وسايبرات منافسة...
              </div>
            ) : data && data.targets.length === 0 ? (
              <div className="py-10 text-center text-sm font-bold text-slate-400">
                لا يوجد منافسين متاحين حالياً — اضغط تحديث بعد لحظات
              </div>
            ) : (
              data?.targets.map((target) => {
                const gov = GOVERNORATES_MAP[target.governorate];
                const advantage = computed.totalPower >= target.totalPower;
                return (
                  <div
                    key={target.playerId}
                    className="rounded-2xl border border-white/10 bg-slate-900/85 p-3.5 hover:border-rose-400/40 transition"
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
                          className={`rounded-lg px-2 py-0.5 text-[10px] font-black ${
                            advantage
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {advantage ? 'فرصتك أعلى ✓' : 'منافس قوي 🔥'}
                        </div>
                        <div className="mt-1 text-xs font-black text-amber-300">
                          غنيمة ~{formatNumber(target.estimatedLootCoins)} ج
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                      <div className="flex items-center gap-3 text-[11px] font-bold text-slate-300">
                        <span className="flex items-center gap-1 text-cyan-300">
                          <Zap className="h-3.5 w-3.5" />
                          {formatNumber(target.esportsPower)}
                        </span>
                        <span className="flex items-center gap-1 text-amber-300">
                          <Flame className="h-3.5 w-3.5" />
                          {formatNumber(target.vibe)}
                        </span>
                        <span className="text-white">القوة: {formatNumber(target.totalPower)}</span>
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
                          onClick={() => void handleStartRaid(target)}
                          className="clash-btn-crimson inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black text-white disabled:opacity-45"
                        >
                          <Swords className="h-3.5 w-3.5" />
                          <span>ابدأ التحدي</span>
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
