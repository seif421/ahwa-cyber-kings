-- =============================================================================
-- "قهوة وسايبر" (Ahwa & Cyber Kings) — Initial D1 Schema & NPC Rival Seed Data
-- =============================================================================

PRAGMA foreign_keys = ON;

-- -----------------------------------------------------------------------------
-- 1. Players Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  phone TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE NOT NULL,
  governorate TEXT NOT NULL,
  coins INTEGER NOT NULL DEFAULT 650,
  gems INTEGER NOT NULL DEFAULT 35,
  trophies INTEGER NOT NULL DEFAULT 100,
  xp INTEGER NOT NULL DEFAULT 0,
  vibe INTEGER NOT NULL DEFAULT 63,
  esports_power INTEGER NOT NULL DEFAULT 52,
  hq_level INTEGER NOT NULL DEFAULT 1,
  builders_total INTEGER NOT NULL DEFAULT 1,
  instant_speedups INTEGER NOT NULL DEFAULT 0,
  vip_until INTEGER,
  neon_theme INTEGER NOT NULL DEFAULT 0,
  vip_badge INTEGER NOT NULL DEFAULT 0,
  shield_until INTEGER,
  total_raids_won INTEGER NOT NULL DEFAULT 0,
  total_raids_lost INTEGER NOT NULL DEFAULT 0,
  last_raid_at INTEGER,
  daily_raids_date TEXT,
  daily_raids_count INTEGER NOT NULL DEFAULT 0,
  last_event_resolved_at INTEGER,
  last_collected_at INTEGER NOT NULL,
  state_version INTEGER NOT NULL DEFAULT 1,
  is_bot INTEGER NOT NULL DEFAULT 0,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_players_trophies ON players (trophies DESC, esports_power DESC);
CREATE INDEX IF NOT EXISTS idx_players_governorate ON players (governorate, trophies DESC);
CREATE INDEX IF NOT EXISTS idx_players_shield ON players (shield_until, trophies);

-- -----------------------------------------------------------------------------
-- 2. OTP Codes Table (Strict 1-Account-Per-Email-and-Phone Verification)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS otp_codes (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  phone TEXT,
  username TEXT,
  governorate TEXT,
  purpose TEXT NOT NULL CHECK (purpose IN ('register', 'login')),
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_otp_email_created ON otp_codes (email, used, created_at DESC);

-- -----------------------------------------------------------------------------
-- 3. Stations Table (16x16 Isometric Grid Placements & Upgrade Timers)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS stations (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  type TEXT NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  target_level INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'building', 'upgrading')),
  grid_x INTEGER NOT NULL,
  grid_y INTEGER NOT NULL,
  upgrade_completes_at INTEGER,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_stations_player ON stations (player_id);

-- -----------------------------------------------------------------------------
-- 4. Player Live Events Table (Rate-Limited Power Cut / Match Rush / VIP Visit)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS player_events (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('power_cut', 'match_rush', 'vip_visit', 'internet_drop')),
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

CREATE INDEX IF NOT EXISTS idx_player_events_lookup ON player_events (player_id, resolved, ends_at DESC);

-- -----------------------------------------------------------------------------
-- 5. Payment Orders Table (InstaPay & Vodafone Cash Manual + Telegram 1-Tap)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payment_orders (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  order_code TEXT UNIQUE NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('instapay', 'vodafone_cash')),
  sku_id TEXT NOT NULL,
  amount_egp INTEGER NOT NULL,
  sender_ref TEXT,
  receipt_r2_key TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment', 'submitted', 'approved', 'rejected')),
  reviewed_by TEXT,
  reviewed_at INTEGER,
  review_note TEXT,
  credit_tx_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_player ON payment_orders (player_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_orders_status ON payment_orders (status, created_at DESC);

-- -----------------------------------------------------------------------------
-- 6. PvP Raid Logs Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pvp_logs (
  id TEXT PRIMARY KEY,
  attacker_id TEXT NOT NULL,
  defender_id TEXT NOT NULL,
  won INTEGER NOT NULL CHECK (won IN (0, 1)),
  coins_stolen INTEGER NOT NULL DEFAULT 0,
  trophies_delta INTEGER NOT NULL DEFAULT 0,
  attacker_power INTEGER NOT NULL DEFAULT 0,
  defender_power INTEGER NOT NULL DEFAULT 0,
  summary_ar TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (attacker_id) REFERENCES players(id) ON DELETE CASCADE,
  FOREIGN KEY (defender_id) REFERENCES players(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pvp_logs_attacker ON pvp_logs (attacker_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pvp_logs_defender ON pvp_logs (defender_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 7. Seed 10 Fun Egyptian NPC Rival Cafes (is_bot = 1)
-- -----------------------------------------------------------------------------
INSERT OR IGNORE INTO players (
  id, email, phone, username, governorate, coins, gems, trophies, xp,
  vibe, esports_power, hq_level, builders_total, instant_speedups,
  vip_until, neon_theme, vip_badge, shield_until,
  total_raids_won, total_raids_lost, last_collected_at, state_version,
  is_bot, is_admin, created_at, updated_at
) VALUES
  ('npc_imbaba_reda', 'npc.reda@ahwacyber.local', '01000000001', 'الأسطى رضا - إمبابة', 'giza', 1200, 20, 85, 120,
   63, 52, 1, 1, 0, NULL, 0, 0, NULL, 3, 2, 1735000000000, 1, 1, 0, 1735000000000, 1735000000000),

  ('npc_shubra_kings', 'npc.shubra@ahwacyber.local', '01000000002', 'قهوة الملوك - شبرا', 'cairo', 2100, 40, 135, 310,
   111, 98, 2, 1, 0, NULL, 0, 0, NULL, 6, 3, 1735000000000, 1, 1, 0, 1735000000000, 1735000000000),

  ('npc_alex_gamers', 'npc.alex@ahwacyber.local', '01100000003', 'إسكندرية جيمرز', 'alexandria', 2800, 55, 185, 480,
   175, 151, 2, 1, 0, NULL, 0, 0, NULL, 9, 4, 1735000000000, 1, 1, 0, 1735000000000, 1735000000000),

  ('npc_tanta_pro', 'npc.tanta@ahwacyber.local', '01200000004', 'طنطا برو', 'tanta', 3400, 60, 235, 620,
   203, 185, 2, 2, 0, NULL, 0, 0, NULL, 12, 5, 1735000000000, 1, 1, 0, 1735000000000, 1735000000000),

  ('npc_giza_knights', 'npc.giza@ahwacyber.local', '01500000005', 'الجيزة نايتس', 'giza', 4800, 80, 310, 890,
   285, 305, 3, 2, 0, NULL, 0, 0, NULL, 17, 6, 1735000000000, 1, 1, 0, 1735000000000, 1735000000000),

  ('npc_mansoura_arena', 'npc.mansoura@ahwacyber.local', '01000000006', 'المنصورة أرينا', 'mansoura', 6200, 110, 385, 1180,
   340, 395, 3, 2, 0, NULL, 1, 0, NULL, 22, 8, 1735000000000, 1, 1, 0, 1735000000000, 1735000000000),

  ('npc_asyut_legends', 'npc.asyut@ahwacyber.local', '01100000007', 'أسيوط ليجندز', 'asyut', 7500, 130, 455, 1450,
   420, 480, 3, 2, 0, NULL, 0, 0, NULL, 28, 9, 1735000000000, 1, 1, 0, 1735000000000, 1735000000000),

  ('npc_maadi_vip', 'npc.maadi@ahwacyber.local', '01200000008', 'سايبر المعادي VIP', 'cairo', 11500, 260, 560, 2100,
   590, 740, 4, 2, 1, NULL, 1, 1, NULL, 38, 10, 1735000000000, 1, 1, 0, 1735000000000, 1735000000000),

  ('npc_portsaid_kings', 'npc.portsaid@ahwacyber.local', '01500000009', 'بورسعيد كينجز', 'port_said', 14000, 300, 645, 2650,
   710, 890, 4, 2, 1, NULL, 1, 1, NULL, 46, 11, 1735000000000, 1, 1, 0, 1735000000000, 1735000000000),

  ('npc_aswan_nile', 'npc.aswan@ahwacyber.local', '01000000010', 'قهوة النيل - أسوان', 'aswan', 19500, 450, 780, 3400,
   980, 1240, 5, 2, 2, NULL, 1, 1, NULL, 59, 12, 1735000000000, 1, 1, 0, 1735000000000, 1735000000000);

-- -----------------------------------------------------------------------------
-- 8. Seed Stations for NPC Rival Cafes (Non-Overlapping Valid Coordinates)
-- -----------------------------------------------------------------------------
INSERT OR IGNORE INTO stations (id, player_id, type, level, target_level, status, grid_x, grid_y, upgrade_completes_at, created_at) VALUES
  -- 1. الأسطى رضا - إمبابة (HQ Lv1)
  ('st_npc_reda_1', 'npc_imbaba_reda', 'cafe_hq', 1, 1, 'active', 7, 4, NULL, 1735000000000),
  ('st_npc_reda_2', 'npc_imbaba_reda', 'tea_bar', 1, 1, 'active', 5, 6, NULL, 1735000000000),
  ('st_npc_reda_3', 'npc_imbaba_reda', 'domino_table', 1, 1, 'active', 4, 8, NULL, 1735000000000),
  ('st_npc_reda_4', 'npc_imbaba_reda', 'gaming_pc', 1, 1, 'active', 9, 6, NULL, 1735000000000),

  -- 2. قهوة الملوك - شبرا (HQ Lv2)
  ('st_npc_shubra_1', 'npc_shubra_kings', 'cafe_hq', 2, 2, 'active', 7, 4, NULL, 1735000000000),
  ('st_npc_shubra_2', 'npc_shubra_kings', 'tea_bar', 2, 2, 'active', 5, 6, NULL, 1735000000000),
  ('st_npc_shubra_3', 'npc_shubra_kings', 'domino_table', 1, 1, 'active', 4, 8, NULL, 1735000000000),
  ('st_npc_shubra_4', 'npc_shubra_kings', 'shisha_station', 1, 1, 'active', 6, 8, NULL, 1735000000000),
  ('st_npc_shubra_5', 'npc_shubra_kings', 'gaming_pc', 2, 2, 'active', 9, 6, NULL, 1735000000000),

  -- 3. إسكندرية جيمرز (HQ Lv2)
  ('st_npc_alex_1', 'npc_alex_gamers', 'cafe_hq', 2, 2, 'active', 7, 4, NULL, 1735000000000),
  ('st_npc_alex_2', 'npc_alex_gamers', 'tea_bar', 2, 2, 'active', 5, 6, NULL, 1735000000000),
  ('st_npc_alex_3', 'npc_alex_gamers', 'domino_table', 2, 2, 'active', 4, 8, NULL, 1735000000000),
  ('st_npc_alex_4', 'npc_alex_gamers', 'shisha_station', 2, 2, 'active', 6, 8, NULL, 1735000000000),
  ('st_npc_alex_5', 'npc_alex_gamers', 'gaming_pc', 2, 2, 'active', 9, 6, NULL, 1735000000000),
  ('st_npc_alex_6', 'npc_alex_gamers', 'ps5_booth', 1, 1, 'active', 9, 8, NULL, 1735000000000),

  -- 4. طنطا برو (HQ Lv2)
  ('st_npc_tanta_1', 'npc_tanta_pro', 'cafe_hq', 2, 2, 'active', 7, 4, NULL, 1735000000000),
  ('st_npc_tanta_2', 'npc_tanta_pro', 'tea_bar', 2, 2, 'active', 5, 6, NULL, 1735000000000),
  ('st_npc_tanta_3', 'npc_tanta_pro', 'domino_table', 2, 2, 'active', 4, 8, NULL, 1735000000000),
  ('st_npc_tanta_4', 'npc_tanta_pro', 'shisha_station', 2, 2, 'active', 6, 8, NULL, 1735000000000),
  ('st_npc_tanta_5', 'npc_tanta_pro', 'match_tv', 1, 1, 'active', 4, 4, NULL, 1735000000000),
  ('st_npc_tanta_6', 'npc_tanta_pro', 'gaming_pc', 2, 2, 'active', 9, 6, NULL, 1735000000000),
  ('st_npc_tanta_7', 'npc_tanta_pro', 'ps5_booth', 2, 2, 'active', 9, 8, NULL, 1735000000000),

  -- 5. الجيزة نايتس (HQ Lv3)
  ('st_npc_giza_1', 'npc_giza_knights', 'cafe_hq', 3, 3, 'active', 7, 4, NULL, 1735000000000),
  ('st_npc_giza_2', 'npc_giza_knights', 'tea_bar', 2, 2, 'active', 5, 6, NULL, 1735000000000),
  ('st_npc_giza_3', 'npc_giza_knights', 'domino_table', 2, 2, 'active', 4, 8, NULL, 1735000000000),
  ('st_npc_giza_4', 'npc_giza_knights', 'shisha_station', 2, 2, 'active', 6, 8, NULL, 1735000000000),
  ('st_npc_giza_5', 'npc_giza_knights', 'match_tv', 2, 2, 'active', 4, 4, NULL, 1735000000000),
  ('st_npc_giza_6', 'npc_giza_knights', 'gaming_pc', 3, 3, 'active', 9, 6, NULL, 1735000000000),
  ('st_npc_giza_7', 'npc_giza_knights', 'ps5_booth', 2, 2, 'active', 9, 8, NULL, 1735000000000),
  ('st_npc_giza_8', 'npc_giza_knights', 'fiber_router', 2, 2, 'active', 11, 6, NULL, 1735000000000),

  -- 6. المنصورة أرينا (HQ Lv3)
  ('st_npc_mansoura_1', 'npc_mansoura_arena', 'cafe_hq', 3, 3, 'active', 7, 4, NULL, 1735000000000),
  ('st_npc_mansoura_2', 'npc_mansoura_arena', 'tea_bar', 3, 3, 'active', 5, 6, NULL, 1735000000000),
  ('st_npc_mansoura_3', 'npc_mansoura_arena', 'domino_table', 2, 2, 'active', 4, 8, NULL, 1735000000000),
  ('st_npc_mansoura_4', 'npc_mansoura_arena', 'shisha_station', 3, 3, 'active', 6, 8, NULL, 1735000000000),
  ('st_npc_mansoura_5', 'npc_mansoura_arena', 'match_tv', 2, 2, 'active', 4, 4, NULL, 1735000000000),
  ('st_npc_mansoura_6', 'npc_mansoura_arena', 'gaming_pc', 3, 3, 'active', 9, 6, NULL, 1735000000000),
  ('st_npc_mansoura_7', 'npc_mansoura_arena', 'ps5_booth', 3, 3, 'active', 9, 8, NULL, 1735000000000),
  ('st_npc_mansoura_8', 'npc_mansoura_arena', 'fiber_router', 2, 2, 'active', 11, 6, NULL, 1735000000000),
  ('st_npc_mansoura_9', 'npc_mansoura_arena', 'ac_generator', 2, 2, 'active', 10, 4, NULL, 1735000000000),

  -- 7. أسيوط ليجندز (HQ Lv3)
  ('st_npc_asyut_1', 'npc_asyut_legends', 'cafe_hq', 3, 3, 'active', 7, 4, NULL, 1735000000000),
  ('st_npc_asyut_2', 'npc_asyut_legends', 'tea_bar', 3, 3, 'active', 5, 6, NULL, 1735000000000),
  ('st_npc_asyut_3', 'npc_asyut_legends', 'domino_table', 3, 3, 'active', 4, 8, NULL, 1735000000000),
  ('st_npc_asyut_4', 'npc_asyut_legends', 'shisha_station', 3, 3, 'active', 6, 8, NULL, 1735000000000),
  ('st_npc_asyut_5', 'npc_asyut_legends', 'match_tv', 3, 3, 'active', 4, 4, NULL, 1735000000000),
  ('st_npc_asyut_6', 'npc_asyut_legends', 'gaming_pc', 3, 3, 'active', 9, 6, NULL, 1735000000000),
  ('st_npc_asyut_7', 'npc_asyut_legends', 'gaming_pc', 2, 2, 'active', 9, 10, NULL, 1735000000000),
  ('st_npc_asyut_8', 'npc_asyut_legends', 'ps5_booth', 3, 3, 'active', 9, 8, NULL, 1735000000000),
  ('st_npc_asyut_9', 'npc_asyut_legends', 'fiber_router', 3, 3, 'active', 11, 6, NULL, 1735000000000),
  ('st_npc_asyut_10', 'npc_asyut_legends', 'ac_generator', 2, 2, 'active', 10, 4, NULL, 1735000000000),

  -- 8. سايبر المعادي VIP (HQ Lv4)
  ('st_npc_maadi_1', 'npc_maadi_vip', 'cafe_hq', 4, 4, 'active', 7, 4, NULL, 1735000000000),
  ('st_npc_maadi_2', 'npc_maadi_vip', 'tea_bar', 4, 4, 'active', 5, 6, NULL, 1735000000000),
  ('st_npc_maadi_3', 'npc_maadi_vip', 'domino_table', 3, 3, 'active', 4, 8, NULL, 1735000000000),
  ('st_npc_maadi_4', 'npc_maadi_vip', 'shisha_station', 4, 4, 'active', 6, 8, NULL, 1735000000000),
  ('st_npc_maadi_5', 'npc_maadi_vip', 'match_tv', 3, 3, 'active', 4, 4, NULL, 1735000000000),
  ('st_npc_maadi_6', 'npc_maadi_vip', 'gaming_pc', 4, 4, 'active', 9, 6, NULL, 1735000000000),
  ('st_npc_maadi_7', 'npc_maadi_vip', 'gaming_pc', 3, 3, 'active', 9, 10, NULL, 1735000000000),
  ('st_npc_maadi_8', 'npc_maadi_vip', 'ps5_booth', 4, 4, 'active', 9, 8, NULL, 1735000000000),
  ('st_npc_maadi_9', 'npc_maadi_vip', 'ps5_booth', 3, 3, 'active', 11, 8, NULL, 1735000000000),
  ('st_npc_maadi_10', 'npc_maadi_vip', 'fiber_router', 4, 4, 'active', 11, 6, NULL, 1735000000000),
  ('st_npc_maadi_11', 'npc_maadi_vip', 'ac_generator', 3, 3, 'active', 10, 4, NULL, 1735000000000),

  -- 9. بورسعيد كينجز (HQ Lv4)
  ('st_npc_ps_1', 'npc_portsaid_kings', 'cafe_hq', 4, 4, 'active', 7, 4, NULL, 1735000000000),
  ('st_npc_ps_2', 'npc_portsaid_kings', 'tea_bar', 4, 4, 'active', 5, 6, NULL, 1735000000000),
  ('st_npc_ps_3', 'npc_portsaid_kings', 'domino_table', 4, 4, 'active', 4, 8, NULL, 1735000000000),
  ('st_npc_ps_4', 'npc_portsaid_kings', 'shisha_station', 4, 4, 'active', 6, 8, NULL, 1735000000000),
  ('st_npc_ps_5', 'npc_portsaid_kings', 'shisha_station', 3, 3, 'active', 3, 6, NULL, 1735000000000),
  ('st_npc_ps_6', 'npc_portsaid_kings', 'match_tv', 4, 4, 'active', 4, 4, NULL, 1735000000000),
  ('st_npc_ps_7', 'npc_portsaid_kings', 'gaming_pc', 4, 4, 'active', 9, 6, NULL, 1735000000000),
  ('st_npc_ps_8', 'npc_portsaid_kings', 'gaming_pc', 4, 4, 'active', 9, 10, NULL, 1735000000000),
  ('st_npc_ps_9', 'npc_portsaid_kings', 'ps5_booth', 4, 4, 'active', 9, 8, NULL, 1735000000000),
  ('st_npc_ps_10', 'npc_portsaid_kings', 'ps5_booth', 3, 3, 'active', 11, 8, NULL, 1735000000000),
  ('st_npc_ps_11', 'npc_portsaid_kings', 'fiber_router', 4, 4, 'active', 11, 6, NULL, 1735000000000),
  ('st_npc_ps_12', 'npc_portsaid_kings', 'ac_generator', 4, 4, 'active', 10, 4, NULL, 1735000000000),

  -- 10. قهوة النيل - أسوان (HQ Lv5)
  ('st_npc_aswan_1', 'npc_aswan_nile', 'cafe_hq', 5, 5, 'active', 7, 4, NULL, 1735000000000),
  ('st_npc_aswan_2', 'npc_aswan_nile', 'tea_bar', 5, 5, 'active', 5, 6, NULL, 1735000000000),
  ('st_npc_aswan_3', 'npc_aswan_nile', 'tea_bar', 4, 4, 'active', 2, 4, NULL, 1735000000000),
  ('st_npc_aswan_4', 'npc_aswan_nile', 'domino_table', 5, 5, 'active', 4, 8, NULL, 1735000000000),
  ('st_npc_aswan_5', 'npc_aswan_nile', 'shisha_station', 5, 5, 'active', 6, 8, NULL, 1735000000000),
  ('st_npc_aswan_6', 'npc_aswan_nile', 'shisha_station', 4, 4, 'active', 3, 6, NULL, 1735000000000),
  ('st_npc_aswan_7', 'npc_aswan_nile', 'match_tv', 5, 5, 'active', 4, 4, NULL, 1735000000000),
  ('st_npc_aswan_8', 'npc_aswan_nile', 'gaming_pc', 5, 5, 'active', 9, 6, NULL, 1735000000000),
  ('st_npc_aswan_9', 'npc_aswan_nile', 'gaming_pc', 4, 4, 'active', 9, 10, NULL, 1735000000000),
  ('st_npc_aswan_10', 'npc_aswan_nile', 'gaming_pc', 4, 4, 'active', 11, 11, NULL, 1735000000000),
  ('st_npc_aswan_11', 'npc_aswan_nile', 'ps5_booth', 5, 5, 'active', 9, 8, NULL, 1735000000000),
  ('st_npc_aswan_12', 'npc_aswan_nile', 'ps5_booth', 4, 4, 'active', 11, 8, NULL, 1735000000000),
  ('st_npc_aswan_13', 'npc_aswan_nile', 'fiber_router', 5, 5, 'active', 11, 6, NULL, 1735000000000),
  ('st_npc_aswan_14', 'npc_aswan_nile', 'ac_generator', 5, 5, 'active', 10, 4, NULL, 1735000000000);
