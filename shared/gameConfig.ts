// =============================================================================
// "قهوة وسايبر" (Ahwa & Cyber Kings) — Shared Game Balance Config & Helpers
// Single source of truth for both `frontend/` and `worker/`.
// =============================================================================

import type {
  CharacterConfig,
  CharacterId,
  ComputedEmpireStats,
  GameEventType,
  GemActionType,
  GemShopItemConfig,
  GovernorateConfig,
  GovernorateId,
  GridBounds,
  LiveEventConfig,
  PaymentSkuConfig,
  PlacedStation,
  SkuId,
  StationConfig,
  StationLevel,
  StationType,
  UtilityBill,
  ZoneType,
} from './types.js';

// -----------------------------------------------------------------------------
// 1. Validation & Core Game Constants
// -----------------------------------------------------------------------------

/** Egyptian mobile phone format: 010 / 011 / 012 / 015 followed by 8 digits */
export const EGYPT_PHONE_REGEX = /^01[0125][0-9]{8}$/;

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Arabic or Latin letters, numbers, underscores, spaces (3–24 chars) */
export const USERNAME_REGEX = /^[\p{L}\p{N}_\- ]{3,24}$/u;

export const GRID_SIZE = 32;
export const AHWA_ZONE_MAX_X = 15; // x: 0..11 is Ahwa Zone, x: 12..23 is Cyber Zone

export const STARTING_RESOURCES = {
  coins: 25_000,
  gems: 20,
  trophies: 100,
  builderSlots: 1,
  instantSpeedups: 0,
} as const;

/** Passive income ONLY accrues while the player is actively online (max 2-min window; 0 offline income while asleep/closed). */
export const MAX_ACTIVE_ACCRUAL_WINDOW_MS = 120_000;

/** Landlord rent & utilities collector arrives every 15 minutes of active play. */
export const BILL_INTERVAL_MS = 15 * 60_000;

export const VIP_BONUSES = {
  upgradeTimeReductionPct: 25,
  offlineCashBonusPct: 50,
  passiveIncomeBonusPct: 50,
  orderRewardBonusPct: 25,
} as const;

export const PVP_CONFIG = {
  maxDailyRaids: 10,
  raidCooldownSec: 120,
  winTrophiesBase: 24,
  lossTrophiesBase: -12,
  shieldDurationAfterLossSec: 3600,
  minLootCoins: 8_000,
  maxLootCoins: 120_000,
} as const;

export const OTP_CONFIG = {
  length: 6,
  expiresInSec: 300,
  maxAttempts: 5,
} as const;

export const PAYMENT_CHANNELS = {
  instapay: {
    destinationHandle: 'ahwacyber@instapay',
    recipientNameAr: 'قهوة وسايبر كينجز',
    notesAr: 'حوّل المبلغ بالظبط على عنوان إنستاباي واكتب كود الطلب في الملاحظات ثم ارفع سكرين شوت الإيصال.',
  },
  vodafone_cash: {
    destinationHandle: '01099887766',
    recipientNameAr: 'محفظة قهوة وسايبر',
    notesAr: 'حوّل المبلغ على رقم فودافون كاش واكتب الرقم المحوّل منه أو رقم العملية وارفع صورة الإيصال.',
  },
} as const;

// -----------------------------------------------------------------------------
// 2. Egyptian Governorates (14 Governorates)
// -----------------------------------------------------------------------------

export const GOVERNORATES: GovernorateConfig[] = [
  {
    id: 'cairo',
    nameAr: 'القاهرة',
    nameEn: 'Cairo',
    taglineAr: 'قلب المحروسة والقهوة السهرانة',
    badgeColor: '#F59E0B',
  },
  {
    id: 'alexandria',
    nameAr: 'الإسكندرية',
    nameEn: 'Alexandria',
    taglineAr: 'عروس البحر وملوك البلايستيشن',
    badgeColor: '#0EA5E9',
  },
  {
    id: 'giza',
    nameAr: 'الجيزة',
    nameEn: 'Giza',
    taglineAr: 'الهرم والفيصل وأقوى سايبر',
    badgeColor: '#D97706',
  },
  {
    id: 'mansoura',
    nameAr: 'المنصورة',
    nameEn: 'Mansoura',
    taglineAr: 'شياكة الدلتا وأساطير الجيمنج',
    badgeColor: '#10B981',
  },
  {
    id: 'tanta',
    nameAr: 'طنطا',
    nameEn: 'Tanta',
    taglineAr: 'ملوك الدومينو والقهوة المظبوط',
    badgeColor: '#8B5CF6',
  },
  {
    id: 'asyut',
    nameAr: 'أسيوط',
    nameEn: 'Asyut',
    taglineAr: 'صعيد الجدعنة والفريمات العالية',
    badgeColor: '#EF4444',
  },
  {
    id: 'port_said',
    nameAr: 'بورسعيد',
    nameEn: 'Port Said',
    taglineAr: 'المدينة الباسلة وأسياد الماتشات',
    badgeColor: '#06B6D4',
  },
  {
    id: 'suez',
    nameAr: 'السويس',
    nameEn: 'Suez',
    taglineAr: 'القنال والصحبة الحلوة',
    badgeColor: '#3B82F6',
  },
  {
    id: 'sharqia',
    nameAr: 'الشرقية',
    nameEn: 'Sharqia',
    taglineAr: 'أهل الكرم والشاي بالنعناع',
    badgeColor: '#22C55E',
  },
  {
    id: 'dakahlia',
    nameAr: 'الدقهلية',
    nameEn: 'Dakahlia',
    taglineAr: 'أبطال البطولات والرانك الأول',
    badgeColor: '#14B8A6',
  },
  {
    id: 'qalyubia',
    nameAr: 'القليوبية',
    nameEn: 'Qalyubia',
    taglineAr: 'الليلة سهرة للصبح',
    badgeColor: '#EC4899',
  },
  {
    id: 'sohag',
    nameAr: 'سوهاج',
    nameEn: 'Sohag',
    taglineAr: 'أجدع زباين وأقوى تحديات',
    badgeColor: '#F97316',
  },
  {
    id: 'ismailia',
    nameAr: 'الإسماعيلية',
    nameEn: 'Ismailia',
    taglineAr: 'المانجا والروْقان واللعب النظيف',
    badgeColor: '#84CC16',
  },
  {
    id: 'aswan',
    nameAr: 'أسوان',
    nameEn: 'Aswan',
    taglineAr: 'الدفء النوبي وأحلى قعدة',
    badgeColor: '#EAB308',
  },
];

export const GOVERNORATES_MAP: Record<GovernorateId, GovernorateConfig> = GOVERNORATES.reduce(
  (acc, gov) => {
    acc[gov.id] = gov;
    return acc;
  },
  {} as Record<GovernorateId, GovernorateConfig>,
);

// -----------------------------------------------------------------------------
// 3. Stations Catalog (HQ + 4 Ahwa Zone + 4 Cyber Zone, Levels 1–5)
// -----------------------------------------------------------------------------

export const STATIONS_CONFIG: Record<StationType, StationConfig> = {
  // ---- HQ ----
  cafe_hq: {
    id: 'cafe_hq',
    nameAr: 'خزنة المعلم',
    nameEn: "Master's HQ & Safe",
    descriptionAr: 'قلب القهوة والسايبر — تطويرها يفتح مساحات جديدة ويزود سعة الخزنة والزباين.',
    zone: 'hq',
    footprint: { w: 2, h: 2 },
    unlockHqLevel: 1,
    maxCountByHqLevel: [1, 1, 1, 1, 1],
    spriteKey: 'cafe_hq',
    levels: [
      {
        level: 1,
        costCoins: 0,
        upgradeDurationSec: 1800,
        coinsPerMin: 80,
        vibeBonus: 15,
        esportsPower: 10,
        customerCapBonus: 6,
        registerCapBonus: 150_000,
        unlockedGridSpan: 20,
      },
      {
        level: 2,
        costCoins: 900_000,
        upgradeDurationSec: 1800,
        coinsPerMin: 180,
        vibeBonus: 35,
        esportsPower: 25,
        customerCapBonus: 10,
        registerCapBonus: 400_000,
        unlockedGridSpan: 24,
      },
      {
        level: 3,
        costCoins: 2_350_000,
        upgradeDurationSec: 3600,
        coinsPerMin: 350,
        vibeBonus: 70,
        esportsPower: 55,
        customerCapBonus: 15,
        registerCapBonus: 1_100_000,
        unlockedGridSpan: 28,
      },
      {
        level: 4,
        costCoins: 5_750_000,
        upgradeDurationSec: 5400,
        coinsPerMin: 580,
        vibeBonus: 130,
        esportsPower: 110,
        customerCapBonus: 22,
        registerCapBonus: 2_500_000,
        unlockedGridSpan: 30,
      },
      {
        level: 5,
        costCoins: 13_500_000,
        upgradeDurationSec: 7200,
        coinsPerMin: 1_000,
        vibeBonus: 230,
        esportsPower: 200,
        customerCapBonus: 32,
        registerCapBonus: 6_000_000,
        unlockedGridSpan: 32,
      },
    ],
  },

  // ---- AHWA ZONE (Cash & Vibe) ----
  tea_bar: {
    id: 'tea_bar',
    nameAr: 'النصبة',
    nameEn: 'Ahwa Tea & Coffee Bar',
    descriptionAr: 'شاي بالنعناع، قهوة على السبرتاية، وعصاير فريش بتجيب كاش سريع طول اليوم.',
    zone: 'ahwa',
    footprint: { w: 2, h: 1 },
    unlockHqLevel: 1,
    maxCountByHqLevel: [2, 2, 3, 3, 4],
    spriteKey: 'tea_bar',
    levels: [
      { level: 1, costCoins: 425_000, upgradeDurationSec: 1800, coinsPerMin: 130, vibeBonus: 18, esportsPower: 0, customerCapBonus: 2 },
      { level: 2, costCoins: 925_000, upgradeDurationSec: 1800, coinsPerMin: 250, vibeBonus: 34, esportsPower: 0, customerCapBonus: 3 },
      { level: 3, costCoins: 2_075_000, upgradeDurationSec: 3600, coinsPerMin: 450, vibeBonus: 62, esportsPower: 0, customerCapBonus: 4 },
      { level: 4, costCoins: 4_500_000, upgradeDurationSec: 5400, coinsPerMin: 780, vibeBonus: 105, esportsPower: 0, customerCapBonus: 5 },
      { level: 5, costCoins: 9_725_000, upgradeDurationSec: 7200, coinsPerMin: 1_280, vibeBonus: 175, esportsPower: 0, customerCapBonus: 7 },
    ],
  },

  shisha_station: {
    id: 'shisha_station',
    nameAr: 'ركن الشيشة',
    nameEn: 'Shisha Corner',
    descriptionAr: 'تفاحتين وقص وفحم والع طول السهرة — يرفع مزاج القهوة والكاش بشكل ضخم.',
    zone: 'ahwa',
    footprint: { w: 1, h: 1 },
    unlockHqLevel: 1,
    maxCountByHqLevel: [1, 2, 3, 4, 5],
    spriteKey: 'shisha_station',
    levels: [
      { level: 1, costCoins: 575_000, upgradeDurationSec: 1800, coinsPerMin: 170, vibeBonus: 28, esportsPower: 0, customerCapBonus: 2 },
      { level: 2, costCoins: 1_250_000, upgradeDurationSec: 1800, coinsPerMin: 320, vibeBonus: 54, esportsPower: 0, customerCapBonus: 3 },
      { level: 3, costCoins: 2_800_000, upgradeDurationSec: 3600, coinsPerMin: 570, vibeBonus: 96, esportsPower: 0, customerCapBonus: 4 },
      { level: 4, costCoins: 6_125_000, upgradeDurationSec: 5400, coinsPerMin: 970, vibeBonus: 165, esportsPower: 0, customerCapBonus: 5 },
      { level: 5, costCoins: 12_950_000, upgradeDurationSec: 7200, coinsPerMin: 1_600, vibeBonus: 270, esportsPower: 0, customerCapBonus: 6 },
    ],
  },

  domino_table: {
    id: 'domino_table',
    nameAr: 'ترابيزة دومينو وطاولة',
    nameEn: 'Domino & Tawla Table',
    descriptionAr: 'صوت زهر الطاولة وخبطة الدومينو بتلمّ الحتة كلها وتزود عدد الزباين.',
    zone: 'ahwa',
    footprint: { w: 2, h: 2 },
    unlockHqLevel: 1,
    maxCountByHqLevel: [2, 3, 4, 5, 6],
    spriteKey: 'domino_table',
    levels: [
      { level: 1, costCoins: 350_000, upgradeDurationSec: 1800, coinsPerMin: 100, vibeBonus: 24, esportsPower: 4, customerCapBonus: 4 },
      { level: 2, costCoins: 800_000, upgradeDurationSec: 1800, coinsPerMin: 200, vibeBonus: 45, esportsPower: 8, customerCapBonus: 6 },
      { level: 3, costCoins: 1_800_000, upgradeDurationSec: 3600, coinsPerMin: 370, vibeBonus: 82, esportsPower: 15, customerCapBonus: 8 },
      { level: 4, costCoins: 3_950_000, upgradeDurationSec: 5400, coinsPerMin: 630, vibeBonus: 140, esportsPower: 26, customerCapBonus: 10 },
      { level: 5, costCoins: 8_650_000, upgradeDurationSec: 7200, coinsPerMin: 1_050, vibeBonus: 230, esportsPower: 42, customerCapBonus: 14 },
    ],
  },

  match_tv: {
    id: 'match_tv',
    nameAr: 'تلفزيون الماتشات (TV)',
    nameEn: 'Match TV',
    descriptionAr: 'تلفزيون كبير للماتشات القمة والدوريات — متاح من أول مستوى ويضاعف حماس القهوة والكاش وقت الماتش!',
    zone: 'ahwa',
    footprint: { w: 2, h: 1 },
    unlockHqLevel: 1,
    maxCountByHqLevel: [1, 2, 2, 3, 4],
    spriteKey: 'match_tv',
    levels: [
      { level: 1, costCoins: 500_000, upgradeDurationSec: 1800, coinsPerMin: 180, vibeBonus: 48, esportsPower: 12, customerCapBonus: 5 },
      { level: 2, costCoins: 1_125_000, upgradeDurationSec: 1800, coinsPerMin: 370, vibeBonus: 88, esportsPower: 22, customerCapBonus: 7 },
      { level: 3, costCoins: 2_425_000, upgradeDurationSec: 3600, coinsPerMin: 650, vibeBonus: 155, esportsPower: 38, customerCapBonus: 10 },
      { level: 4, costCoins: 5_400_000, upgradeDurationSec: 5400, coinsPerMin: 1_100, vibeBonus: 260, esportsPower: 65, customerCapBonus: 13 },
      { level: 5, costCoins: 11_700_000, upgradeDurationSec: 7200, coinsPerMin: 1_820, vibeBonus: 420, esportsPower: 105, customerCapBonus: 18 },
    ],
  },

  // ---- CYBER ZONE (Esports Power & Trophies) ----
  gaming_pc: {
    id: 'gaming_pc',
    nameAr: 'أجهزة PC جيمنج',
    nameEn: 'RGB Gaming PC Rig',
    descriptionAr: 'أجهزة فريمات عالية وشاشات 240Hz — عمود السايبر وأقوى مصدر لقوة الـ Esports.',
    zone: 'cyber',
    footprint: { w: 2, h: 1 },
    unlockHqLevel: 1,
    maxCountByHqLevel: [2, 3, 4, 5, 6],
    spriteKey: 'gaming_pc',
    levels: [
      { level: 1, costCoins: 725_000, upgradeDurationSec: 1800, coinsPerMin: 220, vibeBonus: 6, esportsPower: 38, customerCapBonus: 2 },
      { level: 2, costCoins: 1_575_000, upgradeDurationSec: 1800, coinsPerMin: 380, vibeBonus: 12, esportsPower: 72, customerCapBonus: 3 },
      { level: 3, costCoins: 3_500_000, upgradeDurationSec: 3600, coinsPerMin: 700, vibeBonus: 22, esportsPower: 130, customerCapBonus: 4 },
      { level: 4, costCoins: 7_550_000, upgradeDurationSec: 5400, coinsPerMin: 1_180, vibeBonus: 38, esportsPower: 225, customerCapBonus: 5 },
      { level: 5, costCoins: 16_200_000, upgradeDurationSec: 7200, coinsPerMin: 1_950, vibeBonus: 64, esportsPower: 380, customerCapBonus: 7 },
    ],
  },

  ps5_booth: {
    id: 'ps5_booth',
    nameAr: 'بلايستيشن 5',
    nameEn: 'PS5 Lounge Booth',
    descriptionAr: 'كنبة مريحة وشاشة 4K ودراعات فيفا — تجذب شلة الصحاب وتدي كاش وقوة بطولات.',
    zone: 'cyber',
    footprint: { w: 2, h: 2 },
    unlockHqLevel: 1,
    maxCountByHqLevel: [1, 2, 3, 4, 5],
    spriteKey: 'ps5_booth',
    levels: [
      { level: 1, costCoins: 1_000_000, upgradeDurationSec: 1800, coinsPerMin: 270, vibeBonus: 16, esportsPower: 46, customerCapBonus: 3 },
      { level: 2, costCoins: 2_150_000, upgradeDurationSec: 1800, coinsPerMin: 500, vibeBonus: 30, esportsPower: 86, customerCapBonus: 4 },
      { level: 3, costCoins: 4_675_000, upgradeDurationSec: 3600, coinsPerMin: 880, vibeBonus: 54, esportsPower: 155, customerCapBonus: 6 },
      { level: 4, costCoins: 10_075_000, upgradeDurationSec: 5400, coinsPerMin: 1_500, vibeBonus: 92, esportsPower: 265, customerCapBonus: 8 },
      { level: 5, costCoins: 21_600_000, upgradeDurationSec: 7200, coinsPerMin: 2_480, vibeBonus: 150, esportsPower: 440, customerCapBonus: 10 },
    ],
  },

  fiber_router: {
    id: 'fiber_router',
    nameAr: 'راوتر فايبر',
    nameEn: 'Fiber Wi-Fi Tower',
    descriptionAr: 'بنج أخضر بدون لاج — يعلي قوة السايبر في تحديات الرانك ويجذب زباين VIP.',
    zone: 'cyber',
    footprint: { w: 1, h: 1 },
    unlockHqLevel: 2,
    maxCountByHqLevel: [0, 1, 2, 2, 3],
    spriteKey: 'fiber_router',
    levels: [
      { level: 1, costCoins: 800_000, upgradeDurationSec: 1800, coinsPerMin: 170, vibeBonus: 10, esportsPower: 55, customerCapBonus: 1 },
      { level: 2, costCoins: 1_775_000, upgradeDurationSec: 1800, coinsPerMin: 320, vibeBonus: 18, esportsPower: 105, customerCapBonus: 2 },
      { level: 3, costCoins: 3_875_000, upgradeDurationSec: 3600, coinsPerMin: 580, vibeBonus: 34, esportsPower: 190, customerCapBonus: 3 },
      { level: 4, costCoins: 8_275_000, upgradeDurationSec: 5400, coinsPerMin: 1_000, vibeBonus: 58, esportsPower: 330, customerCapBonus: 4 },
      { level: 5, costCoins: 17_650_000, upgradeDurationSec: 7200, coinsPerMin: 1_630, vibeBonus: 95, esportsPower: 540, customerCapBonus: 5 },
    ],
  },

  ac_generator: {
    id: 'ac_generator',
    nameAr: 'تكييف ومولد كهرباء',
    nameEn: 'AC & Backup Generator',
    descriptionAr: 'تكييف ثلاجة ومولد يحميك من قطع النور! بيحافظ على شغلك شغال وقت الأزمات.',
    zone: 'cyber',
    footprint: { w: 2, h: 1 },
    unlockHqLevel: 2,
    maxCountByHqLevel: [0, 1, 1, 2, 2],
    spriteKey: 'ac_generator',
    levels: [
      { level: 1, costCoins: 1_175_000, upgradeDurationSec: 1800, coinsPerMin: 200, vibeBonus: 30, esportsPower: 32, customerCapBonus: 2, powerCutShieldPct: 30 },
      { level: 2, costCoins: 2_525_000, upgradeDurationSec: 1800, coinsPerMin: 370, vibeBonus: 55, esportsPower: 60, customerCapBonus: 3, powerCutShieldPct: 50 },
      { level: 3, costCoins: 5_400_000, upgradeDurationSec: 3600, coinsPerMin: 670, vibeBonus: 98, esportsPower: 108, customerCapBonus: 4, powerCutShieldPct: 70 },
      { level: 4, costCoins: 11_700_000, upgradeDurationSec: 5400, coinsPerMin: 1_150, vibeBonus: 168, esportsPower: 185, customerCapBonus: 6, powerCutShieldPct: 85 },
      { level: 5, costCoins: 25_200_000, upgradeDurationSec: 7200, coinsPerMin: 1_850, vibeBonus: 275, esportsPower: 310, customerCapBonus: 8, powerCutShieldPct: 100 },
    ],
  },

  juice_bar: {
    id: 'juice_bar',
    nameAr: 'عصارة قصب وعصاير',
    nameEn: 'Sugarcane & Juice Bar',
    descriptionAr: 'قصب ساقع وسوبيا ومنجة طبيعي تزود زباين القهوة.',
    zone: 'ahwa',
    footprint: { w: 1, h: 1 },
    unlockHqLevel: 1,
    maxCountByHqLevel: [2, 3, 4, 5, 6],
    spriteKey: 'juice_bar',
    levels: [
      { level: 1, costCoins: 400_000, upgradeDurationSec: 1800, coinsPerMin: 130, vibeBonus: 22, esportsPower: 0, customerCapBonus: 3 },
      { level: 2, costCoins: 900_000, upgradeDurationSec: 1800, coinsPerMin: 240, vibeBonus: 42, esportsPower: 0, customerCapBonus: 4 },
      { level: 3, costCoins: 2_000_000, upgradeDurationSec: 3600, coinsPerMin: 430, vibeBonus: 76, esportsPower: 0, customerCapBonus: 5 },
      { level: 4, costCoins: 4_400_000, upgradeDurationSec: 5400, coinsPerMin: 750, vibeBonus: 130, esportsPower: 0, customerCapBonus: 7 },
      { level: 5, costCoins: 9_500_000, upgradeDurationSec: 7200, coinsPerMin: 1_250, vibeBonus: 215, esportsPower: 0, customerCapBonus: 9 },
    ],
  },

  billiard_table: {
    id: 'billiard_table',
    nameAr: 'ترابيزة بلياردو',
    nameEn: 'Billiard Table',
    descriptionAr: 'ترابيزة بلياردو شيك بتجمع الشباب وتزود المزاج.',
    zone: 'ahwa',
    footprint: { w: 2, h: 1 },
    unlockHqLevel: 1,
    maxCountByHqLevel: [1, 2, 3, 4, 5],
    spriteKey: 'billiard_table',
    levels: [
      { level: 1, costCoins: 475_000, upgradeDurationSec: 1800, coinsPerMin: 160, vibeBonus: 36, esportsPower: 8, customerCapBonus: 4 },
      { level: 2, costCoins: 1_050_000, upgradeDurationSec: 1800, coinsPerMin: 300, vibeBonus: 68, esportsPower: 16, customerCapBonus: 5 },
      { level: 3, costCoins: 2_300_000, upgradeDurationSec: 3600, coinsPerMin: 550, vibeBonus: 120, esportsPower: 28, customerCapBonus: 7 },
      { level: 4, costCoins: 5_000_000, upgradeDurationSec: 5400, coinsPerMin: 950, vibeBonus: 205, esportsPower: 48, customerCapBonus: 9 },
      { level: 5, costCoins: 10_750_000, upgradeDurationSec: 7200, coinsPerMin: 1_570, vibeBonus: 340, esportsPower: 80, customerCapBonus: 12 },
    ],
  },

  vr_pod: {
    id: 'vr_pod',
    nameAr: 'كبسولة VR',
    nameEn: 'VR Gaming Pod',
    descriptionAr: 'نظارات واقع افتراضي بتجذب جيمرز VIP.',
    zone: 'cyber',
    footprint: { w: 2, h: 1 },
    unlockHqLevel: 2,
    maxCountByHqLevel: [0, 1, 2, 3, 4],
    spriteKey: 'vr_pod',
    levels: [
      { level: 1, costCoins: 900_000, upgradeDurationSec: 1800, coinsPerMin: 240, vibeBonus: 20, esportsPower: 52, customerCapBonus: 2 },
      { level: 2, costCoins: 1_950_000, upgradeDurationSec: 1800, coinsPerMin: 450, vibeBonus: 38, esportsPower: 98, customerCapBonus: 3 },
      { level: 3, costCoins: 4_250_000, upgradeDurationSec: 3600, coinsPerMin: 800, vibeBonus: 68, esportsPower: 175, customerCapBonus: 4 },
      { level: 4, costCoins: 9_250_000, upgradeDurationSec: 5400, coinsPerMin: 1_370, vibeBonus: 118, esportsPower: 300, customerCapBonus: 6 },
      { level: 5, costCoins: 19_500_000, upgradeDurationSec: 7200, coinsPerMin: 2_270, vibeBonus: 195, esportsPower: 500, customerCapBonus: 8 },
    ],
  },

  streaming_booth: {
    id: 'streaming_booth',
    nameAr: 'غرفة ستريمينج',
    nameEn: 'Streaming Studio',
    descriptionAr: 'استوديو لايف للستريمرز بأعلى عائد وقوة سايبر.',
    zone: 'cyber',
    footprint: { w: 2, h: 2 },
    unlockHqLevel: 2,
    maxCountByHqLevel: [0, 1, 1, 2, 3],
    spriteKey: 'streaming_booth',
    levels: [
      { level: 1, costCoins: 1_100_000, upgradeDurationSec: 1800, coinsPerMin: 290, vibeBonus: 35, esportsPower: 65, customerCapBonus: 3 },
      { level: 2, costCoins: 2_400_000, upgradeDurationSec: 1800, coinsPerMin: 550, vibeBonus: 65, esportsPower: 120, customerCapBonus: 4 },
      { level: 3, costCoins: 5_250_000, upgradeDurationSec: 3600, coinsPerMin: 980, vibeBonus: 115, esportsPower: 215, customerCapBonus: 6 },
      { level: 4, costCoins: 11_250_000, upgradeDurationSec: 5400, coinsPerMin: 1_670, vibeBonus: 195, esportsPower: 370, customerCapBonus: 8 },
      { level: 5, costCoins: 24_000_000, upgradeDurationSec: 7200, coinsPerMin: 2_730, vibeBonus: 320, esportsPower: 620, customerCapBonus: 10 },
    ],
  },
};

export const STATION_CATALOG = STATIONS_CONFIG;
export const STATION_LIST: StationConfig[] = Object.values(STATIONS_CONFIG);

export const STARTER_STATIONS: Array<{ type: StationType; x: number; y: number; level: StationLevel }> = [
  { type: 'cafe_hq', x: 11, y: 9, level: 1 },
  { type: 'tea_bar', x: 7, y: 11, level: 1 },
  { type: 'domino_table', x: 6, y: 13, level: 1 },
  { type: 'gaming_pc', x: 14, y: 11, level: 1 },
];

// -----------------------------------------------------------------------------
// 4. Egyptian Character Roster (4 Staff + 6 Customers)
// -----------------------------------------------------------------------------

export const CHARACTERS_CONFIG: Record<CharacterId, CharacterConfig> = {
  // ---- STAFF (4) ----
  hanafy: {
    id: 'hanafy',
    nameAr: 'المعلم حنفي',
    nameEn: 'El-Moallem Hanafy',
    titleAr: 'الكاشير وصاحب القهوة',
    role: 'staff',
    catchphrasesAr: [
      'يا فتّاح يا عليم، الدرج مليان خير النهاردة!',
      'الحساب يجمع يا رجالة، والزبون دايماً على راسنا.',
      'طوّر الخزنة عشان نوسّع القهوة ونكسر الدنيا!',
    ],
    preferredZone: 'hq',
    preferredStation: 'cafe_hq',
    spendMultiplier: 1.15,
    unlockHqLevel: 1,
    spriteKey: 'char_hanafy',
    accentColor: '#F59E0B',
  },
  abdo_walaa: {
    id: 'abdo_walaa',
    nameAr: 'عبده ولعة',
    nameEn: 'Abdo Walaa',
    titleAr: 'بتاع الشيشة',
    role: 'staff',
    catchphrasesAr: [
      'أحلى حجر تفاحتين على الفحم يا باشا!',
      'الشيشة مظبوطة والدخان عامل جو!',
      'ثواني وأغيرلك الفحم يا معلم.',
    ],
    preferredZone: 'ahwa',
    preferredStation: 'shisha_station',
    spendMultiplier: 1.2,
    unlockHqLevel: 1,
    spriteKey: 'char_abdo',
    accentColor: '#EF4444',
  },
  captain_tamer: {
    id: 'captain_tamer',
    nameAr: 'كابتن تامر',
    nameEn: 'Captain Tamer',
    titleAr: 'مدير السايبر',
    role: 'staff',
    catchphrasesAr: [
      'البنج 18ms والفريمات ثابتة يا شباب!',
      'مين جاهز يدخل تحدي المحافظات؟',
      'حد يفصل التحميل يا جدعان، الماتش شغال!',
    ],
    preferredZone: 'cyber',
    preferredStation: 'gaming_pc',
    spendMultiplier: 1.25,
    unlockHqLevel: 1,
    spriteKey: 'char_tamer',
    accentColor: '#06B6D4',
  },
  belya: {
    id: 'belya',
    nameAr: 'بلية',
    nameEn: 'Belya',
    titleAr: 'صبي القهوة',
    role: 'staff',
    catchphrasesAr: [
      'واحد شاي في الخمسينة وصلحوووو!',
      'قهوة مظبوط وسادة عالماشي يا بيه!',
      'جاي طيران أهو يا معلم حنفي!',
    ],
    preferredZone: 'ahwa',
    preferredStation: 'tea_bar',
    spendMultiplier: 1.1,
    unlockHqLevel: 1,
    spriteKey: 'char_belya',
    accentColor: '#10B981',
  },
  ostaz_sayed: {
    id: 'ostaz_sayed',
    nameAr: 'الأسطى سيد القهوجي',
    nameEn: 'Osta Sayed',
    titleAr: 'معلم القهوة والعصاير',
    role: 'staff',
    catchphrasesAr: [
      'قهوة بوش مظبوط وعصير قصب ساقع!',
      'أحلى واجب لزباين القهوة!',
      'التلج والمزاج عندنا وبس!',
    ],
    preferredZone: 'ahwa',
    preferredStation: 'juice_bar',
    spendMultiplier: 1.2,
    unlockHqLevel: 1,
    spriteKey: 'char_sayed',
    accentColor: '#E11D48',
  },

  // ---- CUSTOMERS (6) ----
  am_sayed: {
    id: 'am_sayed',
    nameAr: 'عم سيد دومينو',
    nameEn: 'Am Sayed Domino',
    titleAr: 'أستاذ الدومينو والطاولة',
    role: 'customer',
    catchphrasesAr: [
      'قفلناها بالبلاطة! حد عنده ستة؟',
      'هاتلي واحد شاي تقيل يا بلية قبل الدور التاني.',
      'القهوة دي قعدتها ترد الروح!',
    ],
    preferredZone: 'ahwa',
    preferredStation: 'domino_table',
    spendMultiplier: 1.1,
    unlockHqLevel: 1,
    spriteKey: 'char_customer_ahwa',
    accentColor: '#D97706',
  },
  kareem_fifa: {
    id: 'kareem_fifa',
    nameAr: 'كريم فيفا',
    nameEn: 'Kareem FIFA',
    titleAr: 'ملك البلايستيشن 5',
    role: 'customer',
    catchphrasesAr: [
      'الدراع ده بيلوّح! هاتلي الدراع الأبيض.',
      'جون في الدقيقة 90! اللي يخسر يدفع الساعة!',
      'احجزلي ساعتين كمان على الـ PS5 يا كابتن تامر.',
    ],
    preferredZone: 'cyber',
    preferredStation: 'ps5_booth',
    spendMultiplier: 1.35,
    unlockHqLevel: 1,
    spriteKey: 'char_customer_gamer',
    accentColor: '#3B82F6',
  },
  shady_fps: {
    id: 'shady_fps',
    nameAr: 'شادي فريمات',
    nameEn: 'Shady FPS',
    titleAr: 'لاعب PC محترف',
    role: 'customer',
    catchphrasesAr: [
      'هيدشوت من نص الخريطة! الجهاز ده طلقة!',
      'الماوس والـ 240Hz هنا حاجة عالمية.',
      'لو البنج نزل كمان شوية هنطلع الأول على المحافظة!',
    ],
    preferredZone: 'cyber',
    preferredStation: 'gaming_pc',
    spendMultiplier: 1.3,
    unlockHqLevel: 1,
    spriteKey: 'char_customer_gamer',
    accentColor: '#8B5CF6',
  },
  ahmed_shisha: {
    id: 'ahmed_shisha',
    nameAr: 'أحمد تفاحتين',
    nameEn: 'Ahmed Tofahten',
    titleAr: 'زبون ركن الشيشة',
    role: 'customer',
    catchphrasesAr: [
      'يا عبده ولعة، حجرين تفاحتين وواحد ليمون نعناع!',
      'أحلى نفس بعد الشغل هنا وبس.',
      'الروْقان هنا يستاهل بقشيش محترم!',
    ],
    preferredZone: 'ahwa',
    preferredStation: 'shisha_station',
    spendMultiplier: 1.25,
    unlockHqLevel: 1,
    spriteKey: 'char_customer_ahwa',
    accentColor: '#F43F5E',
  },
  mido_stream: {
    id: 'mido_stream',
    nameAr: 'ميدو ستريم',
    nameEn: 'Mido Stream',
    titleAr: 'ستريمر VIP مشهور',
    role: 'customer',
    catchphrasesAr: [
      'أهلاً يا شباب في اللايف من أجمد سايبر في مصر!',
      'الفايبر هنا خيالي، مفيش ولا فريم وقع!',
      'النهاردة السهرة على حسابي يا معلم!',
    ],
    preferredZone: 'cyber',
    preferredStation: 'streaming_booth',
    spendMultiplier: 2.0,
    unlockHqLevel: 1,
    spriteKey: 'char_mido',
    isVip: true,
    accentColor: '#EC4899',
  },
  am_hosny: {
    id: 'am_hosny',
    nameAr: 'عم حسني كورة',
    nameEn: 'Am Hosny Kora',
    titleAr: 'محلل الماتشات الأول',
    role: 'customer',
    catchphrasesAr: [
      'أنا قلت من أول الشوط ينزل الوينج الشمال!',
      'يا ساتر! ده كان جون مؤكد، علّي الصوت يا معلم!',
      'ماتش القمة ميتشافش غير على شاشتكم هنا!',
    ],
    preferredZone: 'ahwa',
    preferredStation: 'match_tv',
    spendMultiplier: 1.45,
    unlockHqLevel: 1,
    spriteKey: 'char_customer_ahwa',
    accentColor: '#22C55E',
  },
  zizo_billiard: {
    id: 'zizo_billiard',
    nameAr: 'زيزو بلياردو',
    nameEn: 'Zizo Billiard',
    titleAr: 'بطل البلياردو',
    role: 'customer',
    catchphrasesAr: [
      'الكورة التمانية في الجيب اللي هناك!',
      'مين هينزل قصادي جيم بلياردو؟',
      'الترابيزة هنا مظبوطة بالملي!',
    ],
    preferredZone: 'ahwa',
    preferredStation: 'billiard_table',
    spendMultiplier: 1.3,
    unlockHqLevel: 1,
    spriteKey: 'char_sayed',
    accentColor: '#16A34A',
  },
  youssef_vr: {
    id: 'youssef_vr',
    nameAr: 'يوسف VR',
    nameEn: 'Youssef VR',
    titleAr: 'عاشق الواقع الافتراضي',
    role: 'customer',
    catchphrasesAr: [
      'الجرافيك جوه الكبسولة دي خيالي!',
      'احجزلي ساعة VR كمان يا كابتن!',
      'السايبر ده سابق عصره!',
    ],
    preferredZone: 'cyber',
    preferredStation: 'vr_pod',
    spendMultiplier: 1.5,
    unlockHqLevel: 2,
    spriteKey: 'char_mido',
    accentColor: '#A855F7',
  },
};

export const CHARACTER_LIST: CharacterConfig[] = Object.values(CHARACTERS_CONFIG);
export const STAFF_LIST: CharacterConfig[] = CHARACTER_LIST.filter((c) => c.role === 'staff');
export const CUSTOMER_LIST: CharacterConfig[] = CHARACTER_LIST.filter((c) => c.role === 'customer');

// -----------------------------------------------------------------------------
// 5. Payment SKUs (InstaPay & Vodafone Cash — Minimum 30 EGP)
// -----------------------------------------------------------------------------

export const PAYMENT_SKUS: Record<SkuId, PaymentSkuConfig> = {
  pack_fakka: {
    id: 'pack_fakka',
    nameAr: 'كارت فكة',
    nameEn: 'Fakka Pack',
    subtitleAr: '50 جوهرة + 1 تسريع فوري',
    priceEgp: 30,
    badgeAr: 'الأكثر طلباً',
    rewards: {
      gems: 50,
      instantSpeedups: 1,
    },
  },
  pack_builder2: {
    id: 'pack_builder2',
    nameAr: 'الفني التاني',
    nameEn: 'Extra Builder (1 Job)',
    subtitleAr: 'صنايعي إضافي لشغلة واحدة + 80 جوهرة',
    priceEgp: 50,
    badgeAr: 'شغلة واحدة',
    oneTimePurchase: false,
    rewards: {
      gems: 80,
      extraBuilderPermanent: true,
    },
  },
  pack_gold_pass: {
    id: 'pack_gold_pass',
    nameAr: 'السيزون باس الذهبي',
    nameEn: 'Gold Season Pass (14 Days)',
    subtitleAr: '14 يوم VIP + 50% أرباح + 100 جوهرة',
    priceEgp: 100,
    badgeAr: 'أفضل قيمة',
    rewards: {
      gems: 100,
      vipDays: 14,
      upgradeTimeReductionPct: VIP_BONUSES.upgradeTimeReductionPct,
      offlineCashBonusPct: VIP_BONUSES.offlineCashBonusPct,
      neonTheme: true,
    },
  },
  pack_emperor: {
    id: 'pack_emperor',
    nameAr: 'باقة المعلم الكبير',
    nameEn: 'Grand Master Bundle',
    subtitleAr: '200 جوهرة + 30 يوم VIP + شارة المعلم',
    priceEgp: 150,
    badgeAr: 'ملكي 👑',
    rewards: {
      gems: 200,
      vipGoldBadge: true,
      vipDays: 30,
    },
  },
};

export const PAYMENT_SKU_LIST: PaymentSkuConfig[] = Object.values(PAYMENT_SKUS);

// -----------------------------------------------------------------------------
// 5b. In-Game Gem Shop Items (Direct Gem Sinks — /api/game/gem-action)
// -----------------------------------------------------------------------------

export const GEM_SHOP_ITEMS: Record<GemActionType, GemShopItemConfig> = {
  reset_rush: {
    id: 'reset_rush',
    nameAr: 'ساعة ذروة فورية',
    nameEn: 'Instant Rush Hour',
    descriptionAr: 'تشغيل ساعة الذروة فوراً (x1.5 أرباح)',
    icon: '⚡',
    costGems: 50,
    badgeAr: 'سريع',
  },
  refill_raids: {
    id: 'refill_raids',
    nameAr: 'شحن 5 تحديات PvP',
    nameEn: 'Refill 5 PvP Raids',
    descriptionAr: '5 تحديات PvP فورية بدون انتظار',
    icon: '⚔️',
    costGems: 100,
    badgeAr: 'لأبطال الرانك',
  },
  coin_vault: {
    id: 'coin_vault',
    nameAr: 'خزنة كاش فورية',
    nameEn: 'Instant Cash Vault',
    descriptionAr: '+1,500,000 جنيه كاش فوري',
    icon: '💰',
    costGems: 150,
    badgeAr: 'كاش سريع',
  },
  shield_24h: {
    id: 'shield_24h',
    nameAr: 'درع حماية 24 ساعة',
    nameEn: '24h PvP Shield',
    descriptionAr: 'حماية كاملة ضد هجمات PvP لمدة يوم',
    icon: '🛡️',
    costGems: 200,
    badgeAr: 'حماية كاملة',
  },
};

export const GEM_SHOP_ITEM_LIST: GemShopItemConfig[] = Object.values(GEM_SHOP_ITEMS);

/** Exact exchange rate: 100,000 EGP = 10 jewels (10,000 EGP per jewel). */
export const COINS_PER_GEM = 10_000;

export function getCoinVaultAmount(_hqLevel: number): number {
  return GEM_SHOP_ITEMS.coin_vault.costGems * COINS_PER_GEM;
}

// -----------------------------------------------------------------------------
// 5c. Live Events Catalog (including Customer Fight that pauses business)
// -----------------------------------------------------------------------------

export const LIVE_EVENT_CONFIGS: Record<GameEventType, LiveEventConfig> = {
  power_cut: {
    type: 'power_cut',
    titleAr: '⚡ النور قطع في الشارع!',
    descriptionAr: 'اضغط بسرعة لتشغيل المولد وإنقاذ الأجهزة والزباين واحصل على مكافأة طوارئ!',
    ctaAr: 'شغّل المولد ⚡',
    minRewardCoins: 10_000,
    incomeMultiplier: 1.8,
    baseRewardGems: 0,
  },
  match_rush: {
    type: 'match_rush',
    titleAr: '⚽ ماتش القمة بدأ!',
    descriptionAr: 'القهوة اتملت زباين! اضغط لخدمة موجة الطلبات ومضاعفة الإيراد فوراً!',
    ctaAr: 'خدم الزباين ⚽',
    minRewardCoins: 14_000,
    incomeMultiplier: 2.2,
    baseRewardGems: 0,
  },
  vip_visit: {
    type: 'vip_visit',
    titleAr: '🎥 زيارة ستريمر VIP!',
    descriptionAr: 'ميدو ستريم فاتح لايف من السايبر بتاعك! استقبله بسرعة وخد بقشيش وجواهر!',
    ctaAr: 'استقبل الـ VIP ✨',
    minRewardCoins: 15_000,
    incomeMultiplier: 2.0,
    baseRewardGems: 2,
  },
  internet_drop: {
    type: 'internet_drop',
    titleAr: '📡 البنج علي فجأة!',
    descriptionAr: 'رستر راوتر الفايبر بسرعة قبل ما شلة الجيمنج تزعل وخد مكافأة الأداء!',
    ctaAr: 'رستر الراوتر 📡',
    minRewardCoins: 11_000,
    incomeMultiplier: 1.7,
    baseRewardGems: 1,
  },
  customer_fight: {
    type: 'customer_fight',
    titleAr: '🥊 خناقة في القهوة!',
    descriptionAr: 'الزباين بيتخانقوا والشغل واقف! اضغط بسرعة لفض الخناقة عشان الشغل يكمل!',
    ctaAr: '🛑 فض الخناقة وكمل الشغل',
    minRewardCoins: 13_000,
    incomeMultiplier: 1.9,
    baseRewardGems: 1,
    pausesBusiness: true,
  },
};

// -----------------------------------------------------------------------------
// 6. Shared Deterministic Calculation Helpers
// -----------------------------------------------------------------------------

export function isValidEgyptPhone(phone: string): boolean {
  return EGYPT_PHONE_REGEX.test(phone.trim());
}

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim().toLowerCase());
}

export function isValidUsername(username: string): boolean {
  return USERNAME_REGEX.test(username.trim());
}

export function isVipActiveAt(vipUntil: string | null, nowMs: number = Date.now()): boolean {
  if (!vipUntil) return false;
  const untilMs = Date.parse(vipUntil);
  return Number.isFinite(untilMs) && untilMs > nowMs;
}

export function getUnlockedGridBounds(span: number): GridBounds {
  const clamped = Math.max(4, Math.min(GRID_SIZE, Math.floor(span)));
  const start = Math.floor((GRID_SIZE - clamped) / 2);
  const end = start + clamped - 1;
  return { minX: start, maxX: end, minY: start, maxY: end };
}

export function getTileZone(x: number): ZoneType {
  return x <= AHWA_ZONE_MAX_X ? 'ahwa' : 'cyber';
}

export function getStationLevelConfig(type: StationType, level: number) {
  const cfg = STATIONS_CONFIG[type];
  const clamped = Math.max(1, Math.min(5, Math.floor(level))) as StationLevel;
  return cfg.levels[clamped - 1];
}

/**
 * Compute build/upgrade duration in seconds after applying VIP discount (if active).
 */
export function getEffectiveUpgradeDurationSec(
  type: StationType,
  targetLevel: StationLevel,
  isVipActive: boolean,
): number {
  const baseSec = Math.max(1800, getStationLevelConfig(type, targetLevel).upgradeDurationSec);
  if (!isVipActive) return baseSec;
  return Math.max(1800, Math.round(baseSec * (1 - VIP_BONUSES.upgradeTimeReductionPct / 100)));
}

/**
 * Compute gem cost to immediately finish an ongoing build/upgrade.
 * 20 jewels per 30 minutes (1800s) remaining (minimum 1 jewel).
 */
export function computeGemSpeedupCost(remainingSec: number): number {
  if (remainingSec <= 0) return 0;
  return Math.max(1, Math.ceil((remainingSec / 1800) * 20));
}

/**
 * Compute all derived stats for a player's current placed stations.
 */
export function computeEmpireStats(
  stations: PlacedStation[],
  builderSlots: number,
  vipUntil: string | null,
  nowMs: number = Date.now(),
): ComputedEmpireStats {
  const isVipActive = isVipActiveAt(vipUntil, nowMs);

  let hqLevel: StationLevel = 1;
  let ahwaCoinsPerMin = 0;
  let cyberCoinsPerMin = 0;
  let hqCoinsPerMin = 0;
  let vibe = 0;
  let esportsPower = 0;
  let maxCustomers = 0;
  let registerCap = 350_000;
  let unlockedGridSpan = 16;
  let powerCutShieldPct = 0;
  let activeBuildersUsed = 0;

  for (const st of stations) {
    if (st.status === 'building' || st.status === 'upgrading') {
      activeBuildersUsed += 1;
    }

    // A station still being built for Lv 1 does not yet produce stats
    if (st.status === 'building') {
      continue;
    }

    const cfg = STATIONS_CONFIG[st.type];
    const lvlCfg = getStationLevelConfig(st.type, st.level);

    if (st.type === 'cafe_hq') {
      hqLevel = st.level;
      hqCoinsPerMin += lvlCfg.coinsPerMin;
      registerCap = lvlCfg.registerCapBonus ?? 350_000;
      unlockedGridSpan = lvlCfg.unlockedGridSpan ?? 16;
    } else if (cfg.zone === 'ahwa') {
      ahwaCoinsPerMin += lvlCfg.coinsPerMin;
    } else {
      cyberCoinsPerMin += lvlCfg.coinsPerMin;
    }

    vibe += lvlCfg.vibeBonus;
    esportsPower += lvlCfg.esportsPower;
    maxCustomers += lvlCfg.customerCapBonus;
    if (lvlCfg.powerCutShieldPct) {
      powerCutShieldPct = Math.min(100, powerCutShieldPct + lvlCfg.powerCutShieldPct);
    }
  }

  const coinsPerMin = hqCoinsPerMin + ahwaCoinsPerMin + cyberCoinsPerMin;
  const totalPower = Math.round(esportsPower * 1.2 + vibe * 0.6 + hqLevel * 25);

  return {
    hqLevel,
    coinsPerMin,
    ahwaCoinsPerMin,
    cyberCoinsPerMin,
    vibe,
    esportsPower,
    totalPower,
    maxCustomers,
    registerCap,
    unlockedGridSpan,
    unlockedBounds: getUnlockedGridBounds(unlockedGridSpan),
    powerCutShieldPct,
    activeBuildersUsed,
    builderSlots,
    isVipActive,
    upgradeTimeReductionPct: isVipActive ? VIP_BONUSES.upgradeTimeReductionPct : 0,
    offlineCashBonusPct: isVipActive ? VIP_BONUSES.offlineCashBonusPct : 0,
  };
}

/**
 * Compute pending uncollected coins ONLY during active online play (0 offline income
 * if the player closed the game / slept past MAX_ACTIVE_ACCRUAL_WINDOW_MS).
 */
export function computePendingCoins(
  coinsPerMin: number,
  registerCap: number,
  lastCollectedAtIso: string,
  isVipActive: boolean,
  nowMs: number = Date.now(),
): number {
  const lastMs = Date.parse(lastCollectedAtIso);
  if (!Number.isFinite(lastMs) || nowMs <= lastMs || coinsPerMin <= 0) return 0;

  const elapsedMs = nowMs - lastMs;
  if (elapsedMs > MAX_ACTIVE_ACCRUAL_WINDOW_MS) {
    // Player was offline/asleep — zero offline income!
    return 0;
  }

  const elapsedMin = elapsedMs / 60_000;
  const multiplier = isVipActive ? 1 + VIP_BONUSES.passiveIncomeBonusPct / 100 : 1;
  const raw = Math.floor(elapsedMin * coinsPerMin * multiplier);
  return Math.max(0, Math.min(registerCap, raw));
}

/**
 * Compute a realistic Egyptian café & cyber itemized bill:
 * Rent (إيجار المكان) + Electricity (كهرباء) + Water (مياه) + Gas (غاز).
 */
export function computeUtilityBill(
  _hqLevel: number,
  _stations: PlacedStation[],
  nowMs: number = Date.now(),
  playerCoins: number = 0,
): UtilityBill {
  const safeCoins = Math.max(0, Math.floor(playerCoins));
  const total = Math.round(safeCoins * 0.2);
  const rent = Math.round(total * 0.55);
  const electricity = Math.round(total * 0.2);
  const water = Math.round(total * 0.15);
  const gas = Math.max(0, total - rent - electricity - water);

  return {
    rent,
    electricity,
    water,
    gas,
    total,
    dueAt: new Date(nowMs).toISOString(),
    collectorNameAr: 'المعلم صبحي — صاحب الملك',
  };
}

/**
 * Convert an EGP coin price into its equivalent jewel (gem) price.
 * 100,000 EGP = 10 jewels (1 jewel per 10,000 EGP).
 */
export function getGemCostForCoins(coinCost: number): number {
  if (coinCost <= 0) return 0;
  return Math.max(1, Math.round(coinCost / COINS_PER_GEM));
}

/**
 * Check whether placing or moving a station at (x, y) fits inside unlocked bounds
 * and has zero overlap with any other station.
 */
export function isGridPlacementValid(
  stations: PlacedStation[],
  type: StationType,
  x: number,
  y: number,
  unlockedBounds: GridBounds,
  ignoreStationId?: string,
): { valid: boolean; reason?: string } {
  if (!Number.isInteger(x) || !Number.isInteger(y)) {
    return { valid: false, reason: 'Invalid integer coordinates' };
  }

  const { w, h } = STATIONS_CONFIG[type].footprint;
  if (
    x < unlockedBounds.minX ||
    y < unlockedBounds.minY ||
    x + w - 1 > unlockedBounds.maxX ||
    y + h - 1 > unlockedBounds.maxY
  ) {
    return { valid: false, reason: 'Outside unlocked grid area' };
  }

  for (const st of stations) {
    if (ignoreStationId && st.id === ignoreStationId) continue;
    const other = STATIONS_CONFIG[st.type].footprint;
    const overlaps =
      x < st.x + other.w &&
      x + w > st.x &&
      y < st.y + other.h &&
      y + h > st.y;
    if (overlaps) {
      return { valid: false, reason: `Overlaps with station ${st.id}` };
    }
  }

  return { valid: true };
}

// -----------------------------------------------------------------------------
// 9. Deterministic "تحدي القهوة" PvP Duel Engine
// -----------------------------------------------------------------------------

export const DUEL_STYLE_META: Record<
  import('./types').DuelStyle,
  { labelAr: string; icon: string; beats: import('./types').DuelStyle; beatsLabelAr: string; colorClass: string }
> = {
  fast_serving: {
    labelAr: 'خدمة سريعة',
    icon: '⚡',
    beats: 'heavy_orders',
    beatsLabelAr: 'تهزم الطلبات التقيلة (×1.3)',
    colorClass: 'text-cyan-300 bg-cyan-500/15 border-cyan-400/40',
  },
  heavy_orders: {
    labelAr: 'طلبات تقيلة',
    icon: '📦',
    beats: 'shisha',
    beatsLabelAr: 'تهزم الشيشة والمزاج (×1.3)',
    colorClass: 'text-amber-300 bg-amber-500/15 border-amber-400/40',
  },
  shisha: {
    labelAr: 'شيشة ومزاج',
    icon: '💨',
    beats: 'fast_serving',
    beatsLabelAr: 'تهزم الخدمة السريعة (×1.3)',
    colorClass: 'text-rose-300 bg-rose-500/15 border-rose-400/40',
  },
};

const CHARACTER_DUEL_STATS: Record<
  CharacterId,
  { duelStyle: import('./types').DuelStyle; basePower: number }
> = {
  hanafy: { duelStyle: 'heavy_orders', basePower: 120 },
  abdo_walaa: { duelStyle: 'shisha', basePower: 125 },
  captain_tamer: { duelStyle: 'fast_serving', basePower: 130 },
  belya: { duelStyle: 'fast_serving', basePower: 115 },
  ostaz_sayed: { duelStyle: 'heavy_orders', basePower: 122 },
  am_sayed: { duelStyle: 'shisha', basePower: 112 },
  kareem_fifa: { duelStyle: 'fast_serving', basePower: 124 },
  shady_fps: { duelStyle: 'fast_serving', basePower: 126 },
  ahmed_shisha: { duelStyle: 'shisha', basePower: 120 },
  mido_stream: { duelStyle: 'heavy_orders', basePower: 135 },
  am_hosny: { duelStyle: 'heavy_orders', basePower: 118 },
  zizo_billiard: { duelStyle: 'shisha', basePower: 116 },
  youssef_vr: { duelStyle: 'fast_serving', basePower: 128 },
};

export function getDuelMatchupMultiplier(
  myStyle: import('./types').DuelStyle,
  rivalStyle: import('./types').DuelStyle,
): number {
  if (myStyle === rivalStyle) return 1.0;
  if (DUEL_STYLE_META[myStyle].beats === rivalStyle) return 1.3;
  return 0.7;
}

export function getCharacterDuelSlot(
  characterId: CharacterId,
  vibe: number,
  esportsPower: number,
  hqLevel: number,
): import('./types').PvpLineupSlot {
  const charCfg = CHARACTERS_CONFIG[characterId] ?? CHARACTERS_CONFIG.hanafy;
  const duelMeta = CHARACTER_DUEL_STATS[characterId] ?? { duelStyle: 'heavy_orders', basePower: 115 };

  const relevantStat =
    duelMeta.duelStyle === 'fast_serving'
      ? esportsPower
      : duelMeta.duelStyle === 'shisha'
        ? vibe
        : Math.round((vibe + esportsPower) * 0.5);

  const upgradeBonusPct = Math.min(250, Math.round(relevantStat * 0.35 + (hqLevel - 1) * 18));
  const finalPower = Math.round(duelMeta.basePower * (1 + upgradeBonusPct / 100));

  return {
    characterId: charCfg.id,
    nameAr: charCfg.nameAr,
    spriteKey: charCfg.spriteKey,
    duelStyle: duelMeta.duelStyle,
    basePower: duelMeta.basePower,
    upgradeBonusPct,
    finalPower,
  };
}

export function buildSnapshotLineup(
  playerId: string,
  vibe: number,
  esportsPower: number,
  hqLevel: number,
): import('./types').PvpLineupSlot[] {
  let hash = 0;
  for (let i = 0; i < playerId.length; i++) {
    hash = (hash * 31 + playerId.charCodeAt(i)) >>> 0;
  }
  const fastPool: CharacterId[] = ['captain_tamer', 'belya', 'kareem_fifa', 'shady_fps', 'youssef_vr'];
  const heavyPool: CharacterId[] = ['hanafy', 'ostaz_sayed', 'mido_stream', 'am_hosny'];
  const shishaPool: CharacterId[] = ['abdo_walaa', 'am_sayed', 'ahmed_shisha', 'zizo_billiard'];

  const picks: CharacterId[] = [
    fastPool[hash % fastPool.length],
    heavyPool[(hash >>> 3) % heavyPool.length],
    shishaPool[(hash >>> 6) % shishaPool.length],
  ];

  const rot = hash % 3;
  const ordered = [picks[rot], picks[(rot + 1) % 3], picks[(rot + 2) % 3]];
  return ordered.map((id) => getCharacterDuelSlot(id, vibe, esportsPower, hqLevel));
}

export function resolveDuelRound(
  round: 1 | 2 | 3,
  playerChar: import('./types').PvpLineupSlot,
  rivalChar: import('./types').PvpLineupSlot,
): import('./types').PvpDuelRoundBreakdown {
  const playerMultiplier = getDuelMatchupMultiplier(playerChar.duelStyle, rivalChar.duelStyle);
  const rivalMultiplier = getDuelMatchupMultiplier(rivalChar.duelStyle, playerChar.duelStyle);

  const playerEffectivePower = Math.round(playerChar.finalPower * playerMultiplier);
  const rivalEffectivePower = Math.round(rivalChar.finalPower * rivalMultiplier);

  const winner: 'player' | 'rival' | 'draw' =
    playerEffectivePower > rivalEffectivePower
      ? 'player'
      : rivalEffectivePower > playerEffectivePower
        ? 'rival'
        : 'draw';

  const myStyleLabel = DUEL_STYLE_META[playerChar.duelStyle].labelAr;
  const rivalStyleLabel = DUEL_STYLE_META[rivalChar.duelStyle].labelAr;

  const multNote =
    playerMultiplier === 1.3
      ? `تفوق نوع (${myStyleLabel} ×1.3 ضد ${rivalStyleLabel} ×0.7)`
      : playerMultiplier === 0.7
        ? `تأخر نوع (${myStyleLabel} ×0.7 ضد ${rivalStyleLabel} ×1.3)`
        : `نفس النوع (×1.0)`;

  const reasonAr =
    winner === 'player'
      ? `${playerChar.nameAr} (${playerEffectivePower}) تغلب على ${rivalChar.nameAr} (${rivalEffectivePower}) — ${multNote}`
      : winner === 'rival'
        ? `${rivalChar.nameAr} (${rivalEffectivePower}) تغلب على ${playerChar.nameAr} (${playerEffectivePower}) — ${multNote}`
        : `تعادل (${playerEffectivePower} ضد ${rivalEffectivePower}) — ${multNote}`;

  return {
    round,
    playerChar,
    rivalChar,
    playerMultiplier,
    rivalMultiplier,
    playerEffectivePower,
    rivalEffectivePower,
    winner,
    reasonAr,
  };
}
