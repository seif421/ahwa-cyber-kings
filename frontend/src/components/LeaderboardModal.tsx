import React, { useCallback, useEffect, useState } from 'react';
import { Crown, Flame, MapPin, Medal, RefreshCw, Trophy, Users, X, Zap } from 'lucide-react';
import { GOVERNORATES_MAP } from '@shared/gameConfig';
import type { LeaderboardResponse } from '@shared/types';
import { ApiClientError, apiClient } from '../api/client';
import { useGameStore } from '../store/useGameStore';
import { formatNumber } from '../utils/format';

function getRankStyle(rank: number): {
  badge: string;
  row: string;
  label: string;
} {
  if (rank === 1) {
    return {
      badge: 'bg-gradient-to-b from-yellow-300 to-amber-500 text-slate-950 shadow-lg',
      row: 'border-amber-400/55 bg-gradient-to-l from-amber-500/20 to-slate-900/90',
      label: '🥇',
    };
  }
  if (rank === 2) {
    return {
      badge: 'bg-gradient-to-b from-slate-200 to-slate-400 text-slate-950 shadow',
      row: 'border-slate-300/45 bg-gradient-to-l from-slate-400/15 to-slate-900/90',
      label: '🥈',
    };
  }
  if (rank === 3) {
    return {
      badge: 'bg-gradient-to-b from-orange-300 to-amber-700 text-slate-950 shadow',
      row: 'border-orange-500/45 bg-gradient-to-l from-orange-600/15 to-slate-900/90',
      label: '🥉',
    };
  }
  return {
    badge: 'bg-slate-800 text-slate-200 border border-white/10',
    row: 'border-white/10 bg-slate-900/80',
    label: `#${rank}`,
  };
}

export const LeaderboardModal: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const closeModal = useGameStore((s) => s.closeModal);
  const player = useGameStore((s) => s.player);

  const [tab, setTab] = useState<'players' | 'governorates'>('players');
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadLeaderboard = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiClient.getLeaderboard();
      setData(res);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.messageAr : 'تعذر تحميل قائمة الترتيب',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeModal === 'leaderboard') {
      void loadLeaderboard();
    }
  }, [activeModal, loadLeaderboard]);

  if (activeModal !== 'leaderboard' || !player) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={closeModal}
    >
      <div
        className="glass-panel flex max-h-[88vh] w-full max-w-xl flex-col rounded-t-3xl sm:rounded-3xl border border-yellow-400/35 shadow-2xl animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Trophy className="h-5 w-5 text-yellow-400" />
              <span>لوحة الشرف وحرب المحافظات</span>
            </h2>
            <p className="text-[11px] font-semibold text-slate-400">
              {data?.myRank ? `ترتيبك الحالي على الجمهورية: #${data.myRank}` : 'نافس بكؤوسك وارفع اسم محافظتك!'}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void loadLeaderboard()}
              disabled={loading}
              className="rounded-xl bg-slate-800/80 p-2 text-slate-300 hover:text-white"
              title="تحديث"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={closeModal}
              className="rounded-xl bg-slate-800/80 p-2 text-slate-300 hover:text-white"
              aria-label="إغلاق"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-4 pt-3">
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-950/80 p-1.5 border border-white/10">
            <button
              type="button"
              onClick={() => setTab('players')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs sm:text-sm font-black transition ${
                tab === 'players'
                  ? 'bg-gradient-to-l from-amber-400 to-yellow-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Medal className="h-4 w-4" />
              <span>أقوى المعلمين</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('governorates')}
              className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs sm:text-sm font-black transition ${
                tab === 'governorates'
                  ? 'bg-gradient-to-l from-cyan-400 to-blue-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <MapPin className="h-4 w-4" />
              <span>حرب المحافظات</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="custom-scroll flex-1 space-y-2.5 overflow-y-auto p-4">
          {errorMsg && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs font-bold text-rose-200">
              {errorMsg}
            </div>
          )}

          {loading && !data ? (
            <div className="py-10 text-center text-sm font-bold text-slate-400">
              جاري تحميل ترتيب الجمهورية...
            </div>
          ) : tab === 'players' ? (
            data?.topPlayers.map((entry) => {
              const rankStyle = getRankStyle(entry.rank);
              const gov = GOVERNORATES_MAP[entry.governorate];
              const isMe = entry.playerId === player.id;
              return (
                <div
                  key={entry.playerId}
                  className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3 py-2.5 ${
                    isMe ? 'border-cyan-400 bg-cyan-950/45 ring-1 ring-cyan-400/50' : rankStyle.row
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-black ${rankStyle.badge}`}
                    >
                      {rankStyle.label}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-black text-white">
                          {entry.username}
                        </span>
                        {entry.vipGoldBadge && (
                          <Crown className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                        )}
                        {isMe && (
                          <span className="rounded-md bg-cyan-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                            أنت
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] font-bold text-slate-300">
                        <span style={{ color: gov?.badgeColor ?? '#fbbf24' }}>
                          {gov?.nameAr ?? entry.governorate}
                        </span>
                        <span>خزنة Lv.{entry.hqLevel}</span>
                        <span className="inline-flex items-center gap-0.5 text-cyan-300">
                          <Zap className="h-3 w-3" />
                          {formatNumber(entry.esportsPower)}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-amber-300">
                          <Flame className="h-3 w-3" />
                          {formatNumber(entry.vibe)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 rounded-xl bg-slate-950/75 border border-yellow-400/30 px-2.5 py-1.5 text-xs font-black text-yellow-300 shrink-0">
                    <Trophy className="h-3.5 w-3.5" />
                    <span className="tabular-nums">{formatNumber(entry.trophies)}</span>
                  </div>
                </div>
              );
            })
          ) : (
            data?.topGovernorates.map((entry) => {
              const rankStyle = getRankStyle(entry.rank);
              const gov = GOVERNORATES_MAP[entry.governorate];
              const isMyGov = entry.governorate === player.governorate;
              return (
                <div
                  key={entry.governorate}
                  className={`flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-3 ${
                    isMyGov ? 'border-cyan-400 bg-cyan-950/45' : rankStyle.row
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-black ${rankStyle.badge}`}
                    >
                      {rankStyle.label}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: gov?.badgeColor ?? '#f59e0b' }}
                        />
                        <span className="text-sm sm:text-base font-black text-white truncate">
                          {gov?.nameAr ?? entry.governorate}
                        </span>
                        {isMyGov && (
                          <span className="rounded-md bg-cyan-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                            محافظتك
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-bold text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3 w-3 text-emerald-400" />
                          {entry.playerCount} قهوة
                        </span>
                        {entry.topPlayerUsername && (
                          <span className="truncate text-amber-200">
                            الزعيم: {entry.topPlayerUsername}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 rounded-xl bg-slate-950/75 border border-yellow-400/30 px-2.5 py-1.5 text-xs font-black text-yellow-300 shrink-0">
                    <Trophy className="h-3.5 w-3.5" />
                    <span className="tabular-nums">{formatNumber(entry.totalTrophies)}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
