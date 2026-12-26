import React from 'react';
import {
  ArrowUpCircle,
  Clock,
  Coins,
  Flame,
  Move,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  STATIONS_CONFIG,
  VIP_BONUSES,
  computeGemSpeedupCost,
  getEffectiveUpgradeDurationSec,
  getGemCostForCoins,
  getStationLevelConfig,
} from '@shared/gameConfig';
import type { StationLevel } from '@shared/types';
import { useGameStore } from '../store/useGameStore';
import { formatDurationAr, formatNumber, getRemainingSec } from '../utils/format';
import { SpriteImage } from './SpriteImage';

export const StationInspector: React.FC = () => {
  const player = useGameStore((s) => s.player);
  const stations = useGameStore((s) => s.stations);
  const computed = useGameStore((s) => s.computed);
  const selectedStationId = useGameStore((s) => s.selectedStationId);
  const serverTimeOffsetMs = useGameStore((s) => s.serverTimeOffsetMs);
  // Subscribe to tickMs so upgrade countdown ticks smoothly every second
  useGameStore((s) => s.tickMs);
  const busyAction = useGameStore((s) => s.busyAction);
  const selectStation = useGameStore((s) => s.selectStation);
  const upgradeStation = useGameStore((s) => s.upgradeStation);
  const finishUpgrade = useGameStore((s) => s.finishUpgrade);
  const startMove = useGameStore((s) => s.startMove);
  const openModal = useGameStore((s) => s.openModal);
  const pushToast = useGameStore((s) => s.pushToast);

  if (!selectedStationId || !player || !computed) return null;

  const station = stations.find((s) => s.id === selectedStationId);
  if (!station) return null;

  const cfg = STATIONS_CONFIG[station.type];
  const curLvlCfg = getStationLevelConfig(station.type, station.level);
  const isMaxLevel = station.level >= 5;
  const nextLevel = (isMaxLevel ? 5 : station.level + 1) as StationLevel;
  const nextLvlCfg = isMaxLevel ? null : getStationLevelConfig(station.type, nextLevel);

  const isWorking = station.status === 'building' || station.status === 'upgrading';
  const remainingSec = isWorking
    ? getRemainingSec(station.upgradeEndsAt, serverTimeOffsetMs)
    : 0;
  const targetDurationSec = isWorking
    ? getEffectiveUpgradeDurationSec(station.type, station.targetLevel, computed.isVipActive)
    : 0;
  const progressPct =
    isWorking && targetDurationSec > 0
      ? Math.min(100, Math.max(4, Math.round(((targetDurationSec - remainingSec) / targetDurationSec) * 100)))
      : 100;

  const gemCost = computeGemSpeedupCost(remainingSec);
  const hasFreeBuilder = computed.activeBuildersUsed < computed.builderSlots;

  // Non-HQ stations cannot exceed HQ level
  const blockedByHq =
    station.type !== 'cafe_hq' && nextLvlCfg !== null && nextLevel > computed.hqLevel;
  const hasEnoughCoins = nextLvlCfg !== null && player.coins >= nextLvlCfg.costCoins;
  const upgradeGemCost = nextLvlCfg ? getGemCostForCoins(nextLvlCfg.costCoins) : 0;
  const hasEnoughGems = nextLvlCfg !== null && player.gems >= upgradeGemCost;
  const canUpgrade = !isWorking && !isMaxLevel && !blockedByHq && hasEnoughCoins && hasFreeBuilder;
  const canUpgradeWithGems =
    !isWorking && !isMaxLevel && !blockedByHq && hasEnoughGems && hasFreeBuilder;

  const nextDurationSec = nextLvlCfg
    ? getEffectiveUpgradeDurationSec(station.type, nextLevel, computed.isVipActive)
    : 0;

  const zoneBadge =
    cfg.zone === 'hq'
      ? { label: 'مركز القيادة', cls: 'bg-amber-500/20 text-amber-300 border-amber-400/40' }
      : cfg.zone === 'ahwa'
        ? { label: 'منطقة القهوة', cls: 'bg-orange-500/20 text-orange-200 border-orange-400/40' }
        : { label: 'منطقة السايبر', cls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40' };

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-2.5 pb-3 sm:px-4 safe-bottom">
      <div
        className={`pointer-events-auto mx-auto max-w-lg rounded-3xl p-4 shadow-2xl animate-slide-up ${
          cfg.zone === 'cyber' ? 'cyber-card' : 'ahwa-card'
        }`}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SpriteImage
              spriteKey={cfg.spriteKey}
              alt={cfg.nameAr}
              className="h-14 w-14 rounded-2xl bg-slate-950/70 border border-white/15 p-1.5"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-base font-black text-white truncate">{cfg.nameAr}</h3>
                <span className="rounded-lg bg-amber-400 px-2 py-0.5 text-[11px] font-black text-slate-950">
                  Lv.{station.level}
                </span>
                <span className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${zoneBadge.cls}`}>
                  {zoneBadge.label}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-300 line-clamp-2">{cfg.descriptionAr}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => selectStation(null)}
            className="rounded-xl bg-slate-900/80 p-1.5 text-slate-400 hover:text-white border border-white/10"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Stats Chips */}
        <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          <div className="rounded-xl bg-slate-950/65 border border-white/10 px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <Coins className="h-3 w-3 text-amber-400" />
              <span>الدخل/دقيقة</span>
            </div>
            <div className="mt-0.5 text-xs font-black text-amber-200">
              +{formatNumber(curLvlCfg.coinsPerMin)}
              {nextLvlCfg && !isWorking && (
                <span className="mr-1 text-[10px] text-emerald-400">
                  → {formatNumber(nextLvlCfg.coinsPerMin)}
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/65 border border-white/10 px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <Flame className="h-3 w-3 text-orange-400" />
              <span>المزاج</span>
            </div>
            <div className="mt-0.5 text-xs font-black text-orange-200">
              +{curLvlCfg.vibeBonus}
              {nextLvlCfg && !isWorking && (
                <span className="mr-1 text-[10px] text-emerald-400">→ {nextLvlCfg.vibeBonus}</span>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/65 border border-white/10 px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              <Zap className="h-3 w-3 text-cyan-400" />
              <span>قوة السايبر</span>
            </div>
            <div className="mt-0.5 text-xs font-black text-cyan-200">
              +{curLvlCfg.esportsPower}
              {nextLvlCfg && !isWorking && nextLvlCfg.esportsPower > curLvlCfg.esportsPower && (
                <span className="mr-1 text-[10px] text-emerald-400">
                  → {nextLvlCfg.esportsPower}
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/65 border border-white/10 px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[10px] text-slate-400">
              {curLvlCfg.powerCutShieldPct ? (
                <>
                  <ShieldCheck className="h-3 w-3 text-sky-400" />
                  <span>حماية النور</span>
                </>
              ) : (
                <>
                  <Users className="h-3 w-3 text-emerald-400" />
                  <span>سعة الزباين</span>
                </>
              )}
            </div>
            <div className="mt-0.5 text-xs font-black text-emerald-200">
              {curLvlCfg.powerCutShieldPct
                ? `${curLvlCfg.powerCutShieldPct}%`
                : `+${curLvlCfg.customerCapBonus}`}
            </div>
          </div>
        </div>

        {/* Active Construction / Upgrade Progress */}
        {isWorking && (
          <div className="mt-3 rounded-2xl border border-amber-400/35 bg-slate-950/75 p-3">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="text-amber-300">
                {station.status === 'building'
                  ? 'جاري البناء...'
                  : `جاري التطوير إلى المستوى ${station.targetLevel}...`}
              </span>
              <span className="flex items-center gap-1 text-white tabular-nums">
                <Clock className="h-3.5 w-3.5 text-cyan-300" />
                {remainingSec > 0 ? formatDurationAr(remainingSec) : 'جاهز الآن!'}
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-l from-amber-400 to-cyan-400 transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="mt-2.5 flex flex-wrap gap-2">
              {remainingSec <= 0 ? (
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void finishUpgrade(station.id)}
                  className="flex-1 clash-btn-emerald rounded-xl py-2 px-3 text-xs font-black text-slate-950"
                >
                  استلام التطوير مجاناً ✅
                </button>
              ) : (
                <>
                  {player.instantSpeedups > 0 && (
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void finishUpgrade(station.id, { useInstantToken: true })}
                      className="flex-1 clash-btn-emerald rounded-xl py-2 px-3 text-xs font-black text-slate-950 flex items-center justify-center gap-1"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>تسريع فوري ({player.instantSpeedups} متاح)</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => {
                      if (player.gems < gemCost) {
                        pushToast(
                          'محتاج جواهر أكتر؟ اشحن فوراً بإنستاباي أو فودافون كاش!',
                          'info',
                        );
                        selectStation(null);
                        openModal('shop');
                        return;
                      }
                      void finishUpgrade(station.id, { useGems: true });
                    }}
                    className={`flex-1 rounded-xl py-2.5 px-3 text-xs sm:text-sm font-black text-white flex items-center justify-center gap-1.5 shadow-lg transition active:scale-[0.98] disabled:opacity-50 ${
                      player.gems >= gemCost
                        ? 'clash-btn-violet ring-2 ring-fuchsia-300/60 shadow-fuchsia-500/30'
                        : 'bg-gradient-to-l from-fuchsia-600 via-purple-600 to-amber-500 ring-2 ring-amber-300/60 shadow-amber-500/25'
                    }`}
                  >
                    <Zap className="h-4 w-4 text-amber-300 shrink-0" />
                    <span>⚡ تسريع فوري ({gemCost} 💎)</span>
                    {player.gems < gemCost && (
                      <span className="rounded-md bg-slate-950/60 px-1.5 py-0.5 text-[10px] font-black text-amber-200">
                        اشحن
                      </span>
                    )}
                  </button>
                </>
              )}
            </div>
            {remainingSec > 0 && player.gems < gemCost && (
              <p className="mt-1.5 text-center text-[10px] font-bold text-amber-200/90">
                محتاج جواهر أكتر؟ اضغط للشحن الفوري بإنستاباي أو فودافون كاش 💎
              </p>
            )}
          </div>
        )}

        {/* Action Buttons Row */}
        <div className="mt-3 flex items-center gap-2">
          {!isWorking && (
            isMaxLevel ? (
              <div className="flex-1 rounded-2xl border border-amber-400/35 bg-amber-500/10 py-2.5 text-center text-xs font-black text-amber-300">
                وصل لأعلى مستوى (MAX) 👑
              </div>
            ) : (
              <div className="flex-1 flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  disabled={!canUpgrade || Boolean(busyAction)}
                  onClick={() => void upgradeStation(station.id, 'coins')}
                  className="flex-1 clash-btn-gold rounded-2xl py-2.5 px-2.5 text-slate-950 disabled:opacity-50 disabled:grayscale min-w-0"
                >
                  <div className="flex items-center justify-center gap-1 text-xs sm:text-sm font-black">
                    <ArrowUpCircle className="h-4 w-4 shrink-0" />
                    <span className="truncate">Lv.{nextLevel}</span>
                    <span>•</span>
                    <span dir="ltr" className="tabular-nums">
                      {formatNumber(nextLvlCfg?.costCoins ?? 0)}
                    </span>
                    <span>ج</span>
                  </div>
                  <div className="mt-0.5 text-[10px] font-bold text-slate-900/85 truncate">
                    {blockedByHq
                      ? `يتطلب خزنة Lv.${nextLevel}`
                      : !hasFreeBuilder
                        ? 'كل الصنايعية مشغولين'
                        : !hasEnoughCoins
                          ? 'الرصيد غير كافي'
                          : `${formatDurationAr(nextDurationSec)}${computed.isVipActive ? ` (VIP -${VIP_BONUSES.upgradeTimeReductionPct}%)` : ''}`}
                  </div>
                </button>
                <button
                  type="button"
                  disabled={!canUpgradeWithGems || Boolean(busyAction)}
                  onClick={() => void upgradeStation(station.id, 'gems')}
                  className="clash-btn-violet rounded-2xl py-2.5 px-3 text-white disabled:opacity-50 disabled:grayscale shrink-0"
                >
                  <div className="flex items-center justify-center gap-1 text-xs sm:text-sm font-black">
                    <span dir="ltr" className="tabular-nums">
                      {formatNumber(upgradeGemCost)}
                    </span>
                    <span>💎</span>
                  </div>
                  <div className="mt-0.5 text-[10px] font-bold text-fuchsia-100/90">
                    بالجواهر
                  </div>
                </button>
              </div>
            )
          )}

          <button
            type="button"
            onClick={() => startMove(station.id)}
            className="flex items-center justify-center gap-1.5 rounded-2xl border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-3 text-xs font-black text-cyan-200 hover:bg-cyan-500/25 active:scale-95 transition"
          >
            <Move className="h-4 w-4" />
            <span>نقل</span>
          </button>
        </div>
      </div>
    </div>
  );
};
