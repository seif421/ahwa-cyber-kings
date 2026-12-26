-- =============================================================================
-- Migration 0003: Allow 'customer_fight' live event in player_events
-- Safe SQLite/D1 table rebuild updating the CHECK constraint on player_events.type
-- =============================================================================

PRAGMA foreign_keys = OFF;

CREATE TABLE player_events_new (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('power_cut', 'match_rush', 'vip_visit', 'internet_drop', 'customer_fight')),
  title_ar TEXT NOT NULL,
  description_ar TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  reward_coins INTEGER NOT NULL DEFAULT 0,
  reward_gems INTEGER NOT NULL DEFAULT 0,
  resolved INTEGER NOT NULL DEFAULT 0,
  resolved_at INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

INSERT INTO player_events_new (
  id,
  player_id,
  type,
  title_ar,
  description_ar,
  starts_at,
  ends_at,
  reward_coins,
  reward_gems,
  resolved,
  resolved_at,
  created_at
)
SELECT
  id,
  player_id,
  type,
  title_ar,
  description_ar,
  starts_at,
  ends_at,
  reward_coins,
  reward_gems,
  resolved,
  resolved_at,
  created_at
FROM player_events;

DROP TABLE player_events;

ALTER TABLE player_events_new RENAME TO player_events;

CREATE INDEX IF NOT EXISTS idx_player_events_lookup
  ON player_events (player_id, resolved, ends_at DESC);

PRAGMA foreign_keys = ON;
