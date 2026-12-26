import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  Coins,
  Shield,
  Swords,
  Trophy,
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
  GovernorateId,
  PvpRaidResponse,
  PvpRaidStrategy,
  PvpTarget,
} from '@shared/types';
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
  const [phase, setPhase] = useState<'lineup' | 'resolving' | 'result' | 'error'>('lineup');
  const [selectedLineup, setSelectedLineup] = useState<[CharacterId, CharacterId, CharacterId]>([
    'hanafy',
    'captain_tamer',
    'abdo_walaa',
  ]);
  const [activeSlotIdx, setActiveSlotIdx] = useState<0 | 1 | 2>(0);
  const [raidResult, setRaidResult] = useState<PvpRaidResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const playerGovName = playerGovernorate
    ? GOVERNORATES_MAP[playerGovernorate]?.nameAr ?? ''
    : '';
  const rivalGovName = GOVERNORATES_MAP[target.governorate]?.nameAr ?? '';
  const stakeCoins = target.stakeCoins ?? target.hqLevel * 3_000;

  // Opponent's snapshot 3-character lineup (visible BEFORE committing)
  const rivalLineup = useMemo(() => {
    if (target.lineup && target.lineup.length === 3) return target.lineup;
    return buildSnapshotLineup(target.playerId, target.vibe, target.esportsPower, target.hqLevel);
  }, [target]);

  // All available characters for the player with their exact deterministic power
  const rosterSlots = useMemo(
    () =>
      CHARACTER_LIST.map((c) =>
        getCharacterDuelSlot(c.id, playerVibe, playerEsports, playerHqLevel),
      ),
    [playerVibe, playerEsports, playerHqLevel],
  );

  // Player's currently selected 3 slots
  const playerSlots = useMemo(
    () =>
      selectedLineup.map((id) =>
        getCharacterDuelSlot(id, playerVibe, playerEsports, playerHqLevel),
      ),
    [selectedLineup, playerVibe, playerEsports, playerHqLevel],
  );

  // Live deterministic 3-round preview BEFORE committing!
  const previewRounds = useMemo(
    () => [
      resolveDuelRound(1, playerSlots[0], rivalLineup[0]),
      resolveDuelRound(2, playerSlots[1], rivalLineup[1]),
      resolveDuelRound(3, playerSlots[2], rivalLineup[2]),
    ],
    [playerSlots, rivalLineup],
  );

  const predictedWins = previewRounds.filter((r) => r.winner === 'player').length;
  const predictedLosses = previewRounds.filter((r) => r.winner === 'rival').length;
  const predictedMyTotal = previewRounds.reduce((s, r) => s + r.playerEffectivePower, 0);
  const predictedRivalTotal = previewRounds.reduce((s, r) => s + r.rivalEffectivePower, 0);
  const predictedWin =
    predictedWins > predictedLosses ||
    (predictedWins === predictedLosses && predictedMyTotal >= predictedRivalTotal);

  const handlePickCharacter = (charId: CharacterId) => {
    setSelectedLineup((prev) => {
      const next: [CharacterId, CharacterId, CharacterId] = [...prev];
      const existingIdx = next.indexOf(charId);
      if (existingIdx !== -1 && existingIdx !== activeSlotIdx) {
        // Swap positions if already in lineup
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

  const handleCommitDuel = async () => {
    if (phase !== 'lineup') return;
    setPhase('resolving');
    setErrorMsg(null);
    try {
      const res = await onResolveBattle({
        strategy: 'balanced',
        tacticalBonus: 0,
        tactics: selectedLineup,
        playerLineup: [...selectedLineup],
        stakeCoins,
      });
      setRaidResult(res);
      setPhase('result');
      onBattleFinished?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إتمام التحدي');
      setPhase('error');
    }
  };

  return (
    <div className="space-y-3">
      {/* Matchup Header */}
      <div className="rounded-2xl border border-white/10 bg-slate-950/90 p-3 shadow-lg">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0 text-right">
            <div className="truncate font-black text-cyan-300">{playerName}</div>
            <div className="text-[10px] font-bold text-slate-400">{playerGovName}</div>
          </div>
          <div className="rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-black text-amber-200 whitespace-nowrap">
            تحدي القهوة ⚔️
          </div>
          <div className="min-w-0 text-left">
            <div className="truncate font-black text-amber-300">{target.username}</div>
            <div className="text-[10px] font-bold text-slate-400">{rivalGovName}</div>
          </div>
        </div>

        {/* Type Matchup Legend (Documented x1.3 / x0.7) */}
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2 rounded-xl bg-slate-900/90 px-2.5 py-1.5 text-[10px] font-bold text-slate-300">
          <span>⚡ خدمة سريعة &gt; 📦 طلبات تقيلة</span>
          <span className="text-slate-600">•</span>
          <span>📦 طلبات تقيلة &gt; 💨 شيشة</span>
          <span className="text-slate-600">•</span>
          <span>💨 شيشة &gt; ⚡ خدمة سريعة</span>
          <span className="text-emerald-300 font-black">(×1.3 / ×0.7)</span>
        </div>
      </div>

      {/* PHASE 1: LINEUP PICKER WITH LIVE DETERMINISTIC PREVIEW */}
      {phase === 'lineup' && (
        <div className="space-y-3">
          {/* 3-Round Matchup Preview Table */}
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
                      الجولة {rd.round} {isEditing ? '(اضغط شخصية تحت للتبديل)' : ''}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {slotIdx < 2 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSwapSlots(slotIdx, (slotIdx + 1) as 1 | 2);
                          }}
                          title="بدّل الترتيب مع الجولة التالية"
                          className="inline-flex items-center gap-0.5 rounded-lg bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300 hover:text-white"
                        >
                          <ArrowLeftRight className="h-3 w-3" />
                          تبديل
                        </button>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 ${
                          rd.winner === 'player'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : rd.winner === 'rival'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {rd.winner === 'player' ? 'فوز متوقع ✓' : rd.winner === 'rival' ? 'خسارة ✗' : 'تعادل'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    {/* My Character */}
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

                    {/* Rival Character */}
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

          {/* Character Roster Picker for Active Slot */}
          <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-3">
            <div className="mb-2 text-[11px] font-black text-cyan-300">
              اختر شخصية للجولة {activeSlotIdx + 1}:
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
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

          {/* Sticky Bottom: Fair Stakes & Commit Button (always visible) */}
          <div className="sticky bottom-0 z-20 -mx-1 px-1 pt-2 pb-1 bg-slate-900/95 backdrop-blur-md border-t border-slate-800 space-y-2">
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-[11px] font-bold text-amber-100 flex flex-wrap items-center justify-between gap-2">
              <span>
                الرهان: <strong className="text-amber-300">{formatNumber(stakeCoins)} ج</strong> •
                الفوز: +{formatNumber(target.estimatedLootCoins)} ج • الخسارة: استرداد 50% + 2 كأس
              </span>
              <span className={predictedWin ? 'text-emerald-300 font-black' : 'text-rose-300 font-black'}>
                {predictedWins}-{predictedLosses}
              </span>
            </div>

            <div className="grid grid-cols-[1fr_auto] gap-2">
              <button
                type="button"
                onClick={() => void handleCommitDuel()}
                className="w-full clash-btn-gold rounded-2xl py-3 text-sm font-black text-slate-950 flex items-center justify-center gap-2 shadow-lg"
              >
                <Swords className="h-4 w-4" />
                <span>ابدأ التحدي ({formatNumber(stakeCoins)} ج)</span>
              </button>
              <button
                type="button"
                onClick={onReturnToLobby}
                className="rounded-2xl border border-slate-700 bg-slate-800 px-3.5 py-3 text-xs font-black text-slate-200 hover:text-white"
              >
                رجوع
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RESOLVING */}
      {phase === 'resolving' && (
        <div className="rounded-2xl border border-amber-400/30 bg-slate-950/80 p-8 text-center text-sm font-black text-white">
          جاري حساب الجولات...
        </div>
      )}

      {/* POST-DUEL EXPLAINABLE ROUND-BY-ROUND BREAKDOWN */}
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

          {/* Round-by-Round Explanation */}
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

          {/* Fair Stakes Outcome */}
          <div className="grid grid-cols-2 gap-2.5 text-center">
            <div className="rounded-2xl bg-slate-950/85 border border-amber-400/40 px-3 py-2.5">
              <div className="text-[10px] font-bold text-slate-400">
                {raidResult.won ? 'الأرباح' : 'استرداد 50% من الرهان'}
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
