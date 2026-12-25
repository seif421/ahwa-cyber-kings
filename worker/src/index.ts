// =============================================================================
// "قهوة وسايبر" (Ahwa & Cyber Kings) — Cloudflare Worker Entrypoint (Hono)
// =============================================================================

import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppEnv } from './env.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { gameRoutes } from './routes/game.js';
import { paymentRoutes } from './routes/payments.js';
import { leaderboardRoutes, pvpRoutes } from './routes/pvp.js';

const app = new Hono<AppEnv>();

// CORS for local Vite dev & Cloudflare Pages deployments
app.use(
  '/api/*',
  cors({
    origin: (origin) => origin || '*',
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: [
      'Content-Type',
      'Authorization',
      'X-Admin-Secret',
      'X-Telegram-Bot-Api-Secret-Token',
    ],
    maxAge: 86400,
  }),
);

// Health check
app.get('/api/health', (c) => {
  return c.json({
    ok: true,
    service: 'ahwa-cyber-kings-worker',
    devMode: c.env.DEV_MODE === 'true',
    serverTime: new Date().toISOString(),
  });
});

// Mount API route modules
app.route('/api/auth', authRoutes);
app.route('/api/game', gameRoutes);
app.route('/api/pvp', pvpRoutes);
app.route('/api/leaderboard', leaderboardRoutes);
app.route('/api/payments', paymentRoutes);
app.route('/api/admin', adminRoutes);

// 404 handler
app.notFound((c) => {
  return c.json(
    {
      ok: false as const,
      error: `Route not found: ${c.req.method} ${c.req.path}`,
      code: 'NOT_FOUND',
      messageAr: 'المسار المطلوب غير موجود.',
    },
    404,
  );
});

// Global error handler
app.onError((err, c) => {
  console.error('[Worker Unhandled Error]', err);
  return c.json(
    {
      ok: false as const,
      error: c.env.DEV_MODE === 'true' ? err.message : 'Internal server error',
      code: 'INTERNAL_ERROR',
      messageAr: 'حدث خطأ غير متوقع في الخادم، يرجى المحاولة مرة أخرى.',
    },
    500,
  );
});

export default app;
