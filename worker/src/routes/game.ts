// =============================================================================
// Server-Authoritative Game Engine Routes (/api/game/*)
// =============================================================================

import {
  BILL_INTERVAL_MS,
  GEM_SHOP_ITEMS,
  STATIONS_CONFIG,
  VIP_BONUSES,
  computeGemSpeedupCost,
  getCoinVaultAmount,
  getEffectiveUpgradeDurationSec,
  getGemCostForCoins,
  getStationLevelConfig,
  isGridPlacementValid,
} from '@shared/gameConfig';
import type {
  BreakFightRequest,
  BreakFightResponse,
  BuildStationRequest,
  BuildStationResponse,
  CollectCoinsRequest,
  CollectCoinsResponse,
  CustomerOrderType,
  FinishUpgradeRequest,
  FinishUpgradeResponse,
  GameSyncResponse,
  GemActionRequest,
  GemActionResponse,
  GemActionType,
  HypeBoostRequest,
  HypeBoostResponse,
  MoveStationRequest,
  MoveStationResponse,
  PayBillsResponse,
  ResolveEventAction,
  ResolveEventRequest,
  ResolveEventResponse,
  ServeOrderRequest,
  ServeOrderResponse,
  StationLevel,
  StationType,
  UpgradeStationRequest,
  UpgradeStationResponse,
} from '@shared/types';
import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import {
  buildGameStatePayload,
  getActiveCustomerFight,
  loadAndAutoCompletePlayer,
  type PlayerEventRow,
} from '../lib/gameState.js';
import { requireAuth } from '../middleware/auth.js';

const EVENT_RESOLVE_MIN_GAP_MS = 45_000;
const LOCAL_FIGHT_REWARD_COOLDOWN_MS = 20_000;
const SERVE_ORDER_MIN_GAP_MS = 1_500;
const SERVE_GEM_COOLDOWN_MS = 30_000;
const HYPE_BOOST_DURATION_SEC = 60;
const HYPE_BOOST_COOLDOWN_SEC = 86_400; // Once per day for free (extra uses via Gem Shop)
const MAX_TRACKER_ENTRIES = 5_000;

const VALID_RESOLVE_ACTIONS = new Set<ResolveEventAction>([
  'tap_boost',
  'use_generator',
  'serve_rush',
  'claim',
  'break_fight',
]);

const ORDER_CONFIG: Record<
  CustomerOrderType,
  { baseCoins: number; labelAr: string; successAr: string }
> = {
  tea: {
    baseCoins: 6_500,
    labelAr: 'شاي بالنعناع',
    successAr: '🍵 كوباية شاي بالنعناع في الخمسينة! الزبون انبسط وسابلك بقشيش',
  },
  shisha: {
    baseCoins: 8_500,
    labelAr: 'حجر شيشة تفاحتين',
    successAr: '💨 حجر الشيشة ولّع والدخان عالي! مزاج الزباين في السما',
  },
  gaming: {
    baseCoins: 10_500,
    labelAr: 'شحن ساعة PS5 / جيمنج',
    successAr: '🎮 جدّدت وقت اللعب على الجهاز بأعلى فريمات! شلة الجيمنج بيشكروك',
  },
  router: {
    baseCoins: 11_500,
    labelAr: 'تظبيط البنج والراوتر',
    successAr: '📡 ظبّطت راوتر الفايبر والبنج نزل 15ms! مفيش لاج النهاردة',
  },
  vip_snack: {
    baseCoins: 14_000,
    labelAr: 'ضيافة VIP للستريمر',
    successAr: '⭐ ضيافة VIP فاخرة! الزبون المميز سابلك بقشيش تقيل',
  },
};

const VALID_ORDER_TYPES = new Set<CustomerOrderType>(Object.keys(ORDER_CONFIG) as CustomerOrderType[]);

const lastServeOrderAtByPlayer = new Map<string, number>();
const lastServeGemAtByPlayer = new Map<string, number>();
const lastLocalFightBreakAtByPlayer = new Map<string, number>();
const hypeBoostByPlayer = new Map<string, { endsAt: number; cooldownEndsAt: number }>();

function pruneMapIfNeeded<K, V>(map: Map<K, V>) {
  if (map.size > MAX_TRACKER_ENTRIES) {
    map.clear();
  }
}

export const gameRoutes = new Hono<AppEnv>();
gameRoutes.use('*', requireAuth);

// -----------------------------------------------------------------------------
// GET /api/game/sync
// -----------------------------------------------------------------------------
gameRoutes.get('/sync', async (c) => {
  const playerId = c.get('playerId');
  const synced = await loadAndAutoCompletePlayer(c.env, playerId);
  if (!synced) {
    return c.json(
      {
        ok: false as const,
        error: 'Player not found',
        code: 'PLAYER_NOT_FOUND',
        messageAr: 'لم يتم العثور على حساب اللاعب.',
      },
      404,
    );
  }

  const state = await buildGameStatePayload(c.env, synced, { allowSpawnEvent: true });
  const response: GameSyncResponse = { ok: true, state };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/game/collect
// -----------------------------------------------------------------------------
gameRoutes.post('/collect', async (c) => {
  const playerId = c.get('playerId');
  // Optional JSON body
  try {
    await c.req.json<CollectCoinsRequest>();
  } catch {
    // Empty body is valid
  }

  const nowMs = Date.now();
  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json(
      {
        ok: false as const,
        error: 'Player not found',
        code: 'PLAYER_NOT_FOUND',
        messageAr: 'لم يتم العثور على حساب اللاعب.',
      },
      404,
    );
  }

  if (synced.unpaidBill) {
    return c.json(
      {
        ok: false as const,
        error: 'Business paused due to unpaid rent and utility bills',
        code: 'BILLS_UNPAID',
        messageAr: '🏠 صاحب الملك مستني الإيجار وفواتير الكهرباء والمياه والغاز! ادفع الفواتير الأول عشان الشغل يرجع.',
      },
      409,
    );
  }

  if (synced.businessPaused) {
    return c.json(
      {
        ok: false as const,
        error: 'Business paused due to active customer fight',
        code: 'FIGHT_ACTIVE',
        messageAr: '🥊 فيه خناقة في القهوة والشغل واقف! فض الخناقة الأول عشان تكمل تحصيل الفلوس.',
      },
      409,
    );
  }

  const collectedCoins = synced.pendingCoins;

  if (collectedCoins > 0) {
    const res = await c.env.DB.prepare(
      `UPDATE players
       SET coins = coins + ?,
           last_collected_at = ?,
           state_version = state_version + 1,
           updated_at = ?
       WHERE id = ? AND state_version = ?`,
    )
      .bind(collectedCoins, nowMs, nowMs, playerId, synced.playerRow.state_version)
      .run();

    if ((res.meta.changes ?? 0) !== 1) {
      return c.json(
        {
          ok: false as const,
          error: 'Concurrent state modification; please retry',
          code: 'STATE_CONFLICT',
          messageAr: 'تم تحديث رصيد الخزنة في طلب آخر، جاري إعادة المزامنة.',
        },
        409,
      );
    }
  }

  const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!refreshed) {
    return c.json(
      { ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' },
      404,
    );
  }

  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  const response: CollectCoinsResponse = {
    ok: true,
    collectedCoins,
    state,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/game/build
// -----------------------------------------------------------------------------
gameRoutes.post('/build', async (c) => {
  const playerId = c.get('playerId');
  let body: Partial<BuildStationRequest>;
  try {
    body = await c.req.json<Partial<BuildStationRequest>>();
  } catch {
    return c.json(
      { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات غير صالحة.' },
      400,
    );
  }

  const type = body.type as StationType | undefined;
  const x = body.x;
  const y = body.y;

  if (!type || !STATIONS_CONFIG[type] || typeof x !== 'number' || typeof y !== 'number') {
    return c.json(
      {
        ok: false as const,
        error: 'Valid station type and integer coordinates (x, y) are required',
        code: 'INVALID_BUILD_PARAMS',
        messageAr: 'يرجى اختيار محطة ومكان صحيح على الخريطة.',
      },
      400,
    );
  }

  const nowMs = Date.now();
  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json(
      { ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' },
      404,
    );
  }

  const cfg = STATIONS_CONFIG[type];
  const { computed, stations, playerRow } = synced;

  // 1. HQ level unlock gate
  if (computed.hqLevel < cfg.unlockHqLevel) {
    return c.json(
      {
        ok: false as const,
        error: `Requires HQ level ${cfg.unlockHqLevel}`,
        code: 'HQ_LEVEL_REQUIRED',
        messageAr: `تحتاج تطوير خزنة المعلم للمستوى ${cfg.unlockHqLevel} لفتح "${cfg.nameAr}".`,
      },
      400,
    );
  }

  // 2. Max station count for current HQ level
  const currentCount = stations.filter((s) => s.type === type).length;
  const maxAllowed = cfg.maxCountByHqLevel[computed.hqLevel - 1] ?? 0;
  if (currentCount >= maxAllowed) {
    return c.json(
      {
        ok: false as const,
        error: `Max count (${maxAllowed}) reached for ${type} at HQ level ${computed.hqLevel}`,
        code: 'STATION_LIMIT_REACHED',
        messageAr: `وصلت للحد الأقصى (${maxAllowed}) من "${cfg.nameAr}" في مستوى الخزنة الحالي. طوّر خزنة المعلم لزيادة الحد!`,
      },
      400,
    );
  }

  // 3. Builder slot availability
  if (computed.activeBuildersUsed >= playerRow.builders_total) {
    return c.json(
      {
        ok: false as const,
        error: 'All builder slots are currently busy',
        code: 'NO_BUILDER_AVAILABLE',
        messageAr: 'كل الصنايعية مشغولين حالياً! استنى التطوير يخلص أو افتح الفني التاني من المتجر.',
      },
      400,
    );
  }

  // 4. Grid bounds & collision validation
  const placement = isGridPlacementValid(stations, type, x, y, computed.unlockedBounds);
  if (!placement.valid) {
    return c.json(
      {
        ok: false as const,
        error: placement.reason || 'Invalid grid placement',
        code: 'INVALID_PLACEMENT',
        messageAr: 'المكان ده مش متاح أو متداخل مع محطة تانية! اختار مكان فاضي داخل المساحة المفتوحة.',
      },
      400,
    );
  }

  // 5. Coin cost validation
  const lvl1Cfg = getStationLevelConfig(type, 1);
  const payWithGems = body.payWith === 'gems';
  const gemCost = getGemCostForCoins(lvl1Cfg.costCoins);

  if (payWithGems) {
    if (playerRow.gems < gemCost) {
      return c.json(
        {
          ok: false as const,
          error: `Insufficient gems (need ${gemCost}, have ${playerRow.gems})`,
          code: 'INSUFFICIENT_GEMS',
          messageAr: `محتاج ${gemCost} جوهرة لبناء "${cfg.nameAr}" (معاك ${playerRow.gems} جوهرة).`,
        },
        400,
      );
    }
  } else if (playerRow.coins < lvl1Cfg.costCoins) {
    return c.json(
      {
        ok: false as const,
        error: `Insufficient coins (need ${lvl1Cfg.costCoins}, have ${playerRow.coins})`,
        code: 'INSUFFICIENT_COINS',
        messageAr: `محتاج ${lvl1Cfg.costCoins} جنيه لبناء "${cfg.nameAr}" (معاك ${playerRow.coins} جنيه).`,
      },
      400,
    );
  }

  const durationSec = getEffectiveUpgradeDurationSec(type, 1, computed.isVipActive);
  const isInstant = durationSec <= 0;
  const completesAt = isInstant ? null : nowMs + durationSec * 1000;
  const status = isInstant ? 'active' : 'building';
  const stationId = `st_${crypto.randomUUID()}`;

  const nextBuildersTotal =
    computed.activeBuildersUsed >= 1 && playerRow.builders_total > 1
      ? 1
      : playerRow.builders_total;

  const deductPlayerStmt = payWithGems
    ? c.env.DB.prepare(
        `UPDATE players
         SET gems = gems - ?,
             builders_total = ?,
             state_version = state_version + 1,
             updated_at = ?
         WHERE id = ? AND state_version = ? AND gems >= ?`,
      ).bind(
        gemCost,
        nextBuildersTotal,
        nowMs,
        playerId,
        playerRow.state_version,
        gemCost,
      )
    : c.env.DB.prepare(
        `UPDATE players
         SET coins = coins - ?,
             builders_total = ?,
             state_version = state_version + 1,
             updated_at = ?
         WHERE id = ? AND state_version = ? AND coins >= ?`,
      ).bind(
        lvl1Cfg.costCoins,
        nextBuildersTotal,
        nowMs,
        playerId,
        playerRow.state_version,
        lvl1Cfg.costCoins,
      );

  const batchRes = await c.env.DB.batch([
    deductPlayerStmt,

    c.env.DB.prepare(
      `INSERT INTO stations
        (id, player_id, type, level, target_level, status, grid_x, grid_y, upgrade_completes_at, created_at)
       SELECT ?, ?, ?, 1, 1, ?, ?, ?, ?, ?
       WHERE EXISTS (
         SELECT 1 FROM players WHERE id = ? AND state_version = ?
       )`,
    ).bind(
      stationId,
      playerId,
      type,
      status,
      x,
      y,
      completesAt,
      nowMs,
      playerId,
      playerRow.state_version + 1,
    ),
  ]);

  if ((batchRes[0]?.meta?.changes ?? 0) !== 1) {
    return c.json(
      {
        ok: false as const,
        error: 'State conflict or insufficient coins',
        code: 'STATE_CONFLICT',
        messageAr: 'تغير الرصيد أثناء الطلب، يرجى المحاولة مرة أخرى.',
      },
      409,
    );
  }

  const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!refreshed) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const createdStation = refreshed.stations.find((s) => s.id === stationId);
  if (!createdStation) {
    return c.json({ ok: false as const, error: 'Station creation failed', code: 'BUILD_FAILED' }, 500);
  }

  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  const response: BuildStationResponse = {
    ok: true,
    station: createdStation,
    state,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/game/upgrade
// -----------------------------------------------------------------------------
gameRoutes.post('/upgrade', async (c) => {
  const playerId = c.get('playerId');
  let body: Partial<UpgradeStationRequest>;
  try {
    body = await c.req.json<Partial<UpgradeStationRequest>>();
  } catch {
    return c.json(
      { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات غير صالحة.' },
      400,
    );
  }

  const stationId = (body.stationId ?? '').trim();
  if (!stationId) {
    return c.json(
      { ok: false as const, error: 'stationId is required', code: 'MISSING_STATION_ID', messageAr: 'معرّف المحطة مطلوب.' },
      400,
    );
  }

  const nowMs = Date.now();
  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const { computed, stations, playerRow } = synced;
  const station = stations.find((s) => s.id === stationId);
  if (!station) {
    return c.json(
      { ok: false as const, error: 'Station not found', code: 'STATION_NOT_FOUND', messageAr: 'المحطة غير موجودة.' },
      404,
    );
  }

  if (station.status !== 'active') {
    return c.json(
      {
        ok: false as const,
        error: 'Station is already building or upgrading',
        code: 'STATION_BUSY',
        messageAr: 'هذه المحطة قيد التطوير حالياً بالفعل.',
      },
      400,
    );
  }

  if (station.level >= 5) {
    return c.json(
      {
        ok: false as const,
        error: 'Station is already at maximum level (5)',
        code: 'MAX_LEVEL_REACHED',
        messageAr: 'المحطة وصلت لأعلى مستوى (المستوى 5)!',
      },
      400,
    );
  }

  const nextLevel = (station.level + 1) as StationLevel;

  // HQ gate: non-HQ stations cannot exceed current HQ level
  if (station.type !== 'cafe_hq' && nextLevel > computed.hqLevel) {
    return c.json(
      {
        ok: false as const,
        error: `Requires HQ level ${nextLevel} to upgrade station to level ${nextLevel}`,
        code: 'HQ_LEVEL_REQUIRED',
        messageAr: `طوّر خزنة المعلم للمستوى ${nextLevel} أولاً لرفع هذه المحطة للمستوى ${nextLevel}!`,
      },
      400,
    );
  }

  // Builder availability
  if (computed.activeBuildersUsed >= playerRow.builders_total) {
    return c.json(
      {
        ok: false as const,
        error: 'All builder slots are busy',
        code: 'NO_BUILDER_AVAILABLE',
        messageAr: 'كل الصنايعية مشغولين حالياً! استنى التطوير يخلص أو افتح الفني التاني.',
      },
      400,
    );
  }

  const nextCfg = getStationLevelConfig(station.type, nextLevel);
  const payWithGems = body.payWith === 'gems';
  const gemCost = getGemCostForCoins(nextCfg.costCoins);

  if (payWithGems) {
    if (playerRow.gems < gemCost) {
      return c.json(
        {
          ok: false as const,
          error: `Insufficient gems (need ${gemCost}, have ${playerRow.gems})`,
          code: 'INSUFFICIENT_GEMS',
          messageAr: `محتاج ${gemCost} جوهرة للتطوير (معاك ${playerRow.gems} جوهرة).`,
        },
        400,
      );
    }
  } else if (playerRow.coins < nextCfg.costCoins) {
    return c.json(
      {
        ok: false as const,
        error: `Insufficient coins (need ${nextCfg.costCoins}, have ${playerRow.coins})`,
        code: 'INSUFFICIENT_COINS',
        messageAr: `محتاج ${nextCfg.costCoins} جنيه للتطوير (معاك ${playerRow.coins} جنيه).`,
      },
      400,
    );
  }

  const durationSec = getEffectiveUpgradeDurationSec(station.type, nextLevel, computed.isVipActive);
  const completesAt = nowMs + durationSec * 1000;

  const nextBuildersTotal =
    computed.activeBuildersUsed >= 1 && playerRow.builders_total > 1
      ? 1
      : playerRow.builders_total;

  const deductPlayerStmt = payWithGems
    ? c.env.DB.prepare(
        `UPDATE players
         SET gems = gems - ?,
             builders_total = ?,
             state_version = state_version + 1,
             updated_at = ?
         WHERE id = ? AND state_version = ? AND gems >= ?`,
      ).bind(
        gemCost,
        nextBuildersTotal,
        nowMs,
        playerId,
        playerRow.state_version,
        gemCost,
      )
    : c.env.DB.prepare(
        `UPDATE players
         SET coins = coins - ?,
             builders_total = ?,
             state_version = state_version + 1,
             updated_at = ?
         WHERE id = ? AND state_version = ? AND coins >= ?`,
      ).bind(
        nextCfg.costCoins,
        nextBuildersTotal,
        nowMs,
        playerId,
        playerRow.state_version,
        nextCfg.costCoins,
      );

  const batchRes = await c.env.DB.batch([
    deductPlayerStmt,

    c.env.DB.prepare(
      `UPDATE stations
       SET status = 'upgrading',
           target_level = ?,
           upgrade_completes_at = ?
       WHERE id = ? AND player_id = ? AND status = 'active'
         AND EXISTS (
           SELECT 1 FROM players WHERE id = ? AND state_version = ?
         )`,
    ).bind(nextLevel, completesAt, stationId, playerId, playerId, playerRow.state_version + 1),
  ]);

  if ((batchRes[0]?.meta?.changes ?? 0) !== 1 || (batchRes[1]?.meta?.changes ?? 0) !== 1) {
    return c.json(
      {
        ok: false as const,
        error: 'Upgrade failed due to concurrent state update',
        code: 'STATE_CONFLICT',
        messageAr: 'حدث تعارض في تحديث البيانات، يرجى المحاولة مرة أخرى.',
      },
      409,
    );
  }

  const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!refreshed) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const updatedStation = refreshed.stations.find((s) => s.id === stationId)!;
  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  const response: UpgradeStationResponse = {
    ok: true,
    station: updatedStation,
    state,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/game/finish-upgrade
// -----------------------------------------------------------------------------
gameRoutes.post('/finish-upgrade', async (c) => {
  const playerId = c.get('playerId');
  let body: Partial<FinishUpgradeRequest>;
  try {
    body = await c.req.json<Partial<FinishUpgradeRequest>>();
  } catch {
    return c.json(
      { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات غير صالحة.' },
      400,
    );
  }

  const stationId = (body.stationId ?? '').trim();
  if (!stationId) {
    return c.json(
      { ok: false as const, error: 'stationId is required', code: 'MISSING_STATION_ID', messageAr: 'معرّف المحطة مطلوب.' },
      400,
    );
  }

  const nowMs = Date.now();
  // Skip auto-completing THIS station so we can return exact gemsSpent = 0 if timer already elapsed
  const synced = await loadAndAutoCompletePlayer(c.env, playerId, {
    skipStationId: stationId,
    nowMs,
  });

  if (!synced) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const stationRow = synced.stationRows.find((s) => s.id === stationId);
  if (!stationRow) {
    return c.json(
      { ok: false as const, error: 'Station not found', code: 'STATION_NOT_FOUND', messageAr: 'المحطة غير موجودة.' },
      404,
    );
  }

  if (stationRow.status === 'active') {
    const state = await buildGameStatePayload(c.env, synced, { allowSpawnEvent: false });
    const response: FinishUpgradeResponse = {
      ok: true,
      station: synced.stations.find((s) => s.id === stationId)!,
      gemsSpent: 0,
      instantTokensSpent: 0,
      state,
    };
    return c.json(response, 200);
  }

  const completesAt = stationRow.upgrade_completes_at ?? nowMs;
  const remainingSec = Math.max(0, Math.ceil((completesAt - nowMs) / 1000));
  const completedLevel = Math.max(1, Math.min(5, stationRow.target_level)) as StationLevel;
  const xpGain = completedLevel * 25;

  let gemsSpent = 0;
  let instantTokensSpent = 0;

  if (remainingSec > 0) {
    if (body.useInstantToken) {
      if (synced.playerRow.instant_speedups < 1) {
        return c.json(
          {
            ok: false as const,
            error: 'No instant speedup tokens available',
            code: 'NO_INSTANT_TOKEN',
            messageAr: 'لا تمتلك تذاكر تسريع فوري! يمكنك شراؤها من كارت الفكة.',
          },
          400,
        );
      }
      instantTokensSpent = 1;
    } else if (body.useGems) {
      const gemCost = computeGemSpeedupCost(remainingSec);
      if (synced.playerRow.gems < gemCost) {
        return c.json(
          {
            ok: false as const,
            error: `Insufficient gems (need ${gemCost}, have ${synced.playerRow.gems})`,
            code: 'INSUFFICIENT_GEMS',
            messageAr: `محتاج ${gemCost} جوهرة للتسريع الفوري (معاك ${synced.playerRow.gems} جوهرة).`,
          },
          400,
        );
      }
      gemsSpent = gemCost;
    } else {
      return c.json(
        {
          ok: false as const,
          error: `Upgrade still has ${remainingSec}s remaining`,
          code: 'UPGRADE_IN_PROGRESS',
          messageAr: `التطوير لسه فاضل عليه ${remainingSec} ثانية! تقدر تسرّعه بالجواهر.`,
        },
        400,
      );
    }
  }

  const batchRes = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE players
       SET gems = gems - ?,
           instant_speedups = instant_speedups - ?,
           xp = xp + ?,
           state_version = state_version + 1,
           updated_at = ?
       WHERE id = ? AND state_version = ? AND gems >= ? AND instant_speedups >= ?`,
    ).bind(
      gemsSpent,
      instantTokensSpent,
      xpGain,
      nowMs,
      playerId,
      synced.playerRow.state_version,
      gemsSpent,
      instantTokensSpent,
    ),

    c.env.DB.prepare(
      `UPDATE stations
       SET level = ?,
           status = 'active',
           upgrade_completes_at = NULL
       WHERE id = ? AND player_id = ? AND status IN ('building', 'upgrading')
         AND EXISTS (
           SELECT 1 FROM players WHERE id = ? AND state_version = ?
         )`,
    ).bind(completedLevel, stationId, playerId, playerId, synced.playerRow.state_version + 1),
  ]);

  if ((batchRes[0]?.meta?.changes ?? 0) !== 1 || (batchRes[1]?.meta?.changes ?? 0) !== 1) {
    return c.json(
      {
        ok: false as const,
        error: 'Failed to finish upgrade due to concurrent state change',
        code: 'STATE_CONFLICT',
        messageAr: 'تم تحديث حالة المحطة مسبقاً، جاري إعادة المزامنة.',
      },
      409,
    );
  }

  // Reload to recompute HQ level, vibe, and esports_power
  const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!refreshed) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const updatedStation = refreshed.stations.find((s) => s.id === stationId)!;
  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  const response: FinishUpgradeResponse = {
    ok: true,
    station: updatedStation,
    gemsSpent,
    instantTokensSpent,
    state,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/game/move
// -----------------------------------------------------------------------------
gameRoutes.post('/move', async (c) => {
  const playerId = c.get('playerId');
  let body: Partial<MoveStationRequest>;
  try {
    body = await c.req.json<Partial<MoveStationRequest>>();
  } catch {
    return c.json(
      { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات غير صالحة.' },
      400,
    );
  }

  const stationId = (body.stationId ?? '').trim();
  const x = body.x;
  const y = body.y;

  if (!stationId || typeof x !== 'number' || typeof y !== 'number') {
    return c.json(
      {
        ok: false as const,
        error: 'stationId and integer coordinates (x, y) are required',
        code: 'INVALID_MOVE_PARAMS',
        messageAr: 'يرجى تحديد المحطة والمكان الجديد على الخريطة.',
      },
      400,
    );
  }

  const nowMs = Date.now();
  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const station = synced.stations.find((s) => s.id === stationId);
  if (!station) {
    return c.json(
      { ok: false as const, error: 'Station not found', code: 'STATION_NOT_FOUND', messageAr: 'المحطة غير موجودة.' },
      404,
    );
  }

  const placement = isGridPlacementValid(
    synced.stations,
    station.type,
    x,
    y,
    synced.computed.unlockedBounds,
    station.id,
  );
  if (!placement.valid) {
    return c.json(
      {
        ok: false as const,
        error: placement.reason || 'Invalid grid placement',
        code: 'INVALID_PLACEMENT',
        messageAr: 'المكان ده مش فاضي أو بره المساحة المفتوحة حالياً!',
      },
      400,
    );
  }

  await c.env.DB.prepare(
    'UPDATE stations SET grid_x = ?, grid_y = ? WHERE id = ? AND player_id = ?',
  )
    .bind(x, y, stationId, playerId)
    .run();

  const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!refreshed) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const movedStation = refreshed.stations.find((s) => s.id === stationId)!;
  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  const response: MoveStationResponse = {
    ok: true,
    station: movedStation,
    state,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/game/event-resolve
// -----------------------------------------------------------------------------
gameRoutes.post('/event-resolve', async (c) => {
  const playerId = c.get('playerId');
  let body: Partial<ResolveEventRequest>;
  try {
    body = await c.req.json<Partial<ResolveEventRequest>>();
  } catch {
    return c.json(
      { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات غير صالحة.' },
      400,
    );
  }

  const eventId = (body.eventId ?? '').trim();
  const action = body.action as ResolveEventAction | undefined;
  if (!eventId || !action || !VALID_RESOLVE_ACTIONS.has(action)) {
    return c.json(
      {
        ok: false as const,
        error: 'Valid eventId and action are required',
        code: 'INVALID_EVENT_PARAMS',
        messageAr: 'بيانات الحدث غير صالحة.',
      },
      400,
    );
  }

  const nowMs = Date.now();
  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const eventRow = await c.env.DB.prepare(
    'SELECT * FROM player_events WHERE id = ? AND player_id = ?',
  )
    .bind(eventId, playerId)
    .first<PlayerEventRow>();

  if (!eventRow) {
    return c.json(
      { ok: false as const, error: 'Event not found', code: 'EVENT_NOT_FOUND', messageAr: 'الحدث غير موجود.' },
      404,
    );
  }

  // Server-side anti-spam rate limit (never block breaking up an active customer fight)
  if (
    eventRow.type !== 'customer_fight' &&
    synced.playerRow.last_event_resolved_at &&
    nowMs - synced.playerRow.last_event_resolved_at < EVENT_RESOLVE_MIN_GAP_MS
  ) {
    return c.json(
      {
        ok: false as const,
        error: 'Event resolution rate limited',
        code: 'EVENT_RATE_LIMITED',
        messageAr: 'تم استلام مكافأة حدث منذ لحظات، انتظر قليلاً للحدث القادم!',
      },
      429,
    );
  }

  if (eventRow.resolved === 1) {
    return c.json(
      {
        ok: false as const,
        error: 'Event already resolved',
        code: 'EVENT_ALREADY_RESOLVED',
        messageAr: 'تم إنهاء هذا الحدث واستلام مكافأته بالفعل!',
      },
      409,
    );
  }

  if (eventRow.ends_at < nowMs - 5000) {
    return c.json(
      {
        ok: false as const,
        error: 'Event has expired',
        code: 'EVENT_EXPIRED',
        messageAr: 'انتهى وقت الحدث! استعد للحدث القادم.',
      },
      410,
    );
  }

  // Synergy bonus for matching station + action
  let bonusMultiplier = 1;
  let messageAr = 'عاش يا معلم! أنقذت الموقف وكسبت مكافأة الحدث!';

  if (eventRow.type === 'power_cut' && (action === 'use_generator' || synced.computed.powerCutShieldPct > 0)) {
    bonusMultiplier = 1 + synced.computed.powerCutShieldPct / 200;
    messageAr =
      synced.computed.powerCutShieldPct > 0
        ? '⚡ المولد والتكييف شغالين زي الفل! أنقذت السايبر وكسبت مكافأة إضافية!'
        : '⚡ شغّلت المولد الاحتياطي في الوقت المناسب وكسبت مكافأة الطوارئ!';
  } else if (eventRow.type === 'match_rush') {
    const hasMatchTv = synced.stations.some((s) => s.type === 'match_tv' && s.status === 'active');
    if (hasMatchTv) bonusMultiplier = 1.25;
    messageAr = '⚽ القهوة مولّعة حماس وقت الماتش! الزباين سابوا بقشيش محترم!';
  } else if (eventRow.type === 'vip_visit') {
    messageAr = '🎥 ميدو ستريم انبسط جداً من السايبر ووزّع هدايا وجواهر!';
  } else if (eventRow.type === 'internet_drop') {
    messageAr = '📡 البنج رجع أخضر 18ms واللعيبة بيشكروك!';
  } else if (eventRow.type === 'customer_fight') {
    messageAr = '🤝 فضّيت الخناقة بحكمة يا معلم! الزباين اتصالحوا والشغل رجع تاني!';
  }

  const rewardCoins = Math.round(eventRow.reward_coins * bonusMultiplier);
  const rewardGems = eventRow.reward_gems;

  const batchRes = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE player_events
       SET resolved = 1, resolved_at = ?
       WHERE id = ? AND player_id = ? AND resolved = 0`,
    ).bind(nowMs, eventId, playerId),

    c.env.DB.prepare(
      `UPDATE players
       SET coins = coins + ?,
           gems = gems + ?,
           xp = xp + 20,
           last_event_resolved_at = ?,
           state_version = state_version + 1,
           updated_at = ?
       WHERE id = ?
         AND EXISTS (
           SELECT 1 FROM player_events WHERE id = ? AND player_id = ? AND resolved = 1 AND resolved_at = ?
         )`,
    ).bind(rewardCoins, rewardGems, nowMs, nowMs, playerId, eventId, playerId, nowMs),
  ]);

  if ((batchRes[0]?.meta?.changes ?? 0) !== 1) {
    return c.json(
      {
        ok: false as const,
        error: 'Event already resolved concurrently',
        code: 'EVENT_ALREADY_RESOLVED',
        messageAr: 'تم استلام مكافأة هذا الحدث بالفعل.',
      },
      409,
    );
  }

  const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!refreshed) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  const response: ResolveEventResponse = {
    ok: true,
    rewardCoins,
    rewardGems,
    messageAr,
    state,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/game/break-fight
// Breaks up an active server customer_fight event OR a client-side map fight
// so café business resumes immediately with a fair rate-limited reward.
// -----------------------------------------------------------------------------
gameRoutes.post('/break-fight', async (c) => {
  const playerId = c.get('playerId');
  let body: Partial<BreakFightRequest> = {};
  try {
    body = await c.req.json<Partial<BreakFightRequest>>();
  } catch {
    // Empty body is valid
  }

  const nowMs = Date.now();
  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json(
      { ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND', messageAr: 'لم يتم العثور على الحساب.' },
      404,
    );
  }

  // 1. Check for a matching or latest active server customer_fight event
  let fightRow: PlayerEventRow | null = null;
  const requestedEventId = (body.eventId ?? '').trim();
  if (requestedEventId) {
    const candidate = await c.env.DB.prepare(
      `SELECT * FROM player_events
       WHERE id = ? AND player_id = ? AND type = 'customer_fight' AND resolved = 0`,
    )
      .bind(requestedEventId, playerId)
      .first<PlayerEventRow>();
    if (candidate) fightRow = candidate;
  }
  if (!fightRow) {
    fightRow = synced.activeFight ?? (await getActiveCustomerFight(c.env, playerId, nowMs));
  }

  if (fightRow && fightRow.resolved === 0) {
    const rewardCoins = Math.max(0, fightRow.reward_coins);
    const rewardGems = Math.max(0, fightRow.reward_gems);
    const rewardXp = 25;

    const batchRes = await c.env.DB.batch([
      c.env.DB.prepare(
        `UPDATE player_events
         SET resolved = 1, resolved_at = ?
         WHERE id = ? AND player_id = ? AND resolved = 0`,
      ).bind(nowMs, fightRow.id, playerId),

      c.env.DB.prepare(
        `UPDATE players
         SET coins = coins + ?,
             gems = gems + ?,
             xp = xp + ?,
             last_event_resolved_at = ?,
             state_version = state_version + 1,
             updated_at = ?
         WHERE id = ?
           AND EXISTS (
             SELECT 1 FROM player_events WHERE id = ? AND player_id = ? AND resolved = 1 AND resolved_at = ?
           )`,
      ).bind(rewardCoins, rewardGems, rewardXp, nowMs, nowMs, playerId, fightRow.id, playerId, nowMs),
    ]);

    const resolvedNow = (batchRes[0]?.meta?.changes ?? 0) === 1;
    const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
    if (!refreshed) {
      return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
    }

    const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
    const response: BreakFightResponse = {
      ok: true,
      resolvedEventId: resolvedNow ? fightRow.id : null,
      rewardCoins: resolvedNow ? rewardCoins : 0,
      rewardGems: resolvedNow ? rewardGems : 0,
      rewardXp: resolvedNow ? rewardXp : 0,
      messageAr: resolvedNow
        ? '🤝 فضّيت الخناقة يا معلم! الزباين اتصالحوا والشغل رجع يمشي تاني!'
        : '🤝 الخناقة اتفضت خلاص والشغل شغال زي الفل!',
      state,
    };
    return c.json(response, 200);
  }

  // 2. Client-side map fight between server event intervals: grant a rate-limited peacemaker reward
  const lastLocalBreakMs = lastLocalFightBreakAtByPlayer.get(playerId) ?? 0;
  const eligibleForReward = nowMs - lastLocalBreakMs >= LOCAL_FIGHT_REWARD_COOLDOWN_MS;

  let rewardCoins = 0;
  let rewardXp = 0;

  if (eligibleForReward) {
    rewardCoins = Math.max(15_000, Math.round(synced.computed.coinsPerMin * 0.6));
    rewardXp = 15;

    const updateRes = await c.env.DB.prepare(
      `UPDATE players
       SET coins = coins + ?,
           xp = xp + ?,
           state_version = state_version + 1,
           updated_at = ?
       WHERE id = ? AND state_version = ?`,
    )
      .bind(rewardCoins, rewardXp, nowMs, playerId, synced.playerRow.state_version)
      .run();

    if ((updateRes.meta.changes ?? 0) === 1) {
      pruneMapIfNeeded(lastLocalFightBreakAtByPlayer);
      lastLocalFightBreakAtByPlayer.set(playerId, nowMs);
    } else {
      rewardCoins = 0;
      rewardXp = 0;
    }
  }

  const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!refreshed) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  const response: BreakFightResponse = {
    ok: true,
    resolvedEventId: null,
    rewardCoins,
    rewardGems: 0,
    rewardXp,
    messageAr:
      rewardCoins > 0
        ? `🤝 فضّيت الخناقة ورجّعت الهدوء للقهوة! +${rewardCoins.toLocaleString('en-US')} جنيه والشغل كمل!`
        : '🤝 فضّيت الخناقة ورجّعت الهدوء للقهوة! الشغل شغال تاني!',
    state,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/game/serve-order
// Interactive live customer order serving with combo streak & Rush Hour bonus
// -----------------------------------------------------------------------------
gameRoutes.post('/serve-order', async (c) => {
  const playerId = c.get('playerId');
  let body: Partial<ServeOrderRequest>;
  try {
    body = await c.req.json<Partial<ServeOrderRequest>>();
  } catch {
    return c.json(
      { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات الطلب غير صالحة.' },
      400,
    );
  }

  const orderType = body.orderType as CustomerOrderType | undefined;
  if (!orderType || !VALID_ORDER_TYPES.has(orderType)) {
    return c.json(
      {
        ok: false as const,
        error: 'Valid orderType (tea | shisha | gaming | router | vip_snack) is required',
        code: 'INVALID_ORDER_TYPE',
        messageAr: 'نوع الطلب غير صالح.',
      },
      400,
    );
  }

  const nowMs = Date.now();
  const lastServeMs = lastServeOrderAtByPlayer.get(playerId) ?? 0;
  if (nowMs - lastServeMs < SERVE_ORDER_MIN_GAP_MS) {
    return c.json(
      {
        ok: false as const,
        error: 'Serving orders too fast; please wait briefly',
        code: 'SERVE_RATE_LIMITED',
        messageAr: 'براحة شوية يا معلم! استنى لحظة قبل الطلب الجاي.',
      },
      429,
    );
  }

  const rawCombo = typeof body.combo === 'number' && Number.isFinite(body.combo) ? Math.floor(body.combo) : 1;
  const combo = Math.max(1, Math.min(10, rawCombo));

  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json(
      { ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND', messageAr: 'لم يتم العثور على الحساب.' },
      404,
    );
  }

  if (synced.businessPaused) {
    return c.json(
      {
        ok: false as const,
        error: 'Business paused due to active customer fight',
        code: 'FIGHT_ACTIVE',
        messageAr: '🥊 الشغل واقف بسبب خناقة الزباين! فض الخناقة الأول عشان تخدم الزباين.',
      },
      409,
    );
  }

  const cfg = ORDER_CONFIG[orderType];
  const FLAT_ORDER_REWARDS: Record<CustomerOrderType, number> = {
    tea: 1_000,
    shisha: 1_200,
    gaming: 1_500,
    router: 1_800,
    vip_snack: 2_000,
  };
  const hypeState = hypeBoostByPlayer.get(playerId);
  const rushHourActive = Boolean(hypeState && hypeState.endsAt > nowMs);

  const rewardCoins = FLAT_ORDER_REWARDS[orderType] ?? 1_500;
  const rewardXp = 5;

  // Award +1 gem on every 5th combo (combo 5 or 10), rate-limited to once per 30s to prevent farming
  let rewardGems = 0;
  if (combo >= 5 && combo % 5 === 0) {
    const lastGemMs = lastServeGemAtByPlayer.get(playerId) ?? 0;
    if (nowMs - lastGemMs >= SERVE_GEM_COOLDOWN_MS) {
      rewardGems = 1;
      pruneMapIfNeeded(lastServeGemAtByPlayer);
      lastServeGemAtByPlayer.set(playerId, nowMs);
    }
  }

  const res = await c.env.DB.prepare(
    `UPDATE players
     SET coins = coins + ?,
         gems = gems + ?,
         xp = xp + ?,
         state_version = state_version + 1,
         updated_at = ?
     WHERE id = ? AND state_version = ?`,
  )
    .bind(rewardCoins, rewardGems, rewardXp, nowMs, playerId, synced.playerRow.state_version)
    .run();

  if ((res.meta.changes ?? 0) !== 1) {
    return c.json(
      {
        ok: false as const,
        error: 'Concurrent state modification; please retry',
        code: 'STATE_CONFLICT',
        messageAr: 'تم تحديث الرصيد في طلب آخر، حاول مرة تانية.',
      },
      409,
    );
  }

  pruneMapIfNeeded(lastServeOrderAtByPlayer);
  lastServeOrderAtByPlayer.set(playerId, nowMs);

  const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!refreshed) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  const bonusTag = rewardGems > 0 ? ' • +1 💎 بونص كومبو!' : rushHourActive ? ' • 🔥 ساعة الذروة x1.5!' : '';
  const messageAr = `${cfg.successAr} (+${rewardCoins.toLocaleString('en-US')} ج، كومبو x${combo}${bonusTag})`;

  const response: ServeOrderResponse = {
    ok: true,
    orderType,
    rewardCoins,
    rewardXp,
    rewardGems,
    combo,
    rushHourActive,
    messageAr,
    state,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/game/hype-boost
// 60-second "ساعة الذروة / Rush Hour" active boost with 3-minute cooldown
// -----------------------------------------------------------------------------
gameRoutes.post('/hype-boost', async (c) => {
  const playerId = c.get('playerId');
  try {
    await c.req.json<HypeBoostRequest>();
  } catch {
    // Empty body is valid
  }

  const nowMs = Date.now();
  const existingHype = hypeBoostByPlayer.get(playerId);
  if (existingHype && existingHype.cooldownEndsAt > nowMs) {
    const remainingSec = Math.max(1, Math.ceil((existingHype.cooldownEndsAt - nowMs) / 1000));
    return c.json(
      {
        ok: false as const,
        error: `Rush Hour boost on cooldown (${remainingSec}s remaining)`,
        code: 'HYPE_COOLDOWN',
        messageAr: `ساعة الذروة في فترة تهدئة! تقدر تشغّلها تاني بعد ${remainingSec} ثانية.`,
      },
      429,
    );
  }

  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json(
      { ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND', messageAr: 'لم يتم العثور على الحساب.' },
      404,
    );
  }

  const rewardCoins = Math.max(
    30_000,
    Math.round(synced.computed.coinsPerMin * 1.2 + synced.computed.hqLevel * 20_000),
  );
  const rewardXp = 25 + synced.computed.hqLevel * 10;

  const res = await c.env.DB.prepare(
    `UPDATE players
     SET coins = coins + ?,
         xp = xp + ?,
         state_version = state_version + 1,
         updated_at = ?
     WHERE id = ? AND state_version = ?`,
  )
    .bind(rewardCoins, rewardXp, nowMs, playerId, synced.playerRow.state_version)
    .run();

  if ((res.meta.changes ?? 0) !== 1) {
    return c.json(
      {
        ok: false as const,
        error: 'Concurrent state modification; please retry',
        code: 'STATE_CONFLICT',
        messageAr: 'حدث تعارض أثناء تفعيل ساعة الذروة، حاول تاني.',
      },
      409,
    );
  }

  const endsAtMs = nowMs + HYPE_BOOST_DURATION_SEC * 1000;
  const cooldownEndsAtMs = nowMs + HYPE_BOOST_COOLDOWN_SEC * 1000;
  pruneMapIfNeeded(hypeBoostByPlayer);
  hypeBoostByPlayer.set(playerId, { endsAt: endsAtMs, cooldownEndsAt: cooldownEndsAtMs });

  const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!refreshed) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  const response: HypeBoostResponse = {
    ok: true,
    rewardCoins,
    rewardXp,
    durationSec: HYPE_BOOST_DURATION_SEC,
    cooldownSec: HYPE_BOOST_COOLDOWN_SEC,
    endsAt: new Date(endsAtMs).toISOString(),
    cooldownEndsAt: new Date(cooldownEndsAtMs).toISOString(),
    messageAr: `🔥 ساعة الذروة اشتغلت لمدة 60 ثانية! +${rewardCoins.toLocaleString('en-US')} جنيه فوري وبونص x1.5 على كل طلبات الزباين!`,
    state,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/game/gem-action
// Direct Gem Sinks: shield_24h | refill_raids | reset_rush | coin_vault
// -----------------------------------------------------------------------------
const VALID_GEM_ACTIONS = new Set<GemActionType>([
  'shield_24h',
  'refill_raids',
  'reset_rush',
  'coin_vault',
]);

gameRoutes.post('/gem-action', async (c) => {
  const playerId = c.get('playerId');
  let body: Partial<GemActionRequest>;
  try {
    body = await c.req.json<Partial<GemActionRequest>>();
  } catch {
    return c.json(
      { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات غير صالحة.' },
      400,
    );
  }

  const action = body.action as GemActionType | undefined;
  if (!action || !VALID_GEM_ACTIONS.has(action)) {
    return c.json(
      {
        ok: false as const,
        error: 'Valid action (shield_24h | refill_raids | reset_rush | coin_vault) is required',
        code: 'INVALID_GEM_ACTION',
        messageAr: 'إجراء الجواهر غير صالح.',
      },
      400,
    );
  }

  const item = GEM_SHOP_ITEMS[action];
  const nowMs = Date.now();
  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json(
      { ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND', messageAr: 'لم يتم العثور على الحساب.' },
      404,
    );
  }

  const { playerRow, computed } = synced;
  if (playerRow.gems < item.costGems) {
    return c.json(
      {
        ok: false as const,
        error: `Insufficient gems (need ${item.costGems}, have ${playerRow.gems})`,
        code: 'INSUFFICIENT_GEMS',
        messageAr: `محتاج ${item.costGems} جوهرة لـ "${item.nameAr}" (معاك ${playerRow.gems} جوهرة). اشحن جواهر من المتجر!`,
      },
      400,
    );
  }

  let coinsAdded: number | undefined;
  let shieldUntilMs: number | undefined;
  let rushCooldownReset: boolean | undefined;
  let raidsRefilled: number | undefined;
  let messageAr = `تم تفعيل "${item.nameAr}" بنجاح!`;

  let updateRes: D1Result;
  if (action === 'shield_24h') {
    const baseMs = Math.max(nowMs, playerRow.shield_until ?? 0);
    shieldUntilMs = baseMs + 24 * 60 * 60 * 1000;
    updateRes = await c.env.DB.prepare(
      `UPDATE players
       SET gems = gems - ?,
           shield_until = ?,
           state_version = state_version + 1,
           updated_at = ?
       WHERE id = ? AND state_version = ? AND gems >= ?`,
    )
      .bind(item.costGems, shieldUntilMs, nowMs, playerId, playerRow.state_version, item.costGems)
      .run();
    messageAr = '🛡️ تم تفعيل درع الحماية لمدة 24 ساعة ضد هجمات PvP!';
  } else if (action === 'refill_raids') {
    raidsRefilled = 5;
    updateRes = await c.env.DB.prepare(
      `UPDATE players
       SET gems = gems - ?,
           daily_raids_count = 0,
           last_raid_at = NULL,
           state_version = state_version + 1,
           updated_at = ?
       WHERE id = ? AND state_version = ? AND gems >= ?`,
    )
      .bind(item.costGems, nowMs, playerId, playerRow.state_version, item.costGems)
      .run();
    messageAr = '⚔️ تم إعادة شحن تحديات الـ PvP وتصفير وقت الانتظار!';
  } else if (action === 'reset_rush') {
    rushCooldownReset = true;
    updateRes = await c.env.DB.prepare(
      `UPDATE players
       SET gems = gems - ?,
           state_version = state_version + 1,
           updated_at = ?
       WHERE id = ? AND state_version = ? AND gems >= ?`,
    )
      .bind(item.costGems, nowMs, playerId, playerRow.state_version, item.costGems)
      .run();
    messageAr = '⚡ تم تصفير انتظار ساعة الذروة — جاهزة للتشغيل فوراً!';
  } else {
    // coin_vault
    coinsAdded = getCoinVaultAmount(computed.hqLevel);
    updateRes = await c.env.DB.prepare(
      `UPDATE players
       SET gems = gems - ?,
           coins = coins + ?,
           state_version = state_version + 1,
           updated_at = ?
       WHERE id = ? AND state_version = ? AND gems >= ?`,
    )
      .bind(item.costGems, coinsAdded, nowMs, playerId, playerRow.state_version, item.costGems)
      .run();
    messageAr = `💰 فتحت خزنة الكاش الفورية! +${coinsAdded.toLocaleString('en-US')} جنيه في رصيدك!`;
  }

  if ((updateRes.meta.changes ?? 0) !== 1) {
    return c.json(
      {
        ok: false as const,
        error: 'State conflict or insufficient gems',
        code: 'STATE_CONFLICT',
        messageAr: 'تغير رصيد الجواهر أثناء الطلب، حاول مرة تانية.',
      },
      409,
    );
  }

  if (action === 'reset_rush') {
    hypeBoostByPlayer.delete(playerId);
  }

  const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!refreshed) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  const response: GemActionResponse = {
    ok: true,
    action,
    gemsSpent: item.costGems,
    ...(coinsAdded !== undefined ? { coinsAdded } : {}),
    ...(shieldUntilMs !== undefined ? { shieldUntil: new Date(shieldUntilMs).toISOString() } : {}),
    ...(rushCooldownReset !== undefined ? { rushCooldownReset } : {}),
    ...(raidsRefilled !== undefined ? { raidsRefilled } : {}),
    messageAr,
    state,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/game/pay-bills
// Pays the landlord's rent + electricity + water + gas invoice so business resumes.
// -----------------------------------------------------------------------------
gameRoutes.post('/pay-bills', async (c) => {
  const playerId = c.get('playerId');
  const nowMs = Date.now();

  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json(
      { ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND', messageAr: 'لم يتم العثور على الحساب.' },
      404,
    );
  }

  const bill = synced.unpaidBill;
  if (!bill || bill.total <= 0) {
    const state = await buildGameStatePayload(c.env, synced, { allowSpawnEvent: false });
    const response: PayBillsResponse = {
      ok: true,
      paidTotal: 0,
      messageAr: '✅ معندكش فواتير مستحقة حالياً — الشغل ماشي تمام!',
      state,
    };
    return c.json(response, 200);
  }

  if (synced.playerRow.coins < bill.total) {
    return c.json(
      {
        ok: false as const,
        error: `Insufficient coins to pay bills (need ${bill.total}, have ${synced.playerRow.coins})`,
        code: 'INSUFFICIENT_COINS',
        messageAr: `رصيدك مش كافي لدفع الإيجار والفواتير (${bill.total.toLocaleString('en-US')} جنيه) — اخدم زباين أو افتح خزنة الكاش!`,
      },
      400,
    );
  }

  const nextDue = nowMs + BILL_INTERVAL_MS;
  const updateRes = await c.env.DB.prepare(
    `UPDATE players
     SET coins = coins - ?,
         unpaid_bill_total = 0,
         unpaid_bill_json = NULL,
         next_bill_due_at = ?,
         last_collected_at = ?,
         state_version = state_version + 1,
         updated_at = ?
     WHERE id = ? AND state_version = ? AND coins >= ?`,
  )
    .bind(
      bill.total,
      nextDue,
      nowMs,
      nowMs,
      playerId,
      synced.playerRow.state_version,
      bill.total,
    )
    .run();

  if ((updateRes.meta.changes ?? 0) !== 1) {
    return c.json(
      {
        ok: false as const,
        error: 'State conflict or insufficient coins',
        code: 'STATE_CONFLICT',
        messageAr: 'تغير الرصيد أثناء الدفع، حاول مرة تانية.',
      },
      409,
    );
  }

  const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!refreshed) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  const response: PayBillsResponse = {
    ok: true,
    paidTotal: bill.total,
    messageAr: `✅ دفعت الإيجار والفواتير (${bill.total.toLocaleString('en-US')} جنيه) للمعلم صبحي — الكهرباء والمياه شغالين والشغل رجع!`,
    state,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/game/claim-shift
// Shift tasks completion reward: +10 gems gift, refreshes every 2 hours
// -----------------------------------------------------------------------------
const SHIFT_REFRESH_COOLDOWN_MS = 2 * 60 * 60_000;
const SHIFT_REWARD_GEMS = 10;
const shiftClaimCooldownByPlayer = new Map<string, number>();

gameRoutes.post('/claim-shift', async (c) => {
  const playerId = c.get('playerId');
  const nowMs = Date.now();
  const nextAllowedMs = shiftClaimCooldownByPlayer.get(playerId) ?? 0;

  if (nextAllowedMs > nowMs) {
    const remainingMin = Math.max(1, Math.ceil((nextAllowedMs - nowMs) / 60_000));
    return c.json(
      {
        ok: false as const,
        error: `Shift tasks refresh in ${remainingMin} minutes`,
        code: 'SHIFT_COOLDOWN',
        messageAr: `مهام الوردية الجديدة هتتجدد بعد ${remainingMin} دقيقة ⏳`,
      },
      429,
    );
  }

  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json(
      { ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' },
      404,
    );
  }

  const updateRes = await c.env.DB.prepare(
    `UPDATE players
     SET gems = gems + ?,
         state_version = state_version + 1,
         updated_at = ?
     WHERE id = ? AND state_version = ?`,
  )
    .bind(SHIFT_REWARD_GEMS, nowMs, playerId, synced.playerRow.state_version)
    .run();

  if ((updateRes.meta.changes ?? 0) !== 1) {
    return c.json(
      {
        ok: false as const,
        error: 'State conflict',
        code: 'STATE_CONFLICT',
        messageAr: 'حدث تعارض أثناء استلام مكافأة الوردية، حاول تاني.',
      },
      409,
    );
  }

  const nextRefreshAtMs = nowMs + SHIFT_REFRESH_COOLDOWN_MS;
  shiftClaimCooldownByPlayer.set(playerId, nextRefreshAtMs);

  const refreshed = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!refreshed) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  return c.json(
    {
      ok: true as const,
      rewardGems: SHIFT_REWARD_GEMS,
      nextRefreshAt: new Date(nextRefreshAtMs).toISOString(),
      cooldownSec: Math.floor(SHIFT_REFRESH_COOLDOWN_MS / 1000),
      messageAr: `🎉 خلّصت مهام الوردية! كسبت +${SHIFT_REWARD_GEMS} جواهر هدية 💎`,
      state,
    },
    200,
  );
});

