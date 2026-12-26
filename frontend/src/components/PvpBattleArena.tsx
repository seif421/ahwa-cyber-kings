import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  CheckCircle2,
  Coins,
  Megaphone,
  Shield,
  Swords,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';
import {
  buildSnapshotLineup,
  CHARACTER_LIST,
  DUEL_STYLE_META,
  getCharacterDuelSlot,
  GOVERNORATES_MAP,
  resolveDuelRound,
} from '@shared/gameConfig';
import type {
  CharacterId,
  DuelStyle,
  GovernorateId,
  PlacedStation,
  PlayerProfile,
  PvpRaidResponse,
  PvpRaidStrategy,
  PvpTarget,
} from '@shared/types';
import { apiClient } from '../api/client';
import { AhwaCyberCanvas } from '../game/AhwaCyberCanvas';
import { formatNumber } from '../utils/format';
import { SpriteImage } from './SpriteImage';

export interface PvpBattleResolutionPayload {
  strategy: PvpRaidStrategy;
  tacticalBonus: number;
  tactics: string[];
  playerLineup: CharacterId[];
  stakeCoins: number;
}

interface PvpBattleArenaProps {
  playerName: string;
  playerPower: number;
  playerVibe: number;
  playerEsports: number;
  playerHqLevel?: number;
  playerGovernorate?: GovernorateId;
  target: PvpTarget;
  onResolveBattle: (payload: PvpBattleResolutionPayload) => Promise<PvpRaidResponse>;
  onBattleFinished?: () => void;
  onReturnToLobby: () => void;
  onReturnToCafe: () => void;
}

const AD_SLOGANS: Record<DuelStyle, string> = {
  fast_serving: '⚡ خدمة في ثانية! تعالوا عندنا!',
  heavy_orders: '☕ شاي وقهوة وطلبات ببلاش عندنا!',
  shisha: '💨 أحلى تفاحتين وقعدة VIP مستنياكم!',
};

interface RivalLayoutData {
  player: PlayerProfile;
  stations: PlacedStation[];
}

export const PvpBattleArena: React.FC<PvpBattleArenaProps> = ({
  playerName,
  playerVibe,
  playerEsports,
  playerHqLevel = 1,
  playerGovernorate,
  target,
  onResolveBattle,
  onBattleFinished,
  onReturnToLobby,
  onReturnToCafe,
}) => {
  const [phase, setPhase] = useState<'lineup' | 'loading_raid' | 'raid' | 'result' | 'error'>(
    'lineup',
  );
  const [selectedLineup, setSelectedLineup] = useState<[CharacterId, CharacterId, CharacterId]>([
    'hanafy',
    'captain_tamer',
    'abdo_walaa',
  ]);
  const [activeSlotIdx, setActiveSlotIdx] = useState<0 | 1 | 2>(0);
  const [rivalLayout, setRivalLayout] = useState<RivalLayoutData | null>(null);
  const [deployedSlots, setDeployedSlots] = useState<boolean[]>([false, false, false]);
  const [leavingWave, setLeavingWave] = useState<number>(0);
  const [raidResult, setRaidResult] = useState<PvpRaidResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const playerGovName = playerGovernorate
    ? GOVERNORATES_MAP[playerGovernorate]?.nameAr ?? ''
    : '';
  const rivalGovName = GOVERNORATES_MAP[target.governorate]?.nameAr ?? '';
  const stakeCoins = target.stakeCoins ?? target.hqLevel * 3_000;

  const rivalLineup = useMemo(() => {
    if (target.lineup && target.lineup.length === 3) return target.lineup;
    return buildSnapshotLineup(target.playerId, target.vibe, target.esportsPower, target.hqLevel);
  }, [target]);

  const rosterSlots = useMemo(
    () =>
      CHARACTER_LIST.map((c) =>
        getCharacterDuelSlot(c.id, playerVibe, playerEsports, playerHqLevel),
      ),
    [playerVibe, playerEsports, playerHqLevel],
  );

  const playerSlots = useMemo(
    () =>
      selectedLineup.map((id) =>
        getCharacterDuelSlot(id, playerVibe, playerEsports, playerHqLevel),
      ),
    [selectedLineup, playerVibe, playerEsports, playerHqLevel],
  );

  const previewRounds = useMemo(
    () => [
      resolveDuelRound(1, playerSlots[0], rivalLineup[0]),
      resolveDuelRound(2, playerSlots[1], rivalLineup[1]),
      resolveDuelRound(3, playerSlots[2], rivalLineup[2]),
    ],
    [playerSlots, rivalLineup],
  );

  const onBattleFinishedRef = useRef(onBattleFinished);
  onBattleFinishedRef.current = onBattleFinished;
  const allDeployed = deployedSlots[0] && deployedSlots[1] && deployedSlots[2];

  // When all 3 characters have been deployed into the rival's shop, finish the raid after 2.4s
  useEffect(() => {
    if (phase !== 'raid' || !allDeployed) return;
    const t = window.setTimeout(() => {
      setPhase('result');
      onBattleFinishedRef.current?.();
    }, 2400);
    return () => window.clearTimeout(t);
  }, [phase, allDeployed]);

  const handlePickCharacter = (charId: CharacterId) => {
    setSelectedLineup((prev) => {
      const next: [CharacterId, CharacterId, CharacterId] = [...prev];
      const existingIdx = next.indexOf(charId);
      if (existingIdx !== -1 && existingIdx !== activeSlotIdx) {
        next[existingIdx] = next[activeSlotIdx];
      }
      next[activeSlotIdx] = charId;
      return next;
    });
  };

  const handleSwapSlots = (a: 0 | 1 | 2, b: 0 | 1 | 2) => {
    setSelectedLineup((prev) => {
      const next: [CharacterId, CharacterId, CharacterId] = [...prev];
      const tmp = next[a];
      next[a] = next[b];
      next[b] = tmp;
      return next;
    });
  };

  const handleStartClashRaid = async () => {
    if (phase !== 'lineup') return;
    setPhase('loading_raid');
    setErrorMsg(null);
    setDeployedSlots([false, false, false]);
    setLeavingWave(0);
    try {
      const [layoutRes, battleRes] = await Promise.all([
        apiClient.getPvpTargetLayout(target.playerId),
        onResolveBattle({
          strategy: 'balanced',
          tacticalBonus: 0,
          tactics: selectedLineup,
          playerLineup: [...selectedLineup],
          stakeCoins,
        }),
      ]);
      setRivalLayout({
        player: layoutRes.player,
        stations: layoutRes.stations,
      });
      setRaidResult(battleRes);
      setPhase('raid');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر بدء الغارة');
      setPhase('error');
    }
  };

  const handleDeployCharacter = (slotIdx: 0 | 1 | 2) => {
    if (phase !== 'raid' || deployedSlots[slotIdx]) return;
    setDeployedSlots((prev) => {
      const next = [...prev];
      next[slotIdx] = true;
      return next;
    });
    setLeavingWave((w) => w + 1);
  };

  const deployedCount = deployedSlots.filter(Boolean).length;
  const conversionPct = Math.round((deployedCount / 3) * (raidResult?.won ? 100 : 55));

  // FULL-SCREEN CLASH-OF-CLANS STYLE RAID VIEW OVER RIVAL'S REAL COFFEE SHOP
  if (phase === 'raid' && rivalLayout) {
    const deployPositions = [
      { left: '43%', top: '34%' },
      { left: '51%', top: '28%' },
      { left: '57%', top: '39%' },
    ];

    return createPortal(
      <div className="fixed inset-0 w-screen h-screen z-[100] bg-slate-950 flex flex-col overflow-hidden" dir="rtl">
        <style>{`
          @keyframes raidPatrol {
            0% { transform: translate(-50%, -50%) translate(0px, 0px); }
            25% { transform: translate(-50%, -50%) translate(18px, -8px); }
            50% { transform: translate(-50%, -50%) translate(4px, 10px); }
            75% { transform: translate(-50%, -50%) translate(-16px, -4px); }
            100% { transform: translate(-50%, -50%) translate(0px, 0px); }
          }
          @keyframes raidCustomerLeave {
            0% { transform: translate(-50%, -50%) translate(0px, 0px) scale(0.95); opacity: 1; }
            75% { transform: translate(-50%, -50%) translate(-90px, 120px) scale(0.9); opacity: 0.9; }
            100% { transform: translate(-50%, -50%) translate(-150px, 185px) scale(0.65); opacity: 0; }
          }
        `}</style>
        {/* Real Rival Isometric Coffee Shop & Cyber Map */}
        <div className="absolute inset-0">
          <AhwaCyberCanvas
            player={rivalLayout.player}
            stations={rivalLayout.stations}
            pendingCoins={0}
            activeEvent={null}
            rushModeActive={deployedCount > 0}
            placementMode={null}
            moveMode={null}
            selectedStationId={null}
            onSelectStation={() => {}}
            onPlaceAt={() => {}}
            onMoveTo={() => {}}
            onCollectCoins={() => {}}
            onResolveEvent={() => {}}
            onBreakFight={() => {}}
          />
        </div>

        {/* Top Raid HUD */}
        <div className="relative z-20 p-3 sm:p-4 flex items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto glass-panel rounded-2xl border border-amber-400/40 px-3.5 py-2 shadow-xl">
            <div className="text-xs sm:text-sm font-black text-amber-300">
              ⚔️ داخل قهوة {target.username}
            </div>
            <div className="mt-1 flex items-center gap-2">
              <div className="h-2 w-28 sm:w-40 overflow-hidden rounded-full bg-slate-800 border border-white/10">
                <div
                  className="h-full bg-gradient-to-l from-emerald-400 to-cyan-400 transition-all duration-500"
                  style={{ width: `${conversionPct}%` }}
                />
              </div>
              <span className="text-[11px] font-black text-emerald-300 tabular-nums">
                {conversionPct}%
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setPhase('result');
              onBattleFinished?.();
            }}
            className="pointer-events-auto glass-panel flex items-center gap-1.5 rounded-xl border border-rose-400/50 bg-rose-950/75 px-3 py-2 text-xs font-black text-rose-200 hover:text-white"
          >
            <X className="h-4 w-4" />
            تخطي للنتيجة
          </button>
        </div>

        {/* Deployed Characters Making Ads Inside the Rival's Coffee Shop + Customers Leaving */}
        <div className="pointer-events-none relative flex-1 z-10 overflow-hidden">
          {playerSlots.map((slot, idx) => {
            if (!deployedSlots[idx]) return null;
            const pos = deployPositions[idx];
            return (
              <div
                key={slot.characterId}
                style={{
                  left: pos.left,
                  top: pos.top,
                  animation: `raidPatrol ${2.6 + idx * 0.4}s ease-in-out infinite`,
                }}
                className="absolute flex flex-col items-center"
              >
                <div className="mb-1 flex items-center gap-1 whitespace-nowrap rounded-2xl border border-cyan-400/70 bg-slate-950/95 px-2.5 py-1 text-[11px] font-black text-cyan-200 shadow-lg">
                  <Megaphone className="h-3.5 w-3.5 text-amber-300" />
                  <span>{AD_SLOGANS[slot.duelStyle]}</span>
                </div>
                <SpriteImage
                  spriteKey={slot.spriteKey}
                  alt={slot.nameAr}
                  className="h-14 w-14 sm:h-16 sm:w-16 drop-shadow-[0_8px_16px_rgba(34,211,238,0.55)]"
                />
                <span className="rounded-full bg-cyan-600/90 border border-cyan-300 px-2 py-0.5 text-[10px] font-black text-white shadow">
                  {slot.nameAr}
                </span>
              </div>
            );
          })}

          {/* Rival Customers Visually Walking Out of the Rival's Shop and Vanishing */}
          {leavingWave > 0 &&
            [0, 1, 2, 3].map((cIdx) => (
              <div
                key={`leave-${leavingWave}-${cIdx}`}
                style={{
                  left: `${45 + cIdx * 3.5}%`,
                  top: `${34 + (cIdx % 2) * 5}%`,
                  animation: `raidCustomerLeave 1.8s ease-in ${cIdx * 0.18}s forwards`,
                }}
                className="absolute flex flex-col items-center"
              >
                <span className="mb-0.5 rounded-full bg-emerald-500/95 px-1.5 py-0.5 text-[9px] font-black text-slate-950 shadow whitespace-nowrap">
                  رايحين عندك! 🏃‍♂️
                </span>
                <SpriteImage
                  spriteKey={cIdx % 2 === 0 ? 'char_customer_ahwa' : 'char_customer_gamer'}
                  alt="زبون ماشي"
                  className="h-10 w-10 sm:h-12 sm:w-12 drop-shadow-md"
                />
              </div>
            ))}
        </div>

        {/* Bottom Clash-of-Clans Troop Deployment Dock (Tap your 3 characters to deploy!) */}
        <div className="relative z-20 p-3 sm:p-4 bg-gradient-to-t from-slate-950 via-slate-950/90 to-transparent">
          <div className="mx-auto max-w-lg space-y-2">
            <div className="text-center text-xs font-black text-amber-200">
              {deployedCount < 3
                ? 'اضغط على شخصياتك لتنزيلهم جوه قهوة المنافس وعمل الإعلانات!'
                : '🔥 الـ 3 شخصيات نزلوا القهوة — جاري حسم النتيجة...'}
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {playerSlots.map((slot, idx) => {
                const slotIdx = idx as 0 | 1 | 2;
                const isDeployed = deployedSlots[slotIdx];
                return (
                  <button
                    key={slot.characterId}
                    type="button"
                    disabled={isDeployed}
                    onClick={() => handleDeployCharacter(slotIdx)}
                    className={`flex flex-col items-center gap-1 rounded-2xl border-2 p-2.5 transition active:scale-95 ${
                      isDeployed
                        ? 'border-emerald-500/40 bg-emerald-950/40 opacity-50 cursor-not-allowed'
                        : 'border-amber-400 bg-slate-900/95 hover:bg-amber-500/20 shadow-lg shadow-amber-500/20'
                    }`}
                  >
                    <SpriteImage
                      spriteKey={slot.spriteKey}
                      alt={slot.nameAr}
                      className="h-12 w-12 sm:h-14 sm:w-14"
                    />
                    <span className="truncate max-w-full text-[11px] font-black text-white">
                      {slot.nameAr}
                    </span>
                    <span className="text-[10px] font-bold text-amber-300">
                      {isDeployed ? 'نزل القهوة ✓' : 'اضغط للإنزال'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <div className="space-y-3">
      {/* Clean Matchup Header: Only the two PvP user names */}
      <div className="rounded-2xl border border-white/10 bg-slate-950/90 px-4 py-2.5 shadow-lg">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0 text-right">
            <div className="truncate font-black text-cyan-300">{playerName}</div>
            <div className="text-[10px] font-bold text-slate-400">{playerGovName}</div>
          </div>
          <span className="text-xs font-black text-slate-500">VS</span>
          <div className="min-w-0 text-left">
            <div className="truncate font-black text-amber-300">{target.username}</div>
            <div className="text-[10px] font-bold text-slate-400">{rivalGovName}</div>
          </div>
        </div>
      </div>

      {/* PHASE 1: LINEUP PICKER */}
      {phase === 'lineup' && (
        <div className="space-y-3">
          <div className="space-y-2">
            {previewRounds.map((rd, idx) => {
              const slotIdx = idx as 0 | 1 | 2;
              const isEditing = activeSlotIdx === slotIdx;
              const myMeta = DUEL_STYLE_META[rd.playerChar.duelStyle];
              const rivalMeta = DUEL_STYLE_META[rd.rivalChar.duelStyle];

              return (
                <div
                  key={rd.round}
                  onClick={() => setActiveSlotIdx(slotIdx)}
                  className={`cursor-pointer rounded-2xl border p-2.5 transition ${
                    isEditing
                      ? 'border-cyan-400 bg-cyan-950/35 ring-1 ring-cyan-400/50'
                      : 'border-slate-800 bg-slate-950/75 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] font-black mb-1.5">
                    <span className="text-slate-300">
                      الجولة {rd.round} {isEditing ? '(اختر شخصية تحت)' : ''}
                    </span>
                    {slotIdx < 2 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSwapSlots(slotIdx, (slotIdx + 1) as 1 | 2);
                        }}
                        className="inline-flex items-center gap-0.5 rounded-lg bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
                      >
                        <ArrowLeftRight className="h-3 w-3" />
                        تبديل
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <SpriteImage
                        spriteKey={rd.playerChar.spriteKey}
                        alt={rd.playerChar.nameAr}
                        className="h-9 w-9 rounded-xl bg-slate-900 border border-cyan-400/30 p-0.5 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-black text-white">
                          {rd.playerChar.nameAr}
                        </div>
                        <div className="flex items-center gap-1 text-[10px] font-bold">
                          <span className={`rounded px-1 border ${myMeta.colorClass}`}>
                            {myMeta.icon}
                          </span>
                          <span className="text-slate-400 tabular-nums">
                            {rd.playerChar.finalPower}×{rd.playerMultiplier}
                          </span>
                          <span className="text-cyan-300 font-black tabular-nums">
                            = {rd.playerEffectivePower}
                          </span>
                        </div>
                      </div>
                    </div>

                    <span className="text-[10px] font-black text-slate-500">VS</span>

                    <div className="flex items-center justify-end gap-2 min-w-0 text-left">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-black text-amber-200">
                          {rd.rivalChar.nameAr}
                        </div>
                        <div className="flex items-center justify-end gap-1 text-[10px] font-bold">
                          <span className="text-rose-300 font-black tabular-nums">
                            {rd.rivalEffectivePower} =
                          </span>
                          <span className="text-slate-400 tabular-nums">
                            {rd.rivalChar.finalPower}×{rd.rivalMultiplier}
                          </span>
                          <span className={`rounded px-1 border ${rivalMeta.colorClass}`}>
                            {rivalMeta.icon}
                          </span>
                        </div>
                      </div>
                      <SpriteImage
                        spriteKey={rd.rivalChar.spriteKey}
                        alt={rd.rivalChar.nameAr}
                        className="h-9 w-9 rounded-xl bg-slate-900 border border-rose-400/30 p-0.5 shrink-0"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
            <div className="mb-2 text-[11px] font-black text-cyan-300">
              اختر شخصية للجولة {activeSlotIdx + 1}:
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
              {rosterSlots.map((slot) => {
                const inSlotIdx = selectedLineup.indexOf(slot.characterId);
                const meta = DUEL_STYLE_META[slot.duelStyle];
                return (
                  <button
                    key={slot.characterId}
                    type="button"
                    onClick={() => handlePickCharacter(slot.characterId)}
                    className={`flex items-center gap-2 rounded-xl border p-1.5 text-right transition ${
                      inSlotIdx === activeSlotIdx
                        ? 'border-cyan-400 bg-cyan-500/20'
                        : inSlotIdx !== -1
                          ? 'border-amber-400/40 bg-amber-500/10'
                          : 'border-slate-800 bg-slate-900/80 hover:border-slate-600'
                    }`}
                  >
                    <SpriteImage
                      spriteKey={slot.spriteKey}
                      alt={slot.nameAr}
                      className="h-8 w-8 rounded-lg shrink-0"
                    />
                    <div className="min-w-0 leading-tight">
                      <div className="truncate text-[11px] font-black text-white">
                        {slot.nameAr}
                      </div>
                      <div className="flex items-center gap-1 text-[10px] font-bold">
                        <span>{meta.icon}</span>
                        <span className="text-amber-300 tabular-nums">{slot.finalPower}</span>
                        {inSlotIdx !== -1 && (
                          <span className="text-[9px] text-cyan-300">(#{inSlotIdx + 1})</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sticky bottom-0 z-20 -mx-1 px-1 pt-2 pb-1 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 grid grid-cols-[1fr_auto] gap-2">
            <button
              type="button"
              onClick={() => void handleStartClashRaid()}
              className="w-full clash-btn-gold rounded-2xl py-3 text-sm font-black text-slate-950 flex items-center justify-center gap-2 shadow-lg"
            >
              <Swords className="h-4 w-4" />
              <span>ابدأ الغارة (رهان {formatNumber(stakeCoins)} ج)</span>
            </button>
            <button
              type="button"
              onClick={onReturnToLobby}
              className="rounded-2xl border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-black text-slate-200 hover:text-white"
            >
              رجوع
            </button>
          </div>
        </div>
      )}

      {/* LOADING RIVAL SHOP */}
      {phase === 'loading_raid' && (
        <div className="rounded-2xl border border-amber-400/30 bg-slate-950/80 p-8 text-center text-sm font-black text-white">
          جاري فتح قهوة {target.username}...
        </div>
      )}

      {/* POST-RAID BREAKDOWN */}
      {phase === 'result' && raidResult && (
        <div
          className={`rounded-3xl border-2 p-4 space-y-3.5 animate-pop-in shadow-2xl ${
            raidResult.won
              ? 'border-amber-400 bg-gradient-to-b from-amber-500/20 via-emerald-950/60 to-slate-950'
              : 'border-rose-500/70 bg-gradient-to-b from-rose-950/70 via-slate-950 to-slate-950'
          }`}
        >
          <div className="text-center space-y-1">
            <h3 className="text-xl font-black text-white">
              {raidResult.won ? 'فوز! 🏆' : 'خسارة 😤'}
            </h3>
            <p className="text-xs font-bold text-slate-300">
              مجموع قوتك: {formatNumber(raidResult.attackerPower)} مقابل{' '}
              {formatNumber(raidResult.defenderPower)}
            </p>
          </div>

          {raidResult.rounds && raidResult.rounds.length > 0 && (
            <div className="space-y-2">
              {raidResult.rounds.map((r) => (
                <div
                  key={r.round}
                  className={`rounded-2xl border p-2.5 text-right ${
                    r.winner === 'player'
                      ? 'border-emerald-400/40 bg-emerald-950/40'
                      : r.winner === 'rival'
                        ? 'border-rose-400/40 bg-rose-950/40'
                        : 'border-amber-400/40 bg-amber-950/40'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-black">
                    <span className="flex items-center gap-1 text-white">
                      {r.winner === 'player' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-rose-400" />
                      )}
                      جولة {r.round}
                    </span>
                    <span className="tabular-nums text-slate-200">
                      {r.playerEffectivePower} (×{r.playerMultiplier}) vs {r.rivalEffectivePower} (×{r.rivalMultiplier})
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] font-bold text-slate-200">{r.reasonAr}</p>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2.5 text-center">
            <div className="rounded-2xl bg-slate-950/85 border border-amber-400/40 px-3 py-2.5">
              <div className="text-[10px] font-bold text-slate-400">
                {raidResult.won ? 'صافي الربح' : 'استرداد 50% من الرهان'}
              </div>
              <div className="mt-0.5 text-base font-black text-amber-300 flex items-center justify-center gap-1">
                <Coins className="h-4 w-4" />
                {raidResult.won
                  ? `+${formatNumber(raidResult.lootCoins)} ج`
                  : `+${formatNumber(raidResult.stakeReturned ?? 0)} ج`}
              </div>
            </div>
            <div className="rounded-2xl bg-slate-950/85 border border-yellow-400/40 px-3 py-2.5">
              <div className="text-[10px] font-bold text-slate-400">الكؤوس</div>
              <div className="mt-0.5 text-base font-black text-emerald-300 flex items-center justify-center gap-1">
                <Trophy className="h-4 w-4" />
                +{raidResult.trophiesDelta}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onReturnToLobby}
              className="clash-btn-gold rounded-2xl py-2.5 text-xs font-black text-slate-950"
            >
              تحدي تاني
            </button>
            <button
              type="button"
              onClick={onReturnToCafe}
              className="rounded-2xl border border-white/15 bg-slate-800/90 py-2.5 text-xs font-black text-white"
            >
              رجوع للقهوة
            </button>
          </div>
        </div>
      )}

      {/* ERROR */}
      {phase === 'error' && (
        <div className="rounded-2xl border border-rose-500/50 bg-rose-950/60 p-4 text-center space-y-3">
          <div className="flex items-center justify-center gap-2 text-rose-200 font-black text-sm">
            <Shield className="h-5 w-5" />
            <span>تعذر بدء الغارة</span>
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
