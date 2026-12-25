// =============================================================================
// Server-Authoritative Game Engine Routes (/api/game/*)
// =============================================================================

import {
  STATIONS_CONFIG,
  computeGemSpeedupCost,
  getEffectiveUpgradeDurationSec,
  getStationLevelConfig,
  isGridPlacementValid,
} from '@shared/gameConfig';
import type {
  BuildStationRequest,
  BuildStationResponse,
  CollectCoinsRequest,
  CollectCoinsResponse,
  FinishUpgradeRequest,
  FinishUpgradeResponse,
  GameSyncResponse,
  MoveStationRequest,
  MoveStationResponse,
  ResolveEventAction,
  ResolveEventRequest,
  ResolveEventResponse,
  StationLevel,
  StationType,
  UpgradeStationRequest,
  UpgradeStationResponse,
} from '@shared/types';
import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import {
  buildGameStatePayload,
  loadAndAutoCompletePlayer,
  type PlayerEventRow,
} from '../lib/gameState.js';
import { requireAuth } from '../middleware/auth.js';

const EVENT_RESOLVE_MIN_GAP_MS = 45_000;
const VALID_RESOLVE_ACTIONS = new Set<ResolveEventAction>([
  'tap_boost',
  'use_generator',
  'serve_rush',
  'claim',
]);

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
  if (playerRow.coins < lvl1Cfg.costCoins) {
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

  const batchRes = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE players
       SET coins = coins - ?,
           state_version = state_version + 1,
           updated_at = ?
       WHERE id = ? AND state_version = ? AND coins >= ?`,
    ).bind(lvl1Cfg.costCoins, nowMs, playerId, playerRow.state_version, lvl1Cfg.costCoins),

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
  if (playerRow.coins < nextCfg.costCoins) {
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

  const batchRes = await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE players
       SET coins = coins - ?,
           state_version = state_version + 1,
           updated_at = ?
       WHERE id = ? AND state_version = ? AND coins >= ?`,
    ).bind(nextCfg.costCoins, nowMs, playerId, playerRow.state_version, nextCfg.costCoins),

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

  // Server-side anti-spam rate limit
  if (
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
