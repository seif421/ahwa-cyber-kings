import React from 'react';
import { Hammer, ShoppingBag, Swords, Trophy, Users } from 'lucide-react';
import { useGameStore, type ActiveModalType } from '../store/useGameStore';

interface DockItem {
  id: Exclude<ActiveModalType, null>;
  labelAr: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
  hero?: boolean;
}

const DOCK_ITEMS: DockItem[] = [
  {
    id: 'build',
    labelAr: 'بناء',
    icon: Hammer,
    accentClass: 'text-amber-300 border-amber-400/35 bg-amber-500/15',
  },
  {
    id: 'characters',
    labelAr: 'الشخصيات',
    icon: Users,
    accentClass: 'text-emerald-300 border-emerald-400/35 bg-emerald-500/15',
  },
  {
    id: 'pvp',
    labelAr: 'تحدي PvP',
    icon: Swords,
    accentClass: 'clash-btn-crimson text-white border-rose-300/60',
    hero: true,
  },
  {
    id: 'leaderboard',
    labelAr: 'الترتيب',
    icon: Trophy,
    accentClass: 'text-yellow-300 border-yellow-400/35 bg-yellow-500/15',
  },
  {
    id: 'shop',
    labelAr: 'الشحن',
    icon: ShoppingBag,
    accentClass: 'text-cyan-300 border-cyan-400/35 bg-cyan-500/15',
  },
];

export const BottomDock: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const openModal = useGameStore((s) => s.openModal);
  const placementMode = useGameStore((s) => s.placementMode);
  const moveMode = useGameStore((s) => s.moveMode);
  const selectedStationId = useGameStore((s) => s.selectedStationId);

  // Hide dock while placing/moving or inspecting a station so canvas & sheet stay uncluttered
  if (placementMode || moveMode || selectedStationId) return null;

  return (
    <nav
      aria-label="شريط الأوامر الرئيسي"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-2.5 sm:px-4 safe-bottom"
    >
      <div className="pointer-events-auto mx-auto flex max-w-lg items-end justify-between gap-1.5 rounded-3xl glass-panel border border-white/15 px-2.5 py-2 shadow-2xl">
        {DOCK_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeModal === item.id;

          if (item.hero) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => openModal(item.id)}
                className={`-mt-6 flex flex-col items-center justify-center rounded-2xl px-4 py-2.5 shadow-xl transition-transform active:scale-95 ${item.accentClass}`}
              >
                <Icon className="h-6 w-6 mb-0.5 drop-shadow" />
                <span className="text-[11px] font-black whitespace-nowrap">{item.labelAr}</span>
              </button>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => openModal(item.id)}
              className={`flex flex-1 flex-col items-center justify-center rounded-2xl border py-2 px-1 transition-all active:scale-95 ${
                isActive
                  ? 'border-amber-400 bg-amber-400/20 text-white shadow-md'
                  : `${item.accentClass} hover:brightness-125`
              }`}
            >
              <Icon className="h-5 w-5 mb-0.5" />
              <span className="text-[11px] font-extrabold whitespace-nowrap text-slate-100">
                {item.labelAr}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
