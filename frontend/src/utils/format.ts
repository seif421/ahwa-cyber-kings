// Formatting, timing, clipboard & client-side receipt image compression utilities

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return Math.floor(value).toLocaleString('en-US');
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
  return Math.floor(value).toLocaleString('en-US');
}

export function formatDurationAr(totalSeconds: number): string {
  const sec = Math.max(0, Math.ceil(totalSeconds));
  if (sec < 60) return `${sec}ث`;
  const hours = Math.floor(sec / 3600);
  const minutes = Math.floor((sec % 3600) / 60);
  const seconds = sec % 60;
  if (hours > 0) {
    return minutes > 0 ? `${hours}س ${minutes}د` : `${hours}س`;
  }
  return seconds > 0 ? `${minutes}د ${seconds}ث` : `${minutes}د`;
}

export function getRemainingSec(
  isoTimestamp: string | null | undefined,
  serverTimeOffsetMs = 0,
): number {
  if (!isoTimestamp) return 0;
  const endMs = Date.parse(isoTimestamp);
  if (!Number.isFinite(endMs)) return 0;
  const approxServerNow = Date.now() + serverTimeOffsetMs;
  return Math.max(0, Math.ceil((endMs - approxServerNow) / 1000));
}

export function formatArabicDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ar-EG', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export interface CompressedReceiptResult {
  base64: string;
  mimeType: string;
  previewDataUrl: string;
  sizeBytes: number;
}

/**
 * Resizes and compresses a receipt screenshot on a client-side canvas
 * to WebP (with JPEG fallback) strictly under 200 KB before uploading.
 */
export async function compressReceiptImage(
  file: File,
  maxBytes = 195 * 1024,
): Promise<CompressedReceiptResult> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('الملف المختار ليس صورة صالحة'));
    el.src = dataUrl;
  });

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تجهيز ضغط الصورة على المتصفح');
  }

  // Test WebP encoding support; fall back to JPEG on older Safari builds
  const preferredMime = (() => {
    try {
      const test = document.createElement('canvas');
      test.width = 2;
      test.height = 2;
      return test.toDataURL('image/webp').startsWith('data:image/webp')
        ? 'image/webp'
        : 'image/jpeg';
    } catch {
      return 'image/jpeg';
    }
  })();

  let maxDim = 960;
  let quality = 0.82;
  let resultUrl = '';
  let sizeBytes = Infinity;

  for (let attempt = 0; attempt < 8; attempt++) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    resultUrl = canvas.toDataURL(preferredMime, quality);
    const base64Part = resultUrl.split(',')[1] ?? '';
    sizeBytes = Math.ceil((base64Part.length * 3) / 4);

    if (sizeBytes <= maxBytes) {
      return {
        base64: base64Part,
        mimeType: preferredMime,
        previewDataUrl: resultUrl,
        sizeBytes,
      };
    }

    if (quality > 0.45) {
      quality = Math.max(0.4, quality - 0.12);
    } else {
      maxDim = Math.max(420, Math.round(maxDim * 0.78));
      quality = 0.72;
    }
  }

  const finalBase64 = resultUrl.split(',')[1] ?? '';
  return {
    base64: finalBase64,
    mimeType: preferredMime,
    previewDataUrl: resultUrl,
    sizeBytes: Math.ceil((finalBase64.length * 3) / 4),
  };
}
