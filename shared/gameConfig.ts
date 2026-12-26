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

export const GRID_SIZE = 24;
export const AHWA_ZONE_MAX_X = 11; // x: 0..11 is Ahwa Zone, x: 12..23 is Cyber Zone

export const STARTING_RESOURCES = {
  coins: 25_000,
  gems: 20,
  trophies: 100,
  builderSlots: 1,
  instantSpeedups: 0,
} as const;

/** Passive income ONLY accrues while the player is actively online (max 2-min window; 0 offline income while asleep/closed). */
export const MAX_ACTIVE_ACCRUAL_WINDOW_MS = 120_000;

/** Landlord rent & utilities collector arrives every 8 minutes of active play. */
export const BILL_INTERVAL_MS = 8 * 60_000;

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
        upgradeDurationSec: 0,
        coinsPerMin: 900,
        vibeBonus: 15,
        esportsPower: 10,
        customerCapBonus: 6,
        registerCapBonus: 150_000,
        unlockedGridSpan: 16,
      },
      {
        level: 2,
        costCoins: 500_000,
        upgradeDurationSec: 180,
        coinsPerMin: 1_900,
        vibeBonus: 35,
        esportsPower: 25,
        customerCapBonus: 10,
        registerCapBonus: 400_000,
        unlockedGridSpan: 18,
      },
      {
        level: 3,
        costCoins: 1_300_000,
        upgradeDurationSec: 600,
        coinsPerMin: 3_600,
        vibeBonus: 70,
        esportsPower: 55,
        customerCapBonus: 15,
        registerCapBonus: 1_100_000,
        unlockedGridSpan: 20,
      },
      {
        level: 4,
        costCoins: 3_200_000,
        upgradeDurationSec: 1800,
        coinsPerMin: 6_200,
        vibeBonus: 130,
        esportsPower: 110,
        customerCapBonus: 22,
        registerCapBonus: 2_500_000,
        unlockedGridSpan: 22,
      },
      {
        level: 5,
        costCoins: 7_500_000,
        upgradeDurationSec: 4500,
        coinsPerMin: 10_500,
        vibeBonus: 230,
        esportsPower: 200,
        customerCapBonus: 32,
        registerCapBonus: 6_000_000,
        unlockedGridSpan: 24,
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
      { level: 1, costCoins: 240_000, upgradeDurationSec: 15, coinsPerMin: 1_350, vibeBonus: 18, esportsPower: 0, customerCapBonus: 2 },
      { level: 2, costCoins: 520_000, upgradeDurationSec: 120, coinsPerMin: 2_600, vibeBonus: 34, esportsPower: 0, customerCapBonus: 3 },
      { level: 3, costCoins: 1_150_000, upgradeDurationSec: 480, coinsPerMin: 4_700, vibeBonus: 62, esportsPower: 0, customerCapBonus: 4 },
      { level: 4, costCoins: 2_500_000, upgradeDurationSec: 1500, coinsPerMin: 8_200, vibeBonus: 105, esportsPower: 0, customerCapBonus: 5 },
      { level: 5, costCoins: 5_400_000, upgradeDurationSec: 3600, coinsPerMin: 13_500, vibeBonus: 175, esportsPower: 0, customerCapBonus: 7 },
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
      { level: 1, costCoins: 320_000, upgradeDurationSec: 15, coinsPerMin: 1_750, vibeBonus: 28, esportsPower: 0, customerCapBonus: 2 },
      { level: 2, costCoins: 700_000, upgradeDurationSec: 150, coinsPerMin: 3_300, vibeBonus: 54, esportsPower: 0, customerCapBonus: 3 },
      { level: 3, costCoins: 1_550_000, upgradeDurationSec: 540, coinsPerMin: 5_900, vibeBonus: 96, esportsPower: 0, customerCapBonus: 4 },
      { level: 4, costCoins: 3_400_000, upgradeDurationSec: 1800, coinsPerMin: 10_200, vibeBonus: 165, esportsPower: 0, customerCapBonus: 5 },
      { level: 5, costCoins: 7_200_000, upgradeDurationSec: 3900, coinsPerMin: 16_800, vibeBonus: 270, esportsPower: 0, customerCapBonus: 6 },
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
      { level: 1, costCoins: 200_000, upgradeDurationSec: 15, coinsPerMin: 1_100, vibeBonus: 24, esportsPower: 4, customerCapBonus: 4 },
      { level: 2, costCoins: 450_000, upgradeDurationSec: 120, coinsPerMin: 2_100, vibeBonus: 45, esportsPower: 8, customerCapBonus: 6 },
      { level: 3, costCoins: 1_000_000, upgradeDurationSec: 480, coinsPerMin: 3_800, vibeBonus: 82, esportsPower: 15, customerCapBonus: 8 },
      { level: 4, costCoins: 2_200_000, upgradeDurationSec: 1500, coinsPerMin: 6_600, vibeBonus: 140, esportsPower: 26, customerCapBonus: 10 },
      { level: 5, costCoins: 4_800_000, upgradeDurationSec: 3600, coinsPerMin: 11_000, vibeBonus: 230, esportsPower: 42, customerCapBonus: 14 },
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
      { level: 1, costCoins: 280_000, upgradeDurationSec: 20, coinsPerMin: 2_000, vibeBonus: 48, esportsPower: 12, customerCapBonus: 5 },
      { level: 2, costCoins: 620_000, upgradeDurationSec: 240, coinsPerMin: 3_800, vibeBonus: 88, esportsPower: 22, customerCapBonus: 7 },
      { level: 3, costCoins: 1_350_000, upgradeDurationSec: 900, coinsPerMin: 6_800, vibeBonus: 155, esportsPower: 38, customerCapBonus: 10 },
      { level: 4, costCoins: 3_000_000, upgradeDurationSec: 2700, coinsPerMin: 11_500, vibeBonus: 260, esportsPower: 65, customerCapBonus: 13 },
      { level: 5, costCoins: 6_500_000, upgradeDurationSec: 5400, coinsPerMin: 19_000, vibeBonus: 420, esportsPower: 105, customerCapBonus: 18 },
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
      { level: 1, costCoins: 400_000, upgradeDurationSec: 15, coinsPerMin: 2_200, vibeBonus: 6, esportsPower: 38, customerCapBonus: 2 },
      { level: 2, costCoins: 880_000, upgradeDurationSec: 150, coinsPerMin: 4_100, vibeBonus: 12, esportsPower: 72, customerCapBonus: 3 },
      { level: 3, costCoins: 1_950_000, upgradeDurationSec: 600, coinsPerMin: 7_300, vibeBonus: 22, esportsPower: 130, customerCapBonus: 4 },
      { level: 4, costCoins: 4_200_000, upgradeDurationSec: 1800, coinsPerMin: 12_500, vibeBonus: 38, esportsPower: 225, customerCapBonus: 5 },
      { level: 5, costCoins: 9_000_000, upgradeDurationSec: 4200, coinsPerMin: 20_500, vibeBonus: 64, esportsPower: 380, customerCapBonus: 7 },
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
      { level: 1, costCoins: 550_000, upgradeDurationSec: 20, coinsPerMin: 2_800, vibeBonus: 16, esportsPower: 46, customerCapBonus: 3 },
      { level: 2, costCoins: 1_200_000, upgradeDurationSec: 180, coinsPerMin: 5_200, vibeBonus: 30, esportsPower: 86, customerCapBonus: 4 },
      { level: 3, costCoins: 2_600_000, upgradeDurationSec: 720, coinsPerMin: 9_200, vibeBonus: 54, esportsPower: 155, customerCapBonus: 6 },
      { level: 4, costCoins: 5_600_000, upgradeDurationSec: 2100, coinsPerMin: 15_800, vibeBonus: 92, esportsPower: 265, customerCapBonus: 8 },
      { level: 5, costCoins: 12_000_000, upgradeDurationSec: 4800, coinsPerMin: 26_000, vibeBonus: 150, esportsPower: 440, customerCapBonus: 10 },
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
      { level: 1, costCoins: 450_000, upgradeDurationSec: 15, coinsPerMin: 1_800, vibeBonus: 10, esportsPower: 55, customerCapBonus: 1 },
      { level: 2, costCoins: 980_000, upgradeDurationSec: 180, coinsPerMin: 3_400, vibeBonus: 18, esportsPower: 105, customerCapBonus: 2 },
      { level: 3, costCoins: 2_150_000, upgradeDurationSec: 660, coinsPerMin: 6_100, vibeBonus: 34, esportsPower: 190, customerCapBonus: 3 },
      { level: 4, costCoins: 4_600_000, upgradeDurationSec: 2100, coinsPerMin: 10_500, vibeBonus: 58, esportsPower: 330, customerCapBonus: 4 },
      { level: 5, costCoins: 9_800_000, upgradeDurationSec: 4500, coinsPerMin: 17_200, vibeBonus: 95, esportsPower: 540, customerCapBonus: 5 },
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
      { level: 1, costCoins: 650_000, upgradeDurationSec: 20, coinsPerMin: 2_100, vibeBonus: 30, esportsPower: 32, customerCapBonus: 2, powerCutShieldPct: 30 },
      { level: 2, costCoins: 1_400_000, upgradeDurationSec: 240, coinsPerMin: 3_900, vibeBonus: 55, esportsPower: 60, customerCapBonus: 3, powerCutShieldPct: 50 },
      { level: 3, costCoins: 3_000_000, upgradeDurationSec: 840, coinsPerMin: 7_000, vibeBonus: 98, esportsPower: 108, customerCapBonus: 4, powerCutShieldPct: 70 },
      { level: 4, costCoins: 6_500_000, upgradeDurationSec: 2400, coinsPerMin: 12_000, vibeBonus: 168, esportsPower: 185, customerCapBonus: 6, powerCutShieldPct: 85 },
      { level: 5, costCoins: 14_000_000, upgradeDurationSec: 5400, coinsPerMin: 19_500, vibeBonus: 275, esportsPower: 310, customerCapBonus: 8, powerCutShieldPct: 100 },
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
    preferredStation: 'fiber_router',
    spendMultiplier: 2.0,
    unlockHqLevel: 2,
    spriteKey: 'char_customer_gamer',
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
    nameEn: 'Fakka Starter Pack',
    subtitleAr: '320 جوهرة + 2 تسريع تطوير فوري',
    priceEgp: 30,
    badgeAr: 'الأكثر مبيعاً',
    rewards: {
      gems: 320,
      instantSpeedups: 2,
    },
  },
  pack_builder2: {
    id: 'pack_builder2',
    nameAr: 'الفني التاني',
    nameEn: '2nd Builder Slot',
    subtitleAr: 'صنايعي إضافي دائم (تطويرين في نفس الوقت) + 180 جوهرة',
    priceEgp: 40,
    badgeAr: 'دائم للأبد',
    oneTimePurchase: true,
    rewards: {
      gems: 180,
      extraBuilderPermanent: true,
    },
  },
  pack_gold_pass: {
    id: 'pack_gold_pass',
    nameAr: 'السيزون باس الذهبي',
    nameEn: 'Gold Season Pass (30 Days)',
    subtitleAr: 'VIP 30 يوم: +50% أرباح، -25% وقت تطوير، +25% مكافآت طلبات، +150 جوهرة وثيم نيون حصري',
    priceEgp: 50,
    badgeAr: 'أفضل قيمة',
    rewards: {
      gems: 150,
      vipDays: 30,
      upgradeTimeReductionPct: VIP_BONUSES.upgradeTimeReductionPct,
      offlineCashBonusPct: VIP_BONUSES.offlineCashBonusPct,
      neonTheme: true,
    },
  },
  pack_emperor: {
    id: 'pack_emperor',
    nameAr: 'باقة المعلم الكبير',
    nameEn: 'Grand Master Bundle',
    subtitleAr: '1,000 جوهرة + شارة VIP ذهبية + 14 يوم VIP',
    priceEgp: 75,
    badgeAr: 'ملكي 👑',
    rewards: {
      gems: 1000,
      vipGoldBadge: true,
      vipDays: 14,
    },
  },
};

export const PAYMENT_SKU_LIST: PaymentSkuConfig[] = Object.values(PAYMENT_SKUS);

// -----------------------------------------------------------------------------
// 5b. In-Game Gem Shop Items (Direct Gem Sinks — /api/game/gem-action)
// -----------------------------------------------------------------------------

export const GEM_SHOP_ITEMS: Record<GemActionType, GemShopItemConfig> = {
  shield_24h: {
    id: 'shield_24h',
    nameAr: 'درع حماية 24 ساعة',
    nameEn: '24h PvP Shield',
    descriptionAr: 'درع حماية 24 ساعة ضد هجمات PvP وسرقة الخزنة',
    icon: '🛡️',
    costGems: 25,
    badgeAr: 'حماية كاملة',
  },
  refill_raids: {
    id: 'refill_raids',
    nameAr: 'شحن 5 تحديات PvP',
    nameEn: 'Refill 5 PvP Raids',
    descriptionAr: 'إعادة شحن 5 تحديات PvP فوراً وتصفير وقت الانتظار',
    icon: '⚔️',
    costGems: 15,
    badgeAr: 'لأبطال الرانك',
  },
  reset_rush: {
    id: 'reset_rush',
    nameAr: 'تشغيل ساعة الذروة فوراً',
    nameEn: 'Instant Rush Hour',
    descriptionAr: 'تشغيل ساعة الذروة فوراً بدون انتظار (بونص x1.5 على الطلبات)',
    icon: '⚡',
    costGems: 10,
    badgeAr: 'الأكثر طلباً',
  },
  coin_vault: {
    id: 'coin_vault',
    nameAr: 'خزنة كاش فورية',
    nameEn: 'Instant Cash Vault',
    descriptionAr: 'خزنة كاش فورية: +120,000 جنيه × مستوى المقر مباشرة في رصيدك',
    icon: '💰',
    costGems: 20,
    badgeAr: 'كاش سريع',
  },
};

export const GEM_SHOP_ITEM_LIST: GemShopItemConfig[] = Object.values(GEM_SHOP_ITEMS);

export function getCoinVaultAmount(hqLevel: number): number {
  const clamped = Math.max(1, Math.min(5, Math.floor(hqLevel)));
  return 120_000 * clamped;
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
    minRewardCoins: 40_000,
    incomeMultiplier: 1.8,
    baseRewardGems: 0,
  },
  match_rush: {
    type: 'match_rush',
    titleAr: '⚽ ماتش القمة بدأ!',
    descriptionAr: 'القهوة اتملت زباين! اضغط لخدمة موجة الطلبات ومضاعفة الإيراد فوراً!',
    ctaAr: 'خدم الزباين ⚽',
    minRewardCoins: 55_000,
    incomeMultiplier: 2.2,
    baseRewardGems: 0,
  },
  vip_visit: {
    type: 'vip_visit',
    titleAr: '🎥 زيارة ستريمر VIP!',
    descriptionAr: 'ميدو ستريم فاتح لايف من السايبر بتاعك! استقبله بسرعة وخد بقشيش وجواهر!',
    ctaAr: 'استقبل الـ VIP ✨',
    minRewardCoins: 60_000,
    incomeMultiplier: 2.0,
    baseRewardGems: 2,
  },
  internet_drop: {
    type: 'internet_drop',
    titleAr: '📡 البنج علي فجأة!',
    descriptionAr: 'رستر راوتر الفايبر بسرعة قبل ما شلة الجيمنج تزعل وخد مكافأة الأداء!',
    ctaAr: 'رستر الراوتر 📡',
    minRewardCoins: 45_000,
    incomeMultiplier: 1.7,
    baseRewardGems: 1,
  },
  customer_fight: {
    type: 'customer_fight',
    titleAr: '🥊 خناقة في القهوة!',
    descriptionAr: 'الزباين بيتخانقوا والشغل واقف! اضغط بسرعة لفض الخناقة عشان الشغل يكمل!',
    ctaAr: '🛑 فض الخناقة وكمل الشغل',
    minRewardCoins: 50_000,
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
  const baseSec = getStationLevelConfig(type, targetLevel).upgradeDurationSec;
  if (!isVipActive || baseSec <= 0) return baseSec;
  return Math.max(5, Math.round(baseSec * (1 - VIP_BONUSES.upgradeTimeReductionPct / 100)));
}

/**
 * Compute gem cost to immediately finish an ongoing build/upgrade.
 * Roughly 1 gem per 30 seconds remaining (minimum 1 gem).
 */
export function computeGemSpeedupCost(remainingSec: number): number {
  if (remainingSec <= 0) return 0;
  return Math.max(1, Math.ceil(remainingSec / 30));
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
  hqLevel: number,
  stations: PlacedStation[],
  nowMs: number = Date.now(),
): UtilityBill {
  const lvl = Math.max(1, Math.min(5, Math.floor(hqLevel)));
  const activeStations = stations.filter((s) => s.type !== 'cafe_hq');
  const cyberCount = activeStations.filter(
    (s) => s.type === 'gaming_pc' || s.type === 'ps5_booth' || s.type === 'fiber_router' || s.type === 'ac_generator',
  ).length;
  const tvCount = activeStations.filter((s) => s.type === 'match_tv').length;
  const ahwaCount = activeStations.filter(
    (s) => s.type === 'tea_bar' || s.type === 'shisha_station' || s.type === 'domino_table',
  ).length;
  const gasStationCount = activeStations.filter(
    (s) => s.type === 'tea_bar' || s.type === 'shisha_station',
  ).length;

  const rent = 9_500 * lvl + 1_100 * activeStations.length;
  const electricity = 2_200 + 1_600 * cyberCount + 1_100 * tvCount;
  const water = 1_400 + 950 * ahwaCount;
  const gas = 1_100 + 850 * gasStationCount;
  const total = rent + electricity + water + gas;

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
