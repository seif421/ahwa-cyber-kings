-- =============================================================================
-- Migration 0004: Realistic Rent & Utilities Collector (Landlord Bills)
-- Adds persistent bill scheduling & unpaid itemized invoice columns to players.
-- =============================================================================

ALTER TABLE players ADD COLUMN next_bill_due_at INTEGER;
ALTER TABLE players ADD COLUMN unpaid_bill_total INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN unpaid_bill_json TEXT;
