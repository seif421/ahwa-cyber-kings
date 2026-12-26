// =============================================================================
// Admin & Telegram 1-Tap Approval Routes
//   GET  /api/admin/orders
//   GET  /api/admin/receipts/:orderId
//   POST /api/admin/orders/:id/review
//   POST /api/admin/telegram-webhook
// =============================================================================

import type {
  AdminActionResponse,
  AdminAdjustPlayerRequest,
  AdminOrdersResponse,
  AdminOverviewResponse,
  AdminPlayerSummary,
  AdminReviewOrderRequest,
  AdminReviewOrderResponse,
  GovernorateId,
  PaymentOrderStatus,
  TelegramWebhookResponse,
  TelegramWebhookUpdate,
} from '@shared/types';
import { BILL_INTERVAL_MS, STARTING_RESOURCES } from '@shared/gameConfig';
import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import { constantTimeEqual } from '../lib/crypto.js';
import {
  mapAdminPaymentOrder,
  reviewPaymentOrder,
  type AdminPaymentOrderRow,
} from '../lib/payments.js';
import {
  answerTelegramCallbackQuery,
  editTelegramOrderMessage,
  getTelegramOwnerChatId,
} from '../lib/telegram.js';
import { requireAdmin } from '../middleware/auth.js';

const VALID_STATUSES = new Set<PaymentOrderStatus>([
  'pending_payment',
  'submitted',
  'approved',
  'rejected',
]);

export const adminRoutes = new Hono<AppEnv>();

// -----------------------------------------------------------------------------
// GET /api/admin/orders (Protected by X-Admin-Secret)
// -----------------------------------------------------------------------------
adminRoutes.get('/orders', requireAdmin, async (c) => {
  const statusParam = (c.req.query('status') || '').trim() as PaymentOrderStatus;
  const hasFilter = VALID_STATUSES.has(statusParam);

  const query = hasFilter
    ? `SELECT o.*, p.username AS player_username, p.email AS player_email,
              p.phone AS player_phone, p.governorate AS player_governorate
       FROM payment_orders o
       JOIN players p ON p.id = o.player_id
       WHERE o.status = ?
       ORDER BY o.created_at DESC
       LIMIT 100`
    : `SELECT o.*, p.username AS player_username, p.email AS player_email,
              p.phone AS player_phone, p.governorate AS player_governorate
       FROM payment_orders o
       JOIN players p ON p.id = o.player_id
       ORDER BY
         CASE o.status
           WHEN 'submitted' THEN 0
           WHEN 'pending_payment' THEN 1
           ELSE 2
         END,
         o.created_at DESC
       LIMIT 100`;

  const stmt = hasFilter
    ? c.env.DB.prepare(query).bind(statusParam)
    : c.env.DB.prepare(query);

  const res = await stmt.all<AdminPaymentOrderRow>();
  const orders = (res.results ?? []).map(mapAdminPaymentOrder);

  const response: AdminOrdersResponse = {
    ok: true,
    orders,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// GET /api/admin/receipts/:orderId (Protected by X-Admin-Secret)
// -----------------------------------------------------------------------------
adminRoutes.get('/receipts/:orderId', requireAdmin, async (c) => {
  const orderId = c.req.param('orderId').trim();

  const row = await c.env.DB.prepare(
    'SELECT receipt_r2_key FROM payment_orders WHERE id = ?',
  )
    .bind(orderId)
    .first<{ receipt_r2_key: string | null }>();

  if (!row || !row.receipt_r2_key) {
    return c.json(
      { ok: false as const, error: 'Receipt not found', code: 'RECEIPT_NOT_FOUND', messageAr: 'لا يوجد إيصال مرفق لهذا الطلب.' },
      404,
    );
  }

  if (row.receipt_r2_key.startsWith('d1:') || !c.env.RECEIPTS) {
    const d1Receipt = await c.env.DB.prepare(
      'SELECT mime_type, data_base64 FROM payment_receipts WHERE order_id = ?',
    )
      .bind(orderId)
      .first<{ mime_type: string; data_base64: string }>();

    if (!d1Receipt) {
      return c.json(
        { ok: false as const, error: 'Receipt not found in D1', code: 'RECEIPT_MISSING' },
        404,
      );
    }

    const binary = atob(d1Receipt.data_base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const headers = new Headers();
    headers.set('Content-Type', d1Receipt.mime_type || 'image/png');
    headers.set('Cache-Control', 'private, max-age=300');
    return new Response(bytes, { status: 200, headers });
  }

  const obj = await c.env.RECEIPTS.get(row.receipt_r2_key);
  if (!obj) {
    return c.json(
      { ok: false as const, error: 'Receipt object missing in R2', code: 'RECEIPT_MISSING' },
      404,
    );
  }

  const headers = new Headers();
  headers.set('Content-Type', obj.httpMetadata?.contentType || 'image/png');
  headers.set('Cache-Control', 'private, max-age=300');
  return new Response(obj.body, { status: 200, headers });
});

// -----------------------------------------------------------------------------
// POST /api/admin/orders/:id/review (Protected by X-Admin-Secret)
// -----------------------------------------------------------------------------
adminRoutes.post('/orders/:id/review', requireAdmin, async (c) => {
  const orderId = c.req.param('id').trim();
  let body: Partial<AdminReviewOrderRequest>;
  try {
    body = await c.req.json<Partial<AdminReviewOrderRequest>>();
  } catch {
    return c.json(
      { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات غير صالحة.' },
      400,
    );
  }

  const decision = body.decision;
  if (decision !== 'approve' && decision !== 'reject') {
    return c.json(
      {
        ok: false as const,
        error: 'decision must be approve or reject',
        code: 'INVALID_DECISION',
        messageAr: 'القرار يجب أن يكون اعتماد (approve) أو رفض (reject).',
      },
      400,
    );
  }

  const result = await reviewPaymentOrder(
    c.env,
    orderId,
    decision,
    'web_admin',
    body.adminNote,
  );

  if (!result.ok || !result.order) {
    return c.json(
      {
        ok: false as const,
        error: result.error || 'Review failed',
        code: result.code || 'REVIEW_FAILED',
        messageAr: result.messageAr,
      },
      result.httpStatus,
    );
  }

  const response: AdminReviewOrderResponse = {
    ok: true,
    order: result.order,
    messageAr: result.messageAr,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/admin/telegram-webhook (1-Tap Approve / Reject via Telegram Bot)
// -----------------------------------------------------------------------------
adminRoutes.post('/telegram-webhook', async (c) => {
  const expectedSecret = (c.env.TELEGRAM_WEBHOOK_SECRET || c.env.ADMIN_SECRET || '').trim();
  const providedSecret = (c.req.header('X-Telegram-Bot-Api-Secret-Token') || '').trim();

  if (!expectedSecret || !providedSecret || !constantTimeEqual(providedSecret, expectedSecret)) {
    return c.json(
      { ok: false as const, error: 'Invalid Telegram webhook secret', code: 'TELEGRAM_UNAUTHORIZED' },
      403,
    );
  }

  let update: TelegramWebhookUpdate;
  try {
    update = await c.req.json<TelegramWebhookUpdate>();
  } catch {
    return c.json({ ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON' }, 400);
  }

  const cb = update.callback_query;
  if (!cb || !cb.data) {
    const response: TelegramWebhookResponse = { ok: true, handled: false };
    return c.json(response, 200);
  }

  const ownerChatId = getTelegramOwnerChatId(c.env);
  const senderChatId = String(cb.message?.chat.id ?? cb.from.id);
  const senderUserId = String(cb.from.id);

  if (ownerChatId && senderChatId !== ownerChatId && senderUserId !== ownerChatId) {
    await answerTelegramCallbackQuery(c.env, cb.id, 'غير مصرح لك بتنفيذ هذا الإجراء.', true);
    return c.json(
      { ok: false as const, error: 'Unauthorized Telegram chat ID', code: 'TELEGRAM_FORBIDDEN' },
      403,
    );
  }

  const match = cb.data.match(/^(approve|reject):(.+)$/);
  if (!match) {
    await answerTelegramCallbackQuery(c.env, cb.id, 'أمر غير معروف.', false);
    const response: TelegramWebhookResponse = { ok: true, handled: false };
    return c.json(response, 200);
  }

  const decision = match[1] as 'approve' | 'reject';
  const orderId = match[2].trim();
  const reviewer = cb.from.username ? `telegram:@${cb.from.username}` : `telegram:${cb.from.id}`;

  const result = await reviewPaymentOrder(c.env, orderId, decision, reviewer);

  await answerTelegramCallbackQuery(
    c.env,
    cb.id,
    result.ok
      ? decision === 'approve'
        ? '✅ تم الاعتماد وشحن الحساب!'
        : '❌ تم رفض الطلب.'
      : result.messageAr,
    !result.ok,
  );

  if (cb.message && result.order) {
    const statusBadge =
      result.order.status === 'approved'
        ? '✅ تم الاعتماد (APPROVED)'
        : result.order.status === 'rejected'
          ? '❌ تم الرفض (REJECTED)'
          : `ℹ️ الحالة: ${result.order.status}`;
    const updatedText = [
      statusBadge,
      `• الكود: ${result.order.referenceCode}`,
      `• اللاعب: ${result.order.playerUsername} (${result.order.playerPhone})`,
      `• الباقة: ${result.order.skuId} — ${result.order.amountEgp} EGP`,
      `• بواسطة: ${reviewer}`,
    ].join('\n');

    await editTelegramOrderMessage(c.env, cb.message.chat.id, cb.message.message_id, updatedText);
  }

  const response: TelegramWebhookResponse = {
    ok: true,
    handled: true,
    action: `${decision}:${orderId}:${result.ok ? 'ok' : result.code ?? 'error'}`,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// GET /api/admin/overview (Real Players, Bots & Global Stats)
// -----------------------------------------------------------------------------
interface AdminPlayerRow {
  id: string;
  username: string;
  email: string;
  phone: string | null;
  governorate: string;
  coins: number;
  gems: number;
  hq_level: number;
  trophies: number;
  unpaid_bill_total: number | null;
  is_bot: number;
  is_admin: number;
  last_collected_at: number;
  created_at: number;
  stations_count: number;
}

adminRoutes.get('/overview', requireAdmin, async (c) => {
  const nowMs = Date.now();
  const cutoff24h = nowMs - 24 * 60 * 60 * 1000;

  const [playersRes, ordersStats] = await Promise.all([
    c.env.DB.prepare(
      `SELECT p.id, p.username, p.email, p.phone, p.governorate,
              p.coins, p.gems, p.hq_level, p.trophies,
              p.unpaid_bill_total, p.is_bot, p.is_admin,
              p.last_collected_at, p.created_at,
              (SELECT COUNT(*) FROM stations s WHERE s.player_id = p.id) AS stations_count
       FROM players p
       ORDER BY p.is_bot ASC, p.last_collected_at DESC
       LIMIT 300`,
    ).all<AdminPlayerRow>(),
    c.env.DB.prepare(
      `SELECT
         SUM(CASE WHEN status IN ('submitted', 'pending_payment') THEN 1 ELSE 0 END) AS pending_count,
         SUM(CASE WHEN status = 'approved' THEN amount_egp ELSE 0 END) AS approved_revenue
       FROM payment_orders`,
    ).first<{ pending_count: number | null; approved_revenue: number | null }>(),
  ]);

  const rows = playersRes.results ?? [];
  const players: AdminPlayerSummary[] = rows.map((r) => ({
    id: r.id,
    username: r.username,
    email: r.email,
    phone: r.phone ?? null,
    governorate: r.governorate as GovernorateId,
    coins: Math.floor(r.coins),
    gems: Math.floor(r.gems),
    hqLevel: r.hq_level,
    trophies: r.trophies,
    stationsCount: Number(r.stations_count ?? 0),
    unpaidBillTotal: Math.floor(r.unpaid_bill_total ?? 0),
    isBot: r.is_bot === 1,
    isAdmin: r.is_admin === 1,
    lastCollectedAt: new Date(r.last_collected_at).toISOString(),
    createdAt: new Date(r.created_at).toISOString(),
  }));

  const realPlayers = players.filter((p) => !p.isBot);
  const bots = players.filter((p) => p.isBot);
  const activeLast24hCount = rows.filter(
    (r) => r.is_bot === 0 && r.last_collected_at >= cutoff24h,
  ).length;
  const totalRealCoins = realPlayers.reduce((sum, p) => sum + p.coins, 0);

  const response: AdminOverviewResponse = {
    ok: true,
    stats: {
      realPlayersCount: realPlayers.length,
      botsCount: bots.length,
      activeLast24hCount,
      pendingOrdersCount: Number(ordersStats?.pending_count ?? 0),
      approvedRevenueEgp: Number(ordersStats?.approved_revenue ?? 0),
      totalRealCoins,
    },
    players,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/admin/players/:id/adjust (Adjust Coins, Gems, or Clear Bill)
// -----------------------------------------------------------------------------
adminRoutes.post('/players/:id/adjust', requireAdmin, async (c) => {
  const playerId = c.req.param('id').trim();
  let body: AdminAdjustPlayerRequest;
  try {
    body = await c.req.json<AdminAdjustPlayerRequest>();
  } catch {
    return c.json(
      { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات غير صالحة.' },
      400,
    );
  }

  const row = await c.env.DB.prepare(
    'SELECT id, username, coins, gems FROM players WHERE id = ?',
  )
    .bind(playerId)
    .first<{ id: string; username: string; coins: number; gems: number }>();

  if (!row) {
    return c.json(
      { ok: false as const, error: 'Player not found', code: 'NOT_FOUND', messageAr: 'اللاعب غير موجود.' },
      404,
    );
  }

  let newCoins = Math.floor(row.coins);
  let newGems = Math.floor(row.gems);
  if (typeof body.coinsSet === 'number' && Number.isFinite(body.coinsSet)) {
    newCoins = Math.max(0, Math.floor(body.coinsSet));
  } else if (typeof body.coinsDelta === 'number' && Number.isFinite(body.coinsDelta)) {
    newCoins = Math.max(0, newCoins + Math.floor(body.coinsDelta));
  }

  if (typeof body.gemsSet === 'number' && Number.isFinite(body.gemsSet)) {
    newGems = Math.max(0, Math.floor(body.gemsSet));
  } else if (typeof body.gemsDelta === 'number' && Number.isFinite(body.gemsDelta)) {
    newGems = Math.max(0, newGems + Math.floor(body.gemsDelta));
  }

  const nowMs = Date.now();
  if (body.clearBill) {
    await c.env.DB.prepare(
      `UPDATE players
       SET coins = ?, gems = ?, unpaid_bill_total = 0, unpaid_bill_json = NULL,
           next_bill_due_at = ?, updated_at = ?, state_version = state_version + 1
       WHERE id = ?`,
    )
      .bind(newCoins, newGems, nowMs + BILL_INTERVAL_MS, nowMs, playerId)
      .run();
  } else {
    await c.env.DB.prepare(
      `UPDATE players
       SET coins = ?, gems = ?, updated_at = ?, state_version = state_version + 1
       WHERE id = ?`,
    )
      .bind(newCoins, newGems, nowMs, playerId)
      .run();
  }

  const response: AdminActionResponse = {
    ok: true,
    messageAr: `تم تحديث حساب "${row.username}" بنجاح.`,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// DELETE /api/admin/players/:id (Delete Bot or Test Player)
// -----------------------------------------------------------------------------
adminRoutes.delete('/players/:id', requireAdmin, async (c) => {
  const playerId = c.req.param('id').trim();
  const row = await c.env.DB.prepare(
    'SELECT id, username FROM players WHERE id = ?',
  )
    .bind(playerId)
    .first<{ id: string; username: string }>();

  if (!row) {
    return c.json(
      { ok: false as const, error: 'Player not found', code: 'NOT_FOUND', messageAr: 'الحساب غير موجود.' },
      404,
    );
  }

  await c.env.DB.prepare('DELETE FROM stations WHERE player_id = ?').bind(playerId).run();
  await c.env.DB.prepare('DELETE FROM players WHERE id = ?').bind(playerId).run();

  const response: AdminActionResponse = {
    ok: true,
    messageAr: `تم حذف "${row.username}" من السيرفر.`,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/admin/reset-real-balances (Reset All Real Players to Starting Coins)
// -----------------------------------------------------------------------------
adminRoutes.post('/reset-real-balances', requireAdmin, async (c) => {
  const nowMs = Date.now();
  const res = await c.env.DB.prepare(
    `UPDATE players
     SET coins = ?, last_collected_at = ?, unpaid_bill_total = 0, unpaid_bill_json = NULL,
         next_bill_due_at = ?, updated_at = ?, state_version = state_version + 1
     WHERE is_bot = 0`,
  )
    .bind(STARTING_RESOURCES.coins, nowMs, nowMs + BILL_INTERVAL_MS, nowMs)
    .run();

  const changed = Number(res.meta?.changes ?? 0);
  const response: AdminActionResponse = {
    ok: true,
    messageAr: `تم تصفير أرصدة ${changed} لاعب حقيقي إلى ${STARTING_RESOURCES.coins.toLocaleString('ar-EG')} جنيه.`,
  };
  return c.json(response, 200);
});
