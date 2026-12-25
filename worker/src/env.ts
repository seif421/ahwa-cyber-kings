// =============================================================================
// Worker Environment Bindings & Hono Context Types
// =============================================================================

export interface Env {
  DB: D1Database;
  RECEIPTS?: R2Bucket;

  // Core config
  DEV_MODE?: string;
  JWT_SECRET: string;
  OTP_SECRET?: string;
  ADMIN_SECRET: string;

  // Email delivery (optional; falls back to devOtp in dev/local mode)
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;

  // Payment channel destinations (supports both naming conventions)
  OWNER_INSTAPAY_IPA?: string;
  OWNER_VF_CASH?: string;
  INSTAPAY_HANDLE?: string;
  VODAFONE_CASH_NUMBER?: string;

  // Telegram 1-Tap approval bot (optional)
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_OWNER_CHAT_ID?: string;
  TELEGRAM_ADMIN_CHAT_ID?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
}

export interface AuthJwtPayload {
  sub: string;
  email: string;
  iat: number;
  exp: number;
}

export interface AppVariables {
  playerId: string;
  playerEmail: string;
  optionalPlayerId?: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
