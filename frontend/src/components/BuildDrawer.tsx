import React, { useState } from 'react';
import {
  Clock,
  Coffee,
  Coins,
  Flame,
  Gamepad2,
  Hammer,
  Lock,
  ShieldCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  STATION_LIST,
  getEffectiveUpgradeDurationSec,
  getGemCostForCoins,
} from '@shared/gameConfig';
import type { StationConfig } from '@shared/types';
import { useGameStore } from '../store/useGameStore';
import { formatDurationAr, formatNumber } from '../utils/format';
import { SpriteImage } from './SpriteImage';

export const BuildDrawer: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const closeModal = useGameStore((s) => s.closeModal);
  const player = useGameStore((s) => s.player);
  const stations = useGameStore((s) => s.stations);
  const computed = useGameStore((s) => s.computed);
  const startPlacement = useGameStore((s) => s.startPlacement);
  const openModal = useGameStore((s) => s.openModal);

  const [tab, setTab] = useState<'ahwa' | 'cyber'>('ahwa');

  if (activeModal !== 'build' || !player || !computed) return null;

  const zoneStations = STATION_LIST.filter((s) => s.zone === tab);
  const buildersTotal = computed.builderSlots;
  const buildersFree = Math.max(0, buildersTotal - computed.activeBuildersUsed);
  const hasFreeBuilder = buildersFree > 0;

  function renderStationCard(cfg: StationConfig) {
    if (!player || !computed) return null;
    const lvl1 = cfg.levels[0];
    const placedCount = stations.filter((s) => s.type === cfg.id).length;
    const maxAllowed = cfg.maxCountByHqLevel[computed.hqLevel - 1] ?? 0;
    const isHqLocked = computed.hqLevel < cfg.unlockHqLevel;
    const isAtCap = !isHqLocked && placedCount >= maxAllowed;
    const hasEnoughCoins = player.coins >= lvl1.costCoins;
    const gemCost = getGemCostForCoins(lvl1.costCoins);
    const hasEnoughGems = player.gems >= gemCost;
    const canBuild = !isHqLocked && !isAtCap && hasEnoughCoins && hasFreeBuilder;
    const canBuildWithGems = !isHqLocked && !isAtCap && hasEnoughGems && hasFreeBuilder;
    const durationSec = getEffectiveUpgradeDurationSec(cfg.id, 1, computed.isVipActive);
    const isTvStation = cfg.id === 'match_tv';

    return (
      <div
        key={cfg.id}
        className={`rounded-2xl border p-3 transition ${
          isTvStation
            ? 'border-emerald-400/55 bg-gradient-to-l from-emerald-950/35 via-amber-950/30 to-slate-900/95 ring-1 ring-emerald-400/25 shadow-md shadow-emerald-500/10'
            : tab === 'ahwa'
              ? 'border-amber-500/25 bg-gradient-to-l from-amber-950/35 to-slate-900/90'
              : 'border-cyan-500/25 bg-gradient-to-l from-cyan-950/35 to-slate-900/90'
        } ${isHqLocked ? 'opacity-70' : ''}`}
      >
        <div className="flex items-start gap-3">
          <SpriteImage
            spriteKey={cfg.spriteKey}
            alt={cfg.nameAr}
            className={`h-16 w-16 rounded-2xl bg-slate-950/80 border p-1.5 ${
              isTvStation ? 'border-emerald-400/45' : 'border-white/10'
            }`}
          />

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <h4 className="text-sm sm:text-base font-black text-white truncate">
                  {cfg.nameAr}
                </h4>
                {isTvStation && (
                  <span className="inline-flex items-center gap-0.5 rounded-lg border border-emerald-400/55 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-black text-emerald-200 shrink-0 whitespace-nowrap">
                    📺 TV
                  </span>
                )}
              </div>
              <span
                className={`rounded-lg px-2 py-0.5 text-[11px] font-extrabold shrink-0 tabular-nums ${
                  isAtCap
                    ? 'bg-slate-800 text-slate-400'
                    : isTvStation
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : tab === 'ahwa'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-cyan-500/20 text-cyan-300'
                }`}
              >
                {placedCount}/{maxAllowed}
              </span>
            </div>

            <p className="mt-0.5 text-[11px] text-slate-300 leading-snug">{cfg.descriptionAr}</p>

            {/* Stats Row */}
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-950/80 border border-white/10 px-2 py-0.5 text-amber-300 whitespace-nowrap tabular-nums">
                <Coins className="h-3 w-3 shrink-0" />
                <span>+{formatNumber(lvl1.coinsPerMin)}/د</span>
              </span>
              {lvl1.vibeBonus > 0 && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-slate-950/80 border border-white/10 px-2 py-0.5 text-orange-300 whitespace-nowrap tabular-nums">
                  <Flame className="h-3 w-3 shrink-0" />+{formatNumber(lvl1.vibeBonus)} مزاج
                </span>
              )}
              {lvl1.esportsPower > 0 && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-slate-950/80 border border-white/10 px-2 py-0.5 text-cyan-300 whitespace-nowrap tabular-nums">
                  <Zap className="h-3 w-3 shrink-0" />+{formatNumber(lvl1.esportsPower)} سايبر
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-950/80 border border-white/10 px-2 py-0.5 text-emerald-300 whitespace-nowrap tabular-nums">
                <Users className="h-3 w-3 shrink-0" />+{lvl1.customerCapBonus}
              </span>
              {lvl1.powerCutShieldPct && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-slate-950/80 border border-white/10 px-2 py-0.5 text-sky-300 whitespace-nowrap tabular-nums">
                  <ShieldCheck className="h-3 w-3 shrink-0" />حماية {lvl1.powerCutShieldPct}%
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-lg bg-slate-950/80 border border-white/10 px-2 py-0.5 text-slate-300 whitespace-nowrap tabular-nums">
                <Clock className="h-3 w-3 shrink-0" />
                {formatDurationAr(durationSec)}
              </span>
            </div>
          </div>
        </div>

        {/* Footer CTA */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
          <div className="text-xs font-extrabold whitespace-nowrap">
            <span className="text-slate-400">المساحة: </span>
            <span dir="ltr" className="inline-block text-white tabular-nums">
              {cfg.footprint.w}×{cfg.footprint.h}
            </span>
          </div>

          {isHqLocked ? (
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800/90 px-3 py-1.5 text-xs font-bold text-slate-300 whitespace-nowrap">
              <Lock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>يفتح عند خزنة Lv.{cfg.unlockHqLevel}</span>
            </div>
          ) : isAtCap ? (
            <div className="rounded-xl bg-slate-800/90 px-3 py-1.5 text-xs font-bold text-slate-400 whitespace-nowrap">
              وصلت للحد الأقصى (طوّر الخزنة)
            </div>
          ) : (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={!canBuild}
                onClick={() => startPlacement(cfg.id, 'coins')}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-black text-slate-950 transition disabled:opacity-45 disabled:grayscale ${
                  tab === 'ahwa' ? 'clash-btn-gold' : 'clash-btn-cyan'
                }`}
              >
                <Hammer className="h-3.5 w-3.5 shrink-0" />
                <span dir="ltr" className="tabular-nums">
                  {formatNumber(lvl1.costCoins)}
                </span>
                <span>ج</span>
              </button>
              <button
                type="button"
                disabled={!canBuildWithGems}
                onClick={() => startPlacement(cfg.id, 'gems')}
                className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-black text-white clash-btn-violet transition disabled:opacity-45 disabled:grayscale"
              >
                <span dir="ltr" className="tabular-nums">
                  {formatNumber(gemCost)}
                </span>
                <span>💎</span>
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={closeModal}
    >
      <div
        className="glass-panel flex max-h-[88vh] w-full max-w-xl flex-col rounded-t-3xl sm:rounded-3xl border border-amber-400/30 shadow-2xl animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div className="min-w-0">
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Hammer className="h-5 w-5 text-amber-400 shrink-0" />
              <span>سوق البناء والتوسيع</span>
            </h2>
            <p className="text-[11px] font-semibold text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>
                الصنايعية المتاحين:{' '}
                <span className="tabular-nums text-slate-200">
                  {computed.builderSlots - computed.activeBuildersUsed}/{computed.builderSlots}
                </span>
              </span>
              <span>•</span>
              <span className="whitespace-nowrap">
                رصيدك:{' '}
                <span dir="ltr" className="inline-block font-bold text-amber-300 tabular-nums">
                  {formatNumber(player.coins)}
                </span>{' '}
                جنيه
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={closeModal}
            className="rounded-xl bg-slate-800/80 p-2 text-slate-300 hover:text-white"
            aria-label="إغلاق"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Zone Tabs */}
        <div className="px-4 pt-3">
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-950/80 p-1.5 border border-white/10">
            <button
              type="button"
              onClick={() => setTab('ahwa')}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-black transition ${
                tab === 'ahwa'
                  ? 'bg-gradient-to-l from-amber-500 to-orange-500 text-slate-950 shadow-lg'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Coffee className="h-4 w-4" />
              <span>منطقة القهوة</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('cyber')}
              className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-black transition ${
                tab === 'cyber'
                  ? 'bg-gradient-to-l from-cyan-400 to-blue-500 text-slate-950 shadow-lg'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Gamepad2 className="h-4 w-4" />
              <span>منطقة السايبر</span>
            </button>
          </div>
        </div>

        {buildersFree === 0 && buildersTotal < 2 ? (
          <div className="mx-4 mt-2.5 flex items-center justify-between gap-2.5 rounded-2xl border border-amber-400/60 bg-gradient-to-l from-amber-500/25 via-orange-500/20 to-slate-900/95 px-3.5 py-2.5 shadow-lg shadow-amber-500/15">
            <div className="min-w-0 flex-1 text-xs font-black text-amber-100 leading-snug">
              👷‍♂️ الفني مشغول حالياً — افتح الفني التاني الدائم وابني محطتين معاً!
            </div>
            <button
              type="button"
              onClick={() => openModal('shop')}
              className="clash-btn-gold shrink-0 rounded-xl px-3 py-1.5 text-xs font-black text-slate-950 shadow active:scale-95 transition"
            >
              افتح الآن ⚡
            </button>
          </div>
        ) : !hasFreeBuilder ? (
          <div className="mx-4 mt-2.5 rounded-xl border border-orange-400/40 bg-orange-950/45 px-3 py-2 text-xs font-bold text-orange-200">
            ⚠️ كل الصنايعية مشغولين حالياً! استنى التطوير يخلص أو سرّع التطوير بالجواهر.
          </div>
        ) : null}

        {/* Station List */}
        <div className="custom-scroll flex-1 space-y-3 overflow-y-auto p-4">
          {zoneStations.map((cfg) => renderStationCard(cfg))}
        </div>
      </div>
    </div>
  );
};
