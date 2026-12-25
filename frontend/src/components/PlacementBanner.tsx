import React from 'react';
import { Check, MapPin, Move, X } from 'lucide-react';
import { STATIONS_CONFIG } from '@shared/gameConfig';
import { useGameStore } from '../store/useGameStore';

export const PlacementBanner: React.FC = () => {
  const placementMode = useGameStore((s) => s.placementMode);
  const moveMode = useGameStore((s) => s.moveMode);
  const stations = useGameStore((s) => s.stations);
  const cancelModes = useGameStore((s) => s.cancelModes);

  if (!placementMode && !moveMode) return null;

  let titleAr = '';
  let subtitleAr = '';
  let isMove = false;

  if (placementMode) {
    const cfg = STATIONS_CONFIG[placementMode.stationType];
    titleAr = `وضع: ${cfg.nameAr} (${cfg.footprint.w}×${cfg.footprint.h})`;
    subtitleAr = 'اضغط على أي مربع أخضر داخل المنطقة المفتوحة للبناء';
  } else if (moveMode) {
    isMove = true;
    const st = stations.find((s) => s.id === moveMode.stationId);
    const cfg = st ? STATIONS_CONFIG[st.type] : null;
    titleAr = `نقل: ${cfg?.nameAr ?? 'المحطة'}`;
    subtitleAr = 'اضغط على المكان الجديد الأخضر على الخريطة لنقل المحطة';
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 px-3 safe-bottom">
      <div className="pointer-events-auto mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border-2 border-emerald-400/60 bg-slate-950/92 px-3.5 py-2.5 shadow-2xl backdrop-blur-md animate-slide-up">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
            {isMove ? <Move className="h-5 w-5" /> : <MapPin className="h-5 w-5" />}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-black text-white truncate">
              <Check className="h-4 w-4 text-emerald-400 shrink-0" />
              <span className="truncate">{titleAr}</span>
            </div>
            <p className="text-[11px] font-semibold text-emerald-200/90 leading-snug">
              {subtitleAr}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={cancelModes}
          className="clash-btn-crimson flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-black text-white shrink-0"
        >
          <X className="h-4 w-4" />
          <span>إلغاء</span>
        </button>
      </div>
    </div>
  );
};
