import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  KeyRound,
  RefreshCw,
  Shield,
  X,
  XCircle,
} from 'lucide-react';
import { GOVERNORATES_MAP, PAYMENT_SKUS } from '@shared/gameConfig';
import type { AdminPaymentOrder } from '@shared/types';
import { ApiClientError, apiClient } from '../api/client';
import { useGameStore } from '../store/useGameStore';
import { formatArabicDateTime } from '../utils/format';

const ADMIN_SECRET_SESSION_KEY = 'ahwa_admin_secret_session';

const isLocalhost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname.endsWith('.local'));

export const AdminModal: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const closeModal = useGameStore((s) => s.closeModal);
  const pushToast = useGameStore((s) => s.pushToast);
  const syncWithServer = useGameStore((s) => s.syncWithServer);

  const [secretInput, setSecretInput] = useState(() => {
    try {
      return sessionStorage.getItem(ADMIN_SECRET_SESSION_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [unlockedSecret, setUnlockedSecret] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(ADMIN_SECRET_SESSION_KEY);
    } catch {
      return null;
    }
  });

  const [statusFilter, setStatusFilter] = useState<'submitted' | 'all' | 'approved' | 'rejected'>(
    'submitted',
  );
  const [orders, setOrders] = useState<AdminPaymentOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [noteByOrder, setNoteByOrder] = useState<Record<string, string>>({});

  // Receipt image blob URLs fetched with X-Admin-Secret
  const [receiptUrls, setReceiptUrls] = useState<Record<string, string>>({});
  const [zoomedImg, setZoomedImg] = useState<string | null>(null);

  const loadOrders = useCallback(
    async (secret: string, filter: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await apiClient.getAdminOrders(secret, filter);
        setOrders(res.orders);
        setUnlockedSecret(secret);
        try {
          sessionStorage.setItem(ADMIN_SECRET_SESSION_KEY, secret);
        } catch {
          // ignore
        }

        // Fetch receipt previews cleanly with X-Admin-Secret header
        const nextUrls: Record<string, string> = {};
        await Promise.all(
          res.orders.map(async (ord) => {
            if (!ord.receiptKey && !ord.receiptUrl) return;
            const url = await apiClient.fetchAdminReceiptObjectUrl(
              secret,
              ord.id,
              ord.receiptUrl,
            );
            if (url) nextUrls[ord.id] = url;
          }),
        );
        setReceiptUrls((prev) => {
          Object.values(prev).forEach((u) => URL.revokeObjectURL(u));
          return nextUrls;
        });
      } catch (err) {
        if (err instanceof ApiClientError && (err.status === 401 || err.status === 403)) {
          setUnlockedSecret(null);
          setErrorMsg('كلمة سر الإدارة غير صحيحة');
        } else {
          setErrorMsg(
            err instanceof ApiClientError ? err.messageAr : 'تعذر تحميل طلبات الشحن',
          );
        }
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (activeModal === 'admin' && unlockedSecret) {
      void loadOrders(unlockedSecret, statusFilter);
    }
  }, [activeModal, unlockedSecret, statusFilter, loadOrders]);

  useEffect(() => {
    return () => {
      Object.values(receiptUrls).forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (activeModal !== 'admin') return null;

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!secretInput.trim()) return;
    await loadOrders(secretInput.trim(), statusFilter);
  }

  async function handleReview(orderId: string, decision: 'approve' | 'reject') {
    if (!unlockedSecret || reviewingId) return;
    setReviewingId(orderId);
    setErrorMsg(null);
    try {
      const res = await apiClient.reviewAdminOrder(unlockedSecret, orderId, {
        decision,
        adminNote: noteByOrder[orderId]?.trim() || undefined,
      });
      pushToast(
        res.messageAr ||
          (decision === 'approve'
            ? 'تم القبول والشحن الفوري بنجاح ✅'
            : 'تم رفض الطلب'),
        decision === 'approve' ? 'reward' : 'info',
      );
      await loadOrders(unlockedSecret, statusFilter);
      // Also sync local player state in case owner tested with their own account
      await syncWithServer(true);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.messageAr : 'تعذر تنفيذ قرار المراجعة',
      );
    } finally {
      setReviewingId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/85 backdrop-blur-sm p-0 sm:p-4"
      onClick={closeModal}
    >
      <div
        className="glass-panel flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl border border-violet-400/40 shadow-2xl animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <Shield className="h-5 w-5 text-violet-400" />
              <span>لوحة إدارة المالك (مراجعة الشحن)</span>
            </h2>
            <p className="text-[11px] font-semibold text-slate-400">
              قبول وشحن فوري لطلبات إنستاباي وفودافون كاش بضغطة واحدة
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {unlockedSecret && (
              <button
                type="button"
                onClick={() => void loadOrders(unlockedSecret, statusFilter)}
                disabled={loading}
                className="rounded-xl bg-slate-800/80 p-2 text-slate-300 hover:text-white"
                title="تحديث الطلبات"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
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

        {/* Body */}
        <div className="custom-scroll flex-1 overflow-y-auto p-4">
          {!unlockedSecret ? (
            <form onSubmit={handleUnlock} className="mx-auto max-w-sm space-y-4 py-4">
              <div className="text-center">
                <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-violet-500/20 border border-violet-400/40 text-violet-300">
                  <KeyRound className="h-7 w-7" />
                </div>
                <h3 className="text-base font-black text-white">أدخل مفتاح إدارة المالك</h3>
                <p className="mt-1 text-xs text-slate-400">
                  مطلوب رمز X-Admin-Secret لعرض إيصالات الدفع وتفعيل الباقات
                </p>
              </div>

              {isLocalhost && (
                <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-center text-[11px] font-bold text-amber-200">
                  وضع التجربة المحلي: الرمز الافتراضي هو{' '}
                  <button
                    type="button"
                    dir="ltr"
                    onClick={() => setSecretInput('dev-admin-secret')}
                    className="underline font-black text-amber-300"
                  >
                    dev-admin-secret
                  </button>
                </div>
              )}

              <input
                type="password"
                dir="ltr"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder="Admin Secret"
                required
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-center text-sm font-bold text-white focus:border-violet-400 focus:outline-none"
              />

              {errorMsg && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs font-bold text-rose-200 text-center">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !secretInput.trim()}
                className="w-full clash-btn-violet rounded-2xl py-3 text-sm font-black text-white disabled:opacity-50"
              >
                {loading ? 'جاري التحقق...' : 'فتح لوحة الإدارة'}
              </button>
            </form>
          ) : (
            <div className="space-y-3.5">
              {/* Filter Tabs & Sign Out Admin */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 rounded-xl bg-slate-950/80 p-1 border border-white/10 text-xs font-bold">
                  {(
                    [
                      { id: 'submitted', label: 'قيد المراجعة' },
                      { id: 'all', label: 'الكل' },
                      { id: 'approved', label: 'مقبول' },
                      { id: 'rejected', label: 'مرفوض' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`rounded-lg px-2.5 py-1.5 transition ${
                        statusFilter === f.id
                          ? 'bg-violet-500 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setUnlockedSecret(null);
                    try {
                      sessionStorage.removeItem(ADMIN_SECRET_SESSION_KEY);
                    } catch {
                      // ignore
                    }
                  }}
                  className="text-[11px] font-bold text-slate-400 hover:text-rose-300"
                >
                  قفل اللوحة
                </button>
              </div>

              {errorMsg && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs font-bold text-rose-200">
                  {errorMsg}
                </div>
              )}

              {loading && orders.length === 0 ? (
                <div className="py-10 text-center text-sm font-bold text-slate-400">
                  جاري تحميل الطلبات...
                </div>
              ) : orders.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-slate-950/60 py-10 text-center text-sm font-bold text-slate-400">
                  لا توجد طلبات في هذا التصنيف حالياً
                </div>
              ) : (
                orders.map((ord) => {
                  const sku = PAYMENT_SKUS[ord.skuId];
                  const gov = GOVERNORATES_MAP[ord.playerGovernorate];
                  const imgUrl = receiptUrls[ord.id];
                  const canReview = ord.status === 'submitted';

                  return (
                    <div
                      key={ord.id}
                      className="rounded-2xl border border-white/10 bg-slate-900/90 p-3.5 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-black text-white">
                              {ord.playerUsername}
                            </span>
                            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                              {gov?.nameAr ?? ord.playerGovernorate}
                            </span>
                          </div>
                          <div dir="ltr" className="mt-0.5 text-[11px] text-slate-400 text-right">
                            {ord.playerEmail} • {ord.playerPhone}
                          </div>
                        </div>

                        <div className="text-left">
                          <div className="text-sm font-black text-emerald-300">
                            {sku?.nameAr ?? ord.skuId} — {ord.amountEgp} ج.م
                          </div>
                          <div className="text-[11px] font-bold text-amber-300">
                            {ord.referenceCode} •{' '}
                            {ord.method === 'instapay' ? 'إنستاباي' : 'فودافون كاش'}
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-xl bg-slate-950/75 border border-white/10 p-2.5 text-xs">
                        <div>
                          <span className="text-slate-400">مرجع المحوّل: </span>
                          <span dir="ltr" className="font-black text-cyan-200">
                            {ord.senderRef || '—'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400">التوقيت: </span>
                          <span className="font-bold text-slate-200">
                            {formatArabicDateTime(ord.createdAt)}
                          </span>
                        </div>
                        {ord.notes && (
                          <div className="sm:col-span-2 text-slate-300">
                            ملاحظة اللاعب: {ord.notes}
                          </div>
                        )}
                      </div>

                      {/* Receipt Preview */}
                      {imgUrl && (
                        <div className="flex items-center gap-3 rounded-xl bg-slate-950/60 border border-white/10 p-2">
                          <img
                            src={imgUrl}
                            alt={`إيصال ${ord.referenceCode}`}
                            className="h-20 w-20 rounded-lg object-cover border border-white/15 cursor-pointer"
                            onClick={() => setZoomedImg(imgUrl)}
                          />
                          <button
                            type="button"
                            onClick={() => setZoomedImg(imgUrl)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-slate-700"
                          >
                            <Eye className="h-4 w-4" />
                            <span>تكبير صورة الإيصال</span>
                          </button>
                        </div>
                      )}

                      {canReview ? (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            value={noteByOrder[ord.id] ?? ''}
                            onChange={(e) =>
                              setNoteByOrder((prev) => ({ ...prev, [ord.id]: e.target.value }))
                            }
                            placeholder="ملاحظة للمستخدم (اختياري، مثلاً سبب الرفض)"
                            className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 text-xs font-semibold text-white placeholder-slate-500 focus:border-violet-400 focus:outline-none"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={reviewingId === ord.id}
                              onClick={() => void handleReview(ord.id, 'approve')}
                              className="clash-btn-emerald rounded-xl py-2.5 text-xs sm:text-sm font-black text-slate-950 flex items-center justify-center gap-1.5 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              <span>✅ قبول وشحن فوري</span>
                            </button>
                            <button
                              type="button"
                              disabled={reviewingId === ord.id}
                              onClick={() => void handleReview(ord.id, 'reject')}
                              className="clash-btn-crimson rounded-xl py-2.5 text-xs sm:text-sm font-black text-white flex items-center justify-center gap-1.5 disabled:opacity-50"
                            >
                              <XCircle className="h-4 w-4" />
                              <span>❌ رفض</span>
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between text-xs font-bold pt-1">
                          <span
                            className={
                              ord.status === 'approved'
                                ? 'text-emerald-300'
                                : ord.status === 'rejected'
                                  ? 'text-rose-300'
                                  : 'text-slate-400'
                            }
                          >
                            الحالة:{' '}
                            {ord.status === 'approved'
                              ? 'تم القبول والشحن ✅'
                              : ord.status === 'rejected'
                                ? 'مرفوض ❌'
                                : 'في انتظار الدفع'}
                          </span>
                          {ord.adminNote && (
                            <span className="text-slate-400">ملاحظة: {ord.adminNote}</span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>

      {/* Receipt Lightbox */}
      {zoomedImg && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/90 p-4"
          onClick={() => setZoomedImg(null)}
        >
          <img
            src={zoomedImg}
            alt="إيصال التحويل بالحجم الكامل"
            className="max-h-[88vh] max-w-full rounded-2xl border border-white/20 shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
