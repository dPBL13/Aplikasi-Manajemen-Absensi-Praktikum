import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { router } from 'expo-router';

import {
  __setBillingTestState,
  billingService,
  buildFineInvoiceId,
  getCachedInvoicesSnapshot,
  getCachedTransactionsSnapshot,
  refreshBillingSnapshot,
} from '@/services/billing';
import {
  fineSummaryContractProvider,
  summarizeFinesByPeriod,
  summarizeFinesForFilter,
} from '@/services/fine-summary';
import { createMidtransSnapTransaction, getBackendBaseUrl } from '@/services/midtrans-client';
import { parseNotificationContent } from '@/services/notification';
import {
  buildFineCreatedPayload,
  buildPaymentFailedPayload,
  buildPaymentSuccessPayload,
  detectFineCreated,
  detectPaymentFailed,
  detectPaymentSucceeded,
} from '@/services/triggers/payment-triggers';
import type { FineInvoice, PaymentTransaction } from '@/types/domain';
import {
  consumePendingNavigation,
  handleNotificationRoute,
  isRouteAllowed,
  safeInvoiceRoute,
} from '@/utils/notification-deep-link';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const midtransBackend = require('../../notifier/midtrans');

const mockAuthState: { currentUser: any } = { currentUser: null };
const mockGetIdToken = jest.fn(async () => 'mock-firebase-id-token');
const mockGetDoc = jest.fn();
const mockGetDocs = jest.fn();
const mockRunTransaction = jest.fn();

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-notifications', () => ({}));
jest.mock('@react-native-firebase/auth', () => ({
  getIdToken: (...args: any[]) => mockGetIdToken(...(args as [])),
}));
jest.mock('@react-native-firebase/firestore', () => ({
  collection: jest.fn((_db: any, name: string) => ({ __collection: name })),
  doc: jest.fn((_db: any, col: string, id: string) => ({ __collection: col, id })),
  query: jest.fn((colRef: any, ...constraints: any[]) => ({ colRef, constraints })),
  where: jest.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
  getDoc: (...args: any[]) => mockGetDoc(...(args as [])),
  getDocs: (...args: any[]) => mockGetDocs(...(args as [])),
  onSnapshot: jest.fn(() => jest.fn()),
  runTransaction: (...args: any[]) => mockRunTransaction(...(args as [])),
}));
jest.mock('@/services/firebase/config', () => ({
  get firebaseAuth() {
    return mockAuthState;
  },
  firestore: {},
}));

function createInMemoryFirestoreAdmin() {
  const store = new Map<string, Map<string, Record<string, any>>>([
    ['fines', new Map()],
    ['payment_transactions', new Map()],
    ['users', new Map()],
    ['sessions', new Map()],
  ]);

  const makeDocRef = (col: string, id: string) => ({
    id,
    path: `${col}/${id}`,
    async get() {
      const data = store.get(col)?.get(id);
      return {
        exists: Boolean(data),
        id,
        data: () => (data ? { ...data } : undefined),
      };
    },
    async set(data: Record<string, any>) {
      if (!store.has(col)) store.set(col, new Map());
      store.get(col)!.set(id, { ...data });
    },
    async update(updates: Record<string, any>) {
      const existing = store.get(col)?.get(id);
      if (!existing) throw new Error(`Missing doc ${col}/${id}`);
      store.get(col)!.set(id, { ...existing, ...updates });
    },
  });

  return {
    store,
    db: {
      collection: (name: string) => ({
        doc: (id: string) => makeDocRef(name, id),
      }),
      async runTransaction(fn: (tx: any) => Promise<any>) {
        const tx = {
          get: (ref: any) => ref.get(),
          set: (ref: any, data: any) => ref.set(data),
          update: (ref: any, updates: any) => ref.update(updates),
        };
        return fn(tx);
      },
    },
  };
}

const SERVER_KEY = 'SB-Mid-server-test-secret-key-123';

describe('YG-02 BillingService & FineSummaryProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.currentUser = null;
    __setBillingTestState({ invoices: [], transactions: [] });
  });

  it('membuat tagihan denda sekali dan mencegah duplikasi untuk kejadian terlambat yang sama (SRS-12)', async () => {
    const input = {
      praktikanUid: 'uid-prak-1',
      praktikanId: 'p1',
      praktikanName: 'Budi Santoso',
      nim: '24060122130010',
      sessionId: 'ses-mobile-1',
      classId: 'cls-mobile',
      laboratoryId: 'lab-rpl',
      courseName: 'Praktikum Pemrograman Mobile',
      classGroup: 'Kelas A',
      sessionDateLabel: '2 Desember 2026',
      attendanceId: 'att-ses-mobile-1-p1',
      checkInAt: '08:25',
      lateMinutes: 10,
      gracePeriodMinutes: 15,
      amount: 10000,
      attendanceStatus: 'terlambat' as const,
    };

    const first = await billingService.createFineInvoice(input);
    expect(first.ok).toBe(true);
    expect(first.created).toBe(true);
    expect(first.invoiceId).toBe(buildFineInvoiceId('ses-mobile-1', 'att-ses-mobile-1-p1'));
    expect(first.invoice?.status).toBe('unpaid');
    expect(first.invoice?.attendanceStatus).toBe('terlambat');

    const second = await billingService.createFineInvoice(input);
    expect(second.ok).toBe(true);
    expect(second.created).toBe(false);
    expect(second.invoiceId).toBe(first.invoiceId);
    expect(getCachedInvoicesSnapshot()).toHaveLength(1);
  });

  it('menolak pembuatan tagihan denda bila status izin atau tepat waktu (SRS-11, SRS-13)', async () => {
    const base = {
      praktikanId: 'p1',
      praktikanName: 'Budi',
      nim: '24060122130010',
      sessionId: 'ses-1',
      classId: 'cls-1',
      courseName: 'Mobile',
      classGroup: 'A',
      sessionDateLabel: '2 Desember 2026',
      attendanceId: 'att-1',
      checkInAt: '08:05',
      lateMinutes: 0,
      gracePeriodMinutes: 15,
      amount: 10000,
    };

    const permitRes = await billingService.createFineInvoice({
      ...base,
      attendanceStatus: 'izin',
    });
    expect(permitRes.ok).toBe(false);
    expect(permitRes.created).toBe(false);

    const onTimeRes = await billingService.createFineInvoice({
      ...base,
      attendanceStatus: 'tepat-waktu',
    });
    expect(onTimeRes.ok).toBe(false);
    expect(onTimeRes.created).toBe(false);
    expect(getCachedInvoicesSnapshot()).toHaveLength(0);
  });

  it('merangkum keuangan denda berdasarkan filter hari, minggu, dan bulan (SRS-09)', () => {
    const refDate = new Date('2026-12-02T12:00:00.000Z');
    const invoices: FineInvoice[] = [
      {
        id: 'fin-today',
        praktikanId: 'p1',
        praktikanName: 'Andi',
        nim: '24060122120001',
        sessionId: 'ses-1',
        classId: 'cls-1',
        laboratoryName: 'LAB-RPL',
        courseName: 'Mobile',
        classGroup: 'A',
        sessionDateLabel: '2 Des 2026',
        attendanceId: 'att-1',
        checkInAt: '08:25',
        lateMinutes: 10,
        gracePeriodMinutes: 15,
        amount: 10000,
        attendanceStatus: 'terlambat',
        status: 'paid',
        createdAt: '2026-12-02T08:30:00.000Z',
        updatedAt: '2026-12-02T09:00:00.000Z',
        paidAt: '2026-12-02T09:00:00.000Z',
      },
      {
        id: 'fin-5d',
        praktikanId: 'p2',
        praktikanName: 'Budi',
        nim: '24060122130010',
        sessionId: 'ses-2',
        classId: 'cls-1',
        laboratoryName: 'LAB-JARKOM',
        courseName: 'Jarkom',
        classGroup: 'B',
        sessionDateLabel: '27 Nov 2026',
        attendanceId: 'att-2',
        checkInAt: '09:30',
        lateMinutes: 15,
        gracePeriodMinutes: 15,
        amount: 15000,
        attendanceStatus: 'terlambat',
        status: 'pending',
        createdAt: '2026-11-27T09:30:00.000Z',
        updatedAt: '2026-11-27T09:30:00.000Z',
      },
      {
        id: 'fin-20d',
        praktikanId: 'p3',
        praktikanName: 'Citra',
        nim: '24060122140015',
        sessionId: 'ses-3',
        classId: 'cls-2',
        laboratoryName: 'LAB-AI',
        courseName: 'AI',
        classGroup: 'A',
        sessionDateLabel: '12 Nov 2026',
        attendanceId: 'att-3',
        checkInAt: '10:20',
        lateMinutes: 5,
        gracePeriodMinutes: 15,
        amount: 20000,
        attendanceStatus: 'terlambat',
        status: 'paid',
        createdAt: '2026-11-12T10:20:00.000Z',
        updatedAt: '2026-11-12T10:25:00.000Z',
        paidAt: '2026-11-12T10:25:00.000Z',
      },
    ];

    const daySummary = summarizeFinesByPeriod(invoices, 'day', [], refDate);
    expect(daySummary.totalCollected).toBe(10000);
    expect(daySummary.totalPending).toBe(0);
    expect(daySummary.transactionCount).toBe(1);

    const weekSummary = summarizeFinesByPeriod(invoices, 'week', [], refDate);
    expect(weekSummary.totalCollected).toBe(10000);
    expect(weekSummary.totalPending).toBe(15000);
    expect(weekSummary.transactionCount).toBe(2);

    const monthSummary = summarizeFinesByPeriod(invoices, 'month', [], refDate);
    expect(monthSummary.totalCollected).toBe(30000);
    expect(monthSummary.totalPending).toBe(15000);
    expect(monthSummary.transactionCount).toBe(3);

    __setBillingTestState({ invoices });
    const contractSummary = fineSummaryContractProvider.getLabFineHistory('minggu', refDate);
    expect(contractSummary.totalPaidAmount).toBe(10000);
    expect(contractSummary.totalPendingAmount).toBe(15000);
    expect(summarizeFinesForFilter(invoices, 'semua', refDate).totalInvoicesCount).toBe(3);
  });
});

describe('YG-03 & YG-04 Midtrans Sandbox Backend, Signature & Webhook', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.EXPO_PUBLIC_BACKEND_URL;
  });

  it('klien RN menolak checkout bila EXPO_PUBLIC_BACKEND_URL atau auth belum siap dan tidak memakai server key', async () => {
    expect(getBackendBaseUrl()).toBe('');
    const noUrl = await createMidtransSnapTransaction('fine-1');
    expect(noUrl.ok).toBe(false);

    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://siprak-backend.example.com/';
    mockAuthState.currentUser = null;
    const noAuth = await createMidtransSnapTransaction('fine-1');
    expect(noAuth.ok).toBe(false);

    mockAuthState.currentUser = { uid: 'uid-prak-1' };
    const fetchMock = jest.fn(async (_url: any, _init?: any) => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        reused: false,
        invoiceId: 'fine-1',
        orderId: 'SIPRAK-fine-1-abc',
        snapToken: 'snap-tok-123',
        redirectUrl: 'https://app.sandbox.midtrans.com/snap/v2/vtweb/snap-tok-123',
        amount: 10000,
      }),
    }));
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as any;

    try {
      const res = await createMidtransSnapTransaction('fine-1');
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.snapToken).toBe('snap-tok-123');
        expect(res.orderId).toBe('SIPRAK-fine-1-abc');
      }
      expect(fetchMock).toHaveBeenCalledWith(
        'https://siprak-backend.example.com/api/midtrans/create-transaction',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer mock-firebase-id-token',
          }),
        }),
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('membuat transaksi Snap dengan nominal resmi Firestore dan menangani webhook settlement/pending/expire/deny secara idempoten', async () => {
    const { db, store } = createInMemoryFirestoreAdmin();

    // Seed user, session attendance, and invoice
    store.get('users')!.set('uid-prak-1', {
      uid: 'uid-prak-1',
      name: 'Budi Santoso',
      email: 'budi@students.undip.ac.id',
      nim: '24060122130010',
      role: 'praktikan',
    });
    store.get('sessions')!.set('ses-1', {
      id: 'ses-1',
      participants: [{ id: 'p1', nim: '24060122130010', checkInAt: '08:25', attendanceStatus: 'terlambat' }],
    });
    store.get('fines')!.set('fine_ses-1_att-1', {
      id: 'fine_ses-1_att-1',
      praktikanUid: 'uid-prak-1',
      praktikanId: 'p1',
      praktikanName: 'Budi Santoso',
      nim: '24060122130010',
      sessionId: 'ses-1',
      classId: 'cls-1',
      courseName: 'Praktikum Mobile',
      classGroup: 'Kelas A',
      sessionDateLabel: '2 Desember 2026',
      attendanceId: 'att-1',
      checkInAt: '08:25',
      lateMinutes: 10,
      gracePeriodMinutes: 15,
      amount: 10000,
      attendanceStatus: 'terlambat',
      status: 'unpaid',
      createdAt: '2026-12-02T08:25:00.000Z',
      updatedAt: '2026-12-02T08:25:00.000Z',
    });

    const auth = {
      verifyIdToken: jest.fn(async (token: string) => {
        if (token === 'valid-prak') return { uid: 'uid-prak-1', email: 'budi@students.undip.ac.id' };
        if (token === 'other-user') return { uid: 'uid-other', email: 'other@students.undip.ac.id' };
        throw new Error('invalid token');
      }),
    };

    const config = {
      isProduction: false,
      serverKey: SERVER_KEY,
      clientKey: 'SB-Mid-client-123',
      snapApiUrl: 'https://app.sandbox.midtrans.com/snap/v1/transactions',
    };

    // 1. Unauthorized owner rejected (403)
    const forbidden = await midtransBackend.handleCreateTransaction({
      db,
      auth,
      authorizationHeader: 'Bearer other-user',
      body: { invoiceId: 'fine_ses-1_att-1' },
      config,
      fetchFn: jest.fn(),
    });
    expect(forbidden.status).toBe(403);

    // 2. Valid owner creates Snap transaction; tampered client amount ignored
    let capturedMidtransBody: any = null;
    const snapFetch = jest.fn(async (_url: any, init: any) => {
      capturedMidtransBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 201,
        json: async () => ({
          token: 'snap-sandbox-token-1',
          redirect_url: 'https://app.sandbox.midtrans.com/snap/v2/vtweb/snap-sandbox-token-1',
        }),
      };
    }) as any;

    const created = await midtransBackend.handleCreateTransaction({
      db,
      auth,
      authorizationHeader: 'Bearer valid-prak',
      body: { invoiceId: 'fine_ses-1_att-1', amount: 1 }, // tampered amount ignored
      config,
      fetchFn: snapFetch,
    });
    expect(created.status).toBe(200);
    expect(created.body.ok).toBe(true);
    expect(created.body.amount).toBe(10000);
    expect(capturedMidtransBody.transaction_details.gross_amount).toBe(10000);

    const orderId1 = created.body.orderId;
    expect(store.get('fines')!.get('fine_ses-1_att-1')!.status).toBe('pending');
    expect(store.get('payment_transactions')!.get(orderId1)!.status).toBe('pending');

    // 3. Invalid webhook signature rejected (403)
    const badWebhook = await midtransBackend.handleMidtransWebhook({
      db,
      config,
      body: {
        order_id: orderId1,
        status_code: '200',
        gross_amount: '10000.00',
        transaction_status: 'settlement',
        signature_key: 'invalid-signature',
      },
    });
    expect(badWebhook.status).toBe(403);

    // 4. Valid `pending` webhook keeps status pending
    const pendingSig = midtransBackend.computeMidtransSignature({
      orderId: orderId1,
      statusCode: '201',
      grossAmount: '10000.00',
      serverKey: SERVER_KEY,
    });
    const pendingHook = await midtransBackend.handleMidtransWebhook({
      db,
      config,
      body: {
        order_id: orderId1,
        status_code: '201',
        gross_amount: '10000.00',
        transaction_status: 'pending',
        payment_type: 'qris',
        signature_key: pendingSig,
      },
    });
    expect(pendingHook.status).toBe(200);
    expect(pendingHook.body.invoiceStatus).toBe('pending');

    // 5. Valid `expire` webhook transitions invoice to expired & tx to failed
    const expireSig = midtransBackend.computeMidtransSignature({
      orderId: orderId1,
      statusCode: '407',
      grossAmount: '10000.00',
      serverKey: SERVER_KEY,
    });
    const expireHook = await midtransBackend.handleMidtransWebhook({
      db,
      config,
      body: {
        order_id: orderId1,
        status_code: '407',
        gross_amount: '10000.00',
        transaction_status: 'expire',
        status_message: 'Transaction is expired',
        signature_key: expireSig,
      },
    });
    expect(expireHook.status).toBe(200);
    expect(expireHook.body.invoiceStatus).toBe('expired');
    expect(expireHook.body.transactionStatus).toBe('failed');

    // 6. Retry creates a second orderId, then `deny` -> `failed`, then 3rd orderId -> `settlement` -> `paid`
    const retry1 = await midtransBackend.handleCreateTransaction({
      db,
      auth,
      authorizationHeader: 'Bearer valid-prak',
      body: { invoiceId: 'fine_ses-1_att-1' },
      config,
      fetchFn: snapFetch,
    });
    const orderId2 = retry1.body.orderId;
    expect(orderId2).not.toBe(orderId1);

    const denySig = midtransBackend.computeMidtransSignature({
      orderId: orderId2,
      statusCode: '202',
      grossAmount: '10000.00',
      serverKey: SERVER_KEY,
    });
    const denyHook = await midtransBackend.handleMidtransWebhook({
      db,
      config,
      body: {
        order_id: orderId2,
        status_code: '202',
        gross_amount: '10000.00',
        transaction_status: 'deny',
        signature_key: denySig,
      },
    });
    expect(denyHook.status).toBe(200);
    expect(denyHook.body.invoiceStatus).toBe('failed');
    expect(denyHook.body.transactionStatus).toBe('failed');

    // 3rd attempt succeeds (`settlement`)
    const retry2 = await midtransBackend.handleCreateTransaction({
      db,
      auth,
      authorizationHeader: 'Bearer valid-prak',
      body: { invoiceId: 'fine_ses-1_att-1' },
      config,
      fetchFn: snapFetch,
    });
    const orderId3 = retry2.body.orderId;

    const settleSig = midtransBackend.computeMidtransSignature({
      orderId: orderId3,
      statusCode: '200',
      grossAmount: '10000.00',
      serverKey: SERVER_KEY,
    });
    const settleHook = await midtransBackend.handleMidtransWebhook({
      db,
      config,
      body: {
        order_id: orderId3,
        status_code: '200',
        gross_amount: '10000.00',
        transaction_status: 'settlement',
        payment_type: 'qris',
        settlement_time: '2026-12-02 09:05:00',
        signature_key: settleSig,
      },
    });
    expect(settleHook.status).toBe(200);
    expect(settleHook.body.invoiceStatus).toBe('paid');
    expect(settleHook.body.transactionStatus).toBe('success');

    // 7. Duplicate settlement webhook is idempotent
    const dupSettle = await midtransBackend.handleMidtransWebhook({
      db,
      config,
      body: {
        order_id: orderId3,
        status_code: '200',
        gross_amount: '10000.00',
        transaction_status: 'settlement',
        signature_key: settleSig,
      },
    });
    expect(dupSettle.status).toBe(200);
    expect(dupSettle.body.alreadyProcessed).toBe(true);

    // 8. Paid invoice cannot be checked out again (409) and attendance status remains `terlambat`!
    const paidCheckout = await midtransBackend.handleCreateTransaction({
      db,
      auth,
      authorizationHeader: 'Bearer valid-prak',
      body: { invoiceId: 'fine_ses-1_att-1' },
      config,
      fetchFn: snapFetch,
    });
    expect(paidCheckout.status).toBe(409);

    const sessionRecord = store.get('sessions')!.get('ses-1')!;
    expect(sessionRecord.participants[0].attendanceStatus).toBe('terlambat');
    expect(store.get('fines')!.get('fine_ses-1_att-1')!.attendanceStatus).toBe('terlambat');
  });
});

describe('YG-06 Persistensi Riwayat Pembayaran & YG-07 FCM Triggers / Deep Link', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    __setBillingTestState({ invoices: [], transactions: [] });
  });

  it('memuat ulang riwayat transaksi pembayaran persisten dari Firestore setelah aplikasi dibuka kembali (SRS-16)', async () => {
    mockAuthState.currentUser = { uid: 'uid-prak-1' };

    const persistedTx: PaymentTransaction = {
      id: 'SIPRAK-fin-1-xyz',
      orderId: 'SIPRAK-fin-1-xyz',
      invoiceId: 'fin-1',
      praktikanId: 'p1',
      praktikanName: 'Budi',
      nim: '24060122130010',
      sessionId: 'ses-1',
      courseName: 'Praktikum Mobile',
      classGroup: 'Kelas A',
      sessionDateLabel: '2 Desember 2026',
      invoiceCreatedAt: '2026-12-02T08:25:00.000Z',
      amount: 10000,
      status: 'success',
      paymentType: 'qris',
      settlementTime: '2026-12-02T09:00:00.000Z',
      createdAt: '2026-12-02T08:59:00.000Z',
      updatedAt: '2026-12-02T09:00:00.000Z',
    };

    mockGetDocs
      .mockResolvedValueOnce({ docs: [] } as never) // fines
      .mockResolvedValueOnce({
        docs: [{ id: persistedTx.id, data: () => persistedTx }],
      } as never); // payment_transactions

    await refreshBillingSnapshot('24060122130010');
    const cachedTx = getCachedTransactionsSnapshot();
    expect(cachedTx).toHaveLength(1);
    expect(cachedTx[0].orderId).toBe('SIPRAK-fin-1-xyz');
    expect(cachedTx[0].status).toBe('success');
  });

  it('mendeteksi trigger FCM FINE_CREATED, PAYMENT_SUCCESS, PAYMENT_FAILED dan mem-parse payload (SRS-15)', () => {
    const unpaidInvoice: FineInvoice = {
      id: 'fine_ses1_att1',
      praktikanId: 'p1',
      praktikanName: 'Budi',
      nim: '24060122130010',
      sessionId: 'ses-1',
      classId: 'cls-1',
      courseName: 'Praktikum Mobile',
      classGroup: 'Kelas A',
      sessionDateLabel: '2 Des 2026',
      attendanceId: 'att-1',
      checkInAt: '08:25',
      lateMinutes: 10,
      gracePeriodMinutes: 15,
      amount: 10000,
      attendanceStatus: 'terlambat',
      status: 'unpaid',
      createdAt: '2026-12-02T08:25:00.000Z',
      updatedAt: '2026-12-02T08:25:00.000Z',
    };

    expect(detectFineCreated(undefined, unpaidInvoice)).toBe(true);
    expect(detectFineCreated(unpaidInvoice, unpaidInvoice)).toBe(false);

    const paidInvoice: FineInvoice = {
      ...unpaidInvoice,
      status: 'paid',
      lastOrderId: 'SIPRAK-123',
      paidAt: '2026-12-02T09:00:00.000Z',
    };
    expect(detectPaymentSucceeded(unpaidInvoice, paidInvoice)).toBe(true);
    expect(detectPaymentSucceeded(paidInvoice, paidInvoice)).toBe(false);

    const failedInvoice: FineInvoice = {
      ...unpaidInvoice,
      status: 'failed',
      lastOrderId: 'SIPRAK-122',
    };
    expect(detectPaymentFailed(unpaidInvoice, failedInvoice)).toBe(true);
    expect(detectPaymentFailed(failedInvoice, failedInvoice)).toBe(false);

    const pCreated = buildFineCreatedPayload(unpaidInvoice);
    expect(pCreated.data.type).toBe('FINE_CREATED');
    expect(pCreated.data.screen).toBe('/praktikan/denda/pay/fine_ses1_att1');

    const pSuccess = buildPaymentSuccessPayload(paidInvoice);
    expect(pSuccess.data.type).toBe('PAYMENT_SUCCESS');
    expect(pSuccess.data.screen).toBe('/praktikan/denda/history');

    const pFailed = buildPaymentFailedPayload(failedInvoice);
    expect(pFailed.data.type).toBe('PAYMENT_FAILED');
    expect(pFailed.data.screen).toBe('/praktikan/denda/pay/fine_ses1_att1');

    // Verifikasi parser Expo Notifications menerima ketiga tipe notifikasi denda/bayar
    const parsed = parseNotificationContent({
      title: pCreated.title,
      body: pCreated.body,
      data: {
        type: pCreated.data.type,
        invoiceId: pCreated.data.invoiceId,
        sessionId: pCreated.data.sessionId,
        screen: pCreated.data.screen,
        params: JSON.stringify(pCreated.data.params),
      },
    });
    expect(parsed?.data.type).toBe('FINE_CREATED');
    expect(parsed?.data.invoiceId).toBe('fine_ses1_att1');
  });

  it('mengarahkan deep link notifikasi denda hanya ke role praktikan dan menunda saat belum login', () => {
    expect(safeInvoiceRoute('fine_ses1_att1')).toBe('/praktikan/denda/pay/fine_ses1_att1');
    expect(safeInvoiceRoute('../aslab')).toBeNull();
    expect(isRouteAllowed('/praktikan/denda/history', 'praktikan')).toBe(true);
    expect(isRouteAllowed('/praktikan/denda/history', 'asprak')).toBe(false);
    expect(isRouteAllowed('/aslab/dashboard', 'aslab')).toBe(true);

    const payload = buildPaymentSuccessPayload({
      id: 'fine-1',
      praktikanId: 'p1',
      praktikanName: 'Budi',
      nim: '24060122130010',
      sessionId: 'ses-1',
      classId: 'cls-1',
      courseName: 'Mobile',
      classGroup: 'A',
      sessionDateLabel: '2 Des 2026',
      attendanceId: 'att-1',
      checkInAt: '08:25',
      lateMinutes: 10,
      gracePeriodMinutes: 15,
      amount: 10000,
      attendanceStatus: 'terlambat',
      status: 'paid',
      createdAt: '2026-12-02T08:25:00.000Z',
      updatedAt: '2026-12-02T09:00:00.000Z',
    });

    expect(handleNotificationRoute(payload, null)).toBe(false);
    expect(router.push).not.toHaveBeenCalled();

    consumePendingNavigation('praktikan');
    expect(router.push).toHaveBeenCalledWith('/praktikan/denda/history');
  });
});
