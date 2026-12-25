import React, { useState } from 'react';
import { Crown, Lock, MessageCircle, Sparkles, Unlock, Users, X } from 'lucide-react';
import {
  CHARACTER_LIST,
  CUSTOMER_LIST,
  STAFF_LIST,
  STATIONS_CONFIG,
} from '@shared/gameConfig';
import type { CharacterConfig } from '@shared/types';
import { useGameStore } from '../store/useGameStore';
import { SpriteImage } from './SpriteImage';

export const CharactersModal: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const closeModal = useGameStore((s) => s.closeModal);
  const computed = useGameStore((s) => s.computed);

  const [filter, setFilter] = useState<'all' | 'staff' | 'customer'>('all');
  const [quoteIdxMap, setQuoteIdxMap] = useState<Record<string, number>>({});

  if (activeModal !== 'characters' || !computed) return null;

  const list =
    filter === 'staff' ? STAFF_LIST : filter === 'customer' ? CUSTOMER_LIST : CHARACTER_LIST;

  function cycleQuote(char: CharacterConfig) {
    setQuoteIdxMap((prev) => ({
      ...prev,
      [char.id]: ((prev[char.id] ?? 0) + 1) % Math.max(1, char.catchphrasesAr.length),
    }));
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={closeModal}
    >
      <div
        className="glass-panel flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl border border-emerald-400/30 shadow-2xl animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Users className="h-5 w-5 text-emerald-400" />
              <span>نجوم القهوة والسايبر</span>
            </h2>
            <p className="text-[11px] font-semibold text-slate-400">
              طاقم العمل والزباين المصريين — اضغط على أي شخصية لتسمع إفيهاتها!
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

        {/* Filter Tabs */}
        <div className="px-4 pt-3">
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-950/80 p-1 border border-white/10 text-xs font-extrabold">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-xl py-2 transition ${
                filter === 'all'
                  ? 'bg-emerald-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              الكل ({CHARACTER_LIST.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('staff')}
              className={`rounded-xl py-2 transition ${
                filter === 'staff'
                  ? 'bg-amber-400 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              طاقم العمل ({STAFF_LIST.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('customer')}
              className={`rounded-xl py-2 transition ${
                filter === 'customer'
                  ? 'bg-cyan-400 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              الزباين ({CUSTOMER_LIST.length})
            </button>
          </div>
        </div>

        {/* Character Cards */}
        <div className="custom-scroll grid flex-1 grid-cols-1 sm:grid-cols-2 gap-3 overflow-y-auto p-4">
          {list.map((char) => {
            const isUnlocked = computed.hqLevel >= char.unlockHqLevel;
            const quoteIdx = quoteIdxMap[char.id] ?? 0;
            const quote = char.catchphrasesAr[quoteIdx] ?? '';
            const preferredStationName = STATIONS_CONFIG[char.preferredStation]?.nameAr ?? '';

            return (
              <button
                key={char.id}
                type="button"
                onClick={() => cycleQuote(char)}
                className={`text-right rounded-2xl border p-3 transition hover:brightness-110 active:scale-[0.99] ${
                  isUnlocked
                    ? 'border-white/15 bg-slate-900/85'
                    : 'border-slate-800 bg-slate-950/80 opacity-75'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="relative">
                    <SpriteImage
                      spriteKey={char.spriteKey}
                      alt={char.nameAr}
                      className="h-14 w-14 rounded-2xl border bg-slate-950/80 p-1"
                    />
                    <span
                      className="absolute -bottom-1 -left-1 h-3.5 w-3.5 rounded-full border-2 border-slate-950"
                      style={{ backgroundColor: char.accentColor }}
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1.5">
                      <h4 className="text-sm font-black text-white truncate flex items-center gap-1">
                        <span>{char.nameAr}</span>
                        {char.isVip && <Crown className="h-3.5 w-3.5 text-amber-400 shrink-0" />}
                      </h4>
                      {isUnlocked ? (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-300 shrink-0">
                          <Unlock className="h-2.5 w-2.5" />
                          مفتوح
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 rounded-md bg-slate-800 border border-slate-700 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-300 shrink-0">
                          <Lock className="h-2.5 w-2.5" />
                          خزنة Lv.{char.unlockHqLevel}
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] font-bold text-slate-300">{char.titleAr}</p>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[10px] font-bold">
                      <span
                        className={`rounded-md px-1.5 py-0.5 ${
                          char.role === 'staff'
                            ? 'bg-amber-500/20 text-amber-200'
                            : 'bg-cyan-500/20 text-cyan-200'
                        }`}
                      >
                        {char.role === 'staff' ? 'طاقم القهوة' : 'زبون مميز'}
                      </span>
                      <span className="rounded-md bg-slate-800/90 px-1.5 py-0.5 text-slate-300">
                        المكان: {preferredStationName}
                      </span>
                      <span className="inline-flex items-center gap-0.5 rounded-md bg-violet-500/20 px-1.5 py-0.5 text-violet-200">
                        <Sparkles className="h-2.5 w-2.5" />
                        ×{char.spendMultiplier.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Egyptian Catchphrase Speech Bubble */}
                <div className="mt-2.5 flex items-start gap-1.5 rounded-xl bg-slate-950/75 border border-white/10 px-2.5 py-2 text-[11px] font-bold text-amber-100/95">
                  <MessageCircle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span className="leading-snug">"{quote}"</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
