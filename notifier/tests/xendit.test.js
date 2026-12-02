const test = require('node:test');
const assert = require('node:assert/strict');

const {
  verifyXenditCallbackToken,
  mapXenditStatus,
  handleCreateTransaction,
  handleXenditWebhook,
} = require('../xendit');

const SECRET_KEY = 'xnd_development_unit_test_secret_key';
const CALLBACK_TOKEN = 'xendit_callback_verify_token_123';

function createMockDb() {
  const collections = new Map([
    ['fines', new Map()],
    ['payment_transactions', new Map()],
    ['users', new Map()],
    ['sessions', new Map()],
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

function makeConfig(overrides = {}) {
  return {
    secretKey: SECRET_KEY,
    callbackToken: CALLBACK_TOKEN,
    apiBaseUrl: 'https://api.xendit.co',
    invoiceDurationSeconds: 86400,
    environment: 'development',
    ...overrides,
  };
}

test('verifyXenditCallbackToken memvalidasi header x-callback-token secara constant-time', () => {
  assert.equal(verifyXenditCallbackToken({ 'x-callback-token': CALLBACK_TOKEN }, CALLBACK_TOKEN), true);
  assert.equal(verifyXenditCallbackToken({ 'X-Callback-Token': CALLBACK_TOKEN }, CALLBACK_TOKEN), true);
  assert.equal(verifyXenditCallbackToken({ 'x-callback-token': 'wrong-token' }, CALLBACK_TOKEN), false);
  assert.equal(verifyXenditCallbackToken({}, CALLBACK_TOKEN), false);
  assert.equal(verifyXenditCallbackToken({ 'x-callback-token': CALLBACK_TOKEN }, ''), false);
});

test('mapXenditStatus memetakan PAID, SETTLED, EXPIRED, PENDING, dan status tak dikenal', () => {
  assert.deepEqual(mapXenditStatus('PAID'), {
    transactionStatus: 'success',
    invoiceStatus: 'paid',
  });
  assert.deepEqual(mapXenditStatus('SETTLED'), {
    transactionStatus: 'success',
    invoiceStatus: 'paid',
  });
  assert.deepEqual(mapXenditStatus('EXPIRED'), {
    transactionStatus: 'failed',
    invoiceStatus: 'expired',
  });
  assert.deepEqual(mapXenditStatus('PENDING'), {
    transactionStatus: 'pending',
    invoiceStatus: 'pending',
  });
  assert.deepEqual(mapXenditStatus('UNKNOWN_STATUS'), {
    transactionStatus: 'pending',
    invoiceStatus: 'pending',
  });
});

test('create-transaction: 401 tanpa token, 403 bukan pemilik, 409 sudah lunas, 502 error Xendit', async () => {
  const { collections, db } = createMockDb();
  collections.get('fines').set('fine-1', {
    id: 'fine-1',
    praktikanUid: 'uid-owner',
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
    verifyIdToken: async (tok) => {
      if (tok === 'tok-owner') return { uid: 'uid-owner', email: 'budi@students.undip.ac.id' };
      if (tok === 'tok-other') return { uid: 'uid-other', email: 'other@students.undip.ac.id' };
      throw new Error('invalid');
    },
  };

  const config = makeConfig();

  const noAuth = await handleCreateTransaction({
    db,
    auth,
    authorizationHeader: '',
    body: { invoiceId: 'fine-1' },
    config,
    fetchFn: async () => ({ ok: true, json: async () => ({}) }),
  });
  assert.equal(noAuth.status, 401);

  const notOwner = await handleCreateTransaction({
    db,
    auth,
    authorizationHeader: 'Bearer tok-other',
    body: { invoiceId: 'fine-1' },
    config,
    fetchFn: async () => ({ ok: true, json: async () => ({}) }),
  });
  assert.equal(notOwner.status, 403);

  const xenditFail = await handleCreateTransaction({
    db,
    auth,
    authorizationHeader: 'Bearer tok-owner',
    body: { invoiceId: 'fine-1' },
    config,
    fetchFn: async () => ({
      ok: false,
      status: 500,
      json: async () => ({ message: 'Xendit temporary error' }),
    }),
  });
  assert.equal(xenditFail.status, 502);

  collections.get('fines').set('fine-paid', {
    ...collections.get('fines').get('fine-1'),
    id: 'fine-paid',
    status: 'paid',
  });
  const alreadyPaid = await handleCreateTransaction({
    db,
    auth,
    authorizationHeader: 'Bearer tok-owner',
    body: { invoiceId: 'fine-paid' },
    config,
    fetchFn: async () => ({ ok: true, json: async () => ({}) }),
  });
  assert.equal(alreadyPaid.status, 409);
});

test('create-transaction memakai nominal server & reuse sesi pending yang belum kedaluwarsa', async () => {
  const { collections, db } = createMockDb();
  collections.get('fines').set('fine-1', {
    id: 'fine-1',
    praktikanUid: 'uid-owner',
    praktikanId: 'p1',
    praktikanName: 'Budi',
    nim: '24060122130010',
    sessionId: 'ses-1',
    courseName: 'Mobile',
    classGroup: 'A',
    sessionDateLabel: '2 Des 2026',
    amount: 15000,
    status: 'unpaid',
    createdAt: '2026-12-02T08:00:00.000Z',
  });

  const auth = {
    verifyIdToken: async () => ({ uid: 'uid-owner', email: 'budi@students.undip.ac.id' }),
  };

  let sentPayload = null;
  let callCount = 0;
  const fetchFn = async (_url, init) => {
    callCount += 1;
    sentPayload = JSON.parse(init.body);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: `xnd_inv_${callCount}`,
        external_id: sentPayload.external_id,
        status: 'PENDING',
        invoice_url: `https://checkout-staging.xendit.co/web/xnd_inv_${callCount}`,
        expiry_date: '2099-12-31T23:59:59.000Z',
      }),
    };
  };

  const created = await handleCreateTransaction({
    db,
    auth,
    authorizationHeader: 'Bearer tok-owner',
    body: { invoiceId: 'fine-1', amount: 1 }, // nominal palsu dari client diabaikan
    config: makeConfig(),
    fetchFn,
  });

  assert.equal(created.status, 200);
  assert.equal(created.body.reused, false);
  assert.equal(created.body.amount, 15000);
  assert.equal(sentPayload.amount, 15000);
  assert.equal(callCount, 1);

  // Pemanggilan kedua ketika masih pending dan belum kedaluwarsa -> reuse
  const reused = await handleCreateTransaction({
    db,
    auth,
    authorizationHeader: 'Bearer tok-owner',
    body: { invoiceId: 'fine-1' },
    config: makeConfig(),
    fetchFn,
  });
  assert.equal(reused.status, 200);
  assert.equal(reused.body.reused, true);
  assert.equal(reused.body.orderId, created.body.orderId);
  assert.equal(callCount, 1);

  // Jika sudah kedaluwarsa -> buat invoice Xendit baru
  const prev = collections.get('fines').get('fine-1');
  collections.get('fines').set('fine-1', {
    ...prev,
    invoiceExpiresAt: '2020-01-01T00:00:00.000Z',
  });
  const renewed = await handleCreateTransaction({
    db,
    auth,
    authorizationHeader: 'Bearer tok-owner',
    body: { invoiceId: 'fine-1' },
    config: makeConfig(),
    fetchFn,
  });
  assert.equal(renewed.status, 200);
  assert.equal(renewed.body.reused, false);
  assert.equal(callCount, 2);
});

test('webhook Xendit: verifikasi defense-in-depth, idempoten, tolak nominal tak cocok, tidak turunkan paid, abaikan external_id asing', async () => {
  const { collections, db } = createMockDb();
  collections.get('sessions').set('ses-1', {
    id: 'ses-1',
    participants: [{ id: 'p1', attendanceStatus: 'terlambat' }],
  });
  collections.get('fines').set('fine-1', {
    id: 'fine-1',
    praktikanUid: 'uid-owner',
    praktikanId: 'p1',
    praktikanName: 'Budi',
    nim: '24060122130010',
    sessionId: 'ses-1',
    courseName: 'Mobile',
    classGroup: 'A',
    sessionDateLabel: '2 Des 2026',
    amount: 10000,
    attendanceStatus: 'terlambat',
    status: 'pending',
    lastOrderId: 'SIPRAK-fine1-abc',
    xenditInvoiceId: 'xnd_inv_1',
    xenditStatus: 'PENDING',
    invoiceUrl: 'https://checkout-staging.xendit.co/web/xnd_inv_1',
    createdAt: '2026-12-02T08:00:00.000Z',
  });
  collections.get('payment_transactions').set('SIPRAK-fine1-abc', {
    orderId: 'SIPRAK-fine1-abc',
    invoiceId: 'fine-1',
    provider: 'xendit',
    xenditInvoiceId: 'xnd_inv_1',
    xenditStatus: 'PENDING',
    amount: 10000,
    status: 'pending',
    createdAt: '2026-12-02T08:05:00.000Z',
  });

  // 1. external_id asing -> 200 ignored
  const unknown = await handleXenditWebhook({
    db,
    headers: { 'x-callback-token': CALLBACK_TOKEN },
    body: { id: 'xnd_unknown', external_id: 'SIPRAK-unknown', status: 'PAID', amount: 10000 },
    config: makeConfig(),
    fetchFn: async () => {
      throw new Error('should not fetch for unknown external_id');
    },
  });
  assert.equal(unknown.status, 200);
  assert.equal(unknown.body.ignored, true);

  // 2. Nominal tidak cocok dari Xendit GET -> 422
  const amountMismatch = await handleXenditWebhook({
    db,
    headers: { 'x-callback-token': CALLBACK_TOKEN },
    body: { id: 'xnd_inv_1', external_id: 'SIPRAK-fine1-abc', status: 'PAID', amount: 10000 },
    config: makeConfig(),
    fetchFn: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        id: 'xnd_inv_1',
        external_id: 'SIPRAK-fine1-abc',
        status: 'PAID',
        amount: 5000,
      }),
    }),
  });
  assert.equal(amountMismatch.status, 422);

  // 3. PAID dari GET /v2/invoices/{id} -> invoice paid, tx success
  const paidHook = await handleXenditWebhook({
    db,
    headers: { 'x-callback-token': CALLBACK_TOKEN },
    body: { id: 'xnd_inv_1', external_id: 'SIPRAK-fine1-abc', status: 'PAID', amount: 10000 },
    config: makeConfig(),
    fetchFn: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        id: 'xnd_inv_1',
        external_id: 'SIPRAK-fine1-abc',
        status: 'PAID',
        amount: 10000,
        paid_amount: 10000,
        paid_at: '2026-12-02T09:00:00.000Z',
        payment_channel: 'QRIS',
      }),
    }),
  });
  assert.equal(paidHook.status, 200);
  assert.equal(paidHook.body.invoiceStatus, 'paid');
  assert.equal(paidHook.body.transactionStatus, 'success');
  assert.equal(collections.get('fines').get('fine-1').status, 'paid');

  // 4. Webhook ganda PAID -> idempoten (alreadyProcessed: true)
  const dupPaid = await handleXenditWebhook({
    db,
    headers: { 'x-callback-token': CALLBACK_TOKEN },
    body: { id: 'xnd_inv_1', external_id: 'SIPRAK-fine1-abc', status: 'PAID', amount: 10000 },
    config: makeConfig(),
    fetchFn: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        id: 'xnd_inv_1',
        external_id: 'SIPRAK-fine1-abc',
        status: 'PAID',
        amount: 10000,
      }),
    }),
  });
  assert.equal(dupPaid.status, 200);
  assert.equal(dupPaid.body.alreadyProcessed, true);

  // 5. Event EXPIRED susulan pada invoice yang sudah paid -> tidak menurunkan status paid
  const lateExpired = await handleXenditWebhook({
    db,
    headers: { 'x-callback-token': CALLBACK_TOKEN },
    body: { id: 'xnd_inv_1', external_id: 'SIPRAK-fine1-abc', status: 'EXPIRED', amount: 10000 },
    config: makeConfig(),
    fetchFn: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        id: 'xnd_inv_1',
        external_id: 'SIPRAK-fine1-abc',
        status: 'EXPIRED',
        amount: 10000,
      }),
    }),
  });
  assert.equal(lateExpired.status, 200);
  assert.equal(lateExpired.body.invoiceStatus, 'paid');
  assert.equal(collections.get('fines').get('fine-1').status, 'paid');
  assert.equal(collections.get('sessions').get('ses-1').participants[0].attendanceStatus, 'terlambat');
});
