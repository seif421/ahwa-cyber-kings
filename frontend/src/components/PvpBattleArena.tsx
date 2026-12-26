import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Cpu,
  Flame,
  Gamepad2,
  Mic,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  XCircle,
  Zap,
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

type AhwaTacticId = 'mint_tea' | 'double_apple' | 'backgammon_trap';
type EsportsTacticId = 'fifa_rush' | 'zero_ping_def' | 'rtx_overclock';
type SurgeTier = 'critical' | 'great' | 'good' | 'miss';
type RoundOutcome = 'win' | 'loss' | 'draw';

interface TacticalCard<T extends string> {
  id: T;
  titleAr: string;
  roleAr: string;
  icon: string;
  bonusLabelAr: string;
  beats: T;
  beatsLabelAr: string;
  accentClass: string;
}

const PVP_CHOICE_TIMER_SEC = 15;

const AHWA_CARDS: TacticalCard<AhwaTacticId>[] = [
  {
    id: 'mint_tea',
    titleAr: 'شاي بالنعناع مخصوص',
    roleAr: 'ثبات ومزاج',
    icon: '🍵',
    bonusLabelAr: '+ثبات الأجواء',
    beats: 'backgammon_trap',
    beatsLabelAr: 'يهزم الطاولة',
    accentClass: 'from-emerald-500/25 to-teal-950/70 border-emerald-400/50 hover:border-emerald-300',
  },
  {
    id: 'double_apple',
    titleAr: 'شيشة تفاحتين فاخر',
    roleAr: 'هجوم أجواء',
    icon: '💨',
    bonusLabelAr: '+دخان وحماس',
    beats: 'mint_tea',
    beatsLabelAr: 'تهزم الشاي',
    accentClass: 'from-amber-500/25 to-orange-950/70 border-amber-400/50 hover:border-amber-300',
  },
  {
    id: 'backgammon_trap',
    titleAr: 'دور طاولة محبوسة',
    roleAr: 'مفاجأة تكتيكية',
    icon: '🎲',
    bonusLabelAr: '+قلب الطاولة',
    beats: 'double_apple',
    beatsLabelAr: 'تهزم الشيشة',
    accentClass: 'from-violet-500/25 to-indigo-950/70 border-violet-400/50 hover:border-violet-300',
  },
];

const ESPORTS_CARDS: TacticalCard<EsportsTacticId>[] = [
  {
    id: 'fifa_rush',
    titleAr: 'هجوم سريع FIFA/Valorant',
    roleAr: 'ضغط هجومي',
    icon: '⚡',
    bonusLabelAr: '+سرعة فريمات',
    beats: 'rtx_overclock',
    beatsLabelAr: 'يهزم الأوفركلوك',
    accentClass: 'from-rose-500/25 to-pink-950/70 border-rose-400/50 hover:border-rose-300',
  },
  {
    id: 'zero_ping_def',
    titleAr: 'فايبر زيرو-بنج دفاعي',
    roleAr: 'دفاع فولاذي',
    icon: '🛡️',
    bonusLabelAr: '+بنج 8ms ثابت',
    beats: 'fifa_rush',
    beatsLabelAr: 'يهزم الهجوم السريع',
    accentClass: 'from-cyan-500/25 to-sky-950/70 border-cyan-400/50 hover:border-cyan-300',
  },
  {
    id: 'rtx_overclock',
    titleAr: 'أوفركلوك RTX أقصى طاقة',
    roleAr: 'قوة خارقة',
    icon: '🔥',
    bonusLabelAr: '+360 FPS نار',
    beats: 'zero_ping_def',
    beatsLabelAr: 'يهزم الدفاع',
    accentClass: 'from-amber-500/25 to-red-950/70 border-amber-400/50 hover:border-amber-300',
  },
];

type BattlePhase =
  | 'round1_pick'
  | 'round1_clash'
  | 'round2_pick'
  | 'round2_clash'
  | 'round3_meter'
  | 'round3_lock'
  | 'resolving'
  | 'result'
  | 'error';

interface RoundRecap {
  round: 1 | 2 | 3;
  titleAr: string;
  outcome: RoundOutcome;
  playerChoiceAr: string;
  rivalChoiceAr: string;
  badgeAr: string;
  bonusDelta: number;
}

interface FeedItem {
  id: string;
  textAr: string;
  side: 'player' | 'rival' | 'neutral';
}

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function evaluateSurgeTier(pos: number): {
  tier: SurgeTier;
  labelAr: string;
  badgeAr: string;
  bonusDelta: number;
  barShift: number;
  outcome: RoundOutcome;
  colorClass: string;
} {
  const dist = Math.abs(pos - 50);
  if (dist <= 7.5) {
    return {
      tier: 'critical',
      labelAr: '🔥 ضربة قاضية! CRITICAL',
      badgeAr: 'ضربة قاضية 🔥',
      bonusDelta: 0.06,
      barShift: 18,
      outcome: 'win',
      colorClass: 'text-amber-300 border-amber-400 bg-amber-500/20',
    };
  }
  if (dist <= 19) {
    return {
      tier: 'great',
      labelAr: '⚡ توقيت ممتاز! GREAT',
      badgeAr: 'توقيت ممتاز ⚡',
      bonusDelta: 0.03,
      barShift: 10,
      outcome: 'win',
      colorClass: 'text-cyan-300 border-cyan-400 bg-cyan-500/20',
    };
  }
  if (dist <= 34) {
    return {
      tier: 'good',
      labelAr: '✓ ضربة جيدة GOOD',
      badgeAr: 'ضربة جيدة ✓',
      bonusDelta: 0.0,
      barShift: 2,
      outcome: 'draw',
      colorClass: 'text-emerald-300 border-emerald-400 bg-emerald-500/20',
    };
  }
  return {
    tier: 'miss',
    labelAr: '💨 توقيت متأخر! MISS',
    badgeAr: 'توقيت متأخر',
    bonusDelta: -0.04,
    barShift: -12,
    outcome: 'loss',
    colorClass: 'text-rose-300 border-rose-400 bg-rose-500/20',
  };
}

export const PvpBattleArena: React.FC<PvpBattleArenaProps> = ({
  playerName,
  playerPower,
  playerVibe,
  playerEsports,
  playerGovernorate,
  target,
  onResolveBattle,
  onBattleFinished,
  onReturnToLobby,
  onReturnToCafe,
}) => {
  // Initial tug-of-war slightly reflects base power ratio (44..56%)
  const initialBar = useMemo(() => {
    const ratio = playerPower / Math.max(1, playerPower + target.totalPower);
    return Math.round(clamp(ratio * 100, 42, 58));
  }, [playerPower, target.totalPower]);

  const [phase, setPhase] = useState<BattlePhase>('round1_pick');
  const [hypeBar, setHypeBar] = useState<number>(initialBar);
  const [playerScore, setPlayerScore] = useState(0);
  const [rivalScore, setRivalScore] = useState(0);
  const [recaps, setRecaps] = useState<RoundRecap[]>([]);
  const [tacticalBonus, setTacticalBonus] = useState(0);
  const [chosenTactics, setChosenTactics] = useState<string[]>([]);

  const [commentary, setCommentary] = useState<string>(
    `أهلاً بكم في تحدي القهوة والسايبر! "${playerName}" ضد "${target.username}" — اختار تكتيك الجولة الأولى!`,
  );
  const [shakeKind, setShakeKind] = useState<'none' | 'hit' | 'crit'>('none');
  const [pickTimer, setPickTimer] = useState<number>(PVP_CHOICE_TIMER_SEC);

  // Round 1 & 2 clash reveal state
  const [r1PlayerCard, setR1PlayerCard] = useState<TacticalCard<AhwaTacticId> | null>(null);
  const [r1RivalCard, setR1RivalCard] = useState<TacticalCard<AhwaTacticId> | null>(null);
  const [r1Banner, setR1Banner] = useState<{ text: string; tone: 'win' | 'loss' | 'draw' } | null>(null);

  const [r2PlayerCard, setR2PlayerCard] = useState<TacticalCard<EsportsTacticId> | null>(null);
  const [r2RivalCard, setR2RivalCard] = useState<TacticalCard<EsportsTacticId> | null>(null);
  const [r2Banner, setR2Banner] = useState<{ text: string; tone: 'win' | 'loss' | 'draw' } | null>(null);
  const [esportsFeed, setEsportsFeed] = useState<FeedItem[]>([]);

  // Round 3 Precision Hype Meter state
  const [meterPos, setMeterPos] = useState<number>(12);
  const meterPosRef = useRef<number>(12);
  const meterDirRef = useRef<1 | -1>(1);
  const meterRafRef = useRef<number | null>(null);
  const meterLockedRef = useRef<boolean>(false);
  const [surgeResult, setSurgeResult] = useState<ReturnType<typeof evaluateSurgeTier> | null>(null);

  // Final server result
  const [raidResult, setRaidResult] = useState<PvpRaidResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const timersRef = useRef<number[]>([]);
  const mountedRef = useRef(true);

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      if (mountedRef.current) fn();
    }, ms);
    timersRef.current.push(id);
    return id;
  }, []);

  const triggerShake = useCallback((kind: 'hit' | 'crit') => {
    setShakeKind(kind);
    schedule(() => setShakeKind('none'), 420);
  }, [schedule]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      if (meterRafRef.current !== null) {
        window.cancelAnimationFrame(meterRafRef.current);
      }
    };
  }, []);

  const currentRoundNumber: 1 | 2 | 3 =
    phase === 'round1_pick' || phase === 'round1_clash'
      ? 1
      : phase === 'round2_pick' || phase === 'round2_clash'
        ? 2
        : 3;

  // ---------------------------------------------------------------------------
  // Round 1 Handler (Ahwa Vibe Clash)
  // ---------------------------------------------------------------------------
  const handleSelectAhwa = useCallback(
    (card: TacticalCard<AhwaTacticId>) => {
      if (phase !== 'round1_pick') return;

      const rivalCard = pickRandom(AHWA_CARDS);
      setR1PlayerCard(card);
      setR1RivalCard(rivalCard);
      setPhase('round1_clash');

      const isCounterWin = card.beats === rivalCard.id;
      const isCounterLoss = rivalCard.beats === card.id;

      let outcome: RoundOutcome;
      let bonusDelta: number;
      let barShift: number;
      let bannerText: string;
      let badgeAr: string;
      let comm: string;

      if (isCounterWin) {
        outcome = 'win';
        bonusDelta = 0.06;
        barShift = 15;
        bannerText = 'ضربة قاضية! +تكتيك 🔥';
        badgeAr = 'تفوق تكتيكي 🔥';
        comm = `يا سلام! "${card.titleAr}" كسّرت "${rivalCard.titleAr}" عند ${target.username} والزباين هتفوا للقهوة!`;
        triggerShake('crit');
      } else if (isCounterLoss) {
        outcome = 'loss';
        bonusDelta = -0.04;
        barShift = -13;
        bannerText = 'المنافس قرأ تكتيكك! 🛡️';
        badgeAr = 'تكتيك مضاد';
        comm = `آه! ${target.username} نزل بـ "${rivalCard.titleAr}" وصدّ هجمة الأجواء بتاعتك!`;
        triggerShake('hit');
      } else {
        // Mirror match -> compare Vibe stat with slight momentum
        const playerAdvantage = playerVibe >= target.vibe;
        if (playerAdvantage) {
          outcome = 'win';
          bonusDelta = 0.04;
          barShift = 9;
          bannerText = 'تفوق بالأجواء! ☕';
          badgeAr = 'تفوق أجواء ✓';
          comm = `نفس التكتيك! لكن أجواء قهوتك (${formatNumber(playerVibe)}) أقوى وخطفت الجولة الأولى!`;
          triggerShake('hit');
        } else {
          outcome = 'loss';
          bonusDelta = -0.02;
          barShift = -8;
          bannerText = 'أجواء المنافس أعلى!';
          badgeAr = 'تعادل لصالحه';
          comm = `نفس التكتيك! أجواء ${target.username} (${formatNumber(target.vibe)}) رجّحت كفته في الجولة الأولى!`;
          triggerShake('hit');
        }
      }

      setR1Banner({ text: bannerText, tone: outcome });
      setCommentary(comm);
      setHypeBar((prev) => clamp(prev + barShift, 10, 90));
      if (outcome === 'win') setPlayerScore((s) => s + 1);
      if (outcome === 'loss') setRivalScore((s) => s + 1);
      setTacticalBonus((b) => clamp(Number((b + bonusDelta).toFixed(3)), -0.12, 0.18));
      setChosenTactics((prev) => [...prev, card.id]);
      setRecaps((prev) => [
        ...prev,
        {
          round: 1,
          titleAr: 'أجواء القهوة',
          outcome,
          playerChoiceAr: `${card.icon} ${card.titleAr}`,
          rivalChoiceAr: `${rivalCard.icon} ${rivalCard.titleAr}`,
          badgeAr,
          bonusDelta,
        },
      ]);

      schedule(() => {
        setPickTimer(PVP_CHOICE_TIMER_SEC);
        setPhase('round2_pick');
        setCommentary(
          `الجولة الثانية: بطولة السايبر! 🎮 اختار خطة فريقك ضد أجهزة ${target.username} الآن!`,
        );
      }, 2400);
    },
    [phase, playerVibe, schedule, target.username, target.vibe, triggerShake],
  );

  // ---------------------------------------------------------------------------
  // Round 2 Handler (Esports Arena Clash)
  // ---------------------------------------------------------------------------
  const handleSelectEsports = useCallback(
    (card: TacticalCard<EsportsTacticId>) => {
      if (phase !== 'round2_pick') return;

      const rivalCard = pickRandom(ESPORTS_CARDS);
      setR2PlayerCard(card);
      setR2RivalCard(rivalCard);
      setPhase('round2_clash');

      const isCounterWin = card.beats === rivalCard.id;
      const isCounterLoss = rivalCard.beats === card.id;

      let outcome: RoundOutcome;
      let bonusDelta: number;
      let barShift: number;
      let bannerText: string;
      let badgeAr: string;
      let comm: string;

      if (isCounterWin) {
        outcome = 'win';
        bonusDelta = 0.06;
        barShift = 16;
        bannerText = 'إقصاء ساحق! +تكتيك ⚡';
        badgeAr = 'سيطرة سايبر ⚡';
        comm = `كابتن تامر وشادي فريمات دمّروا خطة "${rivalCard.titleAr}"! السيطرة كاملة للسايبر بتاعك!`;
      } else if (isCounterLoss) {
        outcome = 'loss';
        bonusDelta = -0.04;
        barShift = -14;
        bannerText = 'دفاع السايبر المنافس صمد! 🛡️';
        badgeAr = 'صدّوا الهجمة';
        comm = `فريق ${target.username} ردّ بـ "${rivalCard.titleAr}" وعمل ريمونتادا في جولة السايبر!`;
      } else {
        const playerAdvantage = playerEsports >= target.esportsPower;
        if (playerAdvantage) {
          outcome = 'win';
          bonusDelta = 0.04;
          barShift = 10;
          bannerText = 'فارق الفريمات حسمها! 🖥️';
          badgeAr = 'قوة أجهزة ✓';
          comm = `مواجهة متكافئة! لكن كروت الشاشة عندك (${formatNumber(playerEsports)}) حسمت السكور!`;
        } else {
          outcome = 'loss';
          bonusDelta = -0.02;
          barShift = -9;
          bannerText = 'أجهزة المنافس أسرع!';
          badgeAr = 'فارق أجهزة';
          comm = `أجهزة ${target.username} (${formatNumber(target.esportsPower)}) خطفت الراند الأخير في السايبر!`;
        }
      }

      // Animated esports kill/score feed
      const feedLines: FeedItem[] = [
        {
          id: 'f1',
          textAr: `🎮 انطلاق البطولة: "${card.titleAr}" في مواجهة "${rivalCard.titleAr}"`,
          side: 'neutral',
        },
        {
          id: 'f2',
          textAr:
            outcome === 'win'
              ? '⚡ شادي فريمات: 300 FPS — دابل كيل في نص السيرفر!'
              : `📡 فريق ${target.username}: بنج 9ms وتغطية دفاعية محكمة!`,
          side: outcome === 'win' ? 'player' : 'rival',
        },
        {
          id: 'f3',
          textAr:
            outcome === 'win'
              ? '🏆 كريم فيفا سجّل هدف الفوز في الدقيقة 90+3! GG!'
              : `🔥 ${target.username} خطف جولة السايبر في الثانية الأخيرة!`,
          side: outcome === 'win' ? 'player' : 'rival',
        },
      ];

      setEsportsFeed([feedLines[0]!]);
      setCommentary(feedLines[0]!.textAr);

      schedule(() => {
        setEsportsFeed([feedLines[0]!, feedLines[1]!]);
        triggerShake('hit');
      }, 650);

      schedule(() => {
        setEsportsFeed(feedLines);
        setR2Banner({ text: bannerText, tone: outcome });
        setCommentary(comm);
        setHypeBar((prev) => clamp(prev + barShift, 8, 92));
        if (outcome === 'win') setPlayerScore((s) => s + 1);
        if (outcome === 'loss') setRivalScore((s) => s + 1);
        setTacticalBonus((b) => clamp(Number((b + bonusDelta).toFixed(3)), -0.12, 0.18));
        setChosenTactics((prev) => [...prev, card.id]);
        setRecaps((prev) => [
          ...prev,
          {
            round: 2,
            titleAr: 'بطولة السايبر',
            outcome,
            playerChoiceAr: `${card.icon} ${card.titleAr}`,
            rivalChoiceAr: `${rivalCard.icon} ${rivalCard.titleAr}`,
            badgeAr,
            bonusDelta,
          },
        ]);
        triggerShake(isCounterWin ? 'crit' : 'hit');
      }, 1350);

      schedule(() => {
        meterLockedRef.current = false;
        meterPosRef.current = 10;
        meterDirRef.current = 1;
        setMeterPos(10);
        setPickTimer(PVP_CHOICE_TIMER_SEC);
        setPhase('round3_meter');
        setCommentary(
          '⚡ الشوط الحاسم: ماتش القمة! اضغط "أطلق الضربة القاضية" والمؤشر في المنطقة الذهبية!',
        );
      }, 3000);
    },
    [phase, playerEsports, schedule, target.esportsPower, target.username, triggerShake],
  );

  // ---------------------------------------------------------------------------
  // Round 3 Handler (Precision Hype Meter & Server Resolution)
  // ---------------------------------------------------------------------------
  const handleLockMeter = useCallback(() => {
    if (phase !== 'round3_meter' || meterLockedRef.current) return;
    meterLockedRef.current = true;
    if (meterRafRef.current !== null) {
      window.cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }

    const lockedPos = meterPosRef.current;
    const evaluation = evaluateSurgeTier(lockedPos);
    setSurgeResult(evaluation);
    setPhase('round3_lock');

    const finalBonus = clamp(
      Number((tacticalBonus + evaluation.bonusDelta).toFixed(3)),
      -0.12,
      0.18,
    );
    const finalTactics = [...chosenTactics, evaluation.tier];

    setTacticalBonus(finalBonus);
    setChosenTactics(finalTactics);
    setHypeBar((prev) => clamp(prev + evaluation.barShift, 5, 95));
    if (evaluation.outcome === 'win') setPlayerScore((s) => s + 1);
    if (evaluation.outcome === 'loss') setRivalScore((s) => s + 1);

    setRecaps((prev) => [
      ...prev,
      {
        round: 3,
        titleAr: 'ماتش القمة',
        outcome: evaluation.outcome,
        playerChoiceAr: evaluation.badgeAr,
        rivalChoiceAr: 'ضغط المنافس',
        badgeAr: evaluation.badgeAr,
        bonusDelta: evaluation.bonusDelta,
      },
    ]);

    triggerShake(evaluation.tier === 'critical' ? 'crit' : 'hit');
    setCommentary(
      evaluation.tier === 'critical'
        ? '🔥🔥 بووووم!! ضربة قاضية في نص المنطقة الذهبية! جاري احتساب النتيجة النهائية!'
        : evaluation.tier === 'great'
          ? '⚡ توقيت عالمي يا معلم! جاري اعتماد النتيجة على السيرفر...'
          : evaluation.tier === 'good'
            ? '✓ ضربة متزنة في الشوط الحاسم — جاري حسم النتيجة...'
            : '😬 المؤشر فلت شوية! هنشوف قوة القهوة هتحسمها ولا لأ...',
    );

    // Derive server strategy hint from player's round performance
    const r1Won = recaps[0]?.outcome === 'win';
    const r2Won = recaps[1]?.outcome === 'win';
    const derivedStrategy: PvpRaidStrategy =
      r2Won && !r1Won ? 'esports_rush' : r1Won && !r2Won ? 'ahwa_charm' : 'balanced';

    schedule(async () => {
      setPhase('resolving');
      try {
        const res = await onResolveBattle({
          strategy: derivedStrategy,
          tacticalBonus: finalBonus,
          tactics: finalTactics,
        });
        if (!mountedRef.current) return;
        setRaidResult(res);
        setHypeBar((prev) => (res.won ? Math.max(72, prev) : Math.min(28, prev)));
        setCommentary(
          res.won
            ? `🏆 انتصار مستحق لـ "${playerName}"! القهوة والسايبر في الصدارة!`
            : `😤 "${target.username}" خطف الماتش المرة دي — طوّر أجهزتك وارجعله!`,
        );
        setPhase('result');
        onBattleFinished?.();
      } catch (err) {
        if (!mountedRef.current) return;
        const arabicMsg =
          typeof err === 'object' &&
          err !== null &&
          'messageAr' in err &&
          typeof (err as { messageAr?: unknown }).messageAr === 'string'
            ? (err as { messageAr: string }).messageAr
            : err instanceof Error && err.message
              ? err.message
              : 'تعذر اعتماد نتيجة التحدي مع السيرفر حالياً';
        setErrorMsg(arabicMsg);
        setPhase('error');
        onBattleFinished?.();
      }
    }, 950);
  }, [
    chosenTactics,
    onBattleFinished,
    onResolveBattle,
    phase,
    playerName,
    recaps,
    schedule,
    tacticalBonus,
    target.username,
    triggerShake,
  ]);

  // ---------------------------------------------------------------------------
  // Countdown Timers for Picks & Auto-Fire in Round 3 (StrictMode-safe)
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (phase !== 'round1_pick' && phase !== 'round2_pick' && phase !== 'round3_meter') {
      return;
    }

    const interval = window.setInterval(() => {
      setPickTimer((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);

    return () => window.clearInterval(interval);
  }, [phase]);

  useEffect(() => {
    if (pickTimer !== 0) return;
    if (phase === 'round1_pick') {
      handleSelectAhwa(pickRandom(AHWA_CARDS));
    } else if (phase === 'round2_pick') {
      handleSelectEsports(pickRandom(ESPORTS_CARDS));
    } else if (phase === 'round3_meter') {
      handleLockMeter();
    }
  }, [pickTimer, phase, handleSelectAhwa, handleSelectEsports, handleLockMeter]);

  // ---------------------------------------------------------------------------
  // Smooth requestAnimationFrame Loop for Round 3 Precision Meter
  // ---------------------------------------------------------------------------
  useEffect(() => {
    if (phase !== 'round3_meter') return;

    let lastTs = performance.now();
    const speedPerSec = 92; // Smooth & exciting sweep (~1.08s edge to edge)

    const tick = (now: number) => {
      if (meterLockedRef.current) return;
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;

      let next = meterPosRef.current + meterDirRef.current * speedPerSec * dt;
      if (next >= 98) {
        next = 98;
        meterDirRef.current = -1;
      } else if (next <= 2) {
        next = 2;
        meterDirRef.current = 1;
      }
      meterPosRef.current = next;
      setMeterPos(next);
      meterRafRef.current = window.requestAnimationFrame(tick);
    };

    meterRafRef.current = window.requestAnimationFrame(tick);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        handleLockMeter();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (meterRafRef.current !== null) {
        window.cancelAnimationFrame(meterRafRef.current);
        meterRafRef.current = null;
      }
    };
  }, [phase, handleLockMeter]);

  const playerGovName = playerGovernorate
    ? GOVERNORATES_MAP[playerGovernorate]?.nameAr ?? playerGovernorate
    : 'قهوتك';
  const rivalGovName = GOVERNORATES_MAP[target.governorate]?.nameAr ?? target.governorate;

  const bonusPct = Math.round(
    (raidResult?.tacticalBonusApplied ?? tacticalBonus) * 100,
  );
  const timerPct = clamp((pickTimer / PVP_CHOICE_TIMER_SEC) * 100, 0, 100);
  const isTimerUrgent = pickTimer <= 4;

  return (
    <div
      className={`custom-scroll flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3.5 ${
        shakeKind === 'crit'
          ? 'pvp-shake-crit'
          : shakeKind === 'hit'
            ? 'pvp-shake-hit'
            : ''
      }`}
    >
      {/* Scoped PvP Battle Animations (zero external dependencies) */}
      <style>{`
        @keyframes pvpShakeHit {
          0%, 100% { transform: translateX(0); }
          20% { transform: translateX(-5px) rotate(-0.4deg); }
          45% { transform: translateX(5px) rotate(0.4deg); }
          70% { transform: translateX(-3px); }
          85% { transform: translateX(2px); }
        }
        @keyframes pvpShakeCrit {
          0%, 100% { transform: translate(0, 0) scale(1); }
          15% { transform: translate(-7px, -2px) scale(1.01); }
          35% { transform: translate(7px, 2px) scale(1.01); }
          55% { transform: translate(-5px, 1px); }
          75% { transform: translate(4px, -1px); }
        }
        @keyframes pvpCardFlip {
          0% { opacity: 0; transform: rotateY(78deg) scale(0.86); }
          60% { opacity: 1; transform: rotateY(-8deg) scale(1.04); }
          100% { opacity: 1; transform: rotateY(0deg) scale(1); }
        }
        @keyframes pvpSparkPulse {
          0%, 100% { transform: translate(-50%, -50%) scale(1); opacity: 0.9; }
          50% { transform: translate(-50%, -50%) scale(1.35); opacity: 1; }
        }
        .pvp-shake-hit { animation: pvpShakeHit 0.36s ease-out; }
        .pvp-shake-crit { animation: pvpShakeCrit 0.42s ease-out; }
        .pvp-card-flip { animation: pvpCardFlip 0.48s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
        .pvp-spark-pulse { animation: pvpSparkPulse 1.1s ease-in-out infinite; }
      `}</style>

      {/* =================================================================== */}
      {/* 1. BATTLE HEADER / SCOREBOARD & TUG-OF-WAR BAR                      */}
      {/* =================================================================== */}
      <div className="rounded-2xl border border-rose-500/40 bg-gradient-to-b from-slate-900/95 via-slate-950/95 to-slate-950 p-3.5 shadow-xl">
        {/* Top Row: Café vs Rival + Score */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          {/* Player Side */}
          <div className="min-w-0 text-right">
            <div className="flex items-center gap-1.5">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 border border-cyan-400/50 text-xs">
                ☕
              </span>
              <span className="truncate text-xs sm:text-sm font-black text-cyan-300">
                {playerName}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-slate-400">
              <span className="text-slate-300">{playerGovName}</span>
              <span>•</span>
              <span className="text-cyan-200">
                قوة {formatNumber(raidResult?.attackerPower ?? playerPower)}
              </span>
            </div>
          </div>

          {/* Center Score & Round Pill */}
          <div className="flex flex-col items-center px-2">
            <div className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-black text-amber-300">
              {phase === 'result'
                ? 'نهاية الماتش'
                : phase === 'resolving'
                  ? 'حسم النتيجة'
                  : `الجولة ${currentRoundNumber}/3`}
            </div>
            <div className="mt-1 flex items-center gap-2 text-lg sm:text-xl font-black tabular-nums">
              <span className="text-cyan-300">{playerScore}</span>
              <span className="text-slate-500 text-xs">-</span>
              <span className="text-rose-400">{rivalScore}</span>
            </div>
            {/* 3 Round Pips */}
            <div className="mt-1 flex items-center gap-1.5">
              {[1, 2, 3].map((r) => {
                const rec = recaps.find((x) => x.round === r);
                const isActive =
                  phase !== 'result' && phase !== 'resolving' && currentRoundNumber === r;
                return (
                  <span
                    key={r}
                    className={`h-2 w-5 rounded-full transition-all ${
                      rec?.outcome === 'win'
                        ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]'
                        : rec?.outcome === 'loss'
                          ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.75)]'
                          : rec?.outcome === 'draw'
                            ? 'bg-amber-400'
                            : isActive
                              ? 'bg-cyan-400 animate-pulse'
                              : 'bg-slate-700'
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Rival Side */}
          <div className="min-w-0 text-left">
            <div className="flex items-center justify-end gap-1.5">
              <span className="truncate text-xs sm:text-sm font-black text-amber-300">
                {target.username}
              </span>
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-rose-500/20 border border-rose-400/50 text-xs">
                ⚔️
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-end gap-1.5 text-[10px] font-bold text-slate-400">
              <span className="text-rose-200">
                قوة {formatNumber(raidResult?.defenderPower ?? target.totalPower)}
              </span>
              <span>•</span>
              <span className="text-slate-300">{rivalGovName}</span>
            </div>
          </div>
        </div>

        {/* Animated Tug-of-War / HP-Hype Clash Bar */}
        <div className="mt-3">
          <div className="mb-1 flex items-center justify-between text-[10px] font-black">
            <span className="text-cyan-300">سيطرتك {hypeBar}%</span>
            <span className="text-slate-400">ميزان السيطرة</span>
            <span className="text-rose-300">المنافس {100 - hypeBar}%</span>
          </div>
          <div
            dir="ltr"
            className="relative h-3.5 w-full overflow-hidden rounded-full border border-white/15 bg-rose-950/90 shadow-inner"
          >
            {/* Rival side background glow */}
            <div className="absolute inset-0 bg-gradient-to-r from-rose-600/80 via-rose-500/80 to-amber-500/80" />
            {/* Player side bar (grows from left in LTR, representing player dominance) */}
            <div
              className="relative h-full bg-gradient-to-r from-cyan-500 via-sky-400 to-emerald-400 transition-all duration-500 ease-out"
              style={{ width: `${hypeBar}%` }}
            />
            {/* Clash Spark Marker */}
            <div
              className="pvp-spark-pulse pointer-events-none absolute top-1/2 h-5 w-5 rounded-full bg-white/90 blur-[2px] transition-all duration-500 ease-out"
              style={{ left: `${hypeBar}%` }}
            />
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_10px_#fff] transition-all duration-500 ease-out"
              style={{ left: `${hypeBar}%` }}
            />
          </div>
        </div>

        {/* Live Egyptian Arabic Commentator Ticker */}
        <div className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-400/25 bg-slate-900/90 px-3 py-2">
          <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400 animate-pulse" />
          <p className="text-[11px] sm:text-xs font-bold leading-relaxed text-amber-100">
            <span className="text-amber-400 font-black">المعلّق: </span>
            {commentary}
          </p>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 2. ROUND 1: AHWA VIBE CLASH                                         */}
      {/* =================================================================== */}
      {(phase === 'round1_pick' || phase === 'round1_clash') && (
        <div className="ahwa-card rounded-2xl p-3.5 sm:p-4 space-y-3 animate-pop-in">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-400/40 text-base">
                ☕
              </span>
              <div>
                <h3 className="text-sm sm:text-base font-black text-amber-200">
                  الجولة 1 — تحدي أجواء القهوة
                </h3>
                <p className="text-[10px] sm:text-[11px] font-semibold text-slate-300">
                  اختار ورقة التكتيك المناسبة لكسر أجواء المنافس
                </p>
              </div>
            </div>
            {phase === 'round1_pick' && (
              <span
                className={`rounded-xl border px-2.5 py-1 text-xs font-black tabular-nums whitespace-nowrap ${
                  isTimerUrgent
                    ? 'border-rose-400 bg-rose-500/30 text-rose-100 animate-pulse'
                    : 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                }`}
              >
                {pickTimer}ث / {PVP_CHOICE_TIMER_SEC}ث
              </span>
            )}
          </div>

          {phase === 'round1_pick' && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-950/80 border border-white/10">
              <div
                className={`h-full rounded-full transition-all duration-1000 ease-linear ${
                  isTimerUrgent
                    ? 'bg-gradient-to-l from-rose-500 to-amber-400'
                    : 'bg-gradient-to-l from-amber-400 to-emerald-400'
                }`}
                style={{ width: `${timerPct}%` }}
              />
            </div>
          )}

          {phase === 'round1_pick' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {AHWA_CARDS.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleSelectAhwa(card)}
                    className={`group relative flex sm:flex-col items-center sm:items-stretch justify-between gap-2 rounded-2xl border bg-gradient-to-br p-3 text-right sm:text-center transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.98] ${card.accentClass}`}
                  >
                    <div className="flex sm:flex-col items-center gap-2.5 sm:gap-1.5">
                      <span className="text-2xl sm:text-3xl drop-shadow">{card.icon}</span>
                      <div>
                        <div className="text-xs sm:text-sm font-black text-white">
                          {card.titleAr}
                        </div>
                        <div className="mt-0.5 inline-block rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                          {card.roleAr}
                        </div>
                      </div>
                    </div>
                    <div className="text-left sm:text-center sm:mt-1.5 sm:border-t sm:border-white/10 sm:pt-1.5">
                      <div className="text-[10px] font-black text-emerald-300">
                        {card.bonusLabelAr}
                      </div>
                      <div className="text-[9px] font-bold text-slate-300">
                        {card.beatsLabelAr}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-center gap-2 rounded-xl bg-slate-950/60 px-3 py-1.5 text-[10px] font-bold text-slate-300">
                <span>💨 تفاحتين تهزم 🍵 الشاي</span>
                <span className="text-slate-600">•</span>
                <span>🍵 الشاي يهزم 🎲 الطاولة</span>
                <span className="text-slate-600">•</span>
                <span>🎲 الطاولة تهزم 💨 تفاحتين</span>
              </div>
            </>
          ) : (
            /* Card Flip & Clash Reveal */
            <div className="space-y-3 py-1">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <div className="pvp-card-flip rounded-2xl border border-cyan-400/50 bg-cyan-950/50 p-3 text-center">
                  <div className="text-[10px] font-bold text-cyan-300">تكتيكك</div>
                  <div className="my-1 text-3xl">{r1PlayerCard?.icon}</div>
                  <div className="text-xs font-black text-white">{r1PlayerCard?.titleAr}</div>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-full border border-amber-400/60 bg-amber-500/20 text-amber-300 font-black text-xs animate-pulse">
                  VS
                </div>
                <div className="pvp-card-flip rounded-2xl border border-rose-400/50 bg-rose-950/50 p-3 text-center">
                  <div className="text-[10px] font-bold text-rose-300">تكتيك المنافس</div>
                  <div className="my-1 text-3xl">{r1RivalCard?.icon}</div>
                  <div className="text-xs font-black text-white">{r1RivalCard?.titleAr}</div>
                </div>
              </div>

              {r1Banner && (
                <div
                  className={`rounded-xl border px-3 py-2 text-center text-xs sm:text-sm font-black animate-pop-in ${
                    r1Banner.tone === 'win'
                      ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                      : 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                  }`}
                >
                  {r1Banner.text}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* 3. ROUND 2: ESPORTS ARENA CLASH                                     */}
      {/* =================================================================== */}
      {(phase === 'round2_pick' || phase === 'round2_clash') && (
        <div className="cyber-card rounded-2xl p-3.5 sm:p-4 space-y-3 animate-pop-in">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-300">
                <Gamepad2 className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm sm:text-base font-black text-cyan-200">
                  الجولة 2 — بطولة السايبر
                </h3>
                <p className="text-[10px] sm:text-[11px] font-semibold text-slate-300">
                  قود سكواد السايبر واختار استراتيجية السيرفر
                </p>
              </div>
            </div>
            {phase === 'round2_pick' && (
              <span
                className={`rounded-xl border px-2.5 py-1 text-xs font-black tabular-nums whitespace-nowrap ${
                  isTimerUrgent
                    ? 'border-rose-400 bg-rose-500/30 text-rose-100 animate-pulse'
                    : 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                }`}
              >
                {pickTimer}ث / {PVP_CHOICE_TIMER_SEC}ث
              </span>
            )}
          </div>

          {phase === 'round2_pick' && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-950/80 border border-white/10">
              <div
                className={`h-full rounded-full transition-all duration-1000 ease-linear ${
                  isTimerUrgent
                    ? 'bg-gradient-to-l from-rose-500 to-amber-400'
                    : 'bg-gradient-to-l from-cyan-400 to-sky-400'
                }`}
                style={{ width: `${timerPct}%` }}
              />
            </div>
          )}

          {phase === 'round2_pick' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {ESPORTS_CARDS.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleSelectEsports(card)}
                    className={`group relative flex sm:flex-col items-center sm:items-stretch justify-between gap-2 rounded-2xl border bg-gradient-to-br p-3 text-right sm:text-center transition-all duration-150 hover:-translate-y-0.5 active:scale-[0.98] ${card.accentClass}`}
                  >
                    <div className="flex sm:flex-col items-center gap-2.5 sm:gap-1.5">
                      <span className="text-2xl sm:text-3xl drop-shadow">{card.icon}</span>
                      <div>
                        <div className="text-xs sm:text-sm font-black text-white">
                          {card.titleAr}
                        </div>
                        <div className="mt-0.5 inline-block rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                          {card.roleAr}
                        </div>
                      </div>
                    </div>
                    <div className="text-left sm:text-center sm:mt-1.5 sm:border-t sm:border-white/10 sm:pt-1.5">
                      <div className="text-[10px] font-black text-cyan-300">
                        {card.bonusLabelAr}
                      </div>
                      <div className="text-[9px] font-bold text-slate-300">
                        {card.beatsLabelAr}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
              <div className="flex items-center justify-center gap-2 rounded-xl bg-slate-950/60 px-3 py-1.5 text-[10px] font-bold text-slate-300">
                <span>⚡ هجوم سريع يهزم 🔥 RTX</span>
                <span className="text-slate-600">•</span>
                <span>🔥 RTX يهزم 🛡️ الدفاع</span>
                <span className="text-slate-600">•</span>
                <span>🛡️ الدفاع يهزم ⚡ الهجوم</span>
              </div>
            </>
          ) : (
            /* Esports Kill Feed & Reveal */
            <div className="space-y-2.5">
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                <div className="pvp-card-flip rounded-xl border border-cyan-400/50 bg-cyan-950/60 p-2.5 text-center">
                  <div className="text-xl">{r2PlayerCard?.icon}</div>
                  <div className="mt-0.5 text-[11px] font-black text-white">
                    {r2PlayerCard?.titleAr}
                  </div>
                </div>
                <Cpu className="h-5 w-5 text-cyan-400 animate-spin" />
                <div className="pvp-card-flip rounded-xl border border-rose-400/50 bg-rose-950/60 p-2.5 text-center">
                  <div className="text-xl">{r2RivalCard?.icon}</div>
                  <div className="mt-0.5 text-[11px] font-black text-white">
                    {r2RivalCard?.titleAr}
                  </div>
                </div>
              </div>

              {/* Live Kill/Score Feed */}
              <div className="space-y-1.5">
                {esportsFeed.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl border px-3 py-1.5 text-[11px] sm:text-xs font-bold animate-pop-in ${
                      item.side === 'player'
                        ? 'border-emerald-400/45 bg-emerald-950/55 text-emerald-100'
                        : item.side === 'rival'
                          ? 'border-rose-400/45 bg-rose-950/55 text-rose-100'
                          : 'border-cyan-400/35 bg-slate-900/90 text-cyan-100'
                    }`}
                  >
                    {item.textAr}
                  </div>
                ))}
              </div>

              {r2Banner && (
                <div
                  className={`rounded-xl border px-3 py-2 text-center text-xs sm:text-sm font-black animate-pop-in ${
                    r2Banner.tone === 'win'
                      ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                      : 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                  }`}
                >
                  {r2Banner.text}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* =================================================================== */}
      {/* 4. ROUND 3: FINAL TIMING SURGE (PRECISION HYPE METER)               */}
      {/* =================================================================== */}
      {(phase === 'round3_meter' || phase === 'round3_lock' || phase === 'resolving') && (
        <div className="rounded-2xl border border-amber-400/50 bg-gradient-to-b from-amber-950/45 via-slate-900/95 to-rose-950/45 p-4 space-y-3.5 animate-pop-in shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/25 border border-amber-400/60 text-amber-300">
                <Zap className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm sm:text-base font-black text-amber-200">
                  الجولة 3 — الشوط الحاسم: ماتش القمة!
                </h3>
                <p className="text-[10px] sm:text-[11px] font-semibold text-slate-300">
                  أوقف المؤشر داخل المنطقة الذهبية لإطلاق الضربة القاضية
                </p>
              </div>
            </div>
            {phase === 'round3_meter' && (
              <span
                className={`rounded-xl border px-2.5 py-1 text-xs font-black tabular-nums whitespace-nowrap ${
                  isTimerUrgent
                    ? 'border-rose-400 bg-rose-500/35 text-rose-100 animate-pulse'
                    : 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                }`}
              >
                {pickTimer}ث / {PVP_CHOICE_TIMER_SEC}ث
              </span>
            )}
          </div>

          {phase === 'round3_meter' && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-950/80 border border-white/10">
              <div
                className={`h-full rounded-full transition-all duration-1000 ease-linear ${
                  isTimerUrgent
                    ? 'bg-gradient-to-l from-rose-500 to-orange-400'
                    : 'bg-gradient-to-l from-amber-400 to-rose-400'
                }`}
                style={{ width: `${timerPct}%` }}
              />
            </div>
          )}

          {/* Precision Hype Track */}
          <div className="space-y-2 pt-1">
            <div
              dir="ltr"
              className="relative h-10 w-full overflow-hidden rounded-2xl border-2 border-white/20 bg-slate-950 shadow-inner"
            >
              {/* Zone bands (symmetric around 50%) */}
              {/* Miss edges */}
              <div className="absolute inset-0 bg-rose-950/60" />
              {/* Good zone: 16% - 84% */}
              <div
                className="absolute top-0 bottom-0 bg-emerald-600/35"
                style={{ left: '16%', width: '68%' }}
              />
              {/* Great zone: 31% - 69% */}
              <div
                className="absolute top-0 bottom-0 bg-cyan-500/45 border-x border-cyan-300/40"
                style={{ left: '31%', width: '38%' }}
              />
              {/* Critical Sweet Spot: 42.5% - 57.5% */}
              <div
                className="absolute top-0 bottom-0 bg-gradient-to-r from-amber-500/80 via-yellow-300/95 to-amber-500/80 shadow-[0_0_20px_rgba(251,191,36,0.9)] border-x border-yellow-200"
                style={{ left: '42.5%', width: '15%' }}
              />

              {/* Center target marker */}
              <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-0.5 -translate-x-1/2 bg-white/70" />

              {/* Fast-moving indicator needle */}
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-2 -translate-x-1/2 rounded-full bg-white shadow-[0_0_16px_#fff,0_0_8px_#22d3ee]"
                style={{ left: `${meterPos}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 px-1">
              <span>متأخر</span>
              <span className="text-emerald-300">جيد</span>
              <span className="text-amber-300 font-black">🔥 ضربة قاضية 🔥</span>
              <span className="text-emerald-300">جيد</span>
              <span>متأخر</span>
            </div>
          </div>

          {phase === 'round3_meter' ? (
            <button
              type="button"
              onClick={handleLockMeter}
              className="clash-btn-gold w-full rounded-2xl py-3.5 text-sm sm:text-base font-black text-slate-950 flex items-center justify-center gap-2 transition active:scale-[0.98]"
            >
              <Zap className="h-5 w-5 fill-slate-950" />
              <span>أطلق الضربة القاضية! ⚡</span>
            </button>
          ) : surgeResult ? (
            <div
              className={`rounded-2xl border-2 px-4 py-3 text-center text-sm sm:text-base font-black animate-pop-in ${surgeResult.colorClass}`}
            >
              {surgeResult.labelAr}
              {phase === 'resolving' && (
                <div className="mt-1.5 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-200">
                  <Sparkles className="h-3.5 w-3.5 animate-spin" />
                  <span>جاري اعتماد النتيجة وحساب الغنائم...</span>
                </div>
              )}
            </div>
          ) : null}
        </div>
      )}

      {/* =================================================================== */}
      {/* 5. DRAMATIC MATCH RESULT SCREEN                                     */}
      {/* =================================================================== */}
      {phase === 'result' && raidResult && (
        <div
          className={`rounded-3xl border-2 p-4 sm:p-5 text-center space-y-4 animate-pop-in shadow-2xl ${
            raidResult.won
              ? 'border-amber-400 bg-gradient-to-b from-amber-500/20 via-emerald-950/65 to-slate-950'
              : 'border-rose-500/70 bg-gradient-to-b from-rose-950/75 via-slate-950 to-slate-950'
          }`}
        >
          {/* Victory / Defeat Header */}
          <div className="space-y-1">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-white/20 bg-slate-950/70 text-3xl shadow-lg">
              {raidResult.won ? '🏆' : '😤'}
            </div>
            <h3 className="text-xl sm:text-2xl font-black text-white">
              {raidResult.won ? 'انتصار ساحق يا معلم!' : 'الجولة دي راحت عليهم!'}
            </h3>
            <p className="text-xs font-bold text-slate-200">{raidResult.summaryAr}</p>
          </div>

          {/* Round-by-Round Recap (3 Badges) */}
          <div className="grid grid-cols-3 gap-2 text-center">
            {recaps.map((rec) => (
              <div
                key={rec.round}
                className={`rounded-2xl border p-2 ${
                  rec.outcome === 'win'
                    ? 'border-emerald-400/45 bg-emerald-950/45'
                    : rec.outcome === 'loss'
                      ? 'border-rose-400/45 bg-rose-950/45'
                      : 'border-amber-400/45 bg-amber-950/45'
                }`}
              >
                <div className="flex items-center justify-center gap-1 text-[10px] font-black text-slate-300">
                  {rec.outcome === 'win' ? (
                    <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                  ) : rec.outcome === 'loss' ? (
                    <XCircle className="h-3 w-3 text-rose-400" />
                  ) : (
                    <Sparkles className="h-3 w-3 text-amber-300" />
                  )}
                  <span>جولة {rec.round}</span>
                </div>
                <div className="mt-0.5 text-[11px] font-black text-white truncate">
                  {rec.titleAr}
                </div>
                <div className="mt-0.5 text-[9px] font-bold text-slate-300 truncate">
                  {rec.badgeAr}
                </div>
              </div>
            ))}
          </div>

          {/* Tactical Bonus Earned */}
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-black">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 ${
                bonusPct >= 0
                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                  : 'border-rose-400/50 bg-rose-500/15 text-rose-200'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              بونص التكتيك: {bonusPct >= 0 ? `+${bonusPct}%` : `${bonusPct}%`}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-slate-900/80 px-3 py-1 text-slate-300">
              <Swords className="h-3.5 w-3.5 text-cyan-300" />
              {formatNumber(raidResult.attackerPower)} vs {formatNumber(raidResult.defenderPower)}
            </span>
          </div>

          {/* Rewards Cards */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-slate-950/85 border border-amber-400/40 px-3 py-2.5">
              <div className="text-[10px] font-bold text-slate-400">غنائم الفلوس</div>
              <div className="mt-0.5 text-base sm:text-lg font-black text-amber-300 flex items-center justify-center gap-1">
                <Coins className="h-4 w-4" />
                +{formatNumber(raidResult.lootCoins)} ج
              </div>
            </div>
            <div className="rounded-2xl bg-slate-950/85 border border-yellow-400/40 px-3 py-2.5">
              <div className="text-[10px] font-bold text-slate-400">تغيّر الكؤوس</div>
              <div
                className={`mt-0.5 text-base sm:text-lg font-black flex items-center justify-center gap-1 ${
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

          {/* Action Buttons */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onReturnToLobby}
              className="clash-btn-gold rounded-2xl py-2.5 text-xs sm:text-sm font-black text-slate-950"
            >
              العودة للقائمة
            </button>
            <button
              type="button"
              onClick={onReturnToCafe}
              className="rounded-2xl border border-white/15 bg-slate-800/90 py-2.5 text-xs sm:text-sm font-black text-white hover:bg-slate-700/90 transition"
            >
              العودة للقهوة
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* 6. ERROR FALLBACK                                                   */}
      {/* =================================================================== */}
      {phase === 'error' && (
        <div className="rounded-2xl border border-rose-500/50 bg-rose-950/60 p-4 text-center space-y-3 animate-pop-in">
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
            العودة لقائمة المنافسين
          </button>
        </div>
      )}
    </div>
  );
};
