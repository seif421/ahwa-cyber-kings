// =============================================================================
// Shared Payment Order Mappers & Atomic Double-Credit-Proof Approval Logic
// =============================================================================

import { PAYMENT_SKUS } from '@shared/gameConfig';
import type {
  AdminPaymentOrder,
  GovernorateId,
  PaymentMethod,
  PaymentOrder,
  PaymentOrderStatus,
  SkuId,
} from '@shared/types';
import type { Env } from '../env.js';
import { msToIso } from './gameState.js';

export interface PaymentOrderRow {
  id: string;
  player_id: string;
  order_code: string;
  provider: PaymentMethod;
  sku_id: SkuId;
  amount_egp: number;
  sender_ref: string | null;
  receipt_r2_key: string | null;
  notes: string | null;
  status: PaymentOrderStatus;
  reviewed_by: string | null;
  reviewed_at: number | null;
  review_note: string | null;
  credit_tx_id: string | null;
  created_at: number;
  updated_at: number;
}

export interface AdminPaymentOrderRow extends PaymentOrderRow {
  player_username: string;
  player_email: string;
  player_phone: string;
  player_governorate: GovernorateId;
}

export function mapPaymentOrder(row: PaymentOrderRow): PaymentOrder {
  return {
    id: row.id,
    playerId: row.player_id,
    skuId: row.sku_id,
    method: row.provider,
    amountEgp: row.amount_egp,
    referenceCode: row.order_code,
    status: row.status,
    senderRef: row.sender_ref,
    receiptKey: row.receipt_r2_key,
    receiptUrl: row.receipt_r2_key ? `/api/admin/receipts/${row.id}` : null,
    notes: row.notes,
    adminNote: row.review_note,
    reviewedBy: row.reviewed_by,
    reviewedAt: msToIso(row.reviewed_at),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export function mapAdminPaymentOrder(row: AdminPaymentOrderRow): AdminPaymentOrder {
  return {
    ...mapPaymentOrder(row),
    playerUsername: row.player_username,
    playerEmail: row.player_email,
    playerPhone: row.player_phone,
    playerGovernorate: row.player_governorate,
  };
}

export interface ReviewOrderResult {
  ok: boolean;
  httpStatus: 200 | 400 | 404 | 409;
  error?: string;
  code?: string;
  messageAr: string;
  order?: AdminPaymentOrder;
}

async function fetchAdminOrderById(env: Env, orderId: string): Promise<AdminPaymentOrderRow | null> {
  return env.DB.prepare(
    `SELECT o.*, p.username AS player_username, p.email AS player_email,
            p.phone AS player_phone, p.governorate AS player_governorate
     FROM payment_orders o
     JOIN players p ON p.id = o.player_id
     WHERE o.id = ?`,
  )
    .bind(orderId)
    .first<AdminPaymentOrderRow>();
}

/**
 * Atomically approves or rejects a `submitted` payment order via D1 `db.batch()`.
 * Uses both `WHERE status = 'submitted'` AND a unique `credit_tx_id` guard so
 * concurrent approve clicks (Web Admin + Telegram) can NEVER double-credit a player.
 */
export async function reviewPaymentOrder(
  env: Env,
  orderId: string,
  decision: 'approve' | 'reject',
  reviewerLabel: string,
  adminNote?: string,
): Promise<ReviewOrderResult> {
  const existing = await fetchAdminOrderById(env, orderId);
  if (!existing) {
    return {
      ok: false,
      httpStatus: 404,
      error: 'Order not found',
      code: 'ORDER_NOT_FOUND',
      messageAr: 'الطلب غير موجود.',
    };
  }

  if (existing.status !== 'submitted') {
    return {
      ok: false,
      httpStatus: 409,
      error: `Order cannot be reviewed from status '${existing.status}'`,
      code: 'ORDER_ALREADY_PROCESSED',
      messageAr:
        existing.status === 'approved'
          ? 'تم اعتماد هذا الطلب بالفعل من قبل.'
          : existing.status === 'rejected'
            ? 'تم رفض هذا الطلب بالفعل من قبل.'
            : 'لم يقم اللاعب برفع إيصال الدفع لهذا الطلب بعد.',
      order: mapAdminPaymentOrder(existing),
    };
  }

  const nowMs = Date.now();
  const cleanNote = adminNote?.trim() || null;

  if (decision === 'reject') {
    const res = await env.DB.prepare(
      `UPDATE payment_orders
       SET status = 'rejected', reviewed_by = ?, reviewed_at = ?, review_note = ?, updated_at = ?
       WHERE id = ? AND status = 'submitted'`,
    )
      .bind(reviewerLabel, nowMs, cleanNote, nowMs, orderId)
      .run();

    if ((res.meta.changes ?? 0) !== 1) {
      return {
        ok: false,
        httpStatus: 409,
        error: 'Order was already processed concurrently',
        code: 'ORDER_ALREADY_PROCESSED',
        messageAr: 'تمت معالجة هذا الطلب بالفعل.',
      };
    }

    const updated = await fetchAdminOrderById(env, orderId);
    return {
      ok: true,
      httpStatus: 200,
      messageAr: `تم رفض الطلب ${existing.order_code}.`,
      order: updated ? mapAdminPaymentOrder(updated) : undefined,
    };
  }

  // Approve path: validate SKU and atomically transition status + credit player
  const sku = PAYMENT_SKUS[existing.sku_id];
  if (!sku) {
    return {
      ok: false,
      httpStatus: 400,
      error: `Unknown SKU '${existing.sku_id}'`,
      code: 'INVALID_SKU',
      messageAr: 'باقة غير صالحة.',
    };
  }

  const creditTxId = crypto.randomUUID();
  const gemsDelta = sku.rewards.gems ?? 0;
  const speedupsDelta = sku.rewards.instantSpeedups ?? 0;
  const minBuilders = sku.rewards.extraBuilderPermanent ? 2 : 1;
  const vipDurationMs = sku.rewards.vipDays ? sku.rewards.vipDays * 86_400_000 : 0;
  const grantNeon = sku.rewards.neonTheme ? 1 : 0;
  const grantVipBadge = sku.rewards.vipGoldBadge ? 1 : 0;

  const batchResults = await env.DB.batch([
    env.DB.prepare(
      `UPDATE payment_orders
       SET status = 'approved',
           reviewed_by = ?,
           reviewed_at = ?,
           review_note = ?,
           credit_tx_id = ?,
           updated_at = ?
       WHERE id = ? AND status = 'submitted'`,
    ).bind(reviewerLabel, nowMs, cleanNote, creditTxId, nowMs, orderId),

    env.DB.prepare(
      `UPDATE players
       SET gems = gems + ?,
           instant_speedups = instant_speedups + ?,
           builders_total = MAX(builders_total, ?),
           vip_until = CASE
             WHEN ? > 0 THEN MAX(COALESCE(vip_until, 0), ?) + ?
             ELSE vip_until
           END,
           neon_theme = MAX(neon_theme, ?),
           vip_badge = MAX(vip_badge, ?),
           state_version = state_version + 1,
           updated_at = ?
       WHERE id = ?
         AND EXISTS (
           SELECT 1 FROM payment_orders
           WHERE id = ? AND status = 'approved' AND credit_tx_id = ?
         )`,
    ).bind(
      gemsDelta,
      speedupsDelta,
      minBuilders,
      vipDurationMs,
      nowMs,
      vipDurationMs,
      grantNeon,
      grantVipBadge,
      nowMs,
      existing.player_id,
      orderId,
      creditTxId,
    ),
  ]);

  const orderUpdateChanges = batchResults[0]?.meta?.changes ?? 0;
  if (orderUpdateChanges !== 1) {
    return {
      ok: false,
      httpStatus: 409,
      error: 'Order was already processed concurrently',
      code: 'ORDER_ALREADY_PROCESSED',
      messageAr: 'تمت معالجة هذا الطلب بالفعل (تم منع التكرار تلقائياً).',
    };
  }

  const updated = await fetchAdminOrderById(env, orderId);
  return {
    ok: true,
    httpStatus: 200,
    messageAr: `تم اعتماد الطلب ${existing.order_code} وإضافة باقة "${sku.nameAr}" لحساب ${existing.player_username} بنجاح!`,
    order: updated ? mapAdminPaymentOrder(updated) : undefined,
  };
}
