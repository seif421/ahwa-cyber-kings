import type {
  AdminActionResponse,
  AdminAdjustPlayerRequest,
  AdminOrdersResponse,
  AdminOverviewResponse,
  AdminReviewOrderRequest,
  AdminReviewOrderResponse,
  ApiErrorResponse,
  BreakFightRequest,
  BreakFightResponse,
  BuildStationRequest,
  BuildStationResponse,
  CollectCoinsRequest,
  CollectCoinsResponse,
  CreatePaymentOrderRequest,
  CreatePaymentOrderResponse,
  FinishUpgradeRequest,
  FinishUpgradeResponse,
  GameStatePayload,
  GameSyncResponse,
  GemActionRequest,
  GemActionResponse,
  HypeBoostRequest,
  HypeBoostResponse,
  LeaderboardResponse,
  MoveStationRequest,
  MoveStationResponse,
  MyOrdersResponse,
  PayBillsResponse,
  PvpRaidRequest,
  PvpRaidResponse,
  PvpTargetsResponse,
  RequestOtpRequest,
  RequestOtpResponse,
  ResolveEventRequest,
  ResolveEventResponse,
  ServeOrderRequest,
  ServeOrderResponse,
  SubmitPaymentRequest,
  SubmitPaymentResponse,
  UpgradeStationRequest,
  UpgradeStationResponse,
  VerifyOtpRequest,
  VerifyOtpResponse,
} from '@shared/types';

export const AUTH_TOKEN_STORAGE_KEY = 'ahwa_cyber_kings_jwt';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiClientError extends Error {
  status: number;
  code?: string;
  messageAr: string;
  isNetworkError: boolean;

  constructor(opts: {
    message: string;
    messageAr?: string;
    status?: number;
    code?: string;
    isNetworkError?: boolean;
  }) {
    super(opts.message);
    this.name = 'ApiClientError';
    this.status = opts.status ?? 0;
    this.code = opts.code;
    this.messageAr = opts.messageAr ?? opts.message;
    this.isNetworkError = Boolean(opts.isNetworkError);
  }
}

type NetworkStatusListener = (online: boolean, reasonAr?: string) => void;
type UnauthorizedListener = () => void;

const networkListeners = new Set<NetworkStatusListener>();
const unauthorizedListeners = new Set<UnauthorizedListener>();

export function subscribeNetworkStatus(listener: NetworkStatusListener): () => void {
  networkListeners.add(listener);
  return () => networkListeners.delete(listener);
}

export function subscribeUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

function notifyNetwork(online: boolean, reasonAr?: string) {
  for (const fn of networkListeners) {
    fn(online, reasonAr);
  }
}

function notifyUnauthorized() {
  for (const fn of unauthorizedListeners) {
    fn();
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  auth?: boolean;
  adminSecret?: string;
  timeoutMs?: number;
  suppressUnauthorizedEvent?: boolean;
}

async function apiRequest<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const msg = 'لا يوجد اتصال بالإنترنت — اللعبة تتطلب اتصال دائم بالواي فاي أو البيانات';
    notifyNetwork(false, msg);
    throw new ApiClientError({
      message: 'Offline',
      messageAr: msg,
      status: 0,
      code: 'OFFLINE',
      isNetworkError: true,
    });
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (opts.auth !== false) {
    const token = getStoredToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  if (opts.adminSecret) {
    headers['X-Admin-Secret'] = opts.adminSecret;
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), opts.timeoutMs ?? 15_000);

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    window.clearTimeout(timeout);
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    const msg = isAbort
      ? 'انتهت مهلة الاتصال بالسيرفر — تأكد من سرعة الإنترنت وحاول تاني'
      : 'تعذر الوصول لسيرفر اللعبة — تأكد من اتصالك بالإنترنت';
    notifyNetwork(false, msg);
    throw new ApiClientError({
      message: err instanceof Error ? err.message : 'Network error',
      messageAr: msg,
      status: 0,
      code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
      isNetworkError: true,
    });
  } finally {
    window.clearTimeout(timeout);
  }

  // Server responded -> we are online
  notifyNetwork(true);

  let payload: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    if (response.status === 401 && opts.auth !== false && !opts.suppressUnauthorizedEvent && !opts.adminSecret) {
      notifyUnauthorized();
    }
    const errPayload = (payload ?? {}) as Partial<ApiErrorResponse>;
    throw new ApiClientError({
      message: errPayload.error || `HTTP ${response.status}`,
      messageAr:
        errPayload.messageAr ||
        (response.status === 401
          ? 'انتهت جلسة الدخول — سجّل دخولك من جديد'
          : response.status === 403
            ? 'غير مصرح لك بهذا الإجراء'
            : response.status >= 500
              ? 'حدث خطأ مؤقت بالسيرفر — حاول مرة تانية'
              : errPayload.error || 'حدث خطأ غير متوقع'),
      status: response.status,
      code: errPayload.code,
      isNetworkError: false,
    });
  }

  return payload as T;
}

export const apiClient = {
  // ---- Connectivity / Heartbeat ----
  async ping(): Promise<boolean> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      notifyNetwork(false);
      return false;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(`${API_BASE}/api/health`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      // Any HTTP response (even 404 if /api/health isn't mapped) means backend is reachable
      const reachable = res.status > 0 && res.status < 502;
      notifyNetwork(reachable);
      return reachable;
    } catch {
      notifyNetwork(false, 'تعذر الوصول لسيرفر اللعبة — تأكد من اتصالك بالإنترنت');
      return false;
    } finally {
      window.clearTimeout(timer);
    }
  },

  // ---- Auth ----
  requestOtp(body: RequestOtpRequest): Promise<RequestOtpResponse> {
    return apiRequest<RequestOtpResponse>('/api/auth/request-otp', {
      method: 'POST',
      body,
      auth: false,
    });
  },

  verifyOtp(body: VerifyOtpRequest): Promise<VerifyOtpResponse> {
    return apiRequest<VerifyOtpResponse>('/api/auth/verify-otp', {
      method: 'POST',
      body,
      auth: false,
    });
  },

  phoneAuth(body: {
    mode: 'login' | 'register';
    phone: string;
    username?: string;
    governorate?: string;
  }): Promise<VerifyOtpResponse> {
    return apiRequest<VerifyOtpResponse>('/api/auth/phone-login', {
      method: 'POST',
      body,
      auth: false,
    });
  },

  // ---- Game Engine ----
  syncGame(): Promise<GameSyncResponse> {
    return apiRequest<GameSyncResponse>('/api/game/sync', {
      method: 'GET',
    });
  },

  collectCoins(body: CollectCoinsRequest = {}): Promise<CollectCoinsResponse> {
    return apiRequest<CollectCoinsResponse>('/api/game/collect', {
      method: 'POST',
      body,
    });
  },

  buildStation(body: BuildStationRequest): Promise<BuildStationResponse> {
    return apiRequest<BuildStationResponse>('/api/game/build', {
      method: 'POST',
      body,
    });
  },

  upgradeStation(body: UpgradeStationRequest): Promise<UpgradeStationResponse> {
    return apiRequest<UpgradeStationResponse>('/api/game/upgrade', {
      method: 'POST',
      body,
    });
  },

  finishUpgrade(body: FinishUpgradeRequest): Promise<FinishUpgradeResponse> {
    return apiRequest<FinishUpgradeResponse>('/api/game/finish-upgrade', {
      method: 'POST',
      body,
    });
  },

  moveStation(body: MoveStationRequest): Promise<MoveStationResponse> {
    return apiRequest<MoveStationResponse>('/api/game/move', {
      method: 'POST',
      body,
    });
  },

  resolveEvent(body: ResolveEventRequest): Promise<ResolveEventResponse> {
    return apiRequest<ResolveEventResponse>('/api/game/event-resolve', {
      method: 'POST',
      body,
    });
  },

  breakFight(body: BreakFightRequest = {}): Promise<BreakFightResponse> {
    return apiRequest<BreakFightResponse>('/api/game/break-fight', {
      method: 'POST',
      body,
    });
  },

  payBills(): Promise<PayBillsResponse> {
    return apiRequest<PayBillsResponse>('/api/game/pay-bills', {
      method: 'POST',
      body: {},
    });
  },

  serveOrder(body: ServeOrderRequest): Promise<ServeOrderResponse> {
    return apiRequest<ServeOrderResponse>('/api/game/serve-order', {
      method: 'POST',
      body,
    });
  },

  triggerHypeBoost(body: HypeBoostRequest = {}): Promise<HypeBoostResponse> {
    return apiRequest<HypeBoostResponse>('/api/game/hype-boost', {
      method: 'POST',
      body,
    });
  },

  gemAction(body: GemActionRequest): Promise<GemActionResponse> {
    return apiRequest<GemActionResponse>('/api/game/gem-action', {
      method: 'POST',
      body,
    });
  },

  claimShiftReward(): Promise<{
    ok: true;
    rewardGems: number;
    nextRefreshAt: string;
    cooldownSec: number;
    messageAr: string;
    state: GameStatePayload;
  }> {
    return apiRequest('/api/game/claim-shift', {
      method: 'POST',
      body: {},
    });
  },

  // ---- PvP & Leaderboard ----
  getPvpTargets(): Promise<PvpTargetsResponse> {
    return apiRequest<PvpTargetsResponse>('/api/pvp/targets', {
      method: 'GET',
    });
  },

  getPvpTargetLayout(targetId: string): Promise<{
    ok: true;
    player: import('@shared/types').PlayerProfile;
    stations: import('@shared/types').PlacedStation[];
  }> {
    return apiRequest(`/api/pvp/target/${encodeURIComponent(targetId)}/layout`, {
      method: 'GET',
    });
  },

  launchPvpRaid(body: PvpRaidRequest): Promise<PvpRaidResponse> {
    return apiRequest<PvpRaidResponse>('/api/pvp/raid', {
      method: 'POST',
      body,
    });
  },

  getLeaderboard(): Promise<LeaderboardResponse> {
    return apiRequest<LeaderboardResponse>('/api/leaderboard', {
      method: 'GET',
    });
  },

  // ---- Payments (InstaPay & Vodafone Cash) ----
  createPaymentOrder(body: CreatePaymentOrderRequest): Promise<CreatePaymentOrderResponse> {
    return apiRequest<CreatePaymentOrderResponse>('/api/payments/create', {
      method: 'POST',
      body,
    });
  },

  submitPaymentOrder(body: SubmitPaymentRequest): Promise<SubmitPaymentResponse> {
    return apiRequest<SubmitPaymentResponse>('/api/payments/submit', {
      method: 'POST',
      body,
      timeoutMs: 25_000,
    });
  },

  getMyOrders(): Promise<MyOrdersResponse> {
    return apiRequest<MyOrdersResponse>('/api/payments/my-orders', {
      method: 'GET',
    });
  },

  // ---- Owner Admin Panel ----
  getAdminOverview(adminSecret: string): Promise<AdminOverviewResponse> {
    return apiRequest<AdminOverviewResponse>('/api/admin/overview', {
      method: 'GET',
      auth: false,
      adminSecret,
    });
  },

  adjustAdminPlayer(
    adminSecret: string,
    playerId: string,
    body: AdminAdjustPlayerRequest,
  ): Promise<AdminActionResponse> {
    return apiRequest<AdminActionResponse>(
      `/api/admin/players/${encodeURIComponent(playerId)}/adjust`,
      {
        method: 'POST',
        body,
        auth: false,
        adminSecret,
      },
    );
  },

  deleteAdminPlayer(adminSecret: string, playerId: string): Promise<AdminActionResponse> {
    return apiRequest<AdminActionResponse>(
      `/api/admin/players/${encodeURIComponent(playerId)}`,
      {
        method: 'DELETE',
        auth: false,
        adminSecret,
      },
    );
  },

  resetRealBalances(adminSecret: string): Promise<AdminActionResponse> {
    return apiRequest<AdminActionResponse>('/api/admin/reset-real-balances', {
      method: 'POST',
      auth: false,
      adminSecret,
    });
  },

  getAdminOrders(adminSecret: string, status?: string): Promise<AdminOrdersResponse> {
    const query = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
    return apiRequest<AdminOrdersResponse>(`/api/admin/orders${query}`, {
      method: 'GET',
      auth: false,
      adminSecret,
    });
  },

  reviewAdminOrder(
    adminSecret: string,
    orderId: string,
    body: AdminReviewOrderRequest,
  ): Promise<AdminReviewOrderResponse> {
    return apiRequest<AdminReviewOrderResponse>(
      `/api/admin/orders/${encodeURIComponent(orderId)}/review`,
      {
        method: 'POST',
        body,
        auth: false,
        adminSecret,
      },
    );
  },

  /**
   * Fetches protected receipt image bytes using X-Admin-Secret and returns a Blob object URL.
   * Caller should revoke the URL via URL.revokeObjectURL when done.
   */
  async fetchAdminReceiptObjectUrl(
    adminSecret: string,
    orderId: string,
    directUrl?: string | null,
  ): Promise<string | null> {
    const targetUrl =
      directUrl && directUrl.startsWith('http')
        ? directUrl
        : `${API_BASE}${directUrl && directUrl.startsWith('/') ? directUrl : `/api/admin/receipts/${encodeURIComponent(orderId)}`}`;

    try {
      const res = await fetch(targetUrl, {
        method: 'GET',
        headers: {
          'X-Admin-Secret': adminSecret,
        },
      });
      if (!res.ok) return null;
      const blob = await res.blob();
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
  },
};
