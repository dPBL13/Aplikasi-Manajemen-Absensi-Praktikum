const test = require('node:test');
const assert = require('node:assert/strict');

const {
  computeMidtransSignature,
  verifyMidtransSignature,
  mapMidtransStatus,
  handleCreateTransaction,
  handleMidtransWebhook,
} = require('../midtrans');

const SERVER_KEY = 'SB-Mid-server-unit-test-key';

function createMockDb() {
  const collections = new Map([
    ['fines', new Map()],
    ['payment_transactions', new Map()],
    ['users', new Map()],
  ]);

  const docRef = (col, id) => ({
    id,
    async get() {
      const data = collections.get(col)?.get(id);
      return { exists: Boolean(data), id, data: () => (data ? { ...data } : undefined) };
    },
    async set(data) {
      collections.get(col).set(id, { ...data });
    },
    async update(updates) {
      const prev = collections.get(col).get(id);
      collections.get(col).set(id, { ...prev, ...updates });
    },
  });

  return {
    collections,
    db: {
      collection: (name) => ({ doc: (id) => docRef(name, id) }),
      runTransaction: async (fn) =>
        fn({
          get: (r) => r.get(),
          set: (r, d) => r.set(d),
          update: (r, u) => r.update(u),
        }),
    },
  };
}

test('computeMidtransSignature & verifyMidtransSignature memvalidasi SHA-512 Midtrans', () => {
  const sig = computeMidtransSignature({
    orderId: 'SIPRAK-1',
    statusCode: '200',
    grossAmount: '10000.00',
    serverKey: SERVER_KEY,
  });

  assert.equal(
    verifyMidtransSignature(
      {
        order_id: 'SIPRAK-1',
        status_code: '200',
        gross_amount: '10000.00',
        signature_key: sig,
      },
      SERVER_KEY,
    ),
    true,
  );

  assert.equal(
    verifyMidtransSignature(
      {
        order_id: 'SIPRAK-1',
        status_code: '200',
        gross_amount: '10000.00',
        signature_key: '0'.repeat(sig.length),
      },
      SERVER_KEY,
    ),
    false,
  );
});

test('mapMidtransStatus memetakan settlement, pending, expire, deny dengan benar', () => {
  assert.deepEqual(mapMidtransStatus({ transactionStatus: 'settlement' }), {
    transactionStatus: 'success',
    invoiceStatus: 'paid',
  });
  assert.deepEqual(mapMidtransStatus({ transactionStatus: 'pending' }), {
    transactionStatus: 'pending',
    invoiceStatus: 'pending',
  });
  assert.deepEqual(mapMidtransStatus({ transactionStatus: 'expire' }), {
    transactionStatus: 'failed',
    invoiceStatus: 'expired',
  });
  assert.deepEqual(mapMidtransStatus({ transactionStatus: 'deny' }), {
    transactionStatus: 'failed',
    invoiceStatus: 'failed',
  });
});

test('create-transaction & webhook end-to-end menjaga integritas nominal dan idempotensi', async () => {
  const { collections, db } = createMockDb();
  collections.get('fines').set('fine-1', {
    id: 'fine-1',
    praktikanUid: 'uid-1',
    praktikanId: 'p1',
    praktikanName: 'Budi',
    nim: '24060122130010',
    sessionId: 'ses-1',
    courseName: 'Mobile',
    classGroup: 'A',
    sessionDateLabel: '2 Des 2026',
    amount: 10000,
    status: 'unpaid',
    createdAt: '2026-12-02T08:00:00.000Z',
  });

  const auth = {
    verifyIdToken: async () => ({ uid: 'uid-1', email: 'budi@students.undip.ac.id' }),
  };

  const config = {
    isProduction: false,
    serverKey: SERVER_KEY,
    clientKey: 'SB-Mid-client-123',
    snapApiUrl: 'https://app.sandbox.midtrans.com/snap/v1/transactions',
  };

  const created = await handleCreateTransaction({
    db,
    auth,
    authorizationHeader: 'Bearer token',
    body: { invoiceId: 'fine-1' },
    config,
    fetchFn: async () => ({
      ok: true,
      status: 201,
      json: async () => ({
        token: 'snap-tok-1',
        redirect_url: 'https://app.sandbox.midtrans.com/snap/v2/vtweb/snap-tok-1',
      }),
    }),
  });

  assert.equal(created.status, 200);
  assert.equal(created.body.amount, 10000);

  const sig = computeMidtransSignature({
    orderId: created.body.orderId,
    statusCode: '200',
    grossAmount: '10000.00',
    serverKey: SERVER_KEY,
  });

  const hook = await handleMidtransWebhook({
    db,
    config,
    body: {
      order_id: created.body.orderId,
      status_code: '200',
      gross_amount: '10000.00',
      transaction_status: 'settlement',
      signature_key: sig,
    },
  });

  assert.equal(hook.status, 200);
  assert.equal(hook.body.invoiceStatus, 'paid');
  assert.equal(collections.get('fines').get('fine-1').status, 'paid');
});
