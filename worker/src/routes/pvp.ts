// =============================================================================
// PvP Cyber Challenge & Governorate Clan Wars Leaderboard Routes
//   GET  /api/pvp/targets
//   POST /api/pvp/raid
//   GET  /api/leaderboard
// =============================================================================

import { PVP_CONFIG } from '@shared/gameConfig';
import type {
  GovernorateId,
  LeaderboardGovernorateEntry,
  LeaderboardPlayerEntry,
  LeaderboardResponse,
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

  const targets: PvpTarget[] = rows.map((r) => {
    const hqLevel = Math.max(1, Math.min(5, r.hq_level)) as StationLevel;
    const totalPower = Math.round(r.esports_power * 1.2 + r.vibe * 0.6 + hqLevel * 25);
    const estimatedLootCoins = Math.min(
      PVP_CONFIG.maxLootCoins,
      Math.max(PVP_CONFIG.minLootCoins, Math.floor(r.coins * 0.2)),
    );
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

  // Server-authoritative 3-round battle calculation
  const atkBase = computeStrategyScore(
    attackerCtx.computed.esportsPower,
    attackerCtx.computed.vibe,
    attackerCtx.computed.hqLevel,
    strategy,
  );
  const defBase = computeStrategyScore(
    defenderCtx.computed.esportsPower,
    defenderCtx.computed.vibe,
    defenderCtx.computed.hqLevel,
    'balanced',
  );

  const tacticalMult = 1 + tacticalBonusApplied;

  // Round 1: Esports PC & PS5 Showdown
  const r1Atk = Math.round((attackerCtx.computed.esportsPower + 20) * tacticalMult * randomFactor(0.9, 1.12));
  const r1Def = Math.round((defenderCtx.computed.esportsPower + 20) * randomFactor(0.9, 1.12));
  const r1Won = r1Atk >= r1Def;

  // Round 2: Ahwa Vibe & Shisha Crowd Buff
  const r2Atk = Math.round((attackerCtx.computed.vibe + 15) * tacticalMult * randomFactor(0.9, 1.12));
  const r2Def = Math.round((defenderCtx.computed.vibe + 15) * randomFactor(0.9, 1.12));
  const r2Won = r2Atk >= r2Def;

  // Round 3: Final Clutch (Combined Power + Strategy + Fair RNG)
  const r3Atk = Math.round(atkBase * tacticalMult * randomFactor(0.92, 1.10));
  const r3Def = Math.round(defBase * randomFactor(0.92, 1.10));
  const r3Won = r3Atk >= r3Def;

  const roundsWon = (r1Won ? 1 : 0) + (r2Won ? 1 : 0) + (r3Won ? 1 : 0);
  const attackerPower = Math.round(atkBase * tacticalMult * randomFactor(0.95, 1.05));
  const defenderPower = Math.round(defBase * randomFactor(0.95, 1.05));
  const won = roundsWon >= 2;

  // Compute loot & trophies
  let lootCoins = 0;
  let trophiesDelta = 0;
  let defenderCoinsLoss = 0;
  let defenderTrophyDelta = 0;
  let defenderNewShieldUntil: number | null = defenderCtx.playerRow.shield_until;

  if (won) {
    const raidablePool = defenderCtx.playerRow.coins + defenderCtx.pendingCoins;
    lootCoins = Math.min(
      PVP_CONFIG.maxLootCoins,
      Math.max(PVP_CONFIG.minLootCoins, Math.floor(raidablePool * 0.2)),
    );
    const trophyDiff = defenderCtx.playerRow.trophies - attackerCtx.playerRow.trophies;
    trophiesDelta = Math.max(
      10,
      Math.min(40, PVP_CONFIG.winTrophiesBase + Math.round(trophyDiff / 25)),
    );
    defenderTrophyDelta = -Math.floor(trophiesDelta * 0.5);

    if (defenderCtx.playerRow.is_bot === 0) {
      defenderCoinsLoss = Math.min(defenderCtx.playerRow.coins, lootCoins);
      defenderNewShieldUntil = nowMs + PVP_CONFIG.shieldDurationAfterLossSec * 1000;
    } else {
      // Short 5-minute shield for NPC cafés so players see varied targets while keeping NPCs healthy
      defenderCoinsLoss = 0;
      defenderNewShieldUntil = nowMs + 300_000;
    }
  } else {
    lootCoins = 0;
    const trophyDiff = attackerCtx.playerRow.trophies - defenderCtx.playerRow.trophies;
    trophiesDelta = Math.max(
      -25,
      Math.min(-5, PVP_CONFIG.lossTrophiesBase - Math.round(Math.max(0, trophyDiff) / 40)),
    );
    defenderTrophyDelta = 8;
  }

  const defName = defenderCtx.playerRow.username;
  const strategyLabelAr =
    strategy === 'esports_rush'
      ? 'هجوم فريمات (Esports Rush)'
      : strategy === 'ahwa_charm'
        ? 'سحر القهوة والمزاج (Ahwa Charm)'
        : 'خطة متوازنة';

  const tacticalPct = Math.round(tacticalBonusApplied * 100);
  const tacticalSummaryLine =
    tacticalPct !== 0
      ? `🎯 تأثير قراراتك التكتيكية: ${tacticalPct > 0 ? `+${tacticalPct}%` : `${tacticalPct}%`} قوة إضافية في الجولات`
      : null;

  const summaryLines = [
    `⚔️ خطة التحدي: ${strategyLabelAr} ضد "${defName}"`,
    ...(tacticalSummaryLine ? [tacticalSummaryLine] : []),
    `🖥️ الجولة 1 (تحدي الأجهزة والفريمات): ${r1Won ? 'فوز فريقك!' : `تقدم ${defName}`} (${r1Atk} مقابل ${r1Def})`,
    `☕ الجولة 2 (مزاج القهوة والجمهور): ${r2Won ? 'جمهورك ولّع المكان!' : `تفوق ${defName}`} (${r2Atk} مقابل ${r2Def})`,
    `🏆 الجولة 3 (الجولة الحاسمة): ${r3Won ? 'كلتش عالمي لفريقك!' : `حسمها ${defName}`} (${r3Atk} مقابل ${r3Def})`,
    won
      ? `🎉 انتصار ساحق (${roundsWon}/3)! كسبت ${lootCoins} جنيه و +${trophiesDelta} كأس!`
      : `😤 هزيمة شريفة (${roundsWon}/3)! طوّر أجهزة السايبر والقهوة وارجع للانتقام (${trophiesDelta} كأس).`,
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
       SET coins = coins + ?,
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
      lootCoins,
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
