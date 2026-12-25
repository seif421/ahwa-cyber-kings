import React from 'react';
import { AlertCircle, CheckCircle2, Info, Sparkles, X } from 'lucide-react';
import { useGameStore, type ToastKind } from '../store/useGameStore';

const STYLE_MAP: Record<
  ToastKind,
  {
    border: string;
    bg: string;
    dot: string;
    icon: React.ComponentType<{ className?: string }>;
    iconColor: string;
  }
> = {
  success: {
    border: 'border-emerald-400/45',
    bg: 'bg-emerald-950/88',
    dot: 'bg-emerald-400',
    icon: CheckCircle2,
    iconColor: 'text-emerald-300',
  },
  error: {
    border: 'border-rose-400/50',
    bg: 'bg-rose-950/90',
    dot: 'bg-rose-400',
    icon: AlertCircle,
    iconColor: 'text-rose-300',
  },
  reward: {
    border: 'border-amber-400/55',
    bg: 'bg-amber-950/90',
    dot: 'bg-amber-400',
    icon: Sparkles,
    iconColor: 'text-amber-300',
  },
  info: {
    border: 'border-cyan-400/45',
    bg: 'bg-slate-900/90',
    dot: 'bg-cyan-400',
    icon: Info,
    iconColor: 'text-cyan-300',
  },
};

export const ToastStack: React.FC = () => {
  const toasts = useGameStore((s) => s.toasts);
  const dismissToast = useGameStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  const visibleToasts = toasts.slice(-2);

  return (
    <div className="pointer-events-none fixed top-14 sm:top-16 left-1/2 z-[90] flex -translate-x-1/2 flex-col items-center gap-1.5 px-2">
      {visibleToasts.map((t) => {
        const style = STYLE_MAP[t.kind];
        const Icon = style.icon;
        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex max-w-[320px] sm:max-w-[380px] items-center gap-2 rounded-full border px-3 py-1.5 shadow-lg backdrop-blur-md animate-pop-in ${style.border} ${style.bg}`}
          >
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${style.dot}`} />
            <Icon className={`h-3.5 w-3.5 shrink-0 ${style.iconColor}`} />
            <span className="min-w-0 flex-1 truncate text-xs font-semibold text-white leading-tight">
              {t.messageAr}
            </span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="shrink-0 rounded-full p-0.5 text-slate-400 hover:text-white transition"
              aria-label="إغلاق التنبيه"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
