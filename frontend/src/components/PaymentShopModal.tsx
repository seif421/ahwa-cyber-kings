import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Flame,
  Gem,
  Hammer,
  ImagePlus,
  RefreshCw,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Upload,
  Wallet,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  GEM_SHOP_ITEM_LIST,
  PAYMENT_CHANNELS,
  PAYMENT_SKUS,
  PAYMENT_SKU_LIST,
  VIP_BONUSES,
  getCoinVaultAmount,
} from '@shared/gameConfig';
import type {
  GemActionType,
  PaymentInstructions,
  PaymentMethod,
  PaymentOrder,
  PaymentOrderStatus,
  SkuId,
} from '@shared/types';
import { ApiClientError, apiClient } from '../api/client';
import { useGameStore } from '../store/useGameStore';
import {
  compressReceiptImage,
  copyToClipboard,
  formatArabicDateTime,
  formatNumber,
  type CompressedReceiptResult,
} from '../utils/format';

function getOrderStatusBadge(status: PaymentOrderStatus) {
  switch (status) {
    case 'approved':
      return {
        label: 'تم التفعيل ✅',
        cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
      };
    case 'rejected':
      return {
        label: 'مرفوض ❌',
        cls: 'bg-rose-500/20 text-rose-300 border-rose-400/40',
      };
    case 'submitted':
      return {
        label: 'قيد المراجعة ⏳',
        cls: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
      };
    default:
      return {
        label: 'في انتظار رفع الإيصال',
        cls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40',
      };
  }
}

function getPackHighlightBadge(skuId: SkuId, fallback?: string): { text: string; cls: string } | null {
  switch (skuId) {
    case 'pack_fakka':
      return {
        text: 'عرض المعلم الجديد — قيمة 4× 🔥',
        cls: 'bg-gradient-to-l from-rose-500 via-orange-500 to-amber-400 text-slate-950 shadow-orange-500/40',
      };
    case 'pack_gold_pass':
      return {
        text: 'الأكثر مبيعاً ⭐',
        cls: 'bg-gradient-to-l from-amber-300 via-yellow-400 to-amber-500 text-slate-950 shadow-amber-500/40',
      };
    case 'pack_builder2':
      return {
        text: 'دائم للأبد 👷‍♂️',
        cls: 'bg-gradient-to-l from-cyan-400 to-emerald-400 text-slate-950 shadow-cyan-500/35',
      };
    default:
      return fallback
        ? {
            text: fallback,
            cls: 'bg-gradient-to-l from-amber-400 to-orange-500 text-slate-950',
          }
        : null;
  }
}

export const PaymentShopModal: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const closeModal = useGameStore((s) => s.closeModal);
  const player = useGameStore((s) => s.player);
  const computed = useGameStore((s) => s.computed);
  const busyAction = useGameStore((s) => s.busyAction);
  const pushToast = useGameStore((s) => s.pushToast);
  const syncWithServer = useGameStore((s) => s.syncWithServer);
  const performGemAction = useGameStore((s) => s.performGemAction);

  const [tab, setTab] = useState<'shop' | 'gems' | 'orders'>('shop');
  const [selectedSkuId, setSelectedSkuId] = useState<SkuId>('pack_fakka');
  const [method, setMethod] = useState<PaymentMethod>('instapay');
  const [buyingGemAction, setBuyingGemAction] = useState<GemActionType | null>(null);

  // Step 2 active order checkout
  const [activeOrder, setActiveOrder] = useState<PaymentOrder | null>(null);
  const [instructions, setInstructions] = useState<PaymentInstructions | null>(null);
  const [senderRef, setSenderRef] = useState('');
  const [notes, setNotes] = useState('');
  const [receipt, setReceipt] = useState<CompressedReceiptResult | null>(null);
  const [compressing, setCompressing] = useState(false);

  // My Orders
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadMyOrders = useCallback(async () => {
    setLoadingOrders(true);
    try {
      const res = await apiClient.getMyOrders();
      setOrders(res.orders);
      // Sync game state so newly approved gems/VIP/builders reflect immediately
      await syncWithServer(true);
    } catch (err) {
      if (err instanceof ApiClientError && !err.isNetworkError) {
        pushToast(err.messageAr, 'error');
      }
    } finally {
      setLoadingOrders(false);
    }
  }, [pushToast, syncWithServer]);

  useEffect(() => {
    if (activeModal === 'shop' && tab === 'orders') {
      void loadMyOrders();
    }
  }, [activeModal, tab, loadMyOrders]);

  if (activeModal !== 'shop' || !player) return null;

  async function handleGemPurchase(action: GemActionType, costGems: number) {
    if (!player) return;
    if (player.gems < costGems) {
      pushToast('محتاج جواهر أكتر؟ اشحن فوراً بإنستاباي أو فودافون كاش! 💎', 'info');
      setTab('shop');
      return;
    }
    setBuyingGemAction(action);
    try {
      await performGemAction(action);
    } finally {
      setBuyingGemAction(null);
    }
  }

  async function handleCopy(key: string, value: string, labelAr: string) {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedKey(key);
      pushToast(`تم نسخ ${labelAr} 📋`, 'success');
      window.setTimeout(() => setCopiedKey(null), 2000);
    }
  }

  async function handleCreateOrder() {
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await apiClient.createPaymentOrder({
        skuId: selectedSkuId,
        method,
      });
      setActiveOrder(res.order);
      setInstructions(res.instructions);
      setSenderRef('');
      setNotes('');
      setReceipt(null);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.messageAr : 'تعذر إنشاء طلب الشحن حالياً',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setCompressing(true);
    try {
      const compressed = await compressReceiptImage(file, 195 * 1024);
      setReceipt(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر معالجة صورة الإيصال');
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  }

  async function handleSubmitProof(e: React.FormEvent) {
    e.preventDefault();
    if (!activeOrder) return;
    if (!senderRef.trim()) {
      setErrorMsg('من فضلك أدخل رقم المحفظة أو عنوان إنستاباي المحوّل منه');
      return;
    }
    if (!receipt) {
      setErrorMsg('من فضلك ارفع سكرين شوت إيصال التحويل');
      return;
    }

    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await apiClient.submitPaymentOrder({
        orderId: activeOrder.id,
        senderRef: senderRef.trim(),
        receiptBase64: receipt.base64,
        receiptMimeType: receipt.mimeType,
        notes: notes.trim() || undefined,
      });
      pushToast(res.messageAr || 'تم إرسال الإيصال للمراجعة الفورية! ✅', 'reward');
      setActiveOrder(null);
      setInstructions(null);
      setReceipt(null);
      setTab('orders');
      void loadMyOrders();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.messageAr : 'تعذر إرسال الإيصال، حاول مرة تانية',
      );
    } finally {
      setBusy(false);
    }
  }

  function resumePendingOrder(order: PaymentOrder) {
    const ch = PAYMENT_CHANNELS[order.method];
    setActiveOrder(order);
    setInstructions({
      method: order.method,
      destinationHandle: ch.destinationHandle,
      recipientNameAr: ch.recipientNameAr,
      amountEgp: order.amountEgp,
      referenceCode: order.referenceCode,
      notesAr: ch.notesAr,
    });
    setSenderRef(order.senderRef ?? '');
    setNotes(order.notes ?? '');
    setReceipt(null);
    setTab('shop');
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={closeModal}
    >
      <div
        className="glass-panel flex max-h-[90vh] w-full max-w-xl flex-col rounded-t-3xl sm:rounded-3xl border border-cyan-400/35 shadow-2xl animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-cyan-400 shrink-0" />
              <span className="truncate">متجر المعلم والجواهر</span>
            </h2>
            <p className="text-[11px] font-semibold text-slate-400">
              شحن فوري بإنستاباي وفودافون كاش • صرف جواهر فوري 💎
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 rounded-xl border border-fuchsia-400/40 bg-fuchsia-950/60 px-2.5 py-1 text-xs font-black text-fuchsia-200">
              <Gem className="h-3.5 w-3.5 text-fuchsia-300" />
              <span className="tabular-nums">{formatNumber(player.gems)}</span>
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
        </div>

        {/* Top Tabs */}
        <div className="px-4 pt-3">
          <div className="grid grid-cols-3 gap-1.5 rounded-2xl bg-slate-950/80 p-1.5 border border-white/10">
            <button
              type="button"
              onClick={() => setTab('shop')}
              className={`rounded-xl py-2 px-1.5 text-[11px] sm:text-xs font-black transition ${
                tab === 'shop'
                  ? 'bg-gradient-to-l from-cyan-400 to-blue-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              شحن InstaPay 💳
            </button>
            <button
              type="button"
              onClick={() => setTab('gems')}
              className={`rounded-xl py-2 px-1.5 text-[11px] sm:text-xs font-black transition ${
                tab === 'gems'
                  ? 'bg-gradient-to-l from-fuchsia-400 to-violet-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              متجر الجواهر 💎
            </button>
            <button
              type="button"
              onClick={() => setTab('orders')}
              className={`rounded-xl py-2 px-1.5 text-[11px] sm:text-xs font-black transition ${
                tab === 'orders'
                  ? 'bg-gradient-to-l from-amber-400 to-orange-500 text-slate-950 shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              طلباتي ({orders.length})
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="custom-scroll flex-1 overflow-y-auto p-4">
          {tab === 'shop' ? (
            activeOrder && instructions ? (
              /* STEP 2: Transfer Instructions + Receipt Upload */
              <form onSubmit={handleSubmitProof} className="space-y-3.5 animate-pop-in">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveOrder(null);
                      setInstructions(null);
                      setErrorMsg(null);
                    }}
                    className="flex items-center gap-1 rounded-xl bg-slate-800/90 px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:text-white"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span>تغيير الباقة</span>
                  </button>
                  <span className="rounded-lg bg-amber-500/20 border border-amber-400/40 px-2.5 py-1 text-xs font-black text-amber-300">
                    {PAYMENT_SKUS[activeOrder.skuId]?.nameAr}
                  </span>
                </div>

                {/* Order Code & Exact Amount */}
                <div className="rounded-2xl border border-cyan-400/40 bg-gradient-to-l from-cyan-950/55 to-slate-900/95 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[11px] font-bold text-slate-400">كود الطلب الفريد</div>
                      <div dir="ltr" className="text-xl font-black text-amber-300 tracking-wider">
                        {instructions.referenceCode}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy('code', instructions.referenceCode, 'كود الطلب')
                      }
                      className="flex items-center gap-1 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-700"
                    >
                      {copiedKey === 'code' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 text-cyan-300" />
                      )}
                      <span>نسخ الكود</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-slate-950/80 border border-white/10 px-3 py-2.5">
                    <div>
                      <div className="text-[10px] font-bold text-slate-400">
                        {instructions.method === 'instapay'
                          ? 'عنوان إنستاباي (InstaPay IPA)'
                          : 'رقم محفظة فودافون كاش'}
                      </div>
                      <div dir="ltr" className="text-sm sm:text-base font-black text-cyan-200">
                        {instructions.destinationHandle}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        المستلم: {instructions.recipientNameAr}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          'handle',
                          instructions.destinationHandle,
                          instructions.method === 'instapay'
                            ? 'عنوان إنستاباي'
                            : 'رقم فودافون كاش',
                        )
                      }
                      className="clash-btn-cyan flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-black text-slate-950 shrink-0"
                    >
                      {copiedKey === 'handle' ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>نسخ</span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3 py-2">
                    <span className="text-xs font-bold text-emerald-200">المبلغ المطلوب تحويله:</span>
                    <span className="text-lg font-black text-emerald-300">
                      {instructions.amountEgp} جنيه مصري
                    </span>
                  </div>

                  <p className="text-[11px] font-semibold text-slate-300 leading-relaxed">
                    {instructions.notesAr}
                  </p>
                </div>

                {/* Sender Ref Input */}
                <div>
                  <label className="mb-1 block text-xs font-bold text-amber-200">
                    {instructions.method === 'instapay'
                      ? 'عنوان إنستاباي المحوّل منه أو رقم العملية *'
                      : 'رقم فودافون كاش المحوّل منه أو رقم العملية *'}
                  </label>
                  <input
                    type="text"
                    value={senderRef}
                    onChange={(e) => setSenderRef(e.target.value)}
                    placeholder={
                      instructions.method === 'instapay'
                        ? 'مثال: ahmed@instapay أو 412345678'
                        : 'مثال: 01012345678'
                    }
                    required
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm font-bold text-white placeholder-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>

                {/* Receipt Upload (<200KB compressed) */}
                <div>
                  <label className="mb-1 block text-xs font-bold text-cyan-200">
                    سكرين شوت إيصال التحويل * (يُضغط تلقائياً لأقل من 200 KB)
                  </label>
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-cyan-500/45 bg-slate-950/70 p-4 text-center hover:border-cyan-400 transition">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    {compressing ? (
                      <span className="text-xs font-bold text-cyan-300">
                        جاري ضغط وتجهيز الصورة...
                      </span>
                    ) : receipt ? (
                      <div className="space-y-2">
                        <img
                          src={receipt.previewDataUrl}
                          alt="معاينة الإيصال"
                          className="mx-auto max-h-40 rounded-xl border border-white/15 object-contain"
                        />
                        <div className="flex items-center justify-center gap-2 text-[11px] font-bold text-emerald-300">
                          <CheckCircle2 className="h-4 w-4" />
                          <span>
                            تم التجهيز ({Math.max(1, Math.round(receipt.sizeBytes / 1024))} KB) — اضغط للتغيير
                          </span>
                        </div>
                      </div>
                    ) : (
                      <>
                        <ImagePlus className="h-8 w-8 text-cyan-400 mb-1.5" />
                        <span className="text-xs font-black text-white">
                          اضغط لاختيار سكرين شوت الإيصال
                        </span>
                        <span className="text-[10px] text-slate-400 mt-0.5">
                          PNG / JPG / WebP — ضغط تلقائي سريع على جهازك
                        </span>
                      </>
                    )}
                  </label>
                </div>

                {/* Optional Notes */}
                <div>
                  <label className="mb-1 block text-xs font-bold text-slate-300">
                    ملاحظات إضافية (اختياري)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="وقت التحويل أو أي تفاصيل إضافية"
                    maxLength={140}
                    className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-xs font-semibold text-white placeholder-slate-500 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                {errorMsg && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs font-bold text-rose-200">
                    {errorMsg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy || compressing || !receipt || !senderRef.trim()}
                  className="w-full clash-btn-emerald rounded-2xl py-3 text-sm font-black text-slate-950 flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Upload className="h-4 w-4" />
                  <span>{busy ? 'جاري رفع الإيصال...' : 'إرسال الإيصال للتفعيل الفوري ✅'}</span>
                </button>
              </form>
            ) : (
              /* STEP 1: Pick Pack & Payment Method */
              <div className="space-y-4">
                {/* High-Value Benefits Strip: VIP + 2nd Builder */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="rounded-2xl border border-amber-400/35 bg-gradient-to-l from-amber-500/15 via-slate-900/90 to-slate-950/90 p-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-black text-amber-300">
                      <Crown className="h-3.5 w-3.5 shrink-0" />
                      <span>VIP المعلم الذهبي</span>
                    </div>
                    <ul className="mt-1 space-y-0.5 text-[10px] font-bold text-slate-200">
                      <li>• +{VIP_BONUSES.passiveIncomeBonusPct}% أرباح وكاش أوفلاين</li>
                      <li>• تاج ذهبي مميز + ثيم نيون حصري</li>
                      <li>• أسرع تطور (-{VIP_BONUSES.upgradeTimeReductionPct}% وقت) و +{VIP_BONUSES.orderRewardBonusPct}% مكافآت</li>
                    </ul>
                  </div>

                  <div className="rounded-2xl border border-cyan-400/35 bg-gradient-to-l from-cyan-500/15 via-slate-900/90 to-slate-950/90 p-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-black text-cyan-300">
                      <Hammer className="h-3.5 w-3.5 shrink-0" />
                      <span>الفني التاني الدائم</span>
                    </div>
                    <ul className="mt-1 space-y-0.5 text-[10px] font-bold text-slate-200">
                      <li>• ابني وطور محطتين في نفس الوقت للأبد!</li>
                      <li>• ضاعف سرعة توسّع قهوتك والسايبر</li>
                      <li>
                        • يشمل +{formatNumber(PAYMENT_SKUS.pack_builder2.rewards.gems)} جوهرة هدية
                        فورية 💎
                      </li>
                    </ul>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {PAYMENT_SKU_LIST.map((sku) => {
                    const isSelected = selectedSkuId === sku.id;
                    const alreadyOwned =
                      sku.id === 'pack_builder2' && player.builderSlots >= 2;
                    const highlightBadge = getPackHighlightBadge(sku.id, sku.badgeAr);
                    return (
                      <button
                        key={sku.id}
                        type="button"
                        disabled={alreadyOwned}
                        onClick={() => setSelectedSkuId(sku.id)}
                        className={`relative rounded-2xl border p-3.5 pt-4 text-right transition ${
                          alreadyOwned
                            ? 'border-emerald-500/30 bg-emerald-950/25 opacity-70 cursor-not-allowed'
                            : isSelected
                              ? 'border-amber-400 bg-gradient-to-b from-amber-500/20 to-slate-900 ring-2 ring-amber-400/45 shadow-lg shadow-amber-500/15'
                              : 'border-white/10 bg-slate-900/85 hover:border-white/25'
                        }`}
                      >
                        {highlightBadge && (
                          <span
                            className={`absolute -top-2.5 left-3 rounded-full px-2.5 py-0.5 text-[10px] font-black shadow ${highlightBadge.cls}`}
                          >
                            {highlightBadge.text}
                          </span>
                        )}

                        <div className="flex items-start justify-between gap-2">
                          <h4 className="text-sm sm:text-base font-black text-white">
                            {sku.nameAr}
                          </h4>
                          <span className="rounded-xl bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-0.5 text-xs font-black text-emerald-300 shrink-0 whitespace-nowrap tabular-nums">
                            {formatNumber(sku.priceEgp)} ج.م
                          </span>
                        </div>

                        <p className="mt-1.5 text-[11px] font-semibold text-slate-300 leading-snug">
                          {sku.subtitleAr}
                        </p>

                        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[10px] font-black">
                          <span className="inline-flex items-center gap-0.5 rounded-lg bg-fuchsia-500/20 px-2 py-0.5 text-fuchsia-200 tabular-nums">
                            <Gem className="h-3 w-3" />+{formatNumber(sku.rewards.gems)}
                          </span>
                          {sku.rewards.extraBuilderPermanent && (
                            <span className="inline-flex items-center gap-0.5 rounded-lg bg-orange-500/20 px-2 py-0.5 text-orange-200">
                              <Hammer className="h-3 w-3" />
                              صنايعي 2 دائم
                            </span>
                          )}
                          {sku.rewards.vipDays && (
                            <span className="inline-flex items-center gap-0.5 rounded-lg bg-amber-500/20 px-2 py-0.5 text-amber-200">
                              <Crown className="h-3 w-3" />
                              VIP {sku.rewards.vipDays} يوم
                            </span>
                          )}
                          {sku.rewards.instantSpeedups && (
                            <span className="inline-flex items-center gap-0.5 rounded-lg bg-cyan-500/20 px-2 py-0.5 text-cyan-200">
                              <Sparkles className="h-3 w-3" />
                              تسريع فوري ×{sku.rewards.instantSpeedups}
                            </span>
                          )}
                        </div>

                        {alreadyOwned && (
                          <div className="mt-2 text-[11px] font-black text-emerald-300">
                            ✓ مفعّل بالفعل على حسابك
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Payment Method Picker */}
                <div className="rounded-2xl border border-white/10 bg-slate-950/75 p-3">
                  <div className="mb-2 text-xs font-extrabold text-slate-300">
                    شحن بالـ InstaPay / Vodafone Cash 💳 — اختر طريقتك:
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setMethod('instapay')}
                      className={`flex items-center justify-center gap-2 rounded-xl border py-3 text-xs sm:text-sm font-black transition ${
                        method === 'instapay'
                          ? 'border-violet-400 bg-violet-500/25 text-white shadow'
                          : 'border-white/10 bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Wallet className="h-4 w-4 text-violet-300" />
                      <span>إنستاباي (InstaPay)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMethod('vodafone_cash')}
                      className={`flex items-center justify-center gap-2 rounded-xl border py-3 text-xs sm:text-sm font-black transition ${
                        method === 'vodafone_cash'
                          ? 'border-rose-400 bg-rose-500/25 text-white shadow'
                          : 'border-white/10 bg-slate-900 text-slate-400 hover:text-white'
                      }`}
                    >
                      <Smartphone className="h-4 w-4 text-rose-300" />
                      <span>فودافون كاش</span>
                    </button>
                  </div>
                </div>

                {errorMsg && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs font-bold text-rose-200">
                    {errorMsg}
                  </div>
                )}

                <button
                  type="button"
                  disabled={
                    busy || (selectedSkuId === 'pack_builder2' && player.builderSlots >= 2)
                  }
                  onClick={() => void handleCreateOrder()}
                  className="w-full clash-btn-gold rounded-2xl py-3 text-sm sm:text-base font-black text-slate-950 disabled:opacity-50 tabular-nums"
                >
                  {busy
                    ? 'جاري تجهيز بيانات التحويل...'
                    : `متابعة الدفع — ${formatNumber(PAYMENT_SKUS[selectedSkuId].priceEgp)} جنيه مصري`}
                </button>
              </div>
            )
          ) : tab === 'gems' ? (
            /* SPEND GEMS TAB (متجر الجواهر السريع 💎) */
            <div className="space-y-3.5 animate-pop-in">
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-fuchsia-400/35 bg-gradient-to-l from-fuchsia-950/55 to-slate-900/90 px-3.5 py-2.5">
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-black text-white">
                    <Flame className="h-4 w-4 text-fuchsia-300" />
                    <span>متجر الجواهر السريع 💎</span>
                  </div>
                  <p className="text-[11px] font-semibold text-slate-300">
                    استغل جواهرك فوراً لتقوية قهوتك والسيطرة على الرانك
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('shop')}
                  className="clash-btn-gold shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-black text-slate-950"
                >
                  اشحن 💎
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {GEM_SHOP_ITEM_LIST.map((item) => {
                  const canAfford = player.gems >= item.costGems;
                  const isItemBusy = buyingGemAction === item.id || Boolean(busyAction);
                  const vaultCoins =
                    item.id === 'coin_vault'
                      ? getCoinVaultAmount(computed?.hqLevel ?? 1)
                      : null;

                  return (
                    <div
                      key={item.id}
                      className="relative flex flex-col justify-between rounded-2xl border border-fuchsia-400/25 bg-gradient-to-b from-slate-900/95 to-slate-950/95 p-3.5 shadow-lg"
                    >
                      {item.badgeAr && (
                        <span className="absolute -top-2.5 left-3 rounded-full bg-gradient-to-l from-fuchsia-400 to-violet-500 px-2.5 py-0.5 text-[10px] font-black text-slate-950 shadow">
                          {item.badgeAr}
                        </span>
                      )}

                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-slate-950/90 text-lg">
                              {item.icon}
                            </span>
                            <h4 className="text-sm font-black text-white leading-tight">
                              {item.nameAr}
                            </h4>
                          </div>
                          <span className="inline-flex items-center gap-0.5 rounded-lg border border-fuchsia-400/40 bg-fuchsia-500/20 px-2 py-0.5 text-xs font-black text-fuchsia-200 shrink-0">
                            {item.costGems} 💎
                          </span>
                        </div>

                        <p className="mt-2 text-[11px] font-semibold text-slate-300 leading-snug">
                          {item.descriptionAr}
                        </p>

                        {vaultCoins !== null && (
                          <div className="mt-2 inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-black text-emerald-300">
                            <Zap className="h-3 w-3" />
                            <span>تحصل فوراً على +{formatNumber(vaultCoins)} جنيه</span>
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isItemBusy}
                        onClick={() => void handleGemPurchase(item.id, item.costGems)}
                        className={`mt-3 w-full rounded-xl py-2 px-3 text-xs font-black transition active:scale-[0.98] disabled:opacity-50 ${
                          canAfford
                            ? 'clash-btn-violet text-white'
                            : 'clash-btn-gold text-slate-950'
                        }`}
                      >
                        {buyingGemAction === item.id
                          ? 'جاري التفعيل...'
                          : canAfford
                            ? `تفعيل فوري (${item.costGems} 💎)`
                            : `اشحن جواهر (${item.costGems} 💎) 💳`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            /* MY ORDERS TAB */
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300">
                  سجل طلبات الشحن الخاصة بك
                </span>
                <button
                  type="button"
                  onClick={() => void loadMyOrders()}
                  disabled={loadingOrders}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-slate-700"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
                  <span>تحديث الحالة</span>
                </button>
              </div>

              {loadingOrders && orders.length === 0 ? (
                <div className="py-10 text-center text-sm font-bold text-slate-400">
                  جاري تحميل طلباتك...
                </div>
              ) : orders.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-slate-950/60 py-10 text-center text-sm font-bold text-slate-400">
                  لا توجد طلبات شحن حتى الآن
                </div>
              ) : (
                orders.map((order) => {
                  const badge = getOrderStatusBadge(order.status);
                  const sku = PAYMENT_SKUS[order.skuId];
                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl border border-white/10 bg-slate-900/85 p-3.5 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-black text-white">
                            {sku?.nameAr ?? order.skuId}
                          </span>
                          <span className="mr-2 text-xs font-bold text-emerald-300">
                            ({order.amountEgp} ج.م)
                          </span>
                        </div>
                        <span
                          className={`rounded-lg border px-2 py-0.5 text-[11px] font-extrabold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-slate-400">
                        <span dir="ltr" className="text-amber-300">
                          {order.referenceCode}
                        </span>
                        <span>
                          {order.method === 'instapay' ? 'إنستاباي' : 'فودافون كاش'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatArabicDateTime(order.createdAt)}
                        </span>
                      </div>

                      {order.adminNote && (
                        <div className="rounded-xl bg-slate-950/80 border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-200 flex items-center gap-1.5">
                          {order.status === 'rejected' ? (
                            <XCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                          )}
                          <span>ملاحظة الإدارة: {order.adminNote}</span>
                        </div>
                      )}

                      {order.status === 'pending_payment' && (
                        <button
                          type="button"
                          onClick={() => resumePendingOrder(order)}
                          className="w-full clash-btn-cyan rounded-xl py-2 text-xs font-black text-slate-950"
                        >
                          استكمال رفع سكرين شوت الإيصال
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
