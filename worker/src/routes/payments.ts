// =============================================================================
// Payment Routes — InstaPay & Vodafone Cash Manual + R2 Receipt + Telegram Alert
//   POST /api/payments/create
//   POST /api/payments/submit
//   GET  /api/payments/my-orders
// =============================================================================

import { PAYMENT_CHANNELS, PAYMENT_SKUS } from '@shared/gameConfig';
import type {
  CreatePaymentOrderRequest,
  CreatePaymentOrderResponse,
  MyOrdersResponse,
  PaymentInstructions,
  PaymentMethod,
  SkuId,
  SubmitPaymentRequest,
  SubmitPaymentResponse,
} from '@shared/types';
import { Hono } from 'hono';
import type { AppEnv, Env } from '../env.js';
import { generateOrderCode } from '../lib/crypto.js';
import type { PlayerRow } from '../lib/gameState.js';
import { mapPaymentOrder, type PaymentOrderRow } from '../lib/payments.js';
import { sendTelegramOrderNotification } from '../lib/telegram.js';
import { requireAuth } from '../middleware/auth.js';

const MAX_RECEIPT_BYTES = 1024 * 1024; // 1 MB

const ALLOWED_MIME_EXT: Record<string, { mime: string; ext: string }> = {
  'image/webp': { mime: 'image/webp', ext: 'webp' },
  'image/png': { mime: 'image/png', ext: 'png' },
  'image/jpeg': { mime: 'image/jpeg', ext: 'jpg' },
  'image/jpg': { mime: 'image/jpeg', ext: 'jpg' },
};

function getDestinationHandle(env: Env, method: PaymentMethod): string {
  if (method === 'instapay') {
    return (
      env.OWNER_INSTAPAY_IPA?.trim() ||
      env.INSTAPAY_HANDLE?.trim() ||
      PAYMENT_CHANNELS.instapay.destinationHandle
    );
  }
  return (
    env.OWNER_VF_CASH?.trim() ||
    env.VODAFONE_CASH_NUMBER?.trim() ||
    PAYMENT_CHANNELS.vodafone_cash.destinationHandle
  );
}

function decodeBase64Receipt(
  rawBase64: string,
  declaredMime?: string,
): { bytes: Uint8Array; mime: string; ext: string } | { error: string; code: string; status: 400 | 413 } {
  let mime = (declaredMime || '').trim().toLowerCase();
  let b64 = rawBase64.trim();

  const dataUrlMatch = b64.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    mime = dataUrlMatch[1].trim().toLowerCase();
    b64 = dataUrlMatch[2].trim();
  }

  // Strip whitespace
  b64 = b64.replace(/\s+/g, '');

  // Quick size estimate before decoding
  const estimatedBytes = Math.floor((b64.length * 3) / 4);
  if (estimatedBytes > MAX_RECEIPT_BYTES + 16) {
    return {
      error: 'Receipt image exceeds 1 MB limit',
      code: 'RECEIPT_TOO_LARGE',
      status: 413,
    };
  }

  let binary: string;
  try {
    binary = atob(b64);
  } catch {
    return {
      error: 'Invalid base64 image payload',
      code: 'INVALID_RECEIPT_BASE64',
      status: 400,
    };
  }

  if (binary.length === 0) {
    return {
      error: 'Empty receipt image',
      code: 'EMPTY_RECEIPT',
      status: 400,
    };
  }

  if (binary.length > MAX_RECEIPT_BYTES) {
    return {
      error: 'Receipt image exceeds 1 MB limit',
      code: 'RECEIPT_TOO_LARGE',
      status: 413,
    };
  }

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  // Sniff magic bytes if mime not provided
  if (!mime) {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      mime = 'image/png';
    } else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      mime = 'image/jpeg';
    } else if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45
    ) {
      mime = 'image/webp';
    } else {
      mime = 'image/png';
    }
  }

  const mapped = ALLOWED_MIME_EXT[mime];
  if (!mapped) {
    return {
      error: 'Unsupported image format; allowed formats: PNG, JPEG, WEBP',
      code: 'UNSUPPORTED_IMAGE_TYPE',
      status: 400,
    };
  }

  return { bytes, mime: mapped.mime, ext: mapped.ext };
}

export const paymentRoutes = new Hono<AppEnv>();
paymentRoutes.use('*', requireAuth);

// -----------------------------------------------------------------------------
// POST /api/payments/create
// -----------------------------------------------------------------------------
paymentRoutes.post('/create', async (c) => {
  const playerId = c.get('playerId');
  let body: Partial<CreatePaymentOrderRequest> & { provider?: PaymentMethod };
  try {
    body = await c.req.json();
  } catch {
    return c.json(
      { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات غير صالحة.' },
      400,
    );
  }

  const skuId = body.skuId as SkuId | undefined;
  const method = (body.method ?? body.provider) as PaymentMethod | undefined;

  if (!skuId || !PAYMENT_SKUS[skuId]) {
    return c.json(
      { ok: false as const, error: 'Invalid SKU ID', code: 'INVALID_SKU', messageAr: 'الباقة المطلوبة غير صالحة.' },
      400,
    );
  }

  if (method !== 'instapay' && method !== 'vodafone_cash') {
    return c.json(
      {
        ok: false as const,
        error: 'Payment method must be instapay or vodafone_cash',
        code: 'INVALID_PAYMENT_METHOD',
        messageAr: 'وسيلة الدفع يجب أن تكون إنستاباي أو فودافون كاش.',
      },
      400,
    );
  }

  const sku = PAYMENT_SKUS[skuId];

  const player = await c.env.DB.prepare('SELECT * FROM players WHERE id = ?')
    .bind(playerId)
    .first<PlayerRow>();

  if (!player) {
    return c.json({ ok: false as const, error: 'Player not found', code: 'PLAYER_NOT_FOUND' }, 404);
  }

  // Guard one-time purchases (e.g. permanent 2nd builder)
  if (sku.oneTimePurchase) {
    if (sku.rewards.extraBuilderPermanent && player.builders_total >= 2) {
      return c.json(
        {
          ok: false as const,
          error: 'Permanent 2nd builder is already unlocked',
          code: 'ALREADY_OWNED',
          messageAr: 'أنت بالفعل تمتلك الفني التاني الدائم!',
        },
        409,
      );
    }

    const existingOneTime = await c.env.DB.prepare(
      `SELECT id FROM payment_orders
       WHERE player_id = ? AND sku_id = ? AND status IN ('submitted', 'approved')
       LIMIT 1`,
    )
      .bind(playerId, skuId)
      .first<{ id: string }>();

    if (existingOneTime) {
      return c.json(
        {
          ok: false as const,
          error: 'One-time pack already purchased or pending review',
          code: 'ALREADY_OWNED',
          messageAr: 'لديك بالفعل طلب قيد المراجعة أو تم شراؤه لهذه الباقة الدائمة.',
        },
        409,
      );
    }
  }

  const nowMs = Date.now();
  const orderId = `ord_${crypto.randomUUID()}`;

  // Generate unique EG-XXXX reference code with retry
  let orderCode = generateOrderCode();
  let inserted = false;

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      await c.env.DB.prepare(
        `INSERT INTO payment_orders
          (id, player_id, order_code, provider, sku_id, amount_egp, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending_payment', ?, ?)`,
      )
        .bind(orderId, playerId, orderCode, method, skuId, sku.priceEgp, nowMs, nowMs)
        .run();
      inserted = true;
      break;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('UNIQUE') && attempt < 4) {
        orderCode = generateOrderCode();
        continue;
      }
      throw err;
    }
  }

  if (!inserted) {
    return c.json(
      { ok: false as const, error: 'Failed to generate unique order code', code: 'ORDER_CREATE_FAILED' },
      500,
    );
  }

  const row = await c.env.DB.prepare('SELECT * FROM payment_orders WHERE id = ?')
    .bind(orderId)
    .first<PaymentOrderRow>();

  const channelCfg = PAYMENT_CHANNELS[method];
  const instructions: PaymentInstructions = {
    method,
    destinationHandle: getDestinationHandle(c.env, method),
    recipientNameAr: channelCfg.recipientNameAr,
    amountEgp: sku.priceEgp,
    referenceCode: orderCode,
    notesAr: channelCfg.notesAr,
  };

  const response: CreatePaymentOrderResponse = {
    ok: true,
    order: mapPaymentOrder(row!),
    instructions,
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/payments/submit (supports JSON base64 OR multipart/form-data)
// -----------------------------------------------------------------------------
paymentRoutes.post('/submit', async (c) => {
  const playerId = c.get('playerId');
  const contentTypeHeader = (c.req.header('Content-Type') || '').toLowerCase();

  let orderId = '';
  let senderRef = '';
  let notes: string | null = null;
  let receiptBytes: Uint8Array | null = null;
  let receiptMime: string | null = null;
  let receiptExt: string | null = null;

  if (contentTypeHeader.includes('multipart/form-data')) {
    const form = await c.req.formData();
    orderId = String(form.get('orderId') ?? '').trim();
    senderRef = String(form.get('senderRef') ?? '').trim();
    const rawNotes = form.get('notes');
    notes = rawNotes ? String(rawNotes).trim() || null : null;

    const receiptEntry = form.get('receipt');
    if (receiptEntry && typeof receiptEntry !== 'string') {
      const file = receiptEntry as File;
      if (file.size > MAX_RECEIPT_BYTES) {
        return c.json(
          {
            ok: false as const,
            error: 'Receipt image exceeds 1 MB limit',
            code: 'RECEIPT_TOO_LARGE',
            messageAr: 'حجم صورة الإيصال أكبر من 1 ميجابايت، يرجى تصغير الصورة والمحاولة مرة أخرى.',
          },
          413,
        );
      }
      const mapped = ALLOWED_MIME_EXT[(file.type || 'image/png').toLowerCase()];
      if (!mapped) {
        return c.json(
          {
            ok: false as const,
            error: 'Unsupported image format; allowed PNG, JPEG, WEBP',
            code: 'UNSUPPORTED_IMAGE_TYPE',
            messageAr: 'صيغة الصورة غير مدعومة! يُرجى رفع صورة بصيغة PNG أو JPG أو WEBP.',
          },
          400,
        );
      }
      receiptBytes = new Uint8Array(await file.arrayBuffer());
      receiptMime = mapped.mime;
      receiptExt = mapped.ext;
    }
  } else {
    let body: Partial<SubmitPaymentRequest>;
    try {
      body = await c.req.json<Partial<SubmitPaymentRequest>>();
    } catch {
      return c.json(
        { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات غير صالحة.' },
        400,
      );
    }

    orderId = (body.orderId ?? '').trim();
    senderRef = (body.senderRef ?? '').trim();
    notes = body.notes?.trim() || null;

    if (body.receiptBase64 && body.receiptBase64.trim().length > 0) {
      const decoded = decodeBase64Receipt(body.receiptBase64, body.receiptMimeType);
      if ('error' in decoded) {
        return c.json(
          {
            ok: false as const,
            error: decoded.error,
            code: decoded.code,
            messageAr:
              decoded.code === 'RECEIPT_TOO_LARGE'
                ? 'حجم صورة الإيصال أكبر من 1 ميجابايت، يرجى تصغير الصورة والمحاولة مرة أخرى.'
                : 'صورة الإيصال غير صالحة، يرجى رفع صورة PNG أو JPG أو WEBP.',
          },
          decoded.status,
        );
      }
      receiptBytes = decoded.bytes;
      receiptMime = decoded.mime;
      receiptExt = decoded.ext;
    }
  }

  if (!orderId || senderRef.length < 3 || senderRef.length > 100) {
    return c.json(
      {
        ok: false as const,
        error: 'Valid orderId and senderRef (3-100 chars) are required',
        code: 'INVALID_SUBMIT_PARAMS',
        messageAr: 'يرجى إدخال رقم المحفظة المحوّل منها أو رقم العملية المرجعي بشكل صحيح.',
      },
      400,
    );
  }

  const orderRow = await c.env.DB.prepare(
    'SELECT * FROM payment_orders WHERE id = ? AND player_id = ?',
  )
    .bind(orderId, playerId)
    .first<PaymentOrderRow>();

  if (!orderRow) {
    return c.json(
      { ok: false as const, error: 'Payment order not found', code: 'ORDER_NOT_FOUND', messageAr: 'الطلب غير موجود.' },
      404,
    );
  }

  if (orderRow.status !== 'pending_payment') {
    return c.json(
      {
        ok: false as const,
        error: `Order already in status '${orderRow.status}'`,
        code: 'ORDER_ALREADY_SUBMITTED',
        messageAr: 'تم إرسال بيانات الدفع لهذا الطلب بالفعل.',
      },
      409,
    );
  }

  const nowMs = Date.now();
  let receiptKey: string | null = null;
  if (receiptBytes && receiptMime && receiptExt) {
    if (c.env.RECEIPTS) {
      receiptKey = `receipts/${orderRow.id}.${receiptExt}`;
      await c.env.RECEIPTS.put(receiptKey, receiptBytes, {
        httpMetadata: {
          contentType: receiptMime,
        },
        customMetadata: {
          orderId: orderRow.id,
          orderCode: orderRow.order_code,
          playerId,
        },
      });
    } else {
      receiptKey = `d1:${orderRow.id}`;
      let bin = '';
      const chunkSize = 0x8000;
      for (let i = 0; i < receiptBytes.length; i += chunkSize) {
        bin += String.fromCharCode(...receiptBytes.subarray(i, i + chunkSize));
      }
      const encodedBase64 = btoa(bin);
      await c.env.DB.prepare(
        `INSERT OR REPLACE INTO payment_receipts (order_id, mime_type, data_base64, created_at)
         VALUES (?, ?, ?, ?)`,
      )
        .bind(orderRow.id, receiptMime, encodedBase64, nowMs)
        .run();
    }
  }
  const updateRes = await c.env.DB.prepare(
    `UPDATE payment_orders
     SET sender_ref = ?,
         receipt_r2_key = ?,
         notes = ?,
         status = 'submitted',
         updated_at = ?
     WHERE id = ? AND player_id = ? AND status = 'pending_payment'`,
  )
    .bind(senderRef, receiptKey, notes, nowMs, orderId, playerId)
    .run();

  if ((updateRes.meta.changes ?? 0) !== 1) {
    return c.json(
      {
        ok: false as const,
        error: 'Order was already submitted',
        code: 'ORDER_ALREADY_SUBMITTED',
        messageAr: 'تم إرسال هذا الطلب بالفعل.',
      },
      409,
    );
  }

  const updatedRow = await c.env.DB.prepare('SELECT * FROM payment_orders WHERE id = ?')
    .bind(orderId)
    .first<PaymentOrderRow>();

  // Trigger optional Telegram 1-tap owner approval alert
  const player = await c.env.DB.prepare(
    'SELECT username, phone FROM players WHERE id = ?',
  )
    .bind(playerId)
    .first<{ username: string; phone: string }>();

  const sku = PAYMENT_SKUS[orderRow.sku_id];
  await sendTelegramOrderNotification(c.env, {
    orderId: orderRow.id,
    orderCode: orderRow.order_code,
    playerUsername: player?.username ?? 'Unknown',
    playerPhone: player?.phone ?? '',
    skuNameAr: sku ? `${sku.nameAr} (${sku.nameEn})` : orderRow.sku_id,
    amountEgp: orderRow.amount_egp,
    provider: orderRow.provider,
    senderRef,
    notes,
    receiptBytes,
    receiptContentType: receiptMime,
  });

  const response: SubmitPaymentResponse = {
    ok: true,
    order: mapPaymentOrder(updatedRow!),
    messageAr: 'تم استلام إيصال الدفع بنجاح! جاري المراجعة وسيتم تفعيل الباقة فور الاعتماد.',
  };
  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// GET /api/payments/my-orders
// -----------------------------------------------------------------------------
paymentRoutes.get('/my-orders', async (c) => {
  const playerId = c.get('playerId');

  const res = await c.env.DB.prepare(
    `SELECT * FROM payment_orders
     WHERE player_id = ?
     ORDER BY created_at DESC
     LIMIT 50`,
  )
    .bind(playerId)
    .all<PaymentOrderRow>();

  const response: MyOrdersResponse = {
    ok: true,
    orders: (res.results ?? []).map(mapPaymentOrder),
  };
  return c.json(response, 200);
});
