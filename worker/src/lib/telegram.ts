// =============================================================================
// Telegram Bot API Helpers — Payment Receipt Notifications & 1-Tap Approval
// =============================================================================

import type { Env } from '../env.js';

export function getTelegramOwnerChatId(env: Env): string {
  return (env.TELEGRAM_OWNER_CHAT_ID || env.TELEGRAM_ADMIN_CHAT_ID || '').trim();
}

export function isTelegramConfigured(env: Env): boolean {
  return Boolean(env.TELEGRAM_BOT_TOKEN?.trim() && getTelegramOwnerChatId(env));
}

export interface SendPaymentNotificationParams {
  orderId: string;
  orderCode: string;
  playerUsername: string;
  playerPhone: string;
  skuNameAr: string;
  amountEgp: number;
  provider: string;
  senderRef: string;
  notes?: string | null;
  receiptBytes?: Uint8Array | null;
  receiptContentType?: string | null;
}

export async function sendTelegramOrderNotification(
  env: Env,
  params: SendPaymentNotificationParams,
): Promise<boolean> {
  if (!isTelegramConfigured(env)) return false;

  const botToken = env.TELEGRAM_BOT_TOKEN!.trim();
  const chatId = getTelegramOwnerChatId(env);

  const providerLabel = params.provider === 'instapay' ? 'InstaPay' : 'Vodafone Cash';
  const captionLines = [
    `💰 طلب شحن جديد — قهوة وسايبر`,
    `• الكود: ${params.orderCode}`,
    `• اللاعب: ${params.playerUsername} (${params.playerPhone})`,
    `• الباقة: ${params.skuNameAr}`,
    `• المبلغ: ${params.amountEgp} EGP`,
    `• الطريقة: ${providerLabel}`,
    `• مرجع التحويل: ${params.senderRef}`,
  ];
  if (params.notes) {
    captionLines.push(`• ملاحظات: ${params.notes}`);
  }
  const caption = captionLines.join('\n');

  const replyMarkup = {
    inline_keyboard: [
      [
        { text: '✅ Approve (اعتماد)', callback_data: `approve:${params.orderId}` },
        { text: '❌ Reject (رفض)', callback_data: `reject:${params.orderId}` },
      ],
    ],
  };

  try {
    if (params.receiptBytes && params.receiptBytes.byteLength > 0) {
      const form = new FormData();
      form.append('chat_id', chatId);
      form.append('caption', caption);
      form.append('reply_markup', JSON.stringify(replyMarkup));
      const mime = params.receiptContentType || 'image/png';
      const ext = mime.includes('webp') ? 'webp' : mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
      const blob = new Blob([params.receiptBytes], { type: mime });
      form.append('photo', blob, `${params.orderCode}.${ext}`);

      const res = await fetch(`https://api.telegram.org/bot${botToken}/sendPhoto`, {
        method: 'POST',
        body: form,
      });
      if (!res.ok) {
        console.error('[Telegram] sendPhoto failed:', res.status, await res.text());
        return false;
      }
      return true;
    }

    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: caption,
        reply_markup: replyMarkup,
      }),
    });
    if (!res.ok) {
      console.error('[Telegram] sendMessage failed:', res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error('[Telegram] notify error:', err);
    return false;
  }
}

export async function answerTelegramCallbackQuery(
  env: Env,
  callbackQueryId: string,
  text: string,
  showAlert: boolean = false,
): Promise<void> {
  const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return;
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        callback_query_id: callbackQueryId,
        text,
        show_alert: showAlert,
      }),
    });
  } catch (err) {
    console.error('[Telegram] answerCallbackQuery error:', err);
  }
}

export async function editTelegramOrderMessage(
  env: Env,
  chatId: number,
  messageId: number,
  statusText: string,
): Promise<void> {
  const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return;

  try {
    // Try editing caption first (photo message), fall back to editing text message
    const captionRes = await fetch(`https://api.telegram.org/bot${botToken}/editMessageCaption`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        message_id: messageId,
        caption: statusText,
        reply_markup: { inline_keyboard: [] },
      }),
    });

    if (!captionRes.ok) {
      await fetch(`https://api.telegram.org/bot${botToken}/editMessageText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: messageId,
          text: statusText,
          reply_markup: { inline_keyboard: [] },
        }),
      });
    }
  } catch (err) {
    console.error('[Telegram] editMessage error:', err);
  }
}
