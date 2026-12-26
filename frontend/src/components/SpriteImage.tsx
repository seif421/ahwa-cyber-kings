import React, { useState } from 'react';
import {
  Coffee,
  Cpu,
  Crown,
  CupSoda,
  Dices,
  Flame,
  Gamepad2,
  Glasses,
  Mic,
  Monitor,
  Target,
  Tv,
  User,
  Wifi,
  Wind,
} from 'lucide-react';
import type { SpriteKey } from '@shared/types';

interface SpriteImageProps {
  spriteKey: SpriteKey;
  alt: string;
  className?: string;
  imgClassName?: string;
}

const FALLBACK_STYLES: Record<
  string,
  { bg: string; icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  cafe_hq: { bg: 'from-amber-500/30 to-orange-900/50', icon: Crown, color: 'text-amber-300' },
  tea_bar: { bg: 'from-amber-600/30 to-yellow-900/50', icon: Coffee, color: 'text-amber-200' },
  shisha_station: { bg: 'from-rose-600/30 to-amber-900/50', icon: Flame, color: 'text-rose-300' },
  domino_table: { bg: 'from-orange-500/30 to-stone-800/60', icon: Dices, color: 'text-orange-200' },
  match_tv: { bg: 'from-emerald-500/30 to-slate-900/60', icon: Tv, color: 'text-emerald-300' },
  juice_bar: { bg: 'from-lime-500/30 to-emerald-900/60', icon: CupSoda, color: 'text-lime-300' },
  billiard_table: { bg: 'from-emerald-600/30 to-teal-950/70', icon: Target, color: 'text-emerald-300' },
  gaming_pc: { bg: 'from-cyan-500/30 to-indigo-950/70', icon: Monitor, color: 'text-cyan-300' },
  ps5_booth: { bg: 'from-blue-500/30 to-violet-950/70', icon: Gamepad2, color: 'text-blue-300' },
  fiber_router: { bg: 'from-teal-500/30 to-slate-900/70', icon: Wifi, color: 'text-teal-300' },
  ac_generator: { bg: 'from-sky-500/30 to-slate-900/70', icon: Wind, color: 'text-sky-300' },
  vr_pod: { bg: 'from-fuchsia-500/30 to-purple-950/70', icon: Glasses, color: 'text-fuchsia-300' },
  streaming_booth: { bg: 'from-rose-500/30 to-indigo-950/70', icon: Mic, color: 'text-rose-300' },
  app_icon: { bg: 'from-amber-500/30 to-cyan-700/40', icon: Cpu, color: 'text-amber-300' },
};

function getSpriteUrl(spriteKey: SpriteKey): string {
  if (spriteKey === 'app_icon') return '/assets/sprites/app_icon_192.png';
  return `/assets/sprites/${spriteKey}.webp`;
}

export const SpriteImage: React.FC<SpriteImageProps> = ({
  spriteKey,
  alt,
  className = 'w-12 h-12',
  imgClassName = 'w-full h-full object-contain',
}) => {
  const [failed, setFailed] = useState(false);
  const [fallbackTriedPng, setFallbackTriedPng] = useState(false);

  const src =
    spriteKey === 'app_icon' && fallbackTriedPng
      ? '/assets/sprites/app_icon.png'
      : getSpriteUrl(spriteKey);

  if (failed) {
    const fallback = FALLBACK_STYLES[spriteKey] ?? {
      bg: 'from-violet-500/30 to-slate-900/70',
      icon: User,
      color: 'text-violet-200',
    };
    const Icon = fallback.icon;
    return (
      <div
        className={`rounded-xl bg-gradient-to-br ${fallback.bg} border border-white/10 flex items-center justify-center shrink-0 ${className}`}
        aria-label={alt}
      >
        <Icon className={`w-1/2 h-1/2 ${fallback.color}`} />
      </div>
    );
  }

  return (
    <div className={`flex items-center justify-center shrink-0 overflow-hidden ${className}`}>
      <img
        src={src}
        alt={alt}
        loading="lazy"
        draggable={false}
        className={imgClassName}
        onError={() => {
          if (spriteKey === 'app_icon' && !fallbackTriedPng) {
            setFallbackTriedPng(true);
          } else {
            setFailed(true);
          }
        }}
      />
    </div>
  );
};
