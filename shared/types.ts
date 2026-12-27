// =============================================================================
// "قهوة وسايبر" (Ahwa & Cyber Kings) — Shared TypeScript Types & API Contracts
// Used by both `frontend/` (Vite + React + PixiJS) and `worker/` (Cloudflare Workers + Hono)
// =============================================================================

// -----------------------------------------------------------------------------
// 1. Governorates
// -----------------------------------------------------------------------------

export type GovernorateId =
  | 'cairo'
  | 'alexandria'
  | 'giza'
  | 'mansoura'
  | 'tanta'
  | 'asyut'
  | 'port_said'
  | 'suez'
  | 'sharqia'
  | 'dakahlia'
  | 'qalyubia'
  | 'sohag'
  | 'ismailia'
  | 'aswan';

export interface GovernorateConfig {
  id: GovernorateId;
  nameAr: string;
  nameEn: string;
  taglineAr: string;
  badgeColor: string;
}

// -----------------------------------------------------------------------------
// 2. Zones, Grid, Sprites & Stations (16x16 Isometric Grid)
// -----------------------------------------------------------------------------

export type ZoneType = 'hq' | 'ahwa' | 'cyber';

export type StationType =
  | 'cafe_hq'
  | 'tea_bar'
  | 'shisha_station'
  | 'domino_table'
  | 'match_tv'
  | 'billiard_table'
  | 'juice_bar'
  | 'gaming_pc'
  | 'ps5_booth'
  | 'fiber_router'
  | 'ac_generator'
  | 'vr_pod'
  | 'streaming_booth';

export type StationLevel = 1 | 2 | 3 | 4 | 5;

export type StationStatus = 'active' | 'building' | 'upgrading';

export type FloorSpriteKey = 'floor_ahwa' | 'floor_cyber';

export type StationSpriteKey = StationType;

export type CharacterSpriteKey =
  | 'char_hanafy'
  | 'char_abdo'
  | 'char_tamer'
  | 'char_belya'
  | 'char_sayed'
  | 'char_mido'
  | 'char_customer_ahwa'
  | 'char_customer_gamer';

export type SpriteKey =
  | FloorSpriteKey
  | StationSpriteKey
  | CharacterSpriteKey
  | 'chair_ahwa'
  | 'chair_cyber'
  | 'app_icon';

export interface SpriteManifestEntry {
  url: string;
  width: number;
  height: number;
  anchorX: number;
  anchorY: number;
}

export type SpriteManifest = Record<SpriteKey, SpriteManifestEntry>;

export interface GridFootprint {
  w: number;
  h: number;
}

export interface GridBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface StationLevelConfig {
  level: StationLevel;
  /** Coins required to build (level 1) or upgrade to this level (levels 2–5) */
  costCoins: number;
  /** Build or upgrade duration in seconds */
  upgradeDurationSec: number;
  /** Passive cash generated per minute */
  coinsPerMin: number;
  /** Ahwa atmosphere / charm rating contribution */
  vibeBonus: number;
  /** Cyber esports power rating contribution (used in PvP raids & trophies) */
  esportsPower: number;
  /** Additional customer capacity granted */
  customerCapBonus: number;
  /** Extra cash register storage cap (primarily on cafe_hq) */
  registerCapBonus?: number;
  /** Unlocked square grid span centered in the 16x16 map (primarily on cafe_hq) */
  unlockedGridSpan?: number;
  /** Reduction percentage (0–100) against power cut penalty (primarily on ac_generator) */
  powerCutShieldPct?: number;
}

export interface StationConfig {
  id: StationType;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  zone: ZoneType;
  footprint: GridFootprint;
  /** Minimum HQ level required to build the first copy */
  unlockHqLevel: StationLevel;
  /** Max count allowed per HQ level [Lv1, Lv2, Lv3, Lv4, Lv5] */
  maxCountByHqLevel: [number, number, number, number, number];
  spriteKey: StationSpriteKey;
  levels: [
    StationLevelConfig,
    StationLevelConfig,
    StationLevelConfig,
    StationLevelConfig,
    StationLevelConfig,
  ];
}

// -----------------------------------------------------------------------------
// 3. Egyptian Character Roster (4 Staff + 6 Customers)
// -----------------------------------------------------------------------------

export type StaffId = 'hanafy' | 'abdo_walaa' | 'captain_tamer' | 'belya' | 'ostaz_sayed';

export type CustomerId =
  | 'am_sayed'
  | 'kareem_fifa'
  | 'shady_fps'
  | 'ahmed_shisha'
  | 'mido_stream'
  | 'am_hosny'
  | 'zizo_billiard'
  | 'youssef_vr';

export type CharacterId = StaffId | CustomerId;

export type CharacterRole = 'staff' | 'customer';

export interface CharacterConfig {
  id: CharacterId;
  nameAr: string;
  nameEn: string;
  titleAr: string;
  role: CharacterRole;
  catchphrasesAr: string[];
  preferredZone: ZoneType;
  preferredStation: StationType;
  /** For customers: cash spend multiplier; for staff: zone income/service efficiency multiplier */
  spendMultiplier: number;
  unlockHqLevel: StationLevel;
  spriteKey: CharacterSpriteKey;
  isVip?: boolean;
  accentColor: string;
}

// -----------------------------------------------------------------------------
// 4. Payment SKUs (InstaPay & Vodafone Cash, EGP)
// -----------------------------------------------------------------------------

export type SkuId = 'pack_fakka' | 'pack_builder2' | 'pack_gold_pass' | 'pack_emperor';

export type PaymentMethod = 'instapay' | 'vodafone_cash';

export type PaymentOrderStatus = 'pending_payment' | 'submitted' | 'approved' | 'rejected';

export interface SkuRewards {
  gems: number;
  instantSpeedups?: number;
  extraBuilderPermanent?: boolean;
  vipDays?: number;
  upgradeTimeReductionPct?: number;
  offlineCashBonusPct?: number;
  neonTheme?: boolean;
  vipGoldBadge?: boolean;
}

export interface PaymentSkuConfig {
  id: SkuId;
  nameAr: string;
  nameEn: string;
  subtitleAr: string;
  priceEgp: number;
  badgeAr?: string;
  oneTimePurchase?: boolean;
  rewards: SkuRewards;
}

export type GemActionType = 'shield_24h' | 'refill_raids' | 'reset_rush' | 'coin_vault';

export interface GemShopItemConfig {
  id: GemActionType;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  icon: string;
  costGems: number;
  badgeAr?: string;
}

// -----------------------------------------------------------------------------
// 5. Core Domain Entities & Player State
// -----------------------------------------------------------------------------

export interface PlayerProfile {
  id: string;
  email: string;
  phone: string;
  username: string;
  governorate: GovernorateId;
  coins: number;
  gems: number;
  trophies: number;
  xp: number;
  hqLevel: StationLevel;
  /** Number of concurrent build/upgrade slots (starts at 1; 2 with pack_builder2) */
  builderSlots: number;
  /** ISO timestamp until VIP pass expires, or null */
  vipUntil: string | null;
  vipGoldBadge: boolean;
  neonThemeUnlocked: boolean;
  instantSpeedups: number;
  /** ISO timestamp until PvP raid shield expires, or null */
  shieldUntil: string | null;
  totalRaidsWon: number;
  totalRaidsLost: number;
  lastCollectedAt: string;
  createdAt: string;
  isAdmin?: boolean;
}

export interface PlacedStation {
  id: string;
  playerId: string;
  type: StationType;
  level: StationLevel;
  x: number;
  y: number;
  status: StationStatus;
  /** Target level once building/upgrading completes */
  targetLevel: StationLevel;
  /** ISO timestamp when current build/upgrade completes, or null if active */
  upgradeEndsAt: string | null;
  createdAt: string;
}

export type GameEventType =
  | 'power_cut'
  | 'match_rush'
  | 'vip_visit'
  | 'internet_drop'
  | 'customer_fight';

export type LiveEventType = GameEventType;

export interface LiveEventConfig {
  type: GameEventType;
  titleAr: string;
  descriptionAr: string;
  ctaAr: string;
  minRewardCoins: number;
  incomeMultiplier: number;
  baseRewardGems: number;
  pausesBusiness?: boolean;
}

export interface ActiveGameEvent {
  id: string;
  type: GameEventType;
  titleAr: string;
  descriptionAr: string;
  startsAt: string;
  endsAt: string;
  rewardCoins: number;
  rewardGems: number;
  resolved: boolean;
}

export interface ComputedEmpireStats {
  hqLevel: StationLevel;
  coinsPerMin: number;
  ahwaCoinsPerMin: number;
  cyberCoinsPerMin: number;
  vibe: number;
  esportsPower: number;
  totalPower: number;
  maxCustomers: number;
  registerCap: number;
  unlockedGridSpan: number;
  unlockedBounds: GridBounds;
  powerCutShieldPct: number;
  activeBuildersUsed: number;
  builderSlots: number;
  isVipActive: boolean;
  upgradeTimeReductionPct: number;
  offlineCashBonusPct: number;
}

export interface UtilityBill {
  rent: number;
  electricity: number;
  water: number;
  gas: number;
  total: number;
  dueAt: string;
  collectorNameAr: string;
}

export interface PayBillsResponse {
  ok: true;
  paidTotal: number;
  messageAr: string;
  state: GameStatePayload;
}

export interface IncomingPvpRaid {
  raidId: string;
  attackerId: string;
  attackerUsername: string;
  attackerGovernorate: GovernorateId;
  attackerTrophies: number;
  attackerHqLevel: StationLevel;
  attackerPower: number;
  coinsLost: number;
  createdAt: string;
}

export interface GameStatePayload {
  player: PlayerProfile;
  stations: PlacedStation[];
  computed: ComputedEmpireStats;
  /** Uncollected coins accumulated in the register during active play (0 while offline) */
  pendingCoins: number;
  activeEvent: ActiveGameEvent | null;
  /** Unpaid landlord rent & utilities invoice (pauses business until paid) */
  unpaidBill?: UtilityBill | null;
  /** ISO timestamp when the next rent & utilities bill will arrive */
  nextBillDueAt?: string | null;
  /** True when an active unresolved customer_fight or unpaid landlord bill pauses café income & orders */
  businessPaused?: boolean;
  /** Most recent winning PvP raid against this player (for offline attack alert & Revenge) */
  lastIncomingRaid?: IncomingPvpRaid | null;
  serverTime: string;
}

// -----------------------------------------------------------------------------
// 6. Standard API Error Contract
// -----------------------------------------------------------------------------

export interface ApiErrorResponse {
  ok: false;
  error: string;
  code?: string;
  messageAr?: string;
}

export type ApiResponse<T> = T | ApiErrorResponse;

// -----------------------------------------------------------------------------
// 7. Auth API Contracts
//    POST /api/auth/request-otp
//    POST /api/auth/verify-otp
// -----------------------------------------------------------------------------

export type AuthOtpMode = 'register' | 'login';

export interface RequestOtpRequest {
  mode: AuthOtpMode;
  email: string;
  /** Required when mode === 'register'; must match ^01[0125][0-9]{8}$ */
  phone?: string;
  /** Required when mode === 'register' */
  username?: string;
  /** Required when mode === 'register' */
  governorate?: GovernorateId;
}

export interface RequestOtpResponse {
  ok: true;
  email: string;
  mode: AuthOtpMode;
  expiresInSec: number;
  messageAr: string;
  /** Returned ONLY in local/dev environments when email delivery is mocked */
  devOtp?: string;
}

export interface VerifyOtpRequest {
  email: string;
  code: string;
}

export interface VerifyOtpResponse {
  ok: true;
  token: string;
  isNewPlayer: boolean;
  state: GameStatePayload;
}

// -----------------------------------------------------------------------------
// 8. Game API Contracts
//    GET  /api/game/sync
//    POST /api/game/collect
//    POST /api/game/build
//    POST /api/game/upgrade
//    POST /api/game/finish-upgrade
//    POST /api/game/move
//    POST /api/game/event-resolve
// -----------------------------------------------------------------------------

export interface GameSyncResponse {
  ok: true;
  state: GameStatePayload;
}

export interface CollectCoinsRequest {
  /** Optional subset of station IDs; omit to collect the full pending register */
  stationIds?: string[];
}

export interface CollectCoinsResponse {
  ok: true;
  collectedCoins: number;
  state: GameStatePayload;
}

export interface BuildStationRequest {
  type: StationType;
  x: number;
  y: number;
  payWith?: 'coins' | 'gems';
}

export interface BuildStationResponse {
  ok: true;
  station: PlacedStation;
  state: GameStatePayload;
}

export interface UpgradeStationRequest {
  stationId: string;
  payWith?: 'coins' | 'gems';
}

export interface UpgradeStationResponse {
  ok: true;
  station: PlacedStation;
  state: GameStatePayload;
}

export interface FinishUpgradeRequest {
  stationId: string;
  /** Spend gems to finish before upgradeEndsAt */
  useGems?: boolean;
  /** Spend 1 instantSpeedups token from pack_fakka */
  useInstantToken?: boolean;
}

export interface FinishUpgradeResponse {
  ok: true;
  station: PlacedStation;
  gemsSpent: number;
  instantTokensSpent: number;
  state: GameStatePayload;
}

export interface MoveStationRequest {
  stationId: string;
  x: number;
  y: number;
}

export interface MoveStationResponse {
  ok: true;
  station: PlacedStation;
  state: GameStatePayload;
}

export type ResolveEventAction =
  | 'tap_boost'
  | 'use_generator'
  | 'serve_rush'
  | 'claim'
  | 'break_fight';

export interface ResolveEventRequest {
  eventId: string;
  action: ResolveEventAction;
}

export interface ResolveEventResponse {
  ok: true;
  rewardCoins: number;
  rewardGems: number;
  messageAr: string;
  state: GameStatePayload;
}

export interface BreakFightRequest {
  eventId?: string;
  source?: 'banner' | 'map';
}

export interface BreakFightResponse {
  ok: true;
  resolvedEventId: string | null;
  rewardCoins: number;
  rewardGems: number;
  rewardXp: number;
  messageAr: string;
  state: GameStatePayload;
}

export type CustomerOrderType = 'tea' | 'shisha' | 'gaming' | 'router' | 'vip_snack';

export interface ServeOrderRequest {
  orderType: CustomerOrderType;
  /** Current client combo streak (server-clamped to 1..10) */
  combo: number;
}

export interface ServeOrderResponse {
  ok: true;
  orderType: CustomerOrderType;
  rewardCoins: number;
  rewardXp: number;
  rewardGems: number;
  combo: number;
  rushHourActive: boolean;
  messageAr: string;
  state: GameStatePayload;
}

export interface HypeBoostRequest {
  /** Optional trigger source label (e.g. 'rush_hour') */
  source?: string;
}

export interface HypeBoostResponse {
  ok: true;
  rewardCoins: number;
  rewardXp: number;
  durationSec: number;
  cooldownSec: number;
  endsAt: string;
  cooldownEndsAt: string;
  messageAr: string;
  state: GameStatePayload;
}

export interface GemActionRequest {
  action: GemActionType;
}

export interface GemActionResponse {
  ok: true;
  action: GemActionType;
  gemsSpent: number;
  coinsAdded?: number;
  shieldUntil?: string | null;
  rushCooldownReset?: boolean;
  raidsRefilled?: number;
  messageAr: string;
  state: GameStatePayload;
}

// -----------------------------------------------------------------------------
// 9. PvP & Leaderboard API Contracts
//    GET  /api/pvp/targets
//    POST /api/pvp/raid
//    GET  /api/leaderboard
// -----------------------------------------------------------------------------

export type PvpRaidStrategy = 'balanced' | 'esports_rush' | 'ahwa_charm';

export type DuelStyle = 'fast_serving' | 'heavy_orders' | 'shisha';

export interface PvpLineupSlot {
  characterId: CharacterId;
  nameAr: string;
  spriteKey: CharacterSpriteKey;
  duelStyle: DuelStyle;
  basePower: number;
  upgradeBonusPct: number;
  finalPower: number;
}

export interface PvpDuelRoundBreakdown {
  round: 1 | 2 | 3;
  playerChar: PvpLineupSlot;
  rivalChar: PvpLineupSlot;
  playerMultiplier: number;
  rivalMultiplier: number;
  playerEffectivePower: number;
  rivalEffectivePower: number;
  winner: 'player' | 'rival' | 'draw';
  reasonAr: string;
}

export interface PvpTarget {
  playerId: string;
  username: string;
  governorate: GovernorateId;
  hqLevel: StationLevel;
  trophies: number;
  vibe: number;
  esportsPower: number;
  totalPower: number;
  estimatedLootCoins: number;
  hasShield: boolean;
  vipGoldBadge: boolean;
  stationCount: number;
  rank?: number;
  stakeCoins?: number;
  lineup?: PvpLineupSlot[];
}

export interface PvpTargetsResponse {
  ok: true;
  targets: PvpTarget[];
  dailyRaidsRemaining: number;
  raidCooldownEndsAt: string | null;
  serverTime: string;
}

export interface PvpRaidRequest {
  targetPlayerId: string;
  strategy?: PvpRaidStrategy;
  tacticalBonus?: number;
  tactics?: string[];
  /** Ordered 3-character lineup chosen by the player for deterministic تحدي القهوة */
  playerLineup?: CharacterId[];
  /** Coin stake wagered on the duel */
  stakeCoins?: number;
}

export interface PvpRaidResponse {
  ok: true;
  raidId: string;
  won: boolean;
  attackerPower: number;
  defenderPower: number;
  lootCoins: number;
  trophiesDelta: number;
  summaryAr: string;
  tacticalBonusApplied?: number;
  tacticsApplied?: string[];
  stakeCoins?: number;
  stakeReturned?: number;
  rounds?: PvpDuelRoundBreakdown[];
  state: GameStatePayload;
}

export interface LeaderboardPlayerEntry {
  rank: number;
  playerId: string;
  username: string;
  governorate: GovernorateId;
  hqLevel: StationLevel;
  trophies: number;
  esportsPower: number;
  vibe: number;
  vipGoldBadge: boolean;
}

export interface LeaderboardGovernorateEntry {
  rank: number;
  governorate: GovernorateId;
  totalTrophies: number;
  playerCount: number;
  topPlayerUsername: string;
}

export interface LeaderboardResponse {
  ok: true;
  topPlayers: LeaderboardPlayerEntry[];
  topGovernorates: LeaderboardGovernorateEntry[];
  myRank: number | null;
  serverTime: string;
}

// -----------------------------------------------------------------------------
// 10. Payments & Admin API Contracts
//     POST /api/payments/create
//     POST /api/payments/submit
//     GET  /api/payments/my-orders
//     GET  /api/admin/orders
//     POST /api/admin/orders/:id/review
//     POST /api/admin/telegram-webhook
// -----------------------------------------------------------------------------

export interface PaymentInstructions {
  method: PaymentMethod;
  /** InstaPay IPA handle or Vodafone Cash mobile number */
  destinationHandle: string;
  recipientNameAr: string;
  amountEgp: number;
  referenceCode: string;
  notesAr: string;
}

export interface PaymentOrder {
  id: string;
  playerId: string;
  skuId: SkuId;
  method: PaymentMethod;
  amountEgp: number;
  referenceCode: string;
  status: PaymentOrderStatus;
  senderRef: string | null;
  receiptKey: string | null;
  receiptUrl: string | null;
  notes: string | null;
  adminNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminPaymentOrder extends PaymentOrder {
  playerUsername: string;
  playerEmail: string;
  playerPhone: string;
  playerGovernorate: GovernorateId;
}

export interface CreatePaymentOrderRequest {
  skuId: SkuId;
  method: PaymentMethod;
}

export interface CreatePaymentOrderResponse {
  ok: true;
  order: PaymentOrder;
  instructions: PaymentInstructions;
}

/**
 * Supports JSON payload (with optional base64 receipt) or multipart/form-data
 * using the same field names (`orderId`, `senderRef`, `receipt`, `notes`).
 */
export interface SubmitPaymentRequest {
  orderId: string;
  senderRef: string;
  receiptBase64?: string;
  receiptMimeType?: string;
  notes?: string;
}

export interface SubmitPaymentResponse {
  ok: true;
  order: PaymentOrder;
  messageAr: string;
}

export interface MyOrdersResponse {
  ok: true;
  orders: PaymentOrder[];
}

export interface AdminOrdersResponse {
  ok: true;
  orders: AdminPaymentOrder[];
}

export interface AdminReviewOrderRequest {
  decision: 'approve' | 'reject';
  adminNote?: string;
}

export interface AdminReviewOrderResponse {
  ok: true;
  order: AdminPaymentOrder;
  messageAr: string;
}

export interface AdminPlayerSummary {
  id: string;
  username: string;
  email: string;
  phone: string | null;
  governorate: GovernorateId;
  coins: number;
  gems: number;
  hqLevel: number;
  trophies: number;
  stationsCount: number;
  unpaidBillTotal: number;
  isBot: boolean;
  isAdmin: boolean;
  lastCollectedAt: string;
  createdAt: string;
}

export interface AdminOverviewStats {
  realPlayersCount: number;
  botsCount: number;
  activeLast24hCount: number;
  pendingOrdersCount: number;
  approvedRevenueEgp: number;
  totalRealCoins: number;
}

export interface AdminOverviewResponse {
  ok: true;
  stats: AdminOverviewStats;
  players: AdminPlayerSummary[];
}

export interface AdminAdjustPlayerRequest {
  coinsSet?: number;
  coinsDelta?: number;
  gemsSet?: number;
  gemsDelta?: number;
  clearBill?: boolean;
}

export interface AdminActionResponse {
  ok: true;
  messageAr: string;
}

export interface TelegramCallbackQuery {
  id: string;
  from: {
    id: number;
    username?: string;
    first_name?: string;
  };
  data?: string;
  message?: {
    message_id: number;
    chat: {
      id: number;
    };
  };
}

export interface TelegramMessage {
  message_id: number;
  from?: {
    id: number;
    username?: string;
    first_name?: string;
  };
  chat: {
    id: number;
  };
  text?: string;
}

export interface TelegramWebhookUpdate {
  update_id: number;
  callback_query?: TelegramCallbackQuery;
  message?: TelegramMessage;
}

export interface TelegramWebhookResponse {
  ok: true;
  handled: boolean;
  action?: string;
}
