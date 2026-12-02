import { getIdToken } from '@react-native-firebase/auth';

import { firebaseAuth } from './firebase/config';

/**
 * PAYMENT CLIENT SERVICE (YG-03 / Xendit Invoice API, SRS-14).
 *
 * Klien frontend hanya menghubungi backend Node.js SIPRAK (`EXPO_PUBLIC_BACKEND_URL`)
 * dengan ID Token Firebase Auth. Tidak ada `XENDIT_SECRET_KEY` atau `XENDIT_CALLBACK_TOKEN`
 * di bundle React Native.
 */

export interface CreatePaymentCheckoutResponse {
  ok: true;
  reused: boolean;
  invoiceId: string;
  orderId: string;
  invoiceUrl: string;
  amount: number;
  xenditInvoiceId?: string;
  expiresAt?: string;
}

export type PaymentCheckoutResult =
  | CreatePaymentCheckoutResponse
  | { ok: false; reason: string };

export function getBackendBaseUrl(): string {
  const raw = process.env.EXPO_PUBLIC_BACKEND_URL?.trim() ?? '';
  return raw.replace(/\/+$/, '');
}

export function isPaymentBackendConfigured(): boolean {
  return /^https?:\/\/.+/i.test(getBackendBaseUrl());
}

export async function createPaymentCheckout(
  invoiceId: string,
  options?: { forceNew?: boolean },
): Promise<PaymentCheckoutResult> {
  const baseUrl = getBackendBaseUrl();
  if (!baseUrl) {
    return {
      ok: false,
      reason:
        'URL backend pembayaran (EXPO_PUBLIC_BACKEND_URL) belum dikonfigurasi. Hubungi admin atau lengkapi konfigurasi lingkungan.',
    };
  }

  const currentUser = firebaseAuth?.currentUser;
  if (!currentUser) {
    return {
      ok: false,
      reason: 'Anda harus masuk terlebih dahulu untuk melakukan pembayaran denda.',
    };
  }

  let idToken: string;
  try {
    idToken = await getIdToken(currentUser);
  } catch {
    return {
      ok: false,
      reason: 'Gagal memverifikasi sesi autentikasi Firebase. Coba masuk ulang.',
    };
  }

  try {
    const response = await fetch(`${baseUrl}/api/xendit/create-transaction`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        invoiceId,
        forceNew: Boolean(options?.forceNew),
      }),
    });

    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok || data.ok !== true) {
      const reason =
        typeof data.reason === 'string' && data.reason.trim()
          ? data.reason
          : `Gagal menginisiasi pembayaran online (HTTP ${response.status}).`;
      return { ok: false, reason };
    }

    if (typeof data.invoiceUrl !== 'string' || !data.invoiceUrl.trim()) {
      return {
        ok: false,
        reason: 'Respons backend pembayaran tidak lengkap (invoiceUrl kosong).',
      };
    }

    return {
      ok: true,
      reused: Boolean(data.reused),
      invoiceId: String(data.invoiceId ?? invoiceId),
      orderId: String(data.orderId ?? ''),
      invoiceUrl: data.invoiceUrl,
      amount: Number(data.amount ?? 0),
      xenditInvoiceId:
        typeof data.xenditInvoiceId === 'string' ? data.xenditInvoiceId : undefined,
      expiresAt: typeof data.expiresAt === 'string' ? data.expiresAt : undefined,
    };
  } catch (error) {
    return {
      ok: false,
      reason: `Tidak dapat terhubung ke server pembayaran: ${
        error instanceof Error ? error.message : 'Koneksi gagal'
      }`,
    };
  }
}
