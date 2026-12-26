import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Coins,
  CreditCard,
  Eye,
  Gem,
  KeyRound,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { GOVERNORATES_MAP, PAYMENT_SKUS, STARTING_RESOURCES } from '@shared/gameConfig';
import type {
  AdminOverviewStats,
  AdminPaymentOrder,
  AdminPlayerSummary,
} from '@shared/types';
import { ApiClientError, apiClient } from '../api/client';
import { useGameStore } from '../store/useGameStore';
import { formatArabicDateTime, formatCompactNumber } from '../utils/format';

const ADMIN_SECRET_STORAGE_KEY = 'ahwa_admin_secret_v1';

function getInitialAdminSecret(): string {
  try {
    const hash = window.location.hash || '';
    const match = hash.match(/key=([^&]+)/);
    if (match && match[1]) {
      const decoded = decodeURIComponent(match[1]).trim();
      if (decoded) {
        localStorage.setItem(ADMIN_SECRET_STORAGE_KEY, decoded);
        return decoded;
      }
    }
    return localStorage.getItem(ADMIN_SECRET_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

const isLocalhost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname.endsWith('.local'));

type AdminTab = 'players' | 'bots' | 'orders';

export const AdminModal: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const closeModal = useGameStore((s) => s.closeModal);
  const pushToast = useGameStore((s) => s.pushToast);
  const syncWithServer = useGameStore((s) => s.syncWithServer);

  const [secretInput, setSecretInput] = useState(() => getInitialAdminSecret());
  const [unlockedSecret, setUnlockedSecret] = useState<string | null>(() => {
    const initial = getInitialAdminSecret();
    return initial || null;
  });

  const [activeTab, setActiveTab] = useState<AdminTab>('players');
  const [searchQuery, setSearchQuery] = useState('');
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [players, setPlayers] = useState<AdminPlayerSummary[]>([]);

  const [statusFilter, setStatusFilter] = useState<'submitted' | 'all' | 'approved' | 'rejected'>(
    'submitted',
  );
  const [orders, setOrders] = useState<AdminPaymentOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteByOrder, setNoteByOrder] = useState<Record<string, string>>({});

  // Receipt image blob URLs fetched with X-Admin-Secret
  const [receiptUrls, setReceiptUrls] = useState<Record<string, string>>({});
  const [zoomedImg, setZoomedImg] = useState<string | null>(null);

  const loadAll = useCallback(
    async (secret: string, orderFilter: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [overviewRes, ordersRes] = await Promise.all([
          apiClient.getAdminOverview(secret),
          apiClient.getAdminOrders(secret, orderFilter),
        ]);

        setStats(overviewRes.stats);
        setPlayers(overviewRes.players);
        setOrders(ordersRes.orders);
        setUnlockedSecret(secret);
        try {
          localStorage.setItem(ADMIN_SECRET_STORAGE_KEY, secret);
        } catch {
          // ignore
        }

        // Fetch receipt previews cleanly with X-Admin-Secret header
        const nextUrls: Record<string, string> = {};
        await Promise.all(
          ordersRes.orders.map(async (ord) => {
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
            err instanceof ApiClientError ? err.messageAr : 'تعذر تحميل بيانات لوحة الإدارة',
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
      void loadAll(unlockedSecret, statusFilter);
    }
  }, [activeModal, unlockedSecret, statusFilter, loadAll]);

  useEffect(() => {
    return () => {
      Object.values(receiptUrls).forEach((u) => URL.revokeObjectURL(u));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const realPlayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return players.filter((p) => {
      if (p.isBot) return false;
      if (!q) return true;
      return (
        p.username.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        (p.phone ?? '').toLowerCase().includes(q)
      );
    });
  }, [players, searchQuery]);

  const botPlayers = useMemo(() => players.filter((p) => p.isBot), [players]);

  if (activeModal !== 'admin') return null;

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!secretInput.trim()) return;
    await loadAll(secretInput.trim(), statusFilter);
  }

  async function handleReview(orderId: string, decision: 'approve' | 'reject') {
    if (!unlockedSecret || busyId) return;
    setBusyId(orderId);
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
      await loadAll(unlockedSecret, statusFilter);
      await syncWithServer(true);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.messageAr : 'تعذر تنفيذ قرار المراجعة',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleAdjustPlayer(
    playerId: string,
    payload: {
      coinsSet?: number;
      coinsDelta?: number;
      gemsSet?: number;
      gemsDelta?: number;
      clearBill?: boolean;
    },
  ) {
    if (!unlockedSecret || busyId) return;
    setBusyId(playerId);
    setErrorMsg(null);
    try {
      const res = await apiClient.adjustAdminPlayer(unlockedSecret, playerId, payload);
      pushToast(res.messageAr, 'reward');
      await loadAll(unlockedSecret, statusFilter);
      await syncWithServer(true);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.messageAr : 'تعذر تعديل حساب اللاعب',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleDeletePlayer(player: AdminPlayerSummary) {
    if (!unlockedSecret || busyId) return;
    const confirmed = window.confirm(
      `متأكد إنك عايز تحذف "${player.username}" نهائياً من السيرفر؟`,
    );
    if (!confirmed) return;
    setBusyId(player.id);
    setErrorMsg(null);
    try {
      const res = await apiClient.deleteAdminPlayer(unlockedSecret, player.id);
      pushToast(res.messageAr, 'info');
      await loadAll(unlockedSecret, statusFilter);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.messageAr : 'تعذر حذف الحساب',
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleResetAllReal() {
    if (!unlockedSecret || busyId) return;
    const confirmed = window.confirm(
      `متأكد إنك عايز تصفر رصيد كل اللعيبة الحقيقيين إلى ${STARTING_RESOURCES.coins.toLocaleString('ar-EG')} جنيه؟`,
    );
    if (!confirmed) return;
    setBusyId('reset-all');
    setErrorMsg(null);
    try {
      const res = await apiClient.resetRealBalances(unlockedSecret);
      pushToast(res.messageAr, 'reward');
      await loadAll(unlockedSecret, statusFilter);
      await syncWithServer(true);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.messageAr : 'تعذر تصفير الأرصدة',
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/85 backdrop-blur-sm p-0 sm:p-4"
      onClick={closeModal}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-t-3xl sm:rounded-3xl border border-violet-400/40 bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4 bg-gradient-to-l from-violet-500/15 to-transparent">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-400 to-indigo-600 text-white shadow">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-black text-white">لوحة تحكم المالك (Admin)</h2>
              <p className="text-xs font-bold text-slate-400">
                متابعة اللعيبة الحقيقيين، البوتس، وطلبات شحن InstaPay / VF Cash
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {unlockedSecret && (
              <button
                type="button"
                onClick={() => void loadAll(unlockedSecret, statusFilter)}
                disabled={loading}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-200 hover:text-white disabled:opacity-50"
                title="تحديث البيانات"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={closeModal}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-700 bg-slate-800 text-slate-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {!unlockedSecret ? (
            <form onSubmit={handleUnlock} className="space-y-4 max-w-md mx-auto py-4">
              <div className="rounded-2xl border border-violet-400/30 bg-violet-500/10 p-4 text-center">
                <KeyRound className="h-8 w-8 text-violet-300 mx-auto mb-2" />
                <div className="text-sm font-black text-white">أدخل كلمة سر الإدارة</div>
                <p className="mt-1 text-xs font-semibold text-slate-300">
                  مطلوب كود <code className="text-violet-200">X-Admin-Secret</code> للوصول إلى
                  بيانات اللعيبة وطلبات الشحن.
                </p>
              </div>

              <input
                type="password"
                value={secretInput}
                onChange={(e) => setSecretInput(e.target.value)}
                placeholder="أدخل ADMIN_SECRET..."
                dir="ltr"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-3 text-sm font-bold text-white outline-none focus:border-violet-400 text-center"
                required
              />

              {isLocalhost && (
                <div className="text-center text-[11px] font-bold text-slate-400">
                  في وضع التطوير المحلي:{' '}
                  <button
                    type="button"
                    onClick={() => setSecretInput('dev-admin-secret')}
                    className="text-violet-300 underline"
                  >
                    dev-admin-secret
                  </button>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200 text-center">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-gradient-to-l from-violet-500 to-indigo-600 py-3 text-sm font-black text-white shadow-lg hover:brightness-110 disabled:opacity-60"
              >
                {loading ? 'جاري التحقق...' : 'فتح لوحة الإدارة'}
              </button>
            </form>
          ) : (
            <>
              {/* Overview KPI Cards */}
              {stats && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-3">
                    <div className="text-[10px] font-bold text-emerald-300">لعيبة حقيقيين</div>
                    <div className="mt-1 text-lg font-black text-white tabular-nums">
                      {stats.realPlayersCount}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-cyan-400/30 bg-cyan-500/10 p-3">
                    <div className="text-[10px] font-bold text-cyan-300">نشطين (24 ساعة)</div>
                    <div className="mt-1 text-lg font-black text-white tabular-nums">
                      {stats.activeLast24hCount}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-slate-700 bg-slate-800/70 p-3">
                    <div className="text-[10px] font-bold text-slate-400">عدد البوتس</div>
                    <div className="mt-1 text-lg font-black text-slate-200 tabular-nums">
                      {stats.botsCount}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3">
                    <div className="text-[10px] font-bold text-amber-300">طلبات شحن معلقة</div>
                    <div className="mt-1 text-lg font-black text-amber-200 tabular-nums">
                      {stats.pendingOrdersCount}
                    </div>
                  </div>
                  <div className="rounded-2xl border border-fuchsia-400/30 bg-fuchsia-500/10 p-3 col-span-2 sm:col-span-1">
                    <div className="text-[10px] font-bold text-fuchsia-300">إيراد الشحن</div>
                    <div className="mt-1 text-lg font-black text-fuchsia-100 tabular-nums">
                      {stats.approvedRevenueEgp.toLocaleString('ar-EG')} ج
                    </div>
                  </div>
                </div>
              )}

              {/* Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('players')}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition ${
                      activeTab === 'players'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    اللعيبة الحقيقيين ({stats?.realPlayersCount ?? realPlayers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('bots')}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition ${
                      activeTab === 'bots'
                        ? 'bg-slate-200 text-slate-950'
                        : 'bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    <Bot className="h-3.5 w-3.5" />
                    البوتس ({stats?.botsCount ?? botPlayers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('orders')}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-black transition ${
                      activeTab === 'orders'
                        ? 'bg-violet-500 text-white'
                        : 'bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    <CreditCard className="h-3.5 w-3.5" />
                    طلبات الشحن ({stats?.pendingOrdersCount ?? 0})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setUnlockedSecret(null);
                    try {
                      localStorage.removeItem(ADMIN_SECRET_STORAGE_KEY);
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
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200">
                  {errorMsg}
                </div>
              )}

              {/* TAB 1: REAL PLAYERS */}
              {activeTab === 'players' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="relative flex-1 min-w-[200px]">
                      <Search className="h-4 w-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="ابحث بالاسم أو الإيميل أو الموبايل..."
                        className="w-full rounded-xl border border-slate-700 bg-slate-950 pr-9 pl-3 py-2 text-xs font-bold text-white outline-none focus:border-emerald-400"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleResetAllReal()}
                      disabled={busyId === 'reset-all'}
                      className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-black text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      تصفير أرصدة الكل لـ {formatCompactNumber(STARTING_RESOURCES.coins)}
                    </button>
                  </div>

                  {realPlayers.length === 0 ? (
                    <div className="rounded-2xl border border-slate-800 bg-slate-950/50 p-8 text-center text-xs font-bold text-slate-400">
                      مفيش لعيبة حقيقيين مطابقين للبحث حالياً.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {realPlayers.map((p) => {
                        const gov = GOVERNORATES_MAP[p.governorate];
                        const isBusy = busyId === p.id;
                        return (
                          <div
                            key={p.id}
                            className="rounded-2xl border border-emerald-400/25 bg-slate-950/80 p-3.5 space-y-2.5"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-black text-white">
                                    {p.username}
                                  </span>
                                  <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-black text-amber-200">
                                    مقر Lv.{p.hqLevel}
                                  </span>
                                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                                    {gov?.nameAr ?? p.governorate}
                                  </span>
                                  {p.unpaidBillTotal > 0 && (
                                    <span className="rounded-full bg-rose-500/20 border border-rose-400/50 px-2 py-0.5 text-[10px] font-black text-rose-200">
                                      عليه فاتورة {formatCompactNumber(p.unpaidBillTotal)}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-400">
                                  <span dir="ltr">{p.email}</span>
                                  {p.phone && <span dir="ltr">• {p.phone}</span>}
                                  <span>• {p.stationsCount} مباني</span>
                                  <span>• آخر نشاط: {formatArabicDateTime(p.lastCollectedAt)}</span>
                                </div>
                              </div>

                              <div className="flex items-center gap-3 text-xs font-black">
                                <span className="flex items-center gap-1 text-amber-300">
                                  <Coins className="h-3.5 w-3.5" />
                                  {p.coins.toLocaleString('ar-EG')}
                                </span>
                                <span className="flex items-center gap-1 text-fuchsia-300">
                                  <Gem className="h-3.5 w-3.5" />
                                  {p.gems.toLocaleString('ar-EG')}
                                </span>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-800/80">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleAdjustPlayer(p.id, { coinsDelta: 50_000 })}
                                className="rounded-lg bg-amber-500/15 border border-amber-400/35 px-2.5 py-1 text-[11px] font-black text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                              >
                                +50 ألف كاش
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleAdjustPlayer(p.id, { gemsDelta: 50 })}
                                className="rounded-lg bg-fuchsia-500/15 border border-fuchsia-400/35 px-2.5 py-1 text-[11px] font-black text-fuchsia-200 hover:bg-fuchsia-500/25 disabled:opacity-50"
                              >
                                +50 جوهرة
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleAdjustPlayer(p.id, { coinsSet: STARTING_RESOURCES.coins })
                                }
                                className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:border-amber-400/50 disabled:opacity-50"
                              >
                                تصفير لـ 25 ألف
                              </button>
                              {p.unpaidBillTotal > 0 && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleAdjustPlayer(p.id, { clearBill: true })}
                                  className="flex items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-1 text-[11px] font-black text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                                >
                                  <Receipt className="h-3 w-3" />
                                  مسح الفاتورة
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDeletePlayer(p)}
                                className="mr-auto flex items-center gap-1 rounded-lg bg-rose-500/15 border border-rose-400/35 px-2.5 py-1 text-[11px] font-black text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                              >
                                <Trash2 className="h-3 w-3" />
                                حذف
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: BOTS */}
              {activeTab === 'bots' && (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs font-semibold text-slate-300">
                    البوتس دي موجودة بس عشان اللعيبة الجداد يلاقوا خصوم في الـ PvP. عددهم قليل
                    عشان أي لاعب حقيقي جديد يظهر لك بوضوح في تاب «اللعيبة الحقيقيين».
                  </div>
                  {botPlayers.length === 0 ? (
                    <div className="rounded-2xl border border-slate-800 bg-slate-950/50 p-8 text-center text-xs font-bold text-slate-400">
                      مفيش بوتس حالياً.
                    </div>
                  ) : (
                    botPlayers.map((b) => {
                      const gov = GOVERNORATES_MAP[b.governorate];
                      return (
                        <div
                          key={b.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-800 bg-slate-950/70 px-3.5 py-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-black text-slate-200">
                                {b.username}
                              </span>
                              <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-400">
                                مقر Lv.{b.hqLevel} • {gov?.nameAr ?? b.governorate}
                              </span>
                            </div>
                            <div className="mt-0.5 text-[11px] font-semibold text-slate-400">
                              رصيد: {b.coins.toLocaleString('ar-EG')} جنيه • {b.stationsCount} مباني
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => void handleDeletePlayer(b)}
                            className="flex items-center gap-1 rounded-lg bg-rose-500/15 border border-rose-400/35 px-2.5 py-1.5 text-[11px] font-black text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            حذف البوت
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* TAB 3: PAYMENT ORDERS */}
              {activeTab === 'orders' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'submitted', label: 'بانتظار المراجعة' },
                        { id: 'all', label: 'الكل' },
                        { id: 'approved', label: 'المقبولة' },
                        { id: 'rejected', label: 'المرفوضة' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setStatusFilter(f.id)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-black transition ${
                          statusFilter === f.id
                            ? 'bg-violet-500 text-white'
                            : 'bg-slate-800 text-slate-300 hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {loading && orders.length === 0 ? (
                    <div className="py-10 text-center text-sm font-bold text-slate-400">
                      جاري تحميل الطلبات...
                    </div>
                  ) : orders.length === 0 ? (
                    <div className="rounded-2xl border border-slate-800 bg-slate-950/50 p-8 text-center text-xs font-bold text-slate-400">
                      لا توجد طلبات شحن في هذا القسم حالياً.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {orders.map((ord) => {
                        const sku = PAYMENT_SKUS[ord.skuId];
                        const receiptUrl = receiptUrls[ord.id];
                        const isPendingReview =
                          ord.status === 'submitted' || ord.status === 'pending_payment';
                        const isBusy = busyId === ord.id;

                        return (
                          <div
                            key={ord.id}
                            className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-black text-white">
                                    {ord.playerUsername}
                                  </span>
                                  <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                                    {ord.playerEmail}
                                  </span>
                                </div>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-bold">
                                  <span className="text-amber-300">
                                    {sku?.nameAr ?? ord.skuId}
                                  </span>
                                  <span className="text-slate-500">•</span>
                                  <span className="text-emerald-300">{ord.amountEgp} ج.م</span>
                                  <span className="text-slate-500">•</span>
                                  <span className="text-cyan-300">
                                    {ord.method === 'instapay' ? 'InstaPay' : 'Vodafone Cash'}
                                  </span>
                                </div>
                              </div>

                              <div className="text-left">
                                <div className="font-mono text-xs font-black text-violet-300">
                                  {ord.referenceCode}
                                </div>
                                <div className="text-[10px] font-bold text-slate-400">
                                  {formatArabicDateTime(ord.createdAt)}
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                              <div className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2">
                                <span className="text-slate-400 font-bold">مرجع/رقم المرسل: </span>
                                <span className="font-black text-white" dir="ltr">
                                  {ord.senderRef || 'لم يُرسل بعد'}
                                </span>
                              </div>
                              <div className="rounded-xl bg-slate-900 border border-slate-800 px-3 py-2">
                                <span className="text-slate-400 font-bold">الحالة: </span>
                                <span
                                  className={`font-black ${
                                    ord.status === 'approved'
                                      ? 'text-emerald-300'
                                      : ord.status === 'rejected'
                                        ? 'text-rose-300'
                                        : 'text-amber-300'
                                  }`}
                                >
                                  {ord.status}
                                </span>
                              </div>
                            </div>

                            {receiptUrl && (
                              <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-2">
                                <img
                                  src={receiptUrl}
                                  alt="إيصال التحويل"
                                  className="h-16 w-16 rounded-lg object-cover border border-slate-700 cursor-pointer"
                                  onClick={() => setZoomedImg(receiptUrl)}
                                />
                                <button
                                  type="button"
                                  onClick={() => setZoomedImg(receiptUrl)}
                                  className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-extrabold text-cyan-200 hover:bg-slate-700"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  عرض صورة الإيصال كاملة
                                </button>
                              </div>
                            )}

                            {isPendingReview && (
                              <div className="space-y-2 pt-1">
                                <input
                                  type="text"
                                  value={noteByOrder[ord.id] ?? ''}
                                  onChange={(e) =>
                                    setNoteByOrder((prev) => ({
                                      ...prev,
                                      [ord.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="ملاحظة اختيارية للاعب (مثلاً: تم التأكد من التحويل)"
                                  className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-white outline-none focus:border-violet-400"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleReview(ord.id, 'approve')}
                                    className="clash-btn-emerald flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-black text-slate-950 disabled:opacity-60"
                                  >
                                    <CheckCircle2 className="h-4 w-4" />
                                    {isBusy ? 'جاري التنفيذ...' : 'اعتماد وشحن فوري'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleReview(ord.id, 'reject')}
                                    className="clash-btn-rose flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-black text-white disabled:opacity-60"
                                  >
                                    <XCircle className="h-4 w-4" />
                                    رفض الطلب
                                  </button>
                                </div>
                              </div>
                            )}

                            {ord.reviewedBy && (
                              <div className="text-[11px] font-bold text-slate-500">
                                تمت المراجعة بواسطة: {ord.reviewedBy}
                                {ord.adminNote ? ` — ملاحظة: ${ord.adminNote}` : ''}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Receipt Lightbox */}
      {zoomedImg && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setZoomedImg(null);
          }}
        >
          <img
            src={zoomedImg}
            alt="إيصال التحويل"
            className="max-h-[90vh] max-w-[95vw] rounded-2xl border border-slate-700 shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
