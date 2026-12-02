import type { FineInvoice, PushNotificationPayload } from '@/types/domain';

/**
 * TRIGGER NOTIFIKASI PEMBAYARAN & DENDA (YG-07, SRS-15).
 *
 * Fungsi murni tanpa dependensi SDK mobile sehingga dapat digunakan bersama oleh
 * aplikasi React Native (`notification.ts`) maupun backend relay Node.js (`notifier/index.js`).
 */

function formatRupiahPlain(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp${safe.toLocaleString('id-ID')}`;
}

/**
 * Mendeteksi tagihan denda baru yang perlu diberitahukan kepada praktikan.
 */
export function detectFineCreated(
  prev: FineInvoice | undefined | null,
  next: FineInvoice,
): boolean {
  if (prev) return false;
  return next.status === 'unpaid' || next.status === 'pending';
}

/**
 * Mendeteksi transisi tagihan menjadi lunas (`paid`) setelah verifikasi webhook pembayaran.
 */
export function detectPaymentSucceeded(
  prev: FineInvoice | undefined | null,
  next: FineInvoice,
): boolean {
  if (!prev) return false;
  return prev.status !== 'paid' && next.status === 'paid';
}

/**
 * Mendeteksi transisi pembayaran gagal atau kedaluwarsa (`failed` / `expired`).
 */
export function detectPaymentFailed(
  prev: FineInvoice | undefined | null,
  next: FineInvoice,
): boolean {
  if (!prev) return false;
  const wasFailed = prev.status === 'failed' || prev.status === 'expired';
  const isFailed = next.status === 'failed' || next.status === 'expired';
  return !wasFailed && isFailed;
}

export function buildFineCreatedPayload(invoice: FineInvoice): PushNotificationPayload {
  return {
    title: 'SIPRAK Informatika Undip',
    body: `Tagihan Denda Baru: ${formatRupiahPlain(invoice.amount)} untuk ${invoice.courseName} (${invoice.classGroup}). Ketuk untuk membayar.`,
    data: {
      type: 'FINE_CREATED',
      invoiceId: invoice.id,
      sessionId: invoice.sessionId,
      screen: `/praktikan/denda/pay/${invoice.id}`,
      params: {
        invoiceId: invoice.id,
        sessionId: invoice.sessionId,
      },
    },
  };
}

export function buildPaymentSuccessPayload(invoice: FineInvoice): PushNotificationPayload {
  return {
    title: 'SIPRAK Informatika Undip',
    body: `Pembayaran Berhasil: Denda ${formatRupiahPlain(invoice.amount)} untuk ${invoice.courseName} telah lunas.`,
    data: {
      type: 'PAYMENT_SUCCESS',
      invoiceId: invoice.id,
      orderId: invoice.lastOrderId,
      sessionId: invoice.sessionId,
      screen: '/praktikan/denda/history',
      params: {
        invoiceId: invoice.id,
        ...(invoice.lastOrderId ? { orderId: invoice.lastOrderId } : {}),
      },
    },
  };
}

export function buildPaymentFailedPayload(invoice: FineInvoice): PushNotificationPayload {
  const statusDesc =
    invoice.status === 'expired' ? 'kedaluwarsa' : 'gagal atau membutuhkan tindak lanjut';

  return {
    title: 'SIPRAK Informatika Undip',
    body: `Pembayaran Denda ${statusDesc}: ${formatRupiahPlain(invoice.amount)} untuk ${invoice.courseName}. Ketuk untuk mencoba lagi.`,
    data: {
      type: 'PAYMENT_FAILED',
      invoiceId: invoice.id,
      orderId: invoice.lastOrderId,
      sessionId: invoice.sessionId,
      screen: `/praktikan/denda/pay/${invoice.id}`,
      params: {
        invoiceId: invoice.id,
        status: invoice.status,
      },
    },
  };
}
