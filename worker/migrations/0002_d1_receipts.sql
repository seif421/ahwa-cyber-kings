-- =============================================================================
-- Migration 0002: Store compressed payment receipts directly in D1 (5 GB free,
-- no credit card / R2 activation required on Cloudflare).
-- =============================================================================

CREATE TABLE IF NOT EXISTS payment_receipts (
  order_id TEXT PRIMARY KEY REFERENCES payment_orders(id) ON DELETE CASCADE,
  mime_type TEXT NOT NULL,
  data_base64 TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
