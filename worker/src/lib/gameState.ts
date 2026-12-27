// =============================================================================
// Server-Authoritative Game State Loader, Auto-Completer & Live Event Engine
// =============================================================================

import {
  BILL_INTERVAL_MS,
  LIVE_EVENT_CONFIGS,
  MAX_ACTIVE_ACCRUAL_WINDOW_MS,
  computeEmpireStats,
  computePendingCoins,
  computeUtilityBill,
} from '@shared/gameConfig';
import type {
  ActiveGameEvent,
  ComputedEmpireStats,
  GameEventType,
  GameStatePayload,
  GovernorateId,
  PlacedStation,
  PlayerProfile,
  StationLevel,
  StationStatus,
  StationType,
  UtilityBill,
} from '@shared/types';
import type { Env } from '../env.js';

export interface PlayerRow {
  id: string;
  email: string;
  phone: string;
  username: string;
  governorate: GovernorateId;
  coins: number;
  gems: number;
  trophies: number;
  xp: number;
  vibe: number;
  esports_power: number;
  hq_level: number;
  builders_total: number;
  instant_speedups: number;
  vip_until: number | null;
  neon_theme: number;
  vip_badge: number;
  shield_until: number | null;
  total_raids_won: number;
  total_raids_lost: number;
  last_raid_at: number | null;
  daily_raids_date: string | null;
  daily_raids_count: number;
  last_event_resolved_at: number | null;
  last_collected_at: number;
  next_bill_due_at?: number | null;
  unpaid_bill_total?: number;
  unpaid_bill_json?: string | null;
  state_version: number;
  is_bot: number;
  is_admin: number;
  created_at: number;
  updated_at: number;
}

export interface StationRow {
  id: string;
  player_id: string;
  type: StationType;
  level: number;
  target_level: number;
  status: StationStatus;
  grid_x: number;
  grid_y: number;
  upgrade_completes_at: number | null;
  created_at: number;
}

export interface PlayerEventRow {
  id: string;
  player_id: string;
  type: GameEventType;
  title_ar: string;
  description_ar: string;
  starts_at: number;
  ends_at: number;
  reward_coins: number;
  reward_gems: number;
  resolved: number;
  resolved_at: number | null;
  created_at: number;
}

export function msToIso(ms: number | null | undefined): string | null {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function mapPlayerRow(row: PlayerRow): PlayerProfile {
  return {
    id: row.id,
    email: row.email,
    phone: row.phone,
    username: row.username,
    governorate: row.governorate,
    coins: row.coins,
    gems: row.gems,
    trophies: row.trophies,
    xp: row.xp,
    hqLevel: Math.max(1, Math.min(5, row.hq_level)) as StationLevel,
    builderSlots: row.builders_total,
    vipUntil: msToIso(row.vip_until),
    vipGoldBadge: row.vip_badge === 1,
    neonThemeUnlocked: row.neon_theme === 1,
    instantSpeedups: row.instant_speedups,
    shieldUntil: msToIso(row.shield_until),
    totalRaidsWon: row.total_raids_won,
    totalRaidsLost: row.total_raids_lost,
    lastCollectedAt: new Date(row.last_collected_at).toISOString(),
    createdAt: new Date(row.created_at).toISOString(),
    isAdmin: row.is_admin === 1,
  };
}

export function mapStationRow(row: StationRow): PlacedStation {
  return {
    id: row.id,
    playerId: row.player_id,
    type: row.type,
    level: Math.max(1, Math.min(5, row.level)) as StationLevel,
    x: row.grid_x,
    y: row.grid_y,
    status: row.status,
    targetLevel: Math.max(1, Math.min(5, row.target_level)) as StationLevel,
    upgradeEndsAt: msToIso(row.upgrade_completes_at),
    createdAt: new Date(row.created_at).toISOString(),
  };
}

export function mapEventRow(row: PlayerEventRow): ActiveGameEvent {
  return {
    id: row.id,
    type: row.type,
    titleAr: row.title_ar,
    descriptionAr: row.description_ar,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    rewardCoins: row.reward_coins,
    rewardGems: row.reward_gems,
    resolved: row.resolved === 1,
  };
}

export async function getActiveCustomerFight(
  env: Env,
  playerId: string,
  nowMs: number = Date.now(),
): Promise<PlayerEventRow | null> {
  const row = await env.DB.prepare(
    `SELECT * FROM player_events
     WHERE player_id = ? AND type = 'customer_fight' AND resolved = 0 AND ends_at > ?
     ORDER BY created_at DESC LIMIT 1`,
  )
    .bind(playerId, nowMs)
    .first<PlayerEventRow>();

  return row ?? null;
}

export interface SyncedPlayerContext {
  playerRow: PlayerRow;
  stationRows: StationRow[];
  stations: PlacedStation[];
  computed: ComputedEmpireStats;
  pendingCoins: number;
  activeFight: PlayerEventRow | null;
  unpaidBill: UtilityBill | null;
  nextBillDueAt: string | null;
  businessPaused: boolean;
  nowMs: number;
}

/**
 * Loads player + stations, auto-completes any station whose upgrade_completes_at <= nowMs,
 * and keeps derived player columns (hq_level, vibe, esports_power, xp) synchronized.
 */
export async function loadAndAutoCompletePlayer(
  env: Env,
  playerId: string,
  options: { skipStationId?: string; nowMs?: number } = {},
): Promise<SyncedPlayerContext | null> {
  const nowMs = options.nowMs ?? Date.now();

  const playerRow = await env.DB.prepare('SELECT * FROM players WHERE id = ?')
    .bind(playerId)
    .first<PlayerRow>();

  if (!playerRow) return null;

  const [stationsRes, activeFight] = await Promise.all([
    env.DB.prepare('SELECT * FROM stations WHERE player_id = ? ORDER BY created_at ASC')
      .bind(playerId)
      .all<StationRow>(),
    getActiveCustomerFight(env, playerId, nowMs),
  ]);

  const stationRows = stationsRes.results ?? [];

  const statements: D1PreparedStatement[] = [];
  let xpGain = 0;

  for (const st of stationRows) {
    if (options.skipStationId && st.id === options.skipStationId) continue;
    if (
      (st.status === 'building' || st.status === 'upgrading') &&
      st.upgrade_completes_at !== null &&
      st.upgrade_completes_at <= nowMs
    ) {
      const completedLevel = Math.max(1, Math.min(5, st.target_level)) as StationLevel;
      st.level = completedLevel;
      st.status = 'active';
      st.upgrade_completes_at = null;
      xpGain += completedLevel * 25;

      statements.push(
        env.DB.prepare(
          `UPDATE stations
           SET level = ?, status = 'active', upgrade_completes_at = NULL
           WHERE id = ? AND player_id = ?`,
        ).bind(completedLevel, st.id, playerId),
      );
    }
  }

  const mappedStations = stationRows.map(mapStationRow);
  const vipUntilIso = msToIso(playerRow.vip_until);
  const computed = computeEmpireStats(mappedStations, playerRow.builders_total, vipUntilIso, nowMs);

  const needsPlayerSync =
    xpGain > 0 ||
    playerRow.hq_level !== computed.hqLevel ||
    playerRow.vibe !== computed.vibe ||
    playerRow.esports_power !== computed.esportsPower;

  if (needsPlayerSync) {
    playerRow.xp += xpGain;
    playerRow.hq_level = computed.hqLevel;
    playerRow.vibe = computed.vibe;
    playerRow.esports_power = computed.esportsPower;
    playerRow.updated_at = nowMs;

    statements.push(
      env.DB.prepare(
        `UPDATE players
         SET hq_level = ?, vibe = ?, esports_power = ?, xp = xp + ?, updated_at = ?
         WHERE id = ?`,
      ).bind(computed.hqLevel, computed.vibe, computed.esportsPower, xpGain, nowMs, playerId),
    );
  }

  if (statements.length > 0) {
    await env.DB.batch(statements);
  }

  // 1. Active-play-only enforcement: if player was offline/asleep (> 2 min), reset last_collected_at so 0 offline coins accrue
  const extraUpdates: D1PreparedStatement[] = [];
  if (playerRow.is_bot === 0 && nowMs - playerRow.last_collected_at > MAX_ACTIVE_ACCRUAL_WINDOW_MS) {
    playerRow.last_collected_at = nowMs;
    extraUpdates.push(
      env.DB.prepare('UPDATE players SET last_collected_at = ?, updated_at = ? WHERE id = ?')
        .bind(nowMs, nowMs, playerId),
    );
  }

  // 2. Realistic Landlord Rent & Utilities Bill lifecycle (non-bot players only)
  let unpaidBill: UtilityBill | null = null;
  if (playerRow.is_bot === 0) {
    if ((playerRow.unpaid_bill_total ?? 0) > 0 && playerRow.unpaid_bill_json) {
      try {
        unpaidBill = JSON.parse(playerRow.unpaid_bill_json) as UtilityBill;
      } catch {
        unpaidBill = computeUtilityBill(computed.hqLevel, mappedStations, nowMs, playerRow.coins);
      }
    } else if (playerRow.next_bill_due_at == null) {
      const firstDue = nowMs + BILL_INTERVAL_MS;
      playerRow.next_bill_due_at = firstDue;
      extraUpdates.push(
        env.DB.prepare('UPDATE players SET next_bill_due_at = ? WHERE id = ?')
          .bind(firstDue, playerId),
      );
    } else if (nowMs >= playerRow.next_bill_due_at) {
      unpaidBill = computeUtilityBill(computed.hqLevel, mappedStations, nowMs, playerRow.coins);
      playerRow.unpaid_bill_total = unpaidBill.total;
      playerRow.unpaid_bill_json = JSON.stringify(unpaidBill);
      extraUpdates.push(
        env.DB.prepare(
          'UPDATE players SET unpaid_bill_total = ?, unpaid_bill_json = ?, updated_at = ? WHERE id = ?',
        ).bind(unpaidBill.total, playerRow.unpaid_bill_json, nowMs, playerId),
      );
    }
  }

  if (extraUpdates.length > 0) {
    await env.DB.batch(extraUpdates);
  }

  // When a customer fight OR unpaid landlord bill is active, passive income accrual pauses
  const businessPaused = Boolean(activeFight || unpaidBill);
  const accrualCutoffMs = activeFight ? Math.min(nowMs, activeFight.starts_at) : nowMs;
  const pendingCoins = unpaidBill
    ? 0
    : computePendingCoins(
        computed.coinsPerMin,
        computed.registerCap,
        new Date(playerRow.last_collected_at).toISOString(),
        computed.isVipActive,
        accrualCutoffMs,
      );

  const nextBillDueAt =
    playerRow.next_bill_due_at != null ? new Date(playerRow.next_bill_due_at).toISOString() : null;

  return {
    playerRow,
    stationRows,
    stations: mappedStations,
    computed,
    pendingCoins,
    activeFight,
    unpaidBill,
    nextBillDueAt,
    businessPaused,
    nowMs,
  };
}

const EVENT_COOLDOWN_MS = 90_000; // 90 seconds between live event spawns
const EVENT_DURATION_MS = 120_000; // 2 minutes to react to a live event

/**
 * Returns an active unresolved event for the player, or spawns a new eligible Egyptian
 * live event (Power Cut, Match Rush, VIP Visit, Internet Drop) when off cooldown.
 */
export async function getOrSpawnActiveEvent(
  env: Env,
  ctx: SyncedPlayerContext,
  allowSpawn: boolean = true,
): Promise<ActiveGameEvent | null> {
  const { playerRow, computed, nowMs } = ctx;

  // 1. Check for an existing active unresolved event
  const activeRow = await env.DB.prepare(
    `SELECT * FROM player_events
     WHERE player_id = ? AND resolved = 0 AND ends_at > ?
     ORDER BY created_at DESC LIMIT 1`,
  )
    .bind(playerRow.id, nowMs)
    .first<PlayerEventRow>();

  if (activeRow) {
    return mapEventRow(activeRow);
  }

  if (!allowSpawn || playerRow.is_bot === 1) return null;

  // 2. Enforce server-side cooldown since last event creation or resolution
  const lastRow = await env.DB.prepare(
    `SELECT created_at, resolved_at FROM player_events
     WHERE player_id = ?
     ORDER BY created_at DESC LIMIT 1`,
  )
    .bind(playerRow.id)
    .first<{ created_at: number; resolved_at: number | null }>();

  const lastActivity = Math.max(
    lastRow?.created_at ?? 0,
    lastRow?.resolved_at ?? 0,
    playerRow.last_event_resolved_at ?? 0,
  );

  if (lastActivity > 0 && nowMs - lastActivity < EVENT_COOLDOWN_MS) {
    return null;
  }

  // 3. Pick a themed Egyptian live event (including Customer Fight!)
  const candidates: Array<{
    type: GameEventType;
    titleAr: string;
    descriptionAr: string;
    rewardCoins: number;
    rewardGems: number;
  }> = [
    {
      type: 'power_cut',
      titleAr: LIVE_EVENT_CONFIGS.power_cut.titleAr,
      descriptionAr: LIVE_EVENT_CONFIGS.power_cut.descriptionAr,
      rewardCoins: Math.max(
        LIVE_EVENT_CONFIGS.power_cut.minRewardCoins,
        Math.round(computed.coinsPerMin * LIVE_EVENT_CONFIGS.power_cut.incomeMultiplier),
      ),
      rewardGems: computed.powerCutShieldPct >= 30 ? 1 : 0,
    },
    {
      type: 'match_rush',
      titleAr: LIVE_EVENT_CONFIGS.match_rush.titleAr,
      descriptionAr: LIVE_EVENT_CONFIGS.match_rush.descriptionAr,
      rewardCoins: Math.max(
        LIVE_EVENT_CONFIGS.match_rush.minRewardCoins,
        Math.round(computed.coinsPerMin * LIVE_EVENT_CONFIGS.match_rush.incomeMultiplier),
      ),
      rewardGems: computed.hqLevel >= 2 ? 1 : 0,
    },
    {
      type: 'vip_visit',
      titleAr: LIVE_EVENT_CONFIGS.vip_visit.titleAr,
      descriptionAr: LIVE_EVENT_CONFIGS.vip_visit.descriptionAr,
      rewardCoins: Math.max(
        LIVE_EVENT_CONFIGS.vip_visit.minRewardCoins,
        Math.round(computed.coinsPerMin * LIVE_EVENT_CONFIGS.vip_visit.incomeMultiplier),
      ),
      rewardGems: LIVE_EVENT_CONFIGS.vip_visit.baseRewardGems,
    },
    {
      type: 'internet_drop',
      titleAr: LIVE_EVENT_CONFIGS.internet_drop.titleAr,
      descriptionAr: LIVE_EVENT_CONFIGS.internet_drop.descriptionAr,
      rewardCoins: Math.max(
        LIVE_EVENT_CONFIGS.internet_drop.minRewardCoins,
        Math.round(computed.coinsPerMin * LIVE_EVENT_CONFIGS.internet_drop.incomeMultiplier),
      ),
      rewardGems: LIVE_EVENT_CONFIGS.internet_drop.baseRewardGems,
    },
    {
      type: 'customer_fight',
      titleAr: LIVE_EVENT_CONFIGS.customer_fight.titleAr,
      descriptionAr: LIVE_EVENT_CONFIGS.customer_fight.descriptionAr,
      rewardCoins: Math.max(
        LIVE_EVENT_CONFIGS.customer_fight.minRewardCoins,
        Math.round(computed.coinsPerMin * LIVE_EVENT_CONFIGS.customer_fight.incomeMultiplier),
      ),
      rewardGems: LIVE_EVENT_CONFIGS.customer_fight.baseRewardGems,
    },
  ];

  const randByte = new Uint8Array(1);
  crypto.getRandomValues(randByte);
  const picked = candidates[randByte[0] % candidates.length];

  const eventId = `evt_${crypto.randomUUID()}`;
  const startsAt = nowMs;
  const endsAt = nowMs + EVENT_DURATION_MS;

  await env.DB.prepare(
    `INSERT INTO player_events
      (id, player_id, type, title_ar, description_ar, starts_at, ends_at, reward_coins, reward_gems, resolved, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  )
    .bind(
      eventId,
      playerRow.id,
      picked.type,
      picked.titleAr,
      picked.descriptionAr,
      startsAt,
      endsAt,
      picked.rewardCoins,
      picked.rewardGems,
      nowMs,
    )
    .run();

  return {
    id: eventId,
    type: picked.type,
    titleAr: picked.titleAr,
    descriptionAr: picked.descriptionAr,
    startsAt: new Date(startsAt).toISOString(),
    endsAt: new Date(endsAt).toISOString(),
    rewardCoins: picked.rewardCoins,
    rewardGems: picked.rewardGems,
    resolved: false,
  };
}

export async function buildGameStatePayload(
  env: Env,
  ctx: SyncedPlayerContext,
  options: { allowSpawnEvent?: boolean } = {},
): Promise<GameStatePayload> {
  const activeEvent = await getOrSpawnActiveEvent(env, ctx, options.allowSpawnEvent ?? false);
  const businessPaused = Boolean(
    ctx.businessPaused ||
      (activeEvent && !activeEvent.resolved && activeEvent.type === 'customer_fight'),
  );

  let lastIncomingRaid: GameStatePayload['lastIncomingRaid'] = null;
  try {
    const cutoffMs = ctx.nowMs - 48 * 3600_000;
    const row = await env.DB.prepare(
      `SELECT l.id AS raid_id,
              l.attacker_id,
              l.coins_stolen,
              l.attacker_power,
              l.created_at,
              p.username AS attacker_username,
              p.governorate AS attacker_governorate,
              p.trophies AS attacker_trophies,
              COALESCE((SELECT MAX(s.level) FROM stations s WHERE s.player_id = p.id AND s.type = 'cafe_hq'), 1) AS attacker_hq_level
       FROM pvp_logs l
       JOIN players p ON p.id = l.attacker_id
       WHERE l.defender_id = ? AND l.won = 1 AND l.created_at >= ?
       ORDER BY l.created_at DESC
       LIMIT 1`,
    )
      .bind(ctx.playerRow.id, cutoffMs)
      .first<{
        raid_id: string;
        attacker_id: string;
        coins_stolen: number;
        attacker_power: number;
        created_at: number;
        attacker_username: string;
        attacker_governorate: string;
        attacker_trophies: number;
        attacker_hq_level: number;
      }>();

    if (row) {
      lastIncomingRaid = {
        raidId: row.raid_id,
        attackerId: row.attacker_id,
        attackerUsername: row.attacker_username,
        attackerGovernorate: row.attacker_governorate as GameStatePayload['player']['governorate'],
        attackerTrophies: Math.floor(row.attacker_trophies ?? 100),
        attackerHqLevel: Math.max(1, Math.min(5, Math.floor(row.attacker_hq_level ?? 1))) as 1 | 2 | 3 | 4 | 5,
        attackerPower: Math.floor(row.attacker_power ?? 100),
        coinsLost: Math.floor(row.coins_stolen ?? 0),
        createdAt: new Date(row.created_at).toISOString(),
      };
    }
  } catch {
    // Non-fatal: omit incoming raid banner if query fails
  }

  return {
    player: mapPlayerRow(ctx.playerRow),
    stations: ctx.stations,
    computed: ctx.computed,
    pendingCoins: ctx.pendingCoins,
    activeEvent,
    unpaidBill: ctx.unpaidBill,
    nextBillDueAt: ctx.nextBillDueAt,
    businessPaused,
    lastIncomingRaid,
    serverTime: new Date(ctx.nowMs).toISOString(),
  };
}
