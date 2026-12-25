import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { useGameStore } from '../store/useGameStore';

export const OfflineGuard: React.FC = () => {
  const isOnline = useGameStore((s) => s.isOnline);
  const networkErrorMsg = useGameStore((s) => s.networkErrorMsg);
  const isRetrying = useGameStore((s) => s.isRetryingConnection);
  const retryConnection = useGameStore((s) => s.retryConnection);

  if (isOnline) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/92 backdrop-blur-md p-5"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="offline-guard-title"
    >
      <div className="w-full max-w-sm rounded-3xl border border-rose-500/40 bg-gradient-to-b from-slate-900 to-slate-950 p-6 text-center shadow-2xl animate-pop-in">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/15 border border-rose-500/35 text-rose-400">
          <WifiOff className="h-8 w-8 animate-pulse" />
        </div>

        <h2 id="offline-guard-title" className="text-xl font-extrabold text-white mb-2">
          انقطع الاتصال بالإنترنت
        </h2>

        <p className="text-sm text-slate-300 leading-relaxed mb-4">
          لا يوجد اتصال بالإنترنت — اللعبة تتطلب اتصال دائم بالواي فاي أو البيانات
        </p>

        {networkErrorMsg && (
          <div className="mb-4 rounded-xl bg-rose-950/50 border border-rose-500/25 px-3 py-2 text-xs text-rose-200">
            {networkErrorMsg}
          </div>
        )}

        <button
          type="button"
          onClick={() => void retryConnection()}
          disabled={isRetrying}
          className="w-full clash-btn-gold rounded-2xl py-3 px-4 font-extrabold text-slate-950 text-base flex items-center justify-center gap-2 disabled:opacity-60"
        >
          <RefreshCw className={`h-5 w-5 ${isRetrying ? 'animate-spin' : ''}`} />
          <span>{isRetrying ? 'جاري فحص الاتصال...' : 'إعادة المحاولة'}</span>
        </button>

        <p className="mt-3 text-[11px] text-slate-500">
          تُحفظ قهوتك ومنافسات المحافظات لحظياً على السيرفر
        </p>
      </div>
    </div>
  );
};
