// =============================================================================
// PvP Cyber Challenge & Governorate Clan Wars Leaderboard Routes
//   GET  /api/pvp/targets
//   POST /api/pvp/raid
//   GET  /api/leaderboard
// =============================================================================

import {
  buildSnapshotLineup,
  CHARACTERS_CONFIG,
  getCharacterDuelSlot,
  PVP_CONFIG,
  resolveDuelRound,
} from '@shared/gameConfig';
import type {
  CharacterId,
  GovernorateId,
  LeaderboardGovernorateEntry,
  LeaderboardPlayerEntry,
  LeaderboardResponse,
  PvpDuelRoundBreakdown,
  PvpRaidRequest,
  PvpRaidResponse,
  PvpRaidStrategy,
  PvpTarget,
  PvpTargetsResponse,
  StationLevel,
} from '@shared/types';
import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import {
  buildGameStatePayload,
  loadAndAutoCompletePlayer,
  type PlayerRow,
} from '../lib/gameState.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';

function getUtcDateKey(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function getDailyRaidsRemaining(player: PlayerRow, nowMs: number): number {
  const today = getUtcDateKey(nowMs);
  const used = player.daily_raids_date === today ? player.daily_raids_count : 0;
  return Math.max(0, PVP_CONFIG.maxDailyRaids - used);
}

function getRaidCooldownEndsAt(player: PlayerRow, nowMs: number): string | null {
  if (!player.last_raid_at) return null;
  const endsAt = player.last_raid_at + PVP_CONFIG.raidCooldownSec * 1000;
  return endsAt > nowMs ? new Date(endsAt).toISOString() : null;
}

function randomFactor(min: number, max: number): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const ratio = buf[0] / 0xffffffff;
  return min + ratio * (max - min);
}

function computeStrategyScore(
  esportsPower: number,
  vibe: number,
  hqLevel: number,
  strategy: PvpRaidStrategy,
): number {
  if (strategy === 'esports_rush') {
    return Math.round(esportsPower * 1.35 + vibe * 0.45 + hqLevel * 25);
  }
  if (strategy === 'ahwa_charm') {
    return Math.round(esportsPower * 1.05 + vibe * 0.85 + hqLevel * 25);
  }
  return Math.round(esportsPower * 1.2 + vibe * 0.6 + hqLevel * 25);
}

interface TargetRow {
  id: string;
  username: string;
  governorate: GovernorateId;
  hq_level: number;
  trophies: number;
  vibe: number;
  esports_power: number;
  coins: number;
  shield_until: number | null;
  vip_badge: number;
  station_count: number;
}

export const pvpRoutes = new Hono<AppEnv>();
pvpRoutes.use('*', requireAuth);

// -----------------------------------------------------------------------------
// GET /api/pvp/targets
// -----------------------------------------------------------------------------
pvpRoutes.get('/targets', async (c) => {
  const playerId = c.get('playerId');
  const nowMs = Date.now();
  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json(
      { ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND', messageAr: 'اللاعب غير موجود.' },
      404,
    );
  }

  const myTrophies = synced.playerRow.trophies;

  // Prefer unshielded targets closest in trophies (real players + NPC rival cafés)
  const unshieldedRes = await c.env.DB.prepare(
    `SELECT p.id, p.username, p.governorate, p.hq_level, p.trophies,
            p.vibe, p.esports_power, p.coins, p.shield_until, p.vip_badge,
            (SELECT COUNT(*) FROM stations s WHERE s.player_id = p.id) AS station_count
     FROM players p
     WHERE p.id != ?
       AND (p.shield_until IS NULL OR p.shield_until <= ?)
     ORDER BY ABS(p.trophies - ?) ASC, RANDOM()
     LIMIT 6`,
  )
    .bind(playerId, nowMs, myTrophies)
    .all<TargetRow>();

  const rows = unshieldedRes.results ?? [];

  const targets: PvpTarget[] = rows.map((r, idx) => {
    const hqLevel = Math.max(1, Math.min(5, r.hq_level)) as StationLevel;
    const totalPower = Math.round(r.esports_power * 1.2 + r.vibe * 0.6 + hqLevel * 25);
    const stakeCoins = hqLevel * 3_000;
    const rankBonus =
      r.trophies > synced.playerRow.trophies
        ? Math.round((r.trophies - synced.playerRow.trophies) * 40)
        : 0;
    const estimatedLootCoins = stakeCoins + rankBonus;
    const lineup = buildSnapshotLineup(r.id, r.vibe, r.esports_power, hqLevel);
    return {
      playerId: r.id,
      username: r.username,
      governorate: r.governorate,
      hqLevel,
      trophies: r.trophies,
      vibe: r.vibe,
      esportsPower: r.esports_power,
      totalPower,
      estimatedLootCoins,
      hasShield: Boolean(r.shield_until && r.shield_until > nowMs),
      vipGoldBadge: r.vip_badge === 1,
      stationCount: r.station_count,
      rank: idx + 1,
      stakeCoins,
      lineup,
    };
  });

  const response: PvpTargetsResponse = {
    ok: true,
    targets,
    dailyRaidsRemaining: getDailyRaidsRemaining(synced.playerRow, nowMs),
    raidCooldownEndsAt: getRaidCooldownEndsAt(synced.playerRow, nowMs),
    serverTime: new Date(nowMs).toISOString(),
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// GET /api/pvp/target/:id/layout — Rival's real built café stations for Clash-style raid
// -----------------------------------------------------------------------------
pvpRoutes.get('/target/:id/layout', async (c) => {
  const targetId = c.req.param('id').trim();
  const targetCtx = await loadAndAutoCompletePlayer(c.env, targetId);
  if (!targetCtx) {
    return c.json(
      { ok: false as const, error: 'Target not found', code: 'TARGET_NOT_FOUND', messageAr: 'المنافس غير موجود.' },
      404,
    );
  }
  const state = await buildGameStatePayload(c.env, targetCtx, { allowSpawnEvent: false });
  return c.json(
    {
      ok: true as const,
      player: state.player,
      stations: state.stations,
      computed: state.computed,
    },
    200,
  );
});

// -----------------------------------------------------------------------------
// POST /api/pvp/raid
// -----------------------------------------------------------------------------
pvpRoutes.post('/raid', async (c) => {
  const attackerId = c.get('playerId');
  let body: Partial<PvpRaidRequest>;
  try {
    body = await c.req.json<Partial<PvpRaidRequest>>();
  } catch {
    return c.json(
      { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات غير صالحة.' },
      400,
    );
  }

  const targetPlayerId = (body.targetPlayerId ?? '').trim();
  const strategy: PvpRaidStrategy =
    body.strategy === 'esports_rush' || body.strategy === 'ahwa_charm'
      ? body.strategy
      : 'balanced';

  const rawTacticalBonus =
    typeof body.tacticalBonus === 'number' && Number.isFinite(body.tacticalBonus)
      ? body.tacticalBonus
      : 0;
  const tacticalBonusApplied = Math.max(-0.12, Math.min(0.18, Number(rawTacticalBonus.toFixed(4))));

  const tacticsApplied: string[] = Array.isArray(body.tactics)
    ? body.tactics
        .filter((t): t is string => typeof t === 'string')
        .map((t) => t.trim().slice(0, 40))
        .filter((t) => t.length > 0)
        .slice(0, 3)
    : [];

  if (!targetPlayerId) {
    return c.json(
      { ok: false as const, error: 'targetPlayerId is required', code: 'MISSING_TARGET', messageAr: 'اختر منافساً أولاً.' },
      400,
    );
  }

  if (targetPlayerId === attackerId) {
    return c.json(
      { ok: false as const, error: 'Cannot raid your own café', code: 'SELF_RAID', messageAr: 'لا يمكنك تحدي قهوتك الخاصة!' },
      400,
    );
  }

  const nowMs = Date.now();
  const attackerCtx = await loadAndAutoCompletePlayer(c.env, attackerId, { nowMs });
  if (!attackerCtx) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  // Enforce daily limit
  const remaining = getDailyRaidsRemaining(attackerCtx.playerRow, nowMs);
  if (remaining <= 0) {
    return c.json(
      {
        ok: false as const,
        error: 'Daily raid limit reached',
        code: 'DAILY_LIMIT_REACHED',
        messageAr: `وصلت للحد اليومي للتحديات (${PVP_CONFIG.maxDailyRaids} تحديات). ارجع بكرة يا بطل!`,
      },
      429,
    );
  }

  // Enforce raid cooldown
  const cooldownEnds = getRaidCooldownEndsAt(attackerCtx.playerRow, nowMs);
  if (cooldownEnds) {
    const secs = Math.max(1, Math.ceil((Date.parse(cooldownEnds) - nowMs) / 1000));
    return c.json(
      {
        ok: false as const,
        error: `Raid cooldown active (${secs}s remaining)`,
        code: 'RAID_COOLDOWN',
        messageAr: `الفريق بياخد استراحة! التحدي القادم متاح بعد ${secs} ثانية.`,
      },
      429,
    );
  }

  const defenderCtx = await loadAndAutoCompletePlayer(c.env, targetPlayerId, { nowMs });
  if (!defenderCtx) {
    return c.json(
      { ok: false as const, error: 'Target café not found', code: 'TARGET_NOT_FOUND', messageAr: 'المنافس غير موجود.' },
      404,
    );
  }

  if (defenderCtx.playerRow.shield_until && defenderCtx.playerRow.shield_until > nowMs) {
    return c.json(
      {
        ok: false as const,
        error: 'Target currently has a protection shield',
        code: 'TARGET_SHIELDED',
        messageAr: 'هذا المنافس محمي بدرع حالياً! اختر سايبر آخر للتحدي.',
      },
      409,
    );
  }

  // Deterministic 3-round "تحدي القهوة" lineup duel (zero hidden randomness)
  const rawLineup = Array.isArray(body.playerLineup) ? body.playerLineup : [];
  const defaultLineup: CharacterId[] = ['hanafy', 'captain_tamer', 'abdo_walaa'];
  const sanitizedLineup: CharacterId[] = [0, 1, 2].map((i) => {
    const candidate = rawLineup[i] as CharacterId | undefined;
    return candidate && CHARACTERS_CONFIG[candidate] ? candidate : defaultLineup[i];
  });

  const defaultStake = defenderCtx.computed.hqLevel * 3_000;
  const stakeCoins =
    typeof body.stakeCoins === 'number' && Number.isFinite(body.stakeCoins)
      ? Math.max(1_000, Math.min(50_000, Math.floor(body.stakeCoins)))
      : defaultStake;

  if (attackerCtx.playerRow.coins < stakeCoins) {
    return c.json(
      {
        ok: false as const,
        error: 'Insufficient coins for duel stake',
        code: 'INSUFFICIENT_COINS',
        messageAr: `محتاج ${stakeCoins.toLocaleString('ar-EG')} جنيه لرهان التحدي.`,
      },
      400,
    );
  }

  const playerSlots = sanitizedLineup.map((id) =>
    getCharacterDuelSlot(
      id,
      attackerCtx.computed.vibe,
      attackerCtx.computed.esportsPower,
      attackerCtx.computed.hqLevel,
    ),
  );
  const rivalSlots = buildSnapshotLineup(
    defenderCtx.playerRow.id,
    defenderCtx.computed.vibe,
    defenderCtx.computed.esportsPower,
    defenderCtx.computed.hqLevel,
  );

  const rounds: PvpDuelRoundBreakdown[] = [
    resolveDuelRound(1, playerSlots[0], rivalSlots[0]),
    resolveDuelRound(2, playerSlots[1], rivalSlots[1]),
    resolveDuelRound(3, playerSlots[2], rivalSlots[2]),
  ];

  const roundsWon = rounds.filter((r) => r.winner === 'player').length;
  const roundsLost = rounds.filter((r) => r.winner === 'rival').length;
  const attackerPower = rounds.reduce((sum, r) => sum + r.playerEffectivePower, 0);
  const defenderPower = rounds.reduce((sum, r) => sum + r.rivalEffectivePower, 0);
  const won = roundsWon > roundsLost || (roundsWon === roundsLost && attackerPower >= defenderPower);

  // Fair coin stakes & rank-scaled rewards (losing returns 50% of stake + 2 cups)
  let lootCoins = 0;
  let coinDelta = 0;
  let stakeReturned = 0;
  let trophiesDelta = 0;
  let defenderCoinsLoss = 0;
  let defenderTrophyDelta = 0;
  let defenderNewShieldUntil: number | null = defenderCtx.playerRow.shield_until;

  const trophyDiff = defenderCtx.playerRow.trophies - attackerCtx.playerRow.trophies;
  const rankBonus = trophyDiff > 0 ? Math.round(trophyDiff * 40) : 0;

  if (won) {
    lootCoins = stakeCoins + rankBonus;
    coinDelta = lootCoins;
    stakeReturned = stakeCoins;
    trophiesDelta = Math.max(12, Math.min(28, 14 + Math.round(Math.max(0, trophyDiff) / 25)));
    defenderTrophyDelta = 0;

    if (defenderCtx.playerRow.is_bot === 0) {
      defenderNewShieldUntil = nowMs + PVP_CONFIG.shieldDurationAfterLossSec * 1000;
    } else {
      defenderNewShieldUntil = nowMs + 300_000;
    }
  } else {
    lootCoins = 0;
    stakeReturned = Math.floor(stakeCoins * 0.5);
    coinDelta = -(stakeCoins - stakeReturned);
    trophiesDelta = 2;
    defenderTrophyDelta = 4;
  }

  const defName = defenderCtx.playerRow.username;
  const summaryLines = [
    ...rounds.map((r) => `جولة ${r.round}: ${r.reasonAr}`),
    won
      ? `فوز (${roundsWon}-${roundsLost}) ضد ${defName}: +${lootCoins} ج و +${trophiesDelta} كأس`
      : `خسارة (${roundsWon}-${roundsLost}) ضد ${defName}: استرداد ${stakeReturned} ج و +${trophiesDelta} كأس`,
  ];
  const summaryAr = summaryLines.join('\n');

  const today = getUtcDateKey(nowMs);
  const nextDailyCount =
    attackerCtx.playerRow.daily_raids_date === today
      ? attackerCtx.playerRow.daily_raids_count + 1
      : 1;
  const raidId = `raid_${crypto.randomUUID()}`;

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE players
       SET coins = MAX(0, coins + ?),
           trophies = MAX(0, trophies + ?),
           xp = xp + ?,
           total_raids_won = total_raids_won + ?,
           total_raids_lost = total_raids_lost + ?,
           last_raid_at = ?,
           daily_raids_date = ?,
           daily_raids_count = ?,
           state_version = state_version + 1,
           updated_at = ?
       WHERE id = ? AND state_version = ?`,
    ).bind(
      coinDelta,
      trophiesDelta,
      won ? 40 : 15,
      won ? 1 : 0,
      won ? 0 : 1,
      nowMs,
      today,
      nextDailyCount,
      nowMs,
      attackerId,
      attackerCtx.playerRow.state_version,
    ),

    c.env.DB.prepare(
      `UPDATE players
       SET coins = MAX(0, coins - ?),
           trophies = MAX(0, trophies + ?),
           shield_until = ?,
           updated_at = ?
       WHERE id = ?`,
    ).bind(
      defenderCoinsLoss,
      defenderTrophyDelta,
      defenderNewShieldUntil,
      nowMs,
      targetPlayerId,
    ),

    c.env.DB.prepare(
      `INSERT INTO pvp_logs
        (id, attacker_id, defender_id, won, coins_stolen, trophies_delta, attacker_power, defender_power, summary_ar, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      raidId,
      attackerId,
      targetPlayerId,
      won ? 1 : 0,
      lootCoins,
      trophiesDelta,
      attackerPower,
      defenderPower,
      summaryAr,
      nowMs,
    ),
  ];

  const batchRes = await c.env.DB.batch(statements);
  if ((batchRes[0]?.meta?.changes ?? 0) !== 1) {
    return c.json(
      {
        ok: false as const,
        error: 'Concurrent state update during raid; please retry',
        code: 'STATE_CONFLICT',
        messageAr: 'حدث تعارض أثناء التحدي، حاول مرة أخرى.',
      },
      409,
    );
  }

  const refreshed = await loadAndAutoCompletePlayer(c.env, attackerId, { nowMs });
  if (!refreshed) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  const state = await buildGameStatePayload(c.env, refreshed, { allowSpawnEvent: false });
  const response: PvpRaidResponse = {
    ok: true,
    raidId,
    won,
    attackerPower,
    defenderPower,
    lootCoins,
    trophiesDelta,
    summaryAr,
    tacticalBonusApplied,
    ...(tacticsApplied.length > 0 ? { tacticsApplied } : {}),
    stakeCoins,
    stakeReturned,
    rounds,
    state,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// GET /api/leaderboard (Top 50 Players + Governorate Clan Wars)
// -----------------------------------------------------------------------------
export const leaderboardRoutes = new Hono<AppEnv>();
leaderboardRoutes.use('*', optionalAuth);

leaderboardRoutes.get('/', async (c) => {
  const nowMs = Date.now();
  const optionalPlayerId = c.get('optionalPlayerId');

  const topPlayersRes = await c.env.DB.prepare(
    `SELECT id, username, governorate, hq_level, trophies, esports_power, vibe, vip_badge
     FROM players
     ORDER BY trophies DESC, esports_power DESC, created_at ASC
     LIMIT 50`,
  ).all<{
    id: string;
    username: string;
    governorate: GovernorateId;
    hq_level: number;
    trophies: number;
    esports_power: number;
    vibe: number;
    vip_badge: number;
  }>();

  const topPlayers: LeaderboardPlayerEntry[] = (topPlayersRes.results ?? []).map((row, idx) => ({
    rank: idx + 1,
    playerId: row.id,
    username: row.username,
    governorate: row.governorate,
    hqLevel: Math.max(1, Math.min(5, row.hq_level)) as StationLevel,
    trophies: row.trophies,
    esportsPower: row.esports_power,
    vibe: row.vibe,
    vipGoldBadge: row.vip_badge === 1,
  }));

  const govRes = await c.env.DB.prepare(
    `SELECT
       g.governorate AS governorate,
       SUM(g.trophies) AS total_trophies,
       COUNT(*) AS player_count,
       (
         SELECT p2.username
         FROM players p2
         WHERE p2.governorate = g.governorate
         ORDER BY p2.trophies DESC, p2.esports_power DESC
         LIMIT 1
       ) AS top_player_username
     FROM players g
     GROUP BY g.governorate
     ORDER BY total_trophies DESC, player_count DESC`,
  ).all<{
    governorate: GovernorateId;
    total_trophies: number;
    player_count: number;
    top_player_username: string;
  }>();

  const topGovernorates: LeaderboardGovernorateEntry[] = (govRes.results ?? []).map((row, idx) => ({
    rank: idx + 1,
    governorate: row.governorate,
    totalTrophies: row.total_trophies,
    playerCount: row.player_count,
    topPlayerUsername: row.top_player_username || '—',
  }));

  let myRank: number | null = null;
  if (optionalPlayerId) {
    const inTop = topPlayers.find((p) => p.playerId === optionalPlayerId);
    if (inTop) {
      myRank = inTop.rank;
    } else {
      const me = await c.env.DB.prepare(
        'SELECT trophies, esports_power FROM players WHERE id = ?',
      )
        .bind(optionalPlayerId)
        .first<{ trophies: number; esports_power: number }>();

      if (me) {
        const higher = await c.env.DB.prepare(
          `SELECT COUNT(*) AS cnt FROM players
           WHERE trophies > ? OR (trophies = ? AND esports_power > ?)`,
        )
          .bind(me.trophies, me.trophies, me.esports_power)
          .first<{ cnt: number }>();
        myRank = (higher?.cnt ?? 0) + 1;
      }
    }
  }

  const response: LeaderboardResponse = {
    ok: true,
    topPlayers,
    topGovernorates,
    myRank,
    serverTime: new Date(nowMs).toISOString(),
  };
  return c.json(response, 200);
});
