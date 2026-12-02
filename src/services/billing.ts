import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  where,
} from '@react-native-firebase/firestore';
import { useSyncExternalStore } from 'react';

import type {
  AttendanceStatus,
  FineInvoice,
  FineInvoiceStatus,
  PaymentTransaction,
  PaymentTransactionStatus,
} from '@/types/domain';
import type {
  BillingService,
  CreateFineInvoiceInput,
  CreateFineInvoiceResult,
} from './contracts/sprint4-contracts';
import { firebaseAuth, firestore } from './firebase/config';

/**
 * BILLING SERVICE (YG-02, SRS-12, SRS-16).
 *
 * Mengelola pembuatan tagihan denda keterlambatan secara idempoten (1 kejadian = 1 tagihan)
 * pada koleksi Firestore `fines` serta pembacaan persisten `payment_transactions`.
 *
 * Aturan mutlak:
 * - Presensi tepat waktu atau izin disetujui TIDAK BOLEH menghasilkan tagihan denda.
 * - Pembayaran denda TIDAK PERNAH mengubah `attendanceStatus` atau `checkInAt`.
 */

const FINES_COLLECTION = 'fines';
const TRANSACTIONS_COLLECTION = 'payment_transactions';

let invoicesCache: FineInvoice[] = [];
let transactionsCache: PaymentTransaction[] = [];

const invoiceListeners = new Set<() => void>();
const transactionListeners = new Set<() => void>();

let unsubInvoices: (() => void) | null = null;
let unsubTransactions: (() => void) | null = null;
let activeScopeKey: string | null = null;

function emitInvoices() {
  invoiceListeners.forEach((l) => {
    try {
      l();
    } catch (error) {
      console.warn('[billing] Listener invoice error:', error);
    }
  });
}

function emitTransactions() {
  transactionListeners.forEach((l) => {
    try {
      l();
    } catch (error) {
      console.warn('[billing] Listener transaksi error:', error);
    }
  });
}

function sortByNewest<T extends { createdAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function sanitizeIdPart(raw: string): string {
  return raw.trim().replace(/[^A-Za-z0-9_-]/g, '_');
}

/**
 * Membentuk ID dokumen deterministik untuk mencegah tagihan ganda
 * pada kejadian keterlambatan yang sama (SRS-12).
 */
export function buildFineInvoiceId(sessionId: string, attendanceId: string, nim?: string): string {
  const sessionPart = sanitizeIdPart(sessionId);
  const attendancePart = sanitizeIdPart(attendanceId || nim || 'unknown');
  return `fine_${sessionPart}_${attendancePart}`;
}

function normalizeInvoiceStatus(raw: unknown): FineInvoiceStatus {
  if (
    raw === 'unpaid' ||
    raw === 'pending' ||
    raw === 'paid' ||
    raw === 'failed' ||
    raw === 'expired'
  ) {
    return raw;
  }
  return 'unpaid';
}

function normalizeAttendanceStatus(raw: unknown): AttendanceStatus {
  if (
    raw === 'belum-hadir' ||
    raw === 'tepat-waktu' ||
    raw === 'terlambat' ||
    raw === 'izin' ||
    raw === 'alpa'
  ) {
    return raw;
  }
  return 'terlambat';
}

function normalizeTransactionStatus(raw: unknown): PaymentTransactionStatus {
  if (raw === 'pending' || raw === 'success' || raw === 'failed') {
    return raw;
  }
  return 'pending';
}

function mapInvoiceDoc(id: string, data: Record<string, unknown>): FineInvoice {
  return {
    id,
    praktikanUid: typeof data.praktikanUid === 'string' ? data.praktikanUid : undefined,
    praktikanId: String(data.praktikanId ?? ''),
    praktikanName: String(data.praktikanName ?? ''),
    nim: String(data.nim ?? ''),
    sessionId: String(data.sessionId ?? ''),
    classId: String(data.classId ?? ''),
    laboratoryId: typeof data.laboratoryId === 'string' ? data.laboratoryId : undefined,
    laboratoryName: typeof data.laboratoryName === 'string' ? data.laboratoryName : undefined,
    courseName: String(data.courseName ?? ''),
    classGroup: String(data.classGroup ?? ''),
    sessionDateLabel: String(data.sessionDateLabel ?? ''),
    attendanceId: String(data.attendanceId ?? ''),
    checkInAt: String(data.checkInAt ?? ''),
    lateMinutes: Number(data.lateMinutes ?? 0),
    gracePeriodMinutes: Number(data.gracePeriodMinutes ?? 0),
    amount: Number(data.amount ?? 0),
    attendanceStatus: normalizeAttendanceStatus(data.attendanceStatus),
    status: normalizeInvoiceStatus(data.status),
    createdAt: String(data.createdAt ?? new Date(0).toISOString()),
    updatedAt: String(data.updatedAt ?? data.createdAt ?? new Date(0).toISOString()),
    paidAt: typeof data.paidAt === 'string' ? data.paidAt : undefined,
    lastOrderId: typeof data.lastOrderId === 'string' ? data.lastOrderId : undefined,
    provider:
      data.provider === 'xendit' || data.provider === 'midtrans' ? data.provider : undefined,
    xenditInvoiceId: typeof data.xenditInvoiceId === 'string' ? data.xenditInvoiceId : undefined,
    xenditStatus: typeof data.xenditStatus === 'string' ? data.xenditStatus : undefined,
    invoiceUrl:
      typeof data.invoiceUrl === 'string'
        ? data.invoiceUrl
        : typeof data.snapRedirectUrl === 'string'
          ? data.snapRedirectUrl
          : undefined,
    invoiceExpiresAt:
      typeof data.invoiceExpiresAt === 'string' ? data.invoiceExpiresAt : undefined,
    snapToken: typeof data.snapToken === 'string' ? data.snapToken : undefined,
    snapRedirectUrl: typeof data.snapRedirectUrl === 'string' ? data.snapRedirectUrl : undefined,
    paymentType: typeof data.paymentType === 'string' ? data.paymentType : undefined,
  };
}

function mapTransactionDoc(id: string, data: Record<string, unknown>): PaymentTransaction {
  return {
    id,
    orderId: String(data.orderId ?? id),
    invoiceId: String(data.invoiceId ?? ''),
    provider:
      data.provider === 'xendit' || data.provider === 'midtrans' ? data.provider : undefined,
    xenditInvoiceId: typeof data.xenditInvoiceId === 'string' ? data.xenditInvoiceId : undefined,
    xenditStatus: typeof data.xenditStatus === 'string' ? data.xenditStatus : undefined,
    invoiceUrl:
      typeof data.invoiceUrl === 'string'
        ? data.invoiceUrl
        : typeof data.redirectUrl === 'string'
          ? data.redirectUrl
          : undefined,
    praktikanUid: typeof data.praktikanUid === 'string' ? data.praktikanUid : undefined,
    praktikanId: String(data.praktikanId ?? ''),
    praktikanName: String(data.praktikanName ?? ''),
    nim: String(data.nim ?? ''),
    sessionId: String(data.sessionId ?? ''),
    courseName: String(data.courseName ?? ''),
    classGroup: String(data.classGroup ?? ''),
    sessionDateLabel: String(data.sessionDateLabel ?? ''),
    invoiceCreatedAt: String(data.invoiceCreatedAt ?? data.createdAt ?? ''),
    amount: Number(data.amount ?? 0),
    status: normalizeTransactionStatus(data.status),
    midtransTransactionId:
      typeof data.midtransTransactionId === 'string' ? data.midtransTransactionId : undefined,
    midtransTransactionStatus:
      typeof data.midtransTransactionStatus === 'string' ? data.midtransTransactionStatus : undefined,
    fraudStatus: typeof data.fraudStatus === 'string' ? data.fraudStatus : undefined,
    paymentType: typeof data.paymentType === 'string' ? data.paymentType : undefined,
    snapToken: typeof data.snapToken === 'string' ? data.snapToken : undefined,
    redirectUrl: typeof data.redirectUrl === 'string' ? data.redirectUrl : undefined,
    transactionTime: typeof data.transactionTime === 'string' ? data.transactionTime : undefined,
    settlementTime: typeof data.settlementTime === 'string' ? data.settlementTime : undefined,
    failureReason: typeof data.failureReason === 'string' ? data.failureReason : undefined,
    createdAt: String(data.createdAt ?? new Date(0).toISOString()),
    updatedAt: String(data.updatedAt ?? data.createdAt ?? new Date(0).toISOString()),
  };
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

function upsertInvoiceInCache(invoice: FineInvoice) {
  const idx = invoicesCache.findIndex((item) => item.id === invoice.id);
  if (idx >= 0) {
    const next = [...invoicesCache];
    next[idx] = invoice;
    invoicesCache = sortByNewest(next);
  } else {
    invoicesCache = sortByNewest([invoice, ...invoicesCache]);
  }
  emitInvoices();
}

function stopSync() {
  unsubInvoices?.();
  unsubTransactions?.();
  unsubInvoices = null;
  unsubTransactions = null;
  activeScopeKey = null;
}

function startSync(nimFilter?: string) {
  const currentUid = firebaseAuth?.currentUser?.uid;
  if (!currentUid) return;

  const desiredScope = nimFilter?.trim() ? `nim:${nimFilter.trim()}` : 'all';
  if (unsubInvoices && activeScopeKey === desiredScope) return;
  if (unsubInvoices) stopSync();

  activeScopeKey = desiredScope;

  try {
    const finesRef = collection(firestore, FINES_COLLECTION);
    const finesQuery = nimFilter?.trim()
      ? query(finesRef, where('nim', '==', nimFilter.trim()))
      : finesRef;

    unsubInvoices = onSnapshot(
      finesQuery,
      (snap) => {
        const mapped = snap.docs.map((d) =>
          mapInvoiceDoc(d.id, d.data() as Record<string, unknown>),
        );
        invoicesCache = sortByNewest(mapped);
        emitInvoices();
      },
      (error) => {
        console.warn('[billing] Listener fines error:', error);
      },
    );

    const txRef = collection(firestore, TRANSACTIONS_COLLECTION);
    const txQuery = nimFilter?.trim()
      ? query(txRef, where('nim', '==', nimFilter.trim()))
      : txRef;

    unsubTransactions = onSnapshot(
      txQuery,
      (snap) => {
        const mapped = snap.docs.map((d) =>
          mapTransactionDoc(d.id, d.data() as Record<string, unknown>),
        );
        transactionsCache = sortByNewest(mapped);
        emitTransactions();
      },
      (error) => {
        console.warn('[billing] Listener payment_transactions error:', error);
      },
    );
  } catch (error) {
    console.warn('[billing] Gagal memasang listener billing:', error);
  }
}

export function subscribeFineInvoices(listener: () => void, nimFilter?: string): () => void {
  invoiceListeners.add(listener);
  startSync(nimFilter);
  return () => {
    invoiceListeners.delete(listener);
    if (invoiceListeners.size === 0 && transactionListeners.size === 0) {
      stopSync();
    }
  };
}

export function subscribePaymentTransactions(listener: () => void, nimFilter?: string): () => void {
  transactionListeners.add(listener);
  startSync(nimFilter);
  return () => {
    transactionListeners.delete(listener);
    if (invoiceListeners.size === 0 && transactionListeners.size === 0) {
      stopSync();
    }
  };
}

export function useFineInvoices(nim?: string): FineInvoice[] {
  const normalizedNim = nim?.trim() || undefined;
  const all = useSyncExternalStore(
    (listener) => subscribeFineInvoices(listener, normalizedNim),
    () => invoicesCache,
    () => invoicesCache,
  );
  if (!normalizedNim) return all;
  return all.filter((inv) => inv.nim === normalizedNim);
}

export function useFineInvoice(invoiceId?: string, nim?: string): FineInvoice | undefined {
  const all = useFineInvoices(nim);
  if (!invoiceId) return undefined;
  return all.find((inv) => inv.id === invoiceId);
}

export function usePaymentTransactions(nim?: string): PaymentTransaction[] {
  const normalizedNim = nim?.trim() || undefined;
  const all = useSyncExternalStore(
    (listener) => subscribePaymentTransactions(listener, normalizedNim),
    () => transactionsCache,
    () => transactionsCache,
  );
  if (!normalizedNim) return all;
  return all.filter((tx) => tx.nim === normalizedNim);
}

/**
 * Sinkronisasi eksplisit dari Firestore (berguna setelah redirect/checkout atau pull-to-refresh).
 */
export async function refreshBillingSnapshot(nim?: string): Promise<void> {
  if (!firebaseAuth?.currentUser) return;

  try {
    const cleanNim = nim?.trim();
    const finesSnap = await getDocs(
      cleanNim
        ? query(collection(firestore, FINES_COLLECTION), where('nim', '==', cleanNim))
        : collection(firestore, FINES_COLLECTION),
    );
    invoicesCache = sortByNewest(
      finesSnap.docs.map((d) => mapInvoiceDoc(d.id, d.data() as Record<string, unknown>)),
    );
    emitInvoices();

    const txSnap = await getDocs(
      cleanNim
        ? query(collection(firestore, TRANSACTIONS_COLLECTION), where('nim', '==', cleanNim))
        : collection(firestore, TRANSACTIONS_COLLECTION),
    );
    transactionsCache = sortByNewest(
      txSnap.docs.map((d) => mapTransactionDoc(d.id, d.data() as Record<string, unknown>)),
    );
    emitTransactions();
  } catch (error) {
    console.warn('[billing] Gagal refresh snapshot billing:', error);
  }
}

export async function getFineInvoiceById(invoiceId: string): Promise<FineInvoice | null> {
  const cached = invoicesCache.find((inv) => inv.id === invoiceId);
  if (firebaseAuth?.currentUser) {
    try {
      const snap = await getDoc(doc(firestore, FINES_COLLECTION, invoiceId));
      if (snap.exists()) {
        const mapped = mapInvoiceDoc(snap.id, snap.data() as Record<string, unknown>);
        upsertInvoiceInCache(mapped);
        return mapped;
      }
    } catch (error) {
      console.warn('[billing] Gagal membaca detail tagihan:', error);
    }
  }
  return cached ?? null;
}

export const billingService: BillingService = {
  async createFineInvoice(input: CreateFineInvoiceInput): Promise<CreateFineInvoiceResult> {
    if (input.attendanceStatus === 'izin') {
      return {
        ok: false,
        invoiceId: '',
        created: false,
        reason: 'Praktikan berstatus izin tidak dikenakan denda keterlambatan.',
      };
    }

    if (input.attendanceStatus === 'tepat-waktu') {
      return {
        ok: false,
        invoiceId: '',
        created: false,
        reason: 'Presensi tepat waktu tidak dikenakan denda.',
      };
    }

    if (!input.sessionId?.trim() || !input.nim?.trim() || !input.attendanceId?.trim()) {
      return {
        ok: false,
        invoiceId: '',
        created: false,
        reason: 'Data sesi, NIM, dan ID presensi wajib diisi untuk membuat tagihan.',
      };
    }

    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      return {
        ok: false,
        invoiceId: '',
        created: false,
        reason: 'Nominal denda harus lebih dari Rp0.',
      };
    }

    const invoiceId = buildFineInvoiceId(input.sessionId, input.attendanceId, input.nim);

    const cachedDuplicate = invoicesCache.find(
      (inv) =>
        inv.id === invoiceId ||
        (inv.sessionId === input.sessionId &&
          (inv.attendanceId === input.attendanceId || inv.nim === input.nim.trim())),
    );
    if (cachedDuplicate) {
      return {
        ok: true,
        invoiceId: cachedDuplicate.id,
        created: false,
        invoice: cachedDuplicate,
      };
    }

    const nowIso = new Date().toISOString();
    const newInvoice: FineInvoice = {
      id: invoiceId,
      praktikanUid: input.praktikanUid?.trim() || firebaseAuth?.currentUser?.uid || undefined,
      praktikanId: input.praktikanId.trim(),
      praktikanName: input.praktikanName.trim(),
      nim: input.nim.trim(),
      sessionId: input.sessionId.trim(),
      classId: input.classId.trim(),
      laboratoryId: input.laboratoryId?.trim() || undefined,
      courseName: input.courseName.trim(),
      classGroup: input.classGroup.trim(),
      sessionDateLabel: input.sessionDateLabel.trim(),
      attendanceId: input.attendanceId.trim(),
      checkInAt: input.checkInAt.trim(),
      lateMinutes: Math.max(1, Math.round(input.lateMinutes)),
      gracePeriodMinutes: Math.max(0, Math.round(input.gracePeriodMinutes)),
      amount: Math.round(input.amount),
      attendanceStatus: input.attendanceStatus ?? 'terlambat',
      status: 'unpaid',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (firebaseAuth?.currentUser) {
      try {
        let resolvedInvoice: FineInvoice = newInvoice;
        let createdInFirestore = true;

        await runTransaction(firestore, async (transaction) => {
          const ref = doc(firestore, FINES_COLLECTION, invoiceId);
          const snap = await transaction.get(ref);
          if (snap.exists()) {
            resolvedInvoice = mapInvoiceDoc(snap.id, snap.data() as Record<string, unknown>);
            createdInFirestore = false;
            return;
          }

          const { id: _id, ...payload } = newInvoice;
          transaction.set(ref, stripUndefined(payload));
        });

        upsertInvoiceInCache(resolvedInvoice);
        return {
          ok: true,
          invoiceId: resolvedInvoice.id,
          created: createdInFirestore,
          invoice: resolvedInvoice,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Gagal menyimpan tagihan denda.';
        return { ok: false, invoiceId, created: false, reason: message };
      }
    }

    upsertInvoiceInCache(newInvoice);
    return {
      ok: true,
      invoiceId,
      created: true,
      invoice: newInvoice,
    };
  },

  async getInvoicesByNim(nim: string): Promise<FineInvoice[]> {
    const cleanNim = nim.trim();
    if (!cleanNim) return [];

    if (firebaseAuth?.currentUser) {
      try {
        const snap = await getDocs(
          query(collection(firestore, FINES_COLLECTION), where('nim', '==', cleanNim)),
        );
        const mapped = sortByNewest(
          snap.docs.map((d) => mapInvoiceDoc(d.id, d.data() as Record<string, unknown>)),
        );
        for (const item of mapped) {
          const existingIdx = invoicesCache.findIndex((c) => c.id === item.id);
          if (existingIdx >= 0) {
            invoicesCache[existingIdx] = item;
          } else {
            invoicesCache.push(item);
          }
        }
        invoicesCache = sortByNewest(invoicesCache);
        emitInvoices();
        return mapped;
      } catch (error) {
        console.warn('[billing] Gagal membaca tagihan berdasarkan NIM:', error);
      }
    }

    return sortByNewest(invoicesCache.filter((inv) => inv.nim === cleanNim));
  },

  async getAllInvoices(): Promise<FineInvoice[]> {
    if (firebaseAuth?.currentUser) {
      try {
        const snap = await getDocs(collection(firestore, FINES_COLLECTION));
        const mapped = sortByNewest(
          snap.docs.map((d) => mapInvoiceDoc(d.id, d.data() as Record<string, unknown>)),
        );
        invoicesCache = mapped;
        emitInvoices();
        return mapped;
      } catch (error) {
        console.warn('[billing] Gagal membaca seluruh tagihan:', error);
      }
    }

    return sortByNewest(invoicesCache);
  },
};

export function getCachedInvoicesSnapshot(): FineInvoice[] {
  return invoicesCache;
}

export function getCachedTransactionsSnapshot(): PaymentTransaction[] {
  return transactionsCache;
}

/** Khusus unit test untuk menyuntikkan atau mereset cache lokal secara deterministik. */
export function __setBillingTestState(state: {
  invoices?: FineInvoice[];
  transactions?: PaymentTransaction[];
}): void {
  if (state.invoices) {
    invoicesCache = sortByNewest(state.invoices);
    emitInvoices();
  }
  if (state.transactions) {
    transactionsCache = sortByNewest(state.transactions);
    emitTransactions();
  }
}
