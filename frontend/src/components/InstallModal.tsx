import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  PlusSquare,
  Share,
  Smartphone,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import { useGameStore } from '../store/useGameStore';
import { SpriteImage } from './SpriteImage';

export const InstallModal: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const closeModal = useGameStore((s) => s.closeModal);
  const deferredPrompt = useGameStore((s) => s.deferredInstallPrompt);
  const setDeferredPrompt = useGameStore((s) => s.setDeferredInstallPrompt);
  const pushToast = useGameStore((s) => s.pushToast);

  const [installing, setInstalling] = useState(false);

  const isStandalone = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  }, []);

  if (activeModal !== 'install') return null;

  async function handleOneTapInstall() {
    if (!deferredPrompt) return;
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        pushToast('مبروك! تم تثبيت "قهوة وسايبر" على جهازك 🎉', 'reward');
        setDeferredPrompt(null);
      } else {
        pushToast('يمكنك تثبيت التطبيق في أي وقت من نفس الزر', 'info');
      }
    } finally {
      setInstalling(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={closeModal}
    >
      <div
        className="glass-panel flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-3xl sm:rounded-3xl border border-cyan-400/35 shadow-2xl animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <SpriteImage
              spriteKey="app_icon"
              alt="قهوة وسايبر"
              className="h-10 w-10 rounded-xl border border-amber-400/40"
              imgClassName="h-full w-full object-cover rounded-xl"
            />
            <div>
              <h2 className="text-base sm:text-lg font-black text-white">
                تثبيت تطبيق "قهوة وسايبر"
              </h2>
              <p className="text-[11px] font-semibold text-slate-400">
                شاشة كاملة بدون شريط المتصفح — تجربة ألعاب موبايل أصلية
              </p>
            </div>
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

        {/* Body */}
        <div className="custom-scroll flex-1 space-y-3.5 overflow-y-auto p-4">
          {isStandalone && (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-950/50 p-3 text-xs font-bold text-emerald-200">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0" />
              <span>أنت تلعب الآن من التطبيق المثبّت بالفعل! استمتع يا معلم 🎉</span>
            </div>
          )}

          {/* Chrome / Android 1-Tap PWA Install */}
          <div className="rounded-2xl border border-cyan-400/35 bg-gradient-to-l from-cyan-950/45 to-slate-900/90 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-black text-cyan-200">
              <Smartphone className="h-4 w-4 text-cyan-400" />
              <span>أندرويد وكروم (تثبيت فوري بضغطة واحدة)</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              تطبيق ويب خفيف وسريع (PWA) يُثبّت مباشرة على شاشة الموبايل بأيقونة اللعبة ويفتح بملء الشاشة.
            </p>
            {deferredPrompt ? (
              <button
                type="button"
                disabled={installing}
                onClick={() => void handleOneTapInstall()}
                className="w-full clash-btn-cyan rounded-2xl py-2.5 text-sm font-black text-slate-950 flex items-center justify-center gap-2"
              >
                <Download className="h-4 w-4" />
                <span>{installing ? 'جاري التثبيت...' : 'تثبيت التطبيق الآن بضغطة واحدة'}</span>
              </button>
            ) : (
              <div className="rounded-xl bg-slate-950/80 border border-white/10 p-2.5 text-[11px] font-semibold text-slate-300 leading-relaxed">
                من متصفح Chrome على أندرويد: اضغط على قائمة <strong>⋮</strong> بالأعلى ثم اختر{' '}
                <strong className="text-cyan-300">"تثبيت التطبيق" (Install App)</strong> أو{' '}
                <strong className="text-cyan-300">"إضافة إلى الشاشة الرئيسية"</strong>.
              </div>
            )}
          </div>

          {/* iOS Safari Step-by-Step Guide */}
          <div className="rounded-2xl border border-amber-400/35 bg-gradient-to-l from-amber-950/35 to-slate-900/90 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-sm font-black text-amber-200">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <span>آيفون وآيباد (Safari — أضف للشاشة الرئيسية)</span>
            </div>
            <ol className="space-y-2 text-xs font-bold text-slate-200">
              <li className="flex items-start gap-2 rounded-xl bg-slate-950/65 p-2.5 border border-white/5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400 text-[11px] font-black text-slate-950">
                  1
                </span>
                <span className="flex-1">
                  افتح اللعبة في متصفح <strong>Safari</strong> واضغط على زر المشاركة{' '}
                  <Share className="inline h-3.5 w-3.5 text-cyan-300 mx-0.5" /> أسفل الشاشة.
                </span>
              </li>
              <li className="flex items-start gap-2 rounded-xl bg-slate-950/65 p-2.5 border border-white/5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400 text-[11px] font-black text-slate-950">
                  2
                </span>
                <span className="flex-1">
                  اسحب للأسفل واختر{' '}
                  <strong className="text-amber-300">"إضافة إلى الشاشة الرئيسية"</strong>{' '}
                  <PlusSquare className="inline h-3.5 w-3.5 text-amber-300 mx-0.5" />.
                </span>
              </li>
              <li className="flex items-start gap-2 rounded-xl bg-slate-950/65 p-2.5 border border-white/5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400 text-[11px] font-black text-slate-950">
                  3
                </span>
                <span className="flex-1">
                  اضغط <strong className="text-emerald-300">"إضافة" (Add)</strong> — ستظهر أيقونة
                  "قهوة وسايبر" بين تطبيقاتك!
                </span>
              </li>
            </ol>
          </div>

          {/* Android APK Wrapper Info */}
          <div className="rounded-2xl border border-white/10 bg-slate-900/80 p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-black text-emerald-300">
              <ExternalLink className="h-4 w-4" />
              <span>نسخة أندرويد APK (TWA / Capacitor)</span>
            </div>
            <p className="text-[11px] font-semibold text-slate-300 leading-relaxed">
              تعمل اللعبة بتقنية PWA الجاهزة للتحويل الفوري إلى ملف Android APK عبر Bubblewrap TWA
              مع تحديثات تلقائية فورية بدون إعادة تحميل.
            </p>
            <div className="flex items-center gap-1.5 pt-1 text-[10px] font-bold text-slate-400">
              <Wifi className="h-3.5 w-3.5 text-cyan-400" />
              <span>ملاحظة: اللعبة أونلاين بالكامل وتتطلب اتصال إنترنت نشط لحفظ التقدم والمنافسات.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
