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
import { parseNotificationContent } from '@/services/notification';
import {
  createPaymentCheckout,
  getBackendBaseUrl,
  isPaymentBackendConfigured,
} from '@/services/payment-client';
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
const xenditBackend = require('../../notifier/xendit');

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

const TEST_XENDIT_SECRET = 'xnd_development_test_secret_key_123';
const TEST_CALLBACK_TOKEN = 'xendit_callback_verify_token_123';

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

describe('YG-03 & YG-04 Xendit Backend, Callback Token & Webhook', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.EXPO_PUBLIC_BACKEND_URL;
  });

  it('klien RN memanggil /api/xendit/create-transaction tanpa secret key dan mengembalikan invoiceUrl', async () => {
    expect(getBackendBaseUrl()).toBe('');
    expect(isPaymentBackendConfigured()).toBe(false);

    const noUrl = await createPaymentCheckout('fine-1');
    expect(noUrl.ok).toBe(false);

    process.env.EXPO_PUBLIC_BACKEND_URL = 'https://siprak-backend.example.com/';
    expect(isPaymentBackendConfigured()).toBe(true);

    mockAuthState.currentUser = null;
    const noAuth = await createPaymentCheckout('fine-1');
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
        xenditInvoiceId: 'xnd_inv_123',
        invoiceUrl: 'https://checkout-staging.xendit.co/web/xnd_inv_123',
        amount: 10000,
      }),
    }));
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetchMock as any;

    try {
      const res = await createPaymentCheckout('fine-1');
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.invoiceUrl).toBe('https://checkout-staging.xendit.co/web/xnd_inv_123');
        expect(res.orderId).toBe('SIPRAK-fine-1-abc');
        expect(res.xenditInvoiceId).toBe('xnd_inv_123');
      }
      expect(fetchMock).toHaveBeenCalledWith(
        'https://siprak-backend.example.com/api/xendit/create-transaction',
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

  it('membuat invoice Xendit dengan nominal server dan menangani webhook PAID/EXPIRED/PENDING secara idempoten', async () => {
    const { db, store } = createInMemoryFirestoreAdmin();

    store.get('users')!.set('uid-prak-1', {
      uid: 'uid-prak-1',
      name: 'Budi Santoso',
      email: 'budi@students.undip.ac.id',
      nim: '24060122130010',
      role: 'praktikan',
    });
    store.get('sessions')!.set('ses-1', {
      id: 'ses-1',
      participants: [
        { id: 'p1', nim: '24060122130010', checkInAt: '08:25', attendanceStatus: 'terlambat' },
      ],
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
      secretKey: TEST_XENDIT_SECRET,
      callbackToken: TEST_CALLBACK_TOKEN,
      apiBaseUrl: 'https://api.xendit.co',
      invoiceDurationSeconds: 86400,
      environment: 'development',
    };

    // 1. Unauthorized owner rejected (403)
    const forbidden = await xenditBackend.handleCreateTransaction({
      db,
      auth,
      authorizationHeader: 'Bearer other-user',
      body: { invoiceId: 'fine_ses-1_att-1' },
      config,
      fetchFn: jest.fn(),
    });
    expect(forbidden.status).toBe(403);

    // 2. Valid owner creates Xendit invoice; tampered client amount ignored
    let capturedXenditBody: any = null;
    let seq = 0;
    const xenditCreateFetch = jest.fn(async (_url: any, init: any) => {
      seq += 1;
      capturedXenditBody = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          id: `xnd_inv_${seq}`,
          external_id: capturedXenditBody.external_id,
          status: 'PENDING',
          invoice_url: `https://checkout-staging.xendit.co/web/xnd_inv_${seq}`,
          expiry_date: '2099-12-31T23:59:59.000Z',
        }),
      };
    }) as any;

    const created = await xenditBackend.handleCreateTransaction({
      db,
      auth,
      authorizationHeader: 'Bearer valid-prak',
      body: { invoiceId: 'fine_ses-1_att-1', amount: 1 },
      config,
      fetchFn: xenditCreateFetch,
    });
    expect(created.status).toBe(200);
    expect(created.body.ok).toBe(true);
    expect(created.body.amount).toBe(10000);
    expect(capturedXenditBody.amount).toBe(10000);
    expect(capturedXenditBody.currency).toBe('IDR');

    const orderId1 = created.body.orderId;
    expect(store.get('fines')!.get('fine_ses-1_att-1')!.status).toBe('pending');
    expect(store.get('payment_transactions')!.get(orderId1)!.status).toBe('pending');

    // 3. Invalid x-callback-token rejected (403)
    const badWebhook = await xenditBackend.handleXenditWebhook({
      db,
      headers: { 'x-callback-token': 'invalid-token' },
      body: {
        id: 'xnd_inv_1',
        external_id: orderId1,
        status: 'PAID',
        amount: 10000,
      },
      config,
      fetchFn: jest.fn(),
    });
    expect(badWebhook.status).toBe(403);

    // 4. Valid EXPIRED webhook (verified via GET /v2/invoices/{id})
    const expiredHook = await xenditBackend.handleXenditWebhook({
      db,
      headers: { 'x-callback-token': TEST_CALLBACK_TOKEN },
      body: {
        id: 'xnd_inv_1',
        external_id: orderId1,
        status: 'EXPIRED',
        amount: 10000,
      },
      config,
      fetchFn: jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'xnd_inv_1',
          external_id: orderId1,
          status: 'EXPIRED',
          amount: 10000,
        }),
      })),
    });
    expect(expiredHook.status).toBe(200);
    expect(expiredHook.body.invoiceStatus).toBe('expired');
    expect(expiredHook.body.transactionStatus).toBe('failed');

    // 5. Retry creates a second orderId, then PAID webhook -> invoice paid & tx success
    const retry = await xenditBackend.handleCreateTransaction({
      db,
      auth,
      authorizationHeader: 'Bearer valid-prak',
      body: { invoiceId: 'fine_ses-1_att-1' },
      config,
      fetchFn: xenditCreateFetch,
    });
    const orderId2 = retry.body.orderId;
    expect(orderId2).not.toBe(orderId1);

    const paidHook = await xenditBackend.handleXenditWebhook({
      db,
      headers: { 'x-callback-token': TEST_CALLBACK_TOKEN },
      body: {
        id: 'xnd_inv_2',
        external_id: orderId2,
        status: 'PAID',
        amount: 10000,
      },
      config,
      fetchFn: jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'xnd_inv_2',
          external_id: orderId2,
          status: 'PAID',
          amount: 10000,
          paid_amount: 10000,
          paid_at: '2026-12-02T09:05:00.000Z',
          payment_channel: 'QRIS',
        }),
      })),
    });
    expect(paidHook.status).toBe(200);
    expect(paidHook.body.invoiceStatus).toBe('paid');
    expect(paidHook.body.transactionStatus).toBe('success');

    // 6. Duplicate PAID webhook is idempotent
    const dupPaid = await xenditBackend.handleXenditWebhook({
      db,
      headers: { 'x-callback-token': TEST_CALLBACK_TOKEN },
      body: {
        id: 'xnd_inv_2',
        external_id: orderId2,
        status: 'PAID',
        amount: 10000,
      },
      config,
      fetchFn: jest.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'xnd_inv_2',
          external_id: orderId2,
          status: 'PAID',
          amount: 10000,
        }),
      })),
    });
    expect(dupPaid.status).toBe(200);
    expect(dupPaid.body.alreadyProcessed).toBe(true);

    // 7. Paid invoice cannot be checked out again (409) and attendance status remains `terlambat`!
    const paidCheckout = await xenditBackend.handleCreateTransaction({
      db,
      auth,
      authorizationHeader: 'Bearer valid-prak',
      body: { invoiceId: 'fine_ses-1_att-1' },
      config,
      fetchFn: xenditCreateFetch,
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
      provider: 'xendit',
      xenditInvoiceId: 'xnd_inv_1',
      xenditStatus: 'PAID',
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
      paymentType: 'QRIS',
      settlementTime: '2026-12-02T09:00:00.000Z',
      createdAt: '2026-12-02T08:59:00.000Z',
      updatedAt: '2026-12-02T09:00:00.000Z',
    };

    mockGetDocs
      .mockResolvedValueOnce({ docs: [] } as never)
      .mockResolvedValueOnce({
        docs: [{ id: persistedTx.id, data: () => persistedTx }],
      } as never);

    await refreshBillingSnapshot('24060122130010');
    const cachedTx = getCachedTransactionsSnapshot();
    expect(cachedTx).toHaveLength(1);
    expect(cachedTx[0].orderId).toBe('SIPRAK-fin-1-xyz');
    expect(cachedTx[0].status).toBe('success');
    expect(cachedTx[0].provider).toBe('xendit');
  });

  it('mendeteksi trigger FCM FINE_CREATED, PAYMENT_SUCCESS, PAYMENT_FAILED (saat expired) dan mem-parse payload (SRS-15)', () => {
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

    const expiredInvoice: FineInvoice = {
      ...unpaidInvoice,
      status: 'expired',
      lastOrderId: 'SIPRAK-122',
    };
    expect(detectPaymentFailed(unpaidInvoice, expiredInvoice)).toBe(true);
    expect(detectPaymentFailed(expiredInvoice, expiredInvoice)).toBe(false);

    const pCreated = buildFineCreatedPayload(unpaidInvoice);
    expect(pCreated.data.type).toBe('FINE_CREATED');
    expect(pCreated.data.screen).toBe('/praktikan/denda/pay/fine_ses1_att1');

    const pSuccess = buildPaymentSuccessPayload(paidInvoice);
    expect(pSuccess.data.type).toBe('PAYMENT_SUCCESS');
    expect(pSuccess.data.screen).toBe('/praktikan/denda/history');

    const pFailed = buildPaymentFailedPayload(expiredInvoice);
    expect(pFailed.data.type).toBe('PAYMENT_FAILED');
    expect(pFailed.data.screen).toBe('/praktikan/denda/pay/fine_ses1_att1');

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
