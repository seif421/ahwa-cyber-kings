import React from 'react';
import { AlertCircle, CheckCircle2, Info, Sparkles, X } from 'lucide-react';
import { useGameStore, type ToastKind } from '../store/useGameStore';

const STYLE_MAP: Record<
  ToastKind,
  { border: string; bg: string; icon: React.ComponentType<{ className?: string }>; iconColor: string }
> = {
  success: {
    border: 'border-emerald-400/40',
    bg: 'bg-emerald-950/90',
    icon: CheckCircle2,
    iconColor: 'text-emerald-300',
  },
  error: {
    border: 'border-rose-400/45',
    bg: 'bg-rose-950/92',
    icon: AlertCircle,
    iconColor: 'text-rose-300',
  },
  reward: {
    border: 'border-amber-400/55',
    bg: 'bg-amber-950/92',
    icon: Sparkles,
    iconColor: 'text-amber-300',
  },
  info: {
    border: 'border-cyan-400/40',
    bg: 'bg-slate-900/92',
    icon: Info,
    iconColor: 'text-cyan-300',
  },
};

export const ToastStack: React.FC = () => {
  const toasts = useGameStore((s) => s.toasts);
  const dismissToast = useGameStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed top-24 left-1/2 z-[90] flex w-[92%] max-w-md -translate-x-1/2 flex-col gap-2">
      {toasts.map((t) => {
        const style = STYLE_MAP[t.kind];
        const Icon = style.icon;
        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 shadow-xl backdrop-blur-md animate-pop-in ${style.border} ${style.bg}`}
          >
            <Icon className={`h-5 w-5 shrink-0 ${style.iconColor}`} />
            <span className="flex-1 text-xs sm:text-sm font-bold text-white leading-snug">
              {t.messageAr}
            </span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="rounded-lg p-1 text-slate-400 hover:text-white"
              aria-label="إغلاق التنبيه"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
