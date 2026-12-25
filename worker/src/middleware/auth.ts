// =============================================================================
// Auth & Admin Middlewares
// =============================================================================

import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../env.js';
import { constantTimeEqual, verifyJwt } from '../lib/crypto.js';

function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = extractBearerToken(c.req.header('Authorization'));
  if (!token) {
    return c.json(
      {
        ok: false as const,
        error: 'Unauthorized',
        code: 'MISSING_TOKEN',
        messageAr: 'يرجى تسجيل الدخول أولاً.',
      },
      401,
    );
  }

  const payload = await verifyJwt(token, c.env.JWT_SECRET);
  if (!payload) {
    return c.json(
      {
        ok: false as const,
        error: 'Invalid or expired token',
        code: 'INVALID_TOKEN',
        messageAr: 'انتهت صلاحية الجلسة، يرجى تسجيل الدخول مرة أخرى.',
      },
      401,
    );
  }

  c.set('playerId', payload.sub);
  c.set('playerEmail', payload.email);
  await next();
};

export const optionalAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = extractBearerToken(c.req.header('Authorization'));
  if (token) {
    const payload = await verifyJwt(token, c.env.JWT_SECRET);
    if (payload) {
      c.set('optionalPlayerId', payload.sub);
    }
  }
  await next();
};

export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const configuredSecret = (c.env.ADMIN_SECRET || '').trim();
  const providedSecret = (
    c.req.header('X-Admin-Secret') ||
    c.req.query('adminSecret') ||
    ''
  ).trim();

  const matchesConfigured =
    Boolean(configuredSecret && providedSecret) &&
    constantTimeEqual(providedSecret, configuredSecret);
  const matchesLocalDevAlias =
    c.env.DEV_MODE === 'true' &&
    Boolean(providedSecret) &&
    constantTimeEqual(providedSecret, 'dev-admin-secret');

  if (!matchesConfigured && !matchesLocalDevAlias) {
    return c.json(
      {
        ok: false as const,
        error: 'Forbidden: invalid admin secret',
        code: 'ADMIN_UNAUTHORIZED',
        messageAr: 'غير مصرح لك بالوصول إلى لوحة الإدارة.',
      },
      403,
    );
  }

  await next();
};
