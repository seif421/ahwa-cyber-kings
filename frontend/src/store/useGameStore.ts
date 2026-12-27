import { create } from 'zustand';
import {
  GEM_SHOP_ITEMS,
  STATIONS_CONFIG,
  VIP_BONUSES,
  computeEmpireStats,
  isGridPlacementValid,
} from '@shared/gameConfig';
import type {
  ActiveGameEvent,
  ComputedEmpireStats,
  CustomerOrderType,
  GameStatePayload,
  GemActionResponse,
  GemActionType,
  HypeBoostResponse,
  IncomingPvpRaid,
  PlacedStation,
  PlayerProfile,
  PvpRaidRequest,
  PvpRaidResponse,
  PvpTarget,
  ResolveEventAction,
  ServeOrderResponse,
  StationType,
  UtilityBill,
} from '@shared/types';
import {
  ApiClientError,
  apiClient,
  getStoredToken,
  setStoredToken,
} from '../api/client';

export type ActiveModalType =
  | 'build'
  | 'characters'
  | 'pvp'
  | 'leaderboard'
  | 'shop'
  | 'admin'
  | 'install'
  | 'profile'
  | null;

export type ToastKind = 'success' | 'error' | 'info' | 'reward';

export interface ToastMessage {
  id: string;
  messageAr: string;
  kind: ToastKind;
}

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface GameStoreState {
  // Auth & Connection
  token: string | null;
  isBootstrapping: boolean;
  isOnline: boolean;
  networkErrorMsg: string | null;
  isRetryingConnection: boolean;

  // Authoritative Server State
  player: PlayerProfile | null;
  stations: PlacedStation[];
  computed: ComputedEmpireStats | null;
  serverPendingCoins: number;
  pendingCoins: number;
  lastSyncedAtMs: number;
  serverTimeOffsetMs: number;
  activeEvent: ActiveGameEvent | null;
  unpaidBill: UtilityBill | null;
  nextBillDueAt: string | null;
  localFightActive: boolean;
  isCustomerFightActive: boolean;
  businessPaused: boolean;
  lastIncomingRaid: IncomingPvpRaid | null;
  revengeTarget: PvpTarget | null;
  tickMs: number;

  // Active Interactive Gameplay (Customer Orders + Rush Hour)
  orderCombo: number;
  ordersServedSession: number;
  lastOrderServedAtMs: number;
  isServingOrder: boolean;
  rushHourEndsAtMs: number | null;
  rushHourCooldownEndsAtMs: number | null;

  // UI & Interaction Modes
  placementMode: { stationType: StationType; payWith?: 'coins' | 'gems' } | null;
  moveMode: { stationId: string } | null;
  selectedStationId: string | null;
  activeModal: ActiveModalType;
  busyAction: string | null;
  toasts: ToastMessage[];
  deferredInstallPrompt: BeforeInstallPromptEvent | null;

  // Actions
  dismissIncomingRaid: () => void;
  startRevengeRaid: () => void;
  clearRevengeTarget: () => void;
  hydrateFromAuth: (token: string, state: GameStatePayload) => void;
  applyGameState: (state: GameStatePayload) => void;
  logout: (silent?: boolean) => void;
  syncWithServer: (silent?: boolean) => Promise<boolean>;
  tickLiveState: () => void;

  collectCoins: () => Promise<void>;
  startPlacement: (stationType: StationType, payWith?: 'coins' | 'gems') => void;
  startMove: (stationId: string) => void;
  cancelModes: () => void;
  confirmPlaceAt: (gridX: number, gridY: number) => Promise<void>;
  confirmMoveTo: (stationId: string, gridX: number, gridY: number) => Promise<void>;
  upgradeStation: (stationId: string, payWith?: 'coins' | 'gems') => Promise<void>;
  finishUpgrade: (
    stationId: string,
    opts?: { useGems?: boolean; useInstantToken?: boolean },
  ) => Promise<void>;
  resolveActiveEvent: (action?: ResolveEventAction) => Promise<void>;
  triggerLocalFight: () => void;
  breakCustomerFight: (source?: 'banner' | 'map') => Promise<void>;
  payBills: () => Promise<void>;
  serveCustomerOrder: (
    orderType: CustomerOrderType,
    comboOverride?: number,
  ) => Promise<ServeOrderResponse | null>;
  triggerHypeBoost: () => Promise<HypeBoostResponse | null>;
  activateRushHour: () => Promise<HypeBoostResponse | null>;
  performGemAction: (action: GemActionType) => Promise<GemActionResponse | null>;
  launchPvpRaid: (req: PvpRaidRequest) => Promise<PvpRaidResponse>;

  selectStation: (station: PlacedStation | null) => void;
  openModal: (modal: ActiveModalType) => void;
  closeModal: () => void;
  pushToast: (messageAr: string, kind?: ToastKind) => void;
  dismissToast: (id: string) => void;
  setOnlineStatus: (online: boolean, errorMsg?: string | null) => void;
  retryConnection: () => Promise<void>;
  setDeferredInstallPrompt: (evt: BeforeInstallPromptEvent | null) => void;
}

const COMBO_DECAY_MS = 15_000;
let lastAutoCompleteSyncMs = 0;

function extractErrorAr(err: unknown, fallback: string): string {
  if (err instanceof ApiClientError) return err.messageAr || fallback;
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  token: getStoredToken(),
  isBootstrapping: Boolean(getStoredToken()),
  isOnline: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  networkErrorMsg: null,
  isRetryingConnection: false,

  player: null,
  stations: [],
  computed: null,
  serverPendingCoins: 0,
  pendingCoins: 0,
  lastSyncedAtMs: Date.now(),
  serverTimeOffsetMs: 0,
  activeEvent: null,
  unpaidBill: null,
  nextBillDueAt: null,
  localFightActive: false,
  isCustomerFightActive: false,
  businessPaused: false,
  lastIncomingRaid: null,
  revengeTarget: null,
  tickMs: Date.now(),

  orderCombo: 0,
  ordersServedSession: 0,
  lastOrderServedAtMs: 0,
  isServingOrder: false,
  rushHourEndsAtMs: null,
  rushHourCooldownEndsAtMs: (() => {
    try {
      const raw = Number(localStorage.getItem('ahwa_rush_cooldown_until_ms') || '0');
      return Number.isFinite(raw) && raw > Date.now() ? raw : null;
    } catch {
      return null;
    }
  })(),

  placementMode: null,
  moveMode: null,
  selectedStationId: null,
  activeModal: null,
  busyAction: null,
  toasts: [],
  deferredInstallPrompt: null,

  hydrateFromAuth(token, state) {
    setStoredToken(token);
    set({
      token,
      isBootstrapping: false,
      isOnline: true,
      networkErrorMsg: null,
    });
    get().applyGameState(state);
  },

  applyGameState(state) {
    const nowMs = Date.now();
    const serverMs = Date.parse(state.serverTime);
    const offsetMs = Number.isFinite(serverMs) ? serverMs - nowMs : 0;

    const computed =
      state.computed ??
      computeEmpireStats(
        state.stations,
        state.player.builderSlots,
        state.player.vipUntil,
        Number.isFinite(serverMs) ? serverMs : nowMs,
      );

    const activeEvent =
      state.activeEvent && !state.activeEvent.resolved ? state.activeEvent : null;
    const unpaidBill = state.unpaidBill && state.unpaidBill.total > 0 ? state.unpaidBill : null;
    const serverFightActive = Boolean(
      activeEvent && activeEvent.type === 'customer_fight',
    );

    let unseenIncomingRaid: IncomingPvpRaid | null = null;
    if (state.lastIncomingRaid) {
      try {
        const seenId = localStorage.getItem('ahwa_seen_incoming_raid_id');
        if (seenId !== state.lastIncomingRaid.raidId) {
          unseenIncomingRaid = state.lastIncomingRaid;
        }
      } catch {
        unseenIncomingRaid = state.lastIncomingRaid;
      }
    }

    set((prev) => {
      const stillHasSelected =
        prev.selectedStationId &&
        state.stations.some((s) => s.id === prev.selectedStationId);
      const fightActive = prev.localFightActive || serverFightActive;
      return {
        player: state.player,
        stations: state.stations,
        computed,
        serverPendingCoins: Math.max(0, Math.floor(state.pendingCoins)),
        pendingCoins: Math.max(0, Math.floor(state.pendingCoins)),
        lastSyncedAtMs: nowMs,
        serverTimeOffsetMs: offsetMs,
        activeEvent,
        unpaidBill,
        nextBillDueAt: state.nextBillDueAt ?? null,
        isCustomerFightActive: fightActive,
        businessPaused: Boolean(fightActive || unpaidBill || state.businessPaused),
        lastIncomingRaid: unseenIncomingRaid,
        tickMs: nowMs,
        selectedStationId: stillHasSelected ? prev.selectedStationId : null,
      };
    });
  },

  dismissIncomingRaid() {
    const raid = get().lastIncomingRaid;
    if (raid) {
      try {
        localStorage.setItem('ahwa_seen_incoming_raid_id', raid.raidId);
      } catch {
        // ignore
      }
    }
    set({ lastIncomingRaid: null });
  },

  startRevengeRaid() {
    const raid = get().lastIncomingRaid;
    if (!raid) return;
    try {
      localStorage.setItem('ahwa_seen_incoming_raid_id', raid.raidId);
    } catch {
      // ignore
    }
    const target: PvpTarget = {
      playerId: raid.attackerId,
      username: raid.attackerUsername,
      governorate: raid.attackerGovernorate,
      trophies: raid.attackerTrophies,
      hqLevel: raid.attackerHqLevel,
      vibe: Math.round(raid.attackerPower * 0.5),
      esportsPower: Math.round(raid.attackerPower * 0.5),
      totalPower: raid.attackerPower,
      estimatedLootCoins: Math.max(10_000, raid.coinsLost),
      vipGoldBadge: false,
      hasShield: false,
      stationCount: 4,
    };
    set({
      lastIncomingRaid: null,
      revengeTarget: target,
      activeModal: 'pvp',
    });
  },

  clearRevengeTarget() {
    set({ revengeTarget: null });
  },

  logout(silent = false) {
    setStoredToken(null);
    set({
      token: null,
      isBootstrapping: false,
      player: null,
      stations: [],
      computed: null,
      serverPendingCoins: 0,
      pendingCoins: 0,
      activeEvent: null,
      unpaidBill: null,
      nextBillDueAt: null,
      localFightActive: false,
      isCustomerFightActive: false,
      businessPaused: false,
      orderCombo: 0,
      ordersServedSession: 0,
      lastOrderServedAtMs: 0,
      isServingOrder: false,
      rushHourEndsAtMs: null,
      rushHourCooldownEndsAtMs: null,
      placementMode: null,
      moveMode: null,
      selectedStationId: null,
      activeModal: null,
      busyAction: null,
    });
    if (!silent) {
      get().pushToast('تم تسجيل الخروج بنجاح', 'info');
    }
  },

  async syncWithServer(silent = false) {
    const { token } = get();
    if (!token) {
      set({ isBootstrapping: false });
      return false;
    }

    try {
      const res = await apiClient.syncGame();
      get().applyGameState(res.state);
      set({ isBootstrapping: false, isOnline: true, networkErrorMsg: null });
      return true;
    } catch (err) {
      set({ isBootstrapping: false });
      if (err instanceof ApiClientError && err.status === 401) {
        get().logout(true);
        get().pushToast('انتهت جلسة الدخول — سجّل دخولك من جديد', 'error');
        return false;
      }
      if (!silent && !(err instanceof ApiClientError && err.isNetworkError)) {
        get().pushToast(extractErrorAr(err, 'تعذر مزامنة بيانات القهوة'), 'error');
      }
      return false;
    }
  },

  tickLiveState() {
    const state = get();
    if (!state.player || !state.computed) return;

    const nowMs = Date.now();

    // Clear expired live event locally until next sync
    let nextActiveEvent = state.activeEvent;
    if (nextActiveEvent) {
      const endsMs = Date.parse(nextActiveEvent.endsAt);
      if (Number.isFinite(endsMs) && endsMs <= nowMs + state.serverTimeOffsetMs) {
        nextActiveEvent = null;
      }
    }

    const serverFightActive = Boolean(
      nextActiveEvent && !nextActiveEvent.resolved && nextActiveEvent.type === 'customer_fight',
    );
    const nextFightActive = state.localFightActive || serverFightActive;
    const isTabVisible = typeof document === 'undefined' || document.visibilityState === 'visible';
    const isPaused = Boolean(nextFightActive || state.unpaidBill);

    // Pause live pending coin accrual while a customer fight, unpaid landlord bill, or background/offline tab is active
    let nextPending = state.pendingCoins;
    if (!isPaused && isTabVisible) {
      const elapsedMin = Math.max(0, (nowMs - state.lastSyncedAtMs) / 60_000);
      const vipMult = state.computed.isVipActive
        ? 1 + VIP_BONUSES.passiveIncomeBonusPct / 100
        : 1;
      const liveAccrued = Math.floor(elapsedMin * state.computed.coinsPerMin * vipMult);
      nextPending = Math.min(
        state.computed.registerCap,
        state.serverPendingCoins + liveAccrued,
      );
    }

    const nextCombo =
      state.orderCombo > 0 && nowMs - state.lastOrderServedAtMs > COMBO_DECAY_MS
        ? 0
        : state.orderCombo;
    const nextRushEnds =
      state.rushHourEndsAtMs !== null && nowMs >= state.rushHourEndsAtMs
        ? null
        : state.rushHourEndsAtMs;
    const nextRushCooldown =
      state.rushHourCooldownEndsAtMs !== null && nowMs >= state.rushHourCooldownEndsAtMs
        ? null
        : state.rushHourCooldownEndsAtMs;

    set({
      pendingCoins: nextPending,
      activeEvent: nextActiveEvent,
      isCustomerFightActive: nextFightActive,
      businessPaused: isPaused,
      orderCombo: nextCombo,
      rushHourEndsAtMs: nextRushEnds,
      rushHourCooldownEndsAtMs: nextRushCooldown,
      tickMs: nowMs,
    });

    // Auto-sync when any building/upgrading station finishes its countdown
    const approxServerNow = nowMs + state.serverTimeOffsetMs;
    const hasFinishedUpgrade = state.stations.some((st) => {
      if (st.status !== 'building' && st.status !== 'upgrading') return false;
      if (!st.upgradeEndsAt) return false;
      const endMs = Date.parse(st.upgradeEndsAt);
      return Number.isFinite(endMs) && endMs <= approxServerNow + 500;
    });

    if (hasFinishedUpgrade && nowMs - lastAutoCompleteSyncMs > 3000) {
      lastAutoCompleteSyncMs = nowMs;
      void get().syncWithServer(true);
    }
  },

  async collectCoins() {
    const { busyAction, pendingCoins, isCustomerFightActive } = get();
    if (busyAction === 'collect') return;
    if (isCustomerFightActive) {
      get().pushToast('🥊 فض الخناقة الأول عشان الشغل يكمل وتقدر تحصّل الفلوس!', 'error');
      return;
    }
    if (pendingCoins <= 0) {
      get().pushToast('الدرج لسه فاضي، استنى شوية والزباين هتحاسب!', 'info');
      return;
    }

    set({ busyAction: 'collect' });
    try {
      const res = await apiClient.collectCoins();
      get().applyGameState(res.state);
      if (res.collectedCoins > 0) {
        get().pushToast(`تم تحصيل +${res.collectedCoins.toLocaleString('en-US')} جنيه من الدرج! 💰`, 'reward');
      } else {
        get().pushToast('تم تحديث رصيد الخزنة', 'info');
      }
    } catch (err) {
      get().pushToast(extractErrorAr(err, 'تعذر تحصيل الفلوس'), 'error');
    } finally {
      set({ busyAction: null });
    }
  },

  startPlacement(stationType, payWith = 'coins') {
    set({
      placementMode: { stationType, payWith },
      moveMode: null,
      selectedStationId: null,
      activeModal: null,
    });
  },

  startMove(stationId) {
    set({
      moveMode: { stationId },
      placementMode: null,
      selectedStationId: null,
      activeModal: null,
    });
  },

  cancelModes() {
    set({ placementMode: null, moveMode: null });
  },

  async confirmPlaceAt(gridX, gridY) {
    const { placementMode, stations, computed, busyAction } = get();
    if (!placementMode || busyAction) return;

    const cfg = STATIONS_CONFIG[placementMode.stationType];
    if (computed) {
      const check = isGridPlacementValid(
        stations,
        placementMode.stationType,
        gridX,
        gridY,
        computed.unlockedBounds,
      );
      if (!check.valid) {
        get().pushToast('المكان ده غير متاح أو متداخل مع محطة تانية!', 'error');
        return;
      }
    }

    set({ busyAction: 'build' });
    try {
      const res = await apiClient.buildStation({
        type: placementMode.stationType,
        x: gridX,
        y: gridY,
        payWith: placementMode.payWith ?? 'coins',
      });
      get().applyGameState(res.state);
      set({ placementMode: null, selectedStationId: res.station.id });
      get().pushToast(`بدأ بناء "${cfg.nameAr}" بنجاح! 🔨`, 'success');
    } catch (err) {
      get().pushToast(extractErrorAr(err, 'تعذر بناء المحطة في هذا المكان'), 'error');
    } finally {
      set({ busyAction: null });
    }
  },

  async confirmMoveTo(stationId, gridX, gridY) {
    const { stations, computed, busyAction } = get();
    if (busyAction) return;

    const station = stations.find((s) => s.id === stationId);
    if (!station) {
      set({ moveMode: null });
      return;
    }

    if (computed) {
      const check = isGridPlacementValid(
        stations,
        station.type,
        gridX,
        gridY,
        computed.unlockedBounds,
        station.id,
      );
      if (!check.valid) {
        get().pushToast('لا يمكن النقل لهذا المكان — اختر مربع أخضر فاضي', 'error');
        return;
      }
    }

    set({ busyAction: 'move' });
    try {
      const res = await apiClient.moveStation({
        stationId,
        x: gridX,
        y: gridY,
      });
      get().applyGameState(res.state);
      set({ moveMode: null, selectedStationId: res.station.id });
      get().pushToast(`تم نقل "${STATIONS_CONFIG[station.type].nameAr}" بنجاح ✨`, 'success');
    } catch (err) {
      get().pushToast(extractErrorAr(err, 'تعذر نقل المحطة'), 'error');
    } finally {
      set({ busyAction: null });
    }
  },

  async upgradeStation(stationId, payWith = 'coins') {
    const { busyAction, stations } = get();
    if (busyAction) return;
    const station = stations.find((s) => s.id === stationId);
    if (!station) return;

    set({ busyAction: 'upgrade' });
    try {
      const res = await apiClient.upgradeStation({ stationId, payWith });
      get().applyGameState(res.state);
      const nameAr = STATIONS_CONFIG[station.type].nameAr;
      get().pushToast(`بدأ تطوير "${nameAr}" إلى المستوى ${res.station.targetLevel} ⬆️`, 'success');
    } catch (err) {
      get().pushToast(extractErrorAr(err, 'تعذر بدء التطوير'), 'error');
    } finally {
      set({ busyAction: null });
    }
  },

  async finishUpgrade(stationId, opts = {}) {
    const { busyAction, stations } = get();
    if (busyAction) return;
    const station = stations.find((s) => s.id === stationId);
    if (!station) return;

    set({ busyAction: 'finish-upgrade' });
    try {
      const res = await apiClient.finishUpgrade({
        stationId,
        useGems: opts.useGems,
        useInstantToken: opts.useInstantToken,
      });
      get().applyGameState(res.state);
      const nameAr = STATIONS_CONFIG[station.type].nameAr;
      if (res.instantTokensSpent > 0) {
        get().pushToast(`تم تسريع "${nameAr}" بتذكرة التطوير الفوري! ⚡`, 'reward');
      } else if (res.gemsSpent > 0) {
        get().pushToast(`اكتمل تطوير "${nameAr}" مقابل ${res.gemsSpent} جوهرة 💎`, 'reward');
      } else {
        get().pushToast(`مبروك! "${nameAr}" وصل للمستوى ${res.station.level} 🎉`, 'reward');
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'INSUFFICIENT_GEMS') {
        get().openModal('shop');
      }
      get().pushToast(extractErrorAr(err, 'تعذر إتمام التطوير'), 'error');
    } finally {
      set({ busyAction: null });
    }
  },

  async resolveActiveEvent(action) {
    const { activeEvent, busyAction } = get();
    if (!activeEvent || busyAction === 'event') return;

    if (activeEvent.type === 'customer_fight') {
      await get().breakCustomerFight('banner');
      return;
    }

    const resolvedAction: ResolveEventAction =
      action ??
      (activeEvent.type === 'power_cut'
        ? 'use_generator'
        : activeEvent.type === 'match_rush'
          ? 'serve_rush'
          : 'tap_boost');

    set({ busyAction: 'event' });
    try {
      const res = await apiClient.resolveEvent({
        eventId: activeEvent.id,
        action: resolvedAction,
      });
      get().applyGameState(res.state);
      const rewardParts: string[] = [];
      if (res.rewardCoins > 0) rewardParts.push(`+${res.rewardCoins.toLocaleString('en-US')} جنيه`);
      if (res.rewardGems > 0) rewardParts.push(`+${res.rewardGems} جوهرة`);
      const suffix = rewardParts.length > 0 ? ` (${rewardParts.join(' • ')})` : '';
      get().pushToast(`${res.messageAr || 'عاش يا معلم!'}${suffix}`, 'reward');
    } catch (err) {
      get().pushToast(extractErrorAr(err, 'تعذر إنهاء الحدث المباشر'), 'error');
    } finally {
      set({ busyAction: null });
    }
  },

  triggerLocalFight() {
    const { localFightActive, isCustomerFightActive } = get();
    if (localFightActive && isCustomerFightActive) return;
    set({
      localFightActive: true,
      isCustomerFightActive: true,
      businessPaused: true,
    });
    get().pushToast('🥊 خناقة بين الزباين! فض الخناقة عشان الشغل يكمل!', 'error');
  },

  async breakCustomerFight(source = 'banner') {
    const { busyAction, activeEvent, isCustomerFightActive, localFightActive } = get();
    if (busyAction === 'break-fight') return;

    const serverFightEventId =
      activeEvent && !activeEvent.resolved && activeEvent.type === 'customer_fight'
        ? activeEvent.id
        : undefined;

    if (!isCustomerFightActive && !localFightActive && !serverFightEventId) return;

    set({ busyAction: 'break-fight' });
    try {
      const res = await apiClient.breakFight({
        eventId: serverFightEventId,
        source,
      });
      set({
        localFightActive: false,
        isCustomerFightActive: false,
        businessPaused: false,
      });
      get().applyGameState(res.state);
      const rewardParts: string[] = [];
      if (res.rewardCoins > 0) rewardParts.push(`+${res.rewardCoins.toLocaleString('en-US')} جنيه`);
      if (res.rewardGems > 0) rewardParts.push(`+${res.rewardGems} 💎`);
      const hasCoinsInMsg =
        res.rewardCoins > 0 && res.messageAr.includes(res.rewardCoins.toLocaleString('en-US'));
      const suffix =
        !hasCoinsInMsg && rewardParts.length > 0 ? ` (${rewardParts.join(' • ')})` : '';
      get().pushToast(
        `${res.messageAr || '🤝 فضّيت الخناقة والشغل رجع تاني!'}${suffix}`,
        'reward',
      );
    } catch (err) {
      if (!serverFightEventId) {
        // Local-only fight: always let business resume cleanly even on transient network errors
        set({
          localFightActive: false,
          isCustomerFightActive: false,
          businessPaused: false,
        });
        get().pushToast('🤝 فضّيت الخناقة والشغل رجع تاني!', 'success');
      } else {
        get().pushToast(extractErrorAr(err, 'تعذر فض الخناقة — حاول مرة تانية'), 'error');
      }
    } finally {
      set({ busyAction: null });
    }
  },

  async payBills() {
    const { busyAction, unpaidBill } = get();
    if (busyAction === 'pay-bills' || !unpaidBill) return;
    set({ busyAction: 'pay-bills' });
    try {
      const res = await apiClient.payBills();
      get().applyGameState(res.state);
      get().pushToast(res.messageAr || '✅ تم دفع الإيجار والفواتير والشغل رجع!', 'success');
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'INSUFFICIENT_COINS') {
        get().pushToast(err.messageAr || 'رصيدك مش كافي — افتح خزنة الكاش أو الشحن!', 'error');
        get().openModal('shop');
      } else {
        get().pushToast(extractErrorAr(err, 'تعذر دفع الفواتير — حاول مرة تانية'), 'error');
      }
    } finally {
      set({ busyAction: null });
    }
  },

  async serveCustomerOrder(orderType, comboOverride) {
    const state = get();
    if (state.isServingOrder) return null;
    if (state.isCustomerFightActive) {
      get().pushToast('🥊 الشغل واقف بسبب خناقة الزباين! فض الخناقة الأول!', 'error');
      return null;
    }

    const nowMs = Date.now();
    const isContinuingStreak =
      state.orderCombo > 0 && nowMs - state.lastOrderServedAtMs <= COMBO_DECAY_MS;
    const computedCombo = isContinuingStreak ? Math.min(10, state.orderCombo + 1) : 1;
    const nextCombo =
      typeof comboOverride === 'number' && Number.isFinite(comboOverride)
        ? Math.max(1, Math.min(10, Math.floor(comboOverride)))
        : computedCombo;

    set({ isServingOrder: true });
    try {
      const res = await apiClient.serveOrder({ orderType, combo: nextCombo });
      get().applyGameState(res.state);
      set((prev) => ({
        orderCombo: res.combo,
        ordersServedSession: prev.ordersServedSession + 1,
        lastOrderServedAtMs: Date.now(),
      }));
      const gemPart = res.rewardGems > 0 ? ` • +${res.rewardGems} 💎` : '';
      get().pushToast(
        `${res.messageAr || `+${res.rewardCoins} جنيه`}${res.messageAr ? '' : gemPart}`,
        'reward',
      );
      return res;
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'SERVE_RATE_LIMITED') {
        get().pushToast(err.messageAr, 'info');
      } else {
        get().pushToast(extractErrorAr(err, 'تعذر تنفيذ طلب الزبون'), 'error');
      }
      return null;
    } finally {
      set({ isServingOrder: false });
    }
  },

  async triggerHypeBoost() {
    return get().activateRushHour();
  },

  async activateRushHour() {
    const { busyAction, rushHourCooldownEndsAtMs } = get();
    if (busyAction === 'hype-boost') return null;

    const nowMs = Date.now();
    if (rushHourCooldownEndsAtMs && rushHourCooldownEndsAtMs > nowMs) {
      const secs = Math.max(1, Math.ceil((rushHourCooldownEndsAtMs - nowMs) / 1000));
      get().pushToast(`ساعة الذروة جاهزة بعد ${secs} ثانية ⏳`, 'info');
      return null;
    }

    set({ busyAction: 'hype-boost' });
    try {
      const res = await apiClient.triggerHypeBoost({ source: 'rush_hour' });
      get().applyGameState(res.state);
      const localNow = Date.now();
      const cooldownUntil = localNow + res.cooldownSec * 1000;
      try {
        localStorage.setItem('ahwa_rush_cooldown_until_ms', String(cooldownUntil));
      } catch {
        // ignore storage errors
      }
      set({
        rushHourEndsAtMs: localNow + res.durationSec * 1000,
        rushHourCooldownEndsAtMs: cooldownUntil,
      });
      get().pushToast(res.messageAr, 'reward');
      return res;
    } catch (err) {
      get().pushToast(extractErrorAr(err, 'تعذر تشغيل ساعة الذروة'), 'error');
      return null;
    } finally {
      set({ busyAction: null });
    }
  },

  async performGemAction(action) {
    const { busyAction, player } = get();
    if (busyAction === 'gem-action') return null;

    const item = GEM_SHOP_ITEMS[action];
    if (player && player.gems < item.costGems) {
      get().openModal('shop');
      get().pushToast(
        `محتاج ${item.costGems} 💎 لـ "${item.nameAr}" — اشحن جواهر فوراً من المتجر!`,
        'info',
      );
      return null;
    }

    set({ busyAction: 'gem-action' });
    try {
      const res = await apiClient.gemAction({ action });
      get().applyGameState(res.state);
      if (res.rushCooldownReset || action === 'reset_rush') {
        try {
          localStorage.removeItem('ahwa_rush_cooldown_until_ms');
        } catch {
          // ignore
        }
        set({ rushHourCooldownEndsAtMs: null });
      }
      get().pushToast(res.messageAr, 'reward');
      return res;
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'INSUFFICIENT_GEMS') {
        get().openModal('shop');
      }
      get().pushToast(extractErrorAr(err, 'تعذر تنفيذ عملية الجواهر'), 'error');
      return null;
    } finally {
      set({ busyAction: null });
    }
  },

  async launchPvpRaid(req) {
    set({ busyAction: 'pvp-raid' });
    try {
      const res = await apiClient.launchPvpRaid(req);
      get().applyGameState(res.state);
      return res;
    } finally {
      set({ busyAction: null });
    }
  },

  selectStation(station) {
    set({ selectedStationId: station ? station.id : null });
  },

  openModal(modal) {
    set({
      activeModal: modal,
      placementMode: null,
      moveMode: null,
    });
  },

  closeModal() {
    set({ activeModal: null });
  },

  pushToast(messageAr, kind = 'info') {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const durationMs = kind === 'error' ? 2800 : 2200;
    set((prev) => ({
      toasts: [...prev.toasts.slice(-1), { id, messageAr, kind }],
    }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, durationMs);
  },

  dismissToast(id) {
    set((prev) => ({
      toasts: prev.toasts.filter((t) => t.id !== id),
    }));
  },

  setOnlineStatus(online, errorMsg = null) {
    set((prev) => ({
      isOnline: online,
      networkErrorMsg: online ? null : errorMsg ?? prev.networkErrorMsg,
    }));
  },

  async retryConnection() {
    if (get().isRetryingConnection) return;
    set({ isRetryingConnection: true });
    try {
      const ok = await apiClient.ping();
      if (ok) {
        set({ isOnline: true, networkErrorMsg: null });
        if (get().token) {
          await get().syncWithServer(true);
        }
        get().pushToast('تمت استعادة الاتصال بنجاح! 🌐', 'success');
      } else {
        set({
          isOnline: false,
          networkErrorMsg: 'لا يزال الاتصال غير متاح — تأكد من الواي فاي أو باقة البيانات',
        });
      }
    } finally {
      set({ isRetryingConnection: false });
    }
  },

  setDeferredInstallPrompt(evt) {
    set({ deferredInstallPrompt: evt });
  },
}));
