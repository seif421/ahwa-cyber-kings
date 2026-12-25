// =============================================================================
// OTP Email Delivery — Brevo / Resend with Zero-Cost Local Dev Fallback
// =============================================================================

import type { Env } from '../env.js';

export interface SendOtpEmailResult {
  deliveredVia: 'brevo' | 'resend' | 'dev_mock';
  exposeDevOtp: boolean;
}

function buildOtpHtml(code: string, purpose: 'register' | 'login'): string {
  const actionAr = purpose === 'register' ? 'تأكيد إنشاء حسابك الجديد' : 'تسجيل الدخول إلى قهوتك';
  return `
    <div dir="rtl" style="font-family: Tahoma, Arial, sans-serif; background:#0f172a; color:#f8fafc; padding:28px; border-radius:16px; max-width:480px; margin:0 auto;">
      <h2 style="color:#f59e0b; margin-top:0;">☕🎮 قهوة وسايبر — Ahwa &amp; Cyber Kings</h2>
      <p style="font-size:16px; line-height:1.6;">أهلاً يا معلم! استخدم الكود التالي لإتمام ${actionAr}:</p>
      <div style="background:#1e293b; border:2px solid #f59e0b; border-radius:12px; padding:18px; text-align:center; font-size:32px; font-weight:bold; letter-spacing:8px; color:#fbbf24; margin:20px 0;">
        ${code}
      </div>
      <p style="color:#94a3b8; font-size:13px;">الكود صالح لمدة 10 دقائق ولا تشاركه مع أي شخص.</p>
    </div>
  `.trim();
}

export async function sendOtpEmail(
  env: Env,
  toEmail: string,
  code: string,
  purpose: 'register' | 'login',
): Promise<SendOtpEmailResult> {
  const isDevMode = env.DEV_MODE === 'true';
  const senderEmail = env.EMAIL_FROM || 'no-reply@ahwacyber.app';
  const subject = `كود التفعيل (${code}) — قهوة وسايبر`;
  const htmlContent = buildOtpHtml(code, purpose);

  // 1. Brevo API
  if (env.BREVO_API_KEY && env.BREVO_API_KEY.trim().length > 0) {
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'api-key': env.BREVO_API_KEY.trim(),
        },
        body: JSON.stringify({
          sender: { name: 'قهوة وسايبر', email: senderEmail },
          to: [{ email: toEmail }],
          subject,
          htmlContent,
        }),
      });
      if (res.ok) {
        return { deliveredVia: 'brevo', exposeDevOtp: isDevMode };
      }
      console.error('[OTP][Brevo] failed:', res.status, await res.text());
    } catch (err) {
      console.error('[OTP][Brevo] error:', err);
    }
  }

  // 2. Resend API
  if (env.RESEND_API_KEY && env.RESEND_API_KEY.trim().length > 0) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.RESEND_API_KEY.trim()}`,
        },
        body: JSON.stringify({
          from: `قهوة وسايبر <${senderEmail}>`,
          to: [toEmail],
          subject,
          html: htmlContent,
        }),
      });
      if (res.ok) {
        return { deliveredVia: 'resend', exposeDevOtp: isDevMode };
      }
      console.error('[OTP][Resend] failed:', res.status, await res.text());
    } catch (err) {
      console.error('[OTP][Resend] error:', err);
    }
  }

  // 3. Local / Dev Zero-Cost Mock Fallback
  console.log(`\n========================================`);
  console.log(`[AHWA-CYBER OTP] Purpose: ${purpose.toUpperCase()}`);
  console.log(`[AHWA-CYBER OTP] Email:   ${toEmail}`);
  console.log(`[AHWA-CYBER OTP] Code:    ${code}`);
  console.log(`========================================\n`);

  return { deliveredVia: 'dev_mock', exposeDevOtp: true };
}
