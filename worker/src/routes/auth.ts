// =============================================================================
// Auth Routes — Strict 1-Account-Per-Email-and-Phone OTP + HS256 JWT
// =============================================================================

import {
  GOVERNORATES_MAP,
  OTP_CONFIG,
  STARTER_STATIONS,
  STARTING_RESOURCES,
  computeEmpireStats,
  isValidEgyptPhone,
  isValidEmail,
  isValidUsername,
} from '@shared/gameConfig';
import type {
  GovernorateId,
  PlacedStation,
  RequestOtpRequest,
  RequestOtpResponse,
  VerifyOtpRequest,
  VerifyOtpResponse,
} from '@shared/types';
import { Hono } from 'hono';
import type { AppEnv } from '../env.js';
import {
  constantTimeEqual,
  generateNumericOtp,
  hashOtpCode,
  signJwt,
} from '../lib/crypto.js';
import { sendOtpEmail } from '../lib/email.js';
import {
  buildGameStatePayload,
  loadAndAutoCompletePlayer,
  type PlayerRow,
} from '../lib/gameState.js';

interface OtpCodeRow {
  id: string;
  email: string;
  phone: string | null;
  username: string | null;
  governorate: GovernorateId | null;
  purpose: 'register' | 'login';
  code_hash: string;
  expires_at: number;
  attempts: number;
  used: number;
  created_at: number;
}

const OTP_EXPIRY_SEC = 600; // 10 minutes

export const authRoutes = new Hono<AppEnv>();

// -----------------------------------------------------------------------------
// POST /api/auth/request-otp
// -----------------------------------------------------------------------------
authRoutes.post('/request-otp', async (c) => {
  let body: Partial<RequestOtpRequest>;
  try {
    body = await c.req.json<Partial<RequestOtpRequest>>();
  } catch {
    return c.json(
      {
        ok: false as const,
        error: 'Invalid JSON body',
        code: 'INVALID_JSON',
        messageAr: 'صيغة البيانات المرسلة غير صالحة.',
      },
      400,
    );
  }

  const mode = body.mode;
  if (mode !== 'register' && mode !== 'login') {
    return c.json(
      {
        ok: false as const,
        error: 'Invalid mode; expected register or login',
        code: 'INVALID_MODE',
        messageAr: 'يرجى اختيار تسجيل دخول أو إنشاء حساب جديد.',
      },
      400,
    );
  }

  const email = (body.email ?? '').trim().toLowerCase();
  if (!isValidEmail(email)) {
    return c.json(
      {
        ok: false as const,
        error: 'Invalid email address',
        code: 'INVALID_EMAIL',
        messageAr: 'يرجى إدخال بريد إلكتروني صحيح.',
      },
      400,
    );
  }

  let phone: string | null = null;
  let username: string | null = null;
  let governorate: GovernorateId | null = null;

  if (mode === 'register') {
    phone = (body.phone ?? '').trim();
    username = (body.username ?? '').trim();
    governorate = (body.governorate ?? '') as GovernorateId;

    if (!isValidEgyptPhone(phone)) {
      return c.json(
        {
          ok: false as const,
          error: 'Phone must be a valid Egyptian mobile number (^01[0125][0-9]{8}$)',
          code: 'INVALID_PHONE',
          messageAr: 'رقم الموبايل يجب أن يكون رقماً مصرياً صحيحاً يبدأ بـ 010 أو 011 أو 012 أو 015 (11 رقم).',
        },
        400,
      );
    }

    if (!isValidUsername(username)) {
      return c.json(
        {
          ok: false as const,
          error: 'Username must be 3-24 characters (Arabic/Latin letters, numbers, _, -, spaces)',
          code: 'INVALID_USERNAME',
          messageAr: 'اسم القهوة أو المعلم يجب أن يكون بين 3 و 24 حرفاً.',
        },
        400,
      );
    }

    if (!GOVERNORATES_MAP[governorate]) {
      return c.json(
        {
          ok: false as const,
          error: 'Invalid Egyptian governorate',
          code: 'INVALID_GOVERNORATE',
          messageAr: 'يرجى اختيار محافظة مصرية صحيحة.',
        },
        400,
      );
    }

    // Strict 1-account-per-email-and-phone uniqueness check
    const existingEmail = await c.env.DB.prepare(
      'SELECT id FROM players WHERE LOWER(email) = ?',
    )
      .bind(email)
      .first<{ id: string }>();

    if (existingEmail) {
      return c.json(
        {
          ok: false as const,
          error: 'An account with this email already exists',
          code: 'EMAIL_EXISTS',
          messageAr: 'هذا البريد الإلكتروني مسجل بالفعل بحساب آخر. يرجى تسجيل الدخول بدلاً من ذلك.',
        },
        409,
      );
    }

    const existingPhone = await c.env.DB.prepare(
      'SELECT id FROM players WHERE phone = ?',
    )
      .bind(phone)
      .first<{ id: string }>();

    if (existingPhone) {
      return c.json(
        {
          ok: false as const,
          error: 'An account with this Egyptian phone number already exists',
          code: 'PHONE_EXISTS',
          messageAr: 'رقم الموبايل مسجل بالفعل بحساب آخر! يُسمح بحساب واحد فقط لكل رقم مصري.',
        },
        409,
      );
    }

    const existingUsername = await c.env.DB.prepare(
      'SELECT id FROM players WHERE LOWER(username) = LOWER(?)',
    )
      .bind(username)
      .first<{ id: string }>();

    if (existingUsername) {
      return c.json(
        {
          ok: false as const,
          error: 'This username is already taken',
          code: 'USERNAME_EXISTS',
          messageAr: 'اسم القهوة مستخدم بالفعل! اختر اسماً مميزاً لقهوتك.',
        },
        409,
      );
    }
  } else {
    // Login mode: ensure real player account exists
    const existing = await c.env.DB.prepare(
      'SELECT id FROM players WHERE LOWER(email) = ? AND is_bot = 0',
    )
      .bind(email)
      .first<{ id: string }>();

    if (!existing) {
      return c.json(
        {
          ok: false as const,
          error: 'No account found with this email',
          code: 'ACCOUNT_NOT_FOUND',
          messageAr: 'لا يوجد حساب مسجل بهذا البريد الإلكتروني. أنشئ حساباً جديداً أولاً.',
        },
        404,
      );
    }
  }

  const nowMs = Date.now();
  const expiresAt = nowMs + OTP_EXPIRY_SEC * 1000;
  const code = generateNumericOtp(OTP_CONFIG.length);
  const otpSecret = c.env.OTP_SECRET || c.env.JWT_SECRET;
  const codeHash = await hashOtpCode(email, code, otpSecret);
  const otpId = `otp_${crypto.randomUUID()}`;

  await c.env.DB.batch([
    c.env.DB.prepare(
      'UPDATE otp_codes SET used = 1 WHERE LOWER(email) = ? AND used = 0',
    ).bind(email),
    c.env.DB.prepare(
      `INSERT INTO otp_codes
        (id, email, phone, username, governorate, purpose, code_hash, expires_at, attempts, used, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?)`,
    ).bind(otpId, email, phone, username, governorate, mode, codeHash, expiresAt, nowMs),
  ]);

  const delivery = await sendOtpEmail(c.env, email, code, mode);

  const response: RequestOtpResponse = {
    ok: true,
    email,
    mode,
    expiresInSec: OTP_EXPIRY_SEC,
    messageAr:
      delivery.deliveredVia === 'dev_mock'
        ? 'تم إنشاء كود التحقق (وضع التجربة المحلي — الكود ظاهر أسفله وفي السجل).'
        : 'تم إرسال كود التحقق المكون من 6 أرقام إلى بريدك الإلكتروني.',
    ...(delivery.exposeDevOtp ? { devOtp: code } : {}),
  };

  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/auth/verify-otp
// -----------------------------------------------------------------------------
authRoutes.post('/verify-otp', async (c) => {
  let body: Partial<VerifyOtpRequest>;
  try {
    body = await c.req.json<Partial<VerifyOtpRequest>>();
  } catch {
    return c.json(
      {
        ok: false as const,
        error: 'Invalid JSON body',
        code: 'INVALID_JSON',
        messageAr: 'صيغة البيانات المرسلة غير صالحة.',
      },
      400,
    );
  }

  const email = (body.email ?? '').trim().toLowerCase();
  const code = (body.code ?? '').trim();

  if (!isValidEmail(email) || !/^\d{6}$/.test(code)) {
    return c.json(
      {
        ok: false as const,
        error: 'Valid email and 6-digit OTP code are required',
        code: 'INVALID_OTP_FORMAT',
        messageAr: 'يرجى إدخال البريد الإلكتروني وكود التحقق المكون من 6 أرقام.',
      },
      400,
    );
  }

  const nowMs = Date.now();
  const otpRow = await c.env.DB.prepare(
    `SELECT * FROM otp_codes
     WHERE LOWER(email) = ? AND used = 0
     ORDER BY created_at DESC LIMIT 1`,
  )
    .bind(email)
    .first<OtpCodeRow>();

  if (!otpRow) {
    return c.json(
      {
        ok: false as const,
        error: 'No active OTP found; please request a new code',
        code: 'OTP_NOT_FOUND',
        messageAr: 'لا يوجد كود تحقق نشط. يرجى طلب كود جديد.',
      },
      400,
    );
  }

  if (otpRow.expires_at <= nowMs) {
    await c.env.DB.prepare('UPDATE otp_codes SET used = 1 WHERE id = ?').bind(otpRow.id).run();
    return c.json(
      {
        ok: false as const,
        error: 'OTP has expired',
        code: 'OTP_EXPIRED',
        messageAr: 'انتهت صلاحية كود التحقق. يرجى طلب كود جديد.',
      },
      400,
    );
  }

  if (otpRow.attempts >= OTP_CONFIG.maxAttempts) {
    await c.env.DB.prepare('UPDATE otp_codes SET used = 1 WHERE id = ?').bind(otpRow.id).run();
    return c.json(
      {
        ok: false as const,
        error: 'Maximum OTP verification attempts exceeded',
        code: 'OTP_MAX_ATTEMPTS',
        messageAr: 'تم استنفاد عدد المحاولات المسموح بها. يرجى طلب كود تحقق جديد.',
      },
      429,
    );
  }

  const otpSecret = c.env.OTP_SECRET || c.env.JWT_SECRET;
  const expectedHash = await hashOtpCode(email, code, otpSecret);

  if (!constantTimeEqual(expectedHash, otpRow.code_hash)) {
    const nextAttempts = otpRow.attempts + 1;
    const exhausted = nextAttempts >= OTP_CONFIG.maxAttempts ? 1 : 0;
    await c.env.DB.prepare(
      'UPDATE otp_codes SET attempts = ?, used = ? WHERE id = ?',
    )
      .bind(nextAttempts, exhausted, otpRow.id)
      .run();

    const remaining = Math.max(0, OTP_CONFIG.maxAttempts - nextAttempts);
    return c.json(
      {
        ok: false as const,
        error: 'Incorrect OTP code',
        code: 'OTP_INVALID',
        messageAr:
          remaining > 0
            ? `كود التحقق غير صحيح. متبقي ${remaining} محاولات.`
            : 'كود التحقق غير صحيح وتم إلغاؤه. يرجى طلب كود جديد.',
      },
      400,
    );
  }

  // Mark OTP used atomically (prevents concurrent replay)
  const consumeRes = await c.env.DB.prepare(
    'UPDATE otp_codes SET used = 1 WHERE id = ? AND used = 0',
  )
    .bind(otpRow.id)
    .run();

  if ((consumeRes.meta.changes ?? 0) !== 1) {
    return c.json(
      {
        ok: false as const,
        error: 'OTP was already used',
        code: 'OTP_ALREADY_USED',
        messageAr: 'تم استخدام هذا الكود بالفعل. يرجى طلب كود جديد.',
      },
      409,
    );
  }

  let playerId: string;
  let isNewPlayer = false;

  if (otpRow.purpose === 'register') {
    if (!otpRow.phone || !otpRow.username || !otpRow.governorate) {
      return c.json(
        {
          ok: false as const,
          error: 'Registration payload incomplete',
          code: 'INCOMPLETE_REGISTRATION',
          messageAr: 'بيانات التسجيل غير مكتملة، يرجى المحاولة مرة أخرى.',
        },
        400,
      );
    }

    playerId = `plr_${crypto.randomUUID()}`;
    isNewPlayer = true;

    const starterPlaced: PlacedStation[] = STARTER_STATIONS.map((s, idx) => ({
      id: `st_${crypto.randomUUID()}_${idx}`,
      playerId,
      type: s.type,
      level: s.level,
      x: s.x,
      y: s.y,
      status: 'active',
      targetLevel: s.level,
      upgradeEndsAt: null,
      createdAt: new Date(nowMs).toISOString(),
    }));

    const initialStats = computeEmpireStats(
      starterPlaced,
      STARTING_RESOURCES.builderSlots,
      null,
      nowMs,
    );

    const createStatements: D1PreparedStatement[] = [
      c.env.DB.prepare(
        `INSERT INTO players (
          id, email, phone, username, governorate,
          coins, gems, trophies, xp, vibe, esports_power, hq_level,
          builders_total, instant_speedups, vip_until, neon_theme, vip_badge,
          shield_until, total_raids_won, total_raids_lost,
          last_collected_at, state_version, is_bot, is_admin, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, NULL, 0, 0, NULL, 0, 0, ?, 1, 0, 0, ?, ?)`,
      ).bind(
        playerId,
        email,
        otpRow.phone,
        otpRow.username,
        otpRow.governorate,
        STARTING_RESOURCES.coins,
        STARTING_RESOURCES.gems,
        STARTING_RESOURCES.trophies,
        initialStats.vibe,
        initialStats.esportsPower,
        initialStats.hqLevel,
        STARTING_RESOURCES.builderSlots,
        STARTING_RESOURCES.instantSpeedups,
        nowMs,
        nowMs,
        nowMs,
      ),
      ...starterPlaced.map((st) =>
        c.env.DB.prepare(
          `INSERT INTO stations
            (id, player_id, type, level, target_level, status, grid_x, grid_y, upgrade_completes_at, created_at)
           VALUES (?, ?, ?, ?, ?, 'active', ?, ?, NULL, ?)`,
        ).bind(st.id, playerId, st.type, st.level, st.targetLevel, st.x, st.y, nowMs),
      ),
    ];

    try {
      await c.env.DB.batch(createStatements);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('UNIQUE') || msg.includes('CONSTRAINT')) {
        return c.json(
          {
            ok: false as const,
            error: 'Email, phone, or username already registered',
            code: 'ACCOUNT_ALREADY_EXISTS',
            messageAr: 'البريد الإلكتروني أو رقم الموبايل أو الاسم مسجل بالفعل بحساب آخر.',
          },
          409,
        );
      }
      throw err;
    }
  } else {
    const existing = await c.env.DB.prepare(
      'SELECT * FROM players WHERE LOWER(email) = ? AND is_bot = 0',
    )
      .bind(email)
      .first<PlayerRow>();

    if (!existing) {
      return c.json(
        {
          ok: false as const,
          error: 'Account not found',
          code: 'ACCOUNT_NOT_FOUND',
          messageAr: 'الحساب غير موجود.',
        },
        404,
      );
    }
    playerId = existing.id;
  }

  const token = await signJwt({ sub: playerId, email }, c.env.JWT_SECRET);
  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json(
      {
        ok: false as const,
        error: 'Failed to load player state',
        code: 'STATE_LOAD_ERROR',
        messageAr: 'حدث خطأ أثناء تحميل بيانات القهوة.',
      },
      500,
    );
  }

  const state = await buildGameStatePayload(c.env, synced, { allowSpawnEvent: false });

  const response: VerifyOtpResponse = {
    ok: true,
    token,
    isNewPlayer,
    state,
  };

  return c.json(response, 200);
});

// -----------------------------------------------------------------------------
// POST /api/auth/phone-login — Direct Egyptian Phone Login / Register
// -----------------------------------------------------------------------------
authRoutes.post('/phone-login', async (c) => {
  let body: {
    mode?: 'login' | 'register';
    phone?: string;
    username?: string;
    governorate?: GovernorateId;
  };
  try {
    body = await c.req.json();
  } catch {
    return c.json(
      { ok: false as const, error: 'Invalid JSON body', code: 'INVALID_JSON', messageAr: 'بيانات غير صالحة.' },
      400,
    );
  }

  const mode = body.mode === 'register' ? 'register' : 'login';
  const phone = (body.phone ?? '').replace(/\s+/g, '').trim();
  if (!isValidEgyptPhone(phone)) {
    return c.json(
      {
        ok: false as const,
        error: 'Invalid Egyptian phone',
        code: 'INVALID_PHONE',
        messageAr: 'اكتب رقم موبايل مصري صحيح (11 رقم يبدأ بـ 010 / 011 / 012 / 015).',
      },
      400,
    );
  }

  const nowMs = Date.now();
  let playerId: string;
  let playerEmail: string;
  let isNewPlayer = false;

  if (mode === 'login') {
    const existing = await c.env.DB.prepare(
      'SELECT * FROM players WHERE phone = ? AND is_bot = 0',
    )
      .bind(phone)
      .first<PlayerRow>();

    if (!existing) {
      return c.json(
        {
          ok: false as const,
          error: 'Account not found',
          code: 'ACCOUNT_NOT_FOUND',
          messageAr: 'الرقم ده مش مسجل — اضغط «حساب جديد» عشان تفتح قهوتك.',
        },
        404,
      );
    }
    playerId = existing.id;
    playerEmail = existing.email;
  } else {
    const username = (body.username ?? '').trim();
    const governorate = body.governorate ?? 'cairo';

    if (!isValidUsername(username)) {
      return c.json(
        {
          ok: false as const,
          error: 'Invalid username',
          code: 'INVALID_USERNAME',
          messageAr: 'اسم القهوة لازم يكون من 3 لـ 24 حرف أو رقم.',
        },
        400,
      );
    }

    const dupPhone = await c.env.DB.prepare('SELECT id FROM players WHERE phone = ?')
      .bind(phone)
      .first<{ id: string }>();

    if (dupPhone) {
      return c.json(
        {
          ok: false as const,
          error: 'Phone already registered',
          code: 'PHONE_EXISTS',
          messageAr: 'الرقم ده مسجل قبل كده — اضغط «تسجيل الدخول».',
        },
        409,
      );
    }

    playerId = `plr_${crypto.randomUUID()}`;
    playerEmail = `${phone}@phone.ahwacyber.local`;
    isNewPlayer = true;

    const batchStatements = [
      c.env.DB.prepare(
        `INSERT INTO players (
          id, username, email, phone, governorate,
          coins, gems, trophies, hq_level, builders_total,
          instant_speedups, vip_until, vip_badge, neon_theme,
          shield_until, last_collected_at, state_version,
          is_bot, is_admin, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, 0, NULL, ?, 1, 0, 0, ?, ?)`,
      ).bind(
        playerId,
        username,
        playerEmail,
        phone,
        governorate,
        STARTING_RESOURCES.coins,
        STARTING_RESOURCES.gems,
        STARTING_RESOURCES.trophies,
        1,
        STARTING_RESOURCES.builderSlots,
        STARTING_RESOURCES.instantSpeedups,
        nowMs,
        nowMs,
        nowMs,
      ),
      ...STARTER_STATIONS.map((st) =>
        c.env.DB.prepare(
          `INSERT INTO stations (
            id, player_id, type, level, target_level, status,
            grid_x, grid_y, upgrade_completes_at, created_at
          ) VALUES (?, ?, ?, ?, ?, 'active', ?, ?, NULL, ?)`,
        ).bind(
          `st_${crypto.randomUUID()}`,
          playerId,
          st.type,
          st.level,
          st.level,
          st.x,
          st.y,
          nowMs,
        ),
      ),
    ];

    await c.env.DB.batch(batchStatements);
  }

  const token = await signJwt({ sub: playerId, email: playerEmail }, c.env.JWT_SECRET);
  const synced = await loadAndAutoCompletePlayer(c.env, playerId, { nowMs });
  if (!synced) {
    return c.json(
      { ok: false as const, error: 'Failed to load player state', code: 'STATE_LOAD_ERROR', messageAr: 'تعذر تحميل بيانات القهوة.' },
      500,
    );
  }

  const state = await buildGameStatePayload(c.env, synced, { allowSpawnEvent: false });
  const response: VerifyOtpResponse = {
    ok: true,
    token,
    isNewPlayer,
    state,
  };
  return c.json(response, 200);
});
