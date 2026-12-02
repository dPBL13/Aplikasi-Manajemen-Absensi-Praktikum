const crypto = require('crypto');

const SANDBOX_SNAP_API_URL = 'https://app.sandbox.midtrans.com/snap/v1/transactions';
const PRODUCTION_SNAP_API_URL = 'https://app.midtrans.com/snap/v1/transactions';

function getMidtransConfig(env = process.env) {
  const isProduction = String(env.MIDTRANS_IS_PRODUCTION || 'false').toLowerCase() === 'true';
  const serverKey = (env.MIDTRANS_SERVER_KEY || '').trim();
  const clientKey = (env.MIDTRANS_CLIENT_KEY || '').trim();
  const snapApiUrl =
    (env.MIDTRANS_SNAP_API_URL || '').trim() ||
    (isProduction ? PRODUCTION_SNAP_API_URL : SANDBOX_SNAP_API_URL);

  return {
    isProduction,
    serverKey,
    clientKey,
    snapApiUrl,
  };
}

/**
 * Menghitung signature SHA-512 resmi Midtrans:
 * SHA512(order_id + status_code + gross_amount + ServerKey)
 */
function computeMidtransSignature({ orderId, statusCode, grossAmount, serverKey }) {
  const raw = `${orderId}${statusCode}${grossAmount}${serverKey}`;
  return crypto.createHash('sha512').update(raw).digest('hex');
}

/**
 * Verifikasi signature callback/webhook Midtrans dengan constant-time comparison.
 */
function verifyMidtransSignature(payload, serverKey) {
  if (!serverKey || !payload) return false;

  const orderId = String(payload.order_id ?? '');
  const statusCode = String(payload.status_code ?? '');
  const grossAmount = String(payload.gross_amount ?? '');
  const incomingSignature = String(payload.signature_key ?? '').trim().toLowerCase();

  if (!orderId || !statusCode || !grossAmount || !incomingSignature) {
    return false;
  }

  const expectedSignature = computeMidtransSignature({
    orderId,
    statusCode,
    grossAmount,
    serverKey,
  }).toLowerCase();

  if (incomingSignature.length !== expectedSignature.length) {
    return false;
  }

  return crypto.timingSafeEqual(
    Buffer.from(incomingSignature, 'utf8'),
    Buffer.from(expectedSignature, 'utf8'),
  );
}

/**
 * Memetakan `transaction_status` + `fraud_status` Midtrans ke status internal SIPRAK.
 */
function mapMidtransStatus({ transactionStatus, fraudStatus }) {
  const tx = String(transactionStatus || '').toLowerCase();
  const fraud = String(fraudStatus || '').toLowerCase();

  if (tx === 'capture') {
    if (fraud === 'challenge') {
      return { transactionStatus: 'pending', invoiceStatus: 'pending' };
    }
    if (fraud === 'deny') {
      return { transactionStatus: 'failed', invoiceStatus: 'failed' };
    }
    return { transactionStatus: 'success', invoiceStatus: 'paid' };
  }

  if (tx === 'settlement') {
    return { transactionStatus: 'success', invoiceStatus: 'paid' };
  }

  if (tx === 'pending' || tx === 'authorize') {
    return { transactionStatus: 'pending', invoiceStatus: 'pending' };
  }

  if (tx === 'expire') {
    return { transactionStatus: 'failed', invoiceStatus: 'expired' };
  }

  if (tx === 'deny' || tx === 'cancel' || tx === 'failure') {
    return { transactionStatus: 'failed', invoiceStatus: 'failed' };
  }

  return { transactionStatus: 'pending', invoiceStatus: 'pending' };
}

function buildOrderId(invoiceId, nowMs = Date.now()) {
  const safeInvoice = String(invoiceId)
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 24);
  const suffix = `${nowMs.toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
  return `SIPRAK-${safeInvoice}-${suffix}`.slice(0, 50);
}

function sanitizeCustomerEmail(rawEmail) {
  const email = typeof rawEmail === 'string' ? rawEmail.trim() : '';
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : undefined;
}

/**
 * Handler endpoint POST /api/midtrans/create-transaction (YG-03, SRS-14).
 * - Wajib token Firebase Auth.
 * - Mengambil nominal resmi dari Firestore `fines/{invoiceId}` (menolak manipulasi nominal client).
 * - MIDTRANS_SERVER_KEY hanya digunakan di backend ini.
 */
async function handleCreateTransaction({
  db,
  auth,
  authorizationHeader,
  body,
  config = getMidtransConfig(),
  fetchFn = globalThis.fetch,
}) {
  if (!config.serverKey) {
    return {
      status: 503,
      body: {
        ok: false,
        reason: 'MIDTRANS_SERVER_KEY belum dikonfigurasi pada backend.',
      },
    };
  }

  if (typeof fetchFn !== 'function') {
    return {
      status: 500,
      body: { ok: false, reason: 'Runtime Node.js tidak mendukung fetch.' },
    };
  }

  const bearerMatch = /^Bearer\s+(.+)$/i.exec(String(authorizationHeader || ''));
  if (!bearerMatch) {
    return {
      status: 401,
      body: { ok: false, reason: 'Token autentikasi Firebase wajib disertakan.' },
    };
  }

  let decodedToken;
  try {
    decodedToken = await auth.verifyIdToken(bearerMatch[1].trim());
  } catch {
    return {
      status: 401,
      body: { ok: false, reason: 'Sesi autentikasi tidak valid atau kedaluwarsa.' },
    };
  }

  const invoiceId = typeof body?.invoiceId === 'string' ? body.invoiceId.trim() : '';
  const forceNew = Boolean(body?.forceNew);
  if (!invoiceId) {
    return {
      status: 400,
      body: { ok: false, reason: 'invoiceId wajib diisi.' },
    };
  }

  const invoiceRef = db.collection('fines').doc(invoiceId);
  const invoiceSnap = await invoiceRef.get();
  if (!invoiceSnap.exists) {
    return {
      status: 404,
      body: { ok: false, reason: 'Tagihan denda tidak ditemukan.' },
    };
  }

  const invoice = { id: invoiceSnap.id, ...invoiceSnap.data() };

  // Verifikasi kepemilikan invoice: uid cocok ATAU nim cocok dengan profil user di Firestore.
  let isOwner = Boolean(invoice.praktikanUid && invoice.praktikanUid === decodedToken.uid);
  let callerEmail = sanitizeCustomerEmail(decodedToken.email);

  if (!isOwner || !callerEmail) {
    const userSnap = await db.collection('users').doc(decodedToken.uid).get();
    if (userSnap.exists) {
      const userData = userSnap.data() || {};
      if (!callerEmail) {
        callerEmail = sanitizeCustomerEmail(userData.email);
      }
      if (!isOwner && userData.nim && invoice.nim && String(userData.nim) === String(invoice.nim)) {
        isOwner = true;
      }
    }
  }

  if (!isOwner) {
    return {
      status: 403,
      body: { ok: false, reason: 'Anda tidak memiliki izin membayar tagihan ini.' },
    };
  }

  if (invoice.status === 'paid') {
    return {
      status: 409,
      body: { ok: false, reason: 'Tagihan denda ini sudah lunas.' },
    };
  }

  const verifiedAmount = Math.round(Number(invoice.amount));
  if (!Number.isFinite(verifiedAmount) || verifiedAmount <= 0) {
    return {
      status: 422,
      body: { ok: false, reason: 'Nominal tagihan denda pada server tidak valid.' },
    };
  }

  // Jika sudah ada sesi Snap yang masih pending dan tidak dipaksa buat baru, kembalikan sesi tersebut.
  if (
    !forceNew &&
    invoice.status === 'pending' &&
    invoice.lastOrderId &&
    invoice.snapToken &&
    invoice.snapRedirectUrl
  ) {
    return {
      status: 200,
      body: {
        ok: true,
        reused: true,
        invoiceId: invoice.id,
        orderId: invoice.lastOrderId,
        snapToken: invoice.snapToken,
        redirectUrl: invoice.snapRedirectUrl,
        amount: verifiedAmount,
        clientKey: config.clientKey || undefined,
      },
    };
  }

  const orderId = buildOrderId(invoice.id);
  const authHeader = Buffer.from(`${config.serverKey}:`).toString('base64');

  const snapRequestPayload = {
    transaction_details: {
      order_id: orderId,
      gross_amount: verifiedAmount,
    },
    item_details: [
      {
        id: invoice.id.slice(0, 50),
        price: verifiedAmount,
        quantity: 1,
        name: `Denda ${invoice.courseName || 'Praktikum'}`.slice(0, 50),
      },
    ],
    customer_details: {
      first_name: String(invoice.praktikanName || 'Praktikan').slice(0, 50),
      ...(callerEmail ? { email: callerEmail } : {}),
    },
    custom_field1: invoice.id,
    custom_field2: String(invoice.nim || ''),
  };

  let snapData;
  try {
    const response = await fetchFn(config.snapApiUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Basic ${authHeader}`,
      },
      body: JSON.stringify(snapRequestPayload),
    });

    snapData = await response.json().catch(() => ({}));
    if (!response.ok || !snapData?.token || !snapData?.redirect_url) {
      const midtransMessage = Array.isArray(snapData?.error_messages)
        ? snapData.error_messages.join('; ')
        : snapData?.status_message || `Midtrans HTTP ${response.status}`;
      return {
        status: 502,
        body: {
          ok: false,
          reason: `Gagal membuat transaksi Midtrans Sandbox: ${midtransMessage}`,
        },
      };
    }
  } catch (error) {
    return {
      status: 502,
      body: {
        ok: false,
        reason: `Tidak dapat menghubungi Midtrans Sandbox: ${
          error instanceof Error ? error.message : String(error)
        }`,
      },
    };
  }

  const nowIso = new Date().toISOString();
  const txDoc = {
    orderId,
    invoiceId: invoice.id,
    praktikanUid: invoice.praktikanUid || decodedToken.uid,
    praktikanId: invoice.praktikanId || decodedToken.uid,
    praktikanName: invoice.praktikanName || 'Praktikan',
    nim: invoice.nim || '',
    sessionId: invoice.sessionId || '',
    courseName: invoice.courseName || '',
    classGroup: invoice.classGroup || '',
    sessionDateLabel: invoice.sessionDateLabel || '',
    invoiceCreatedAt: invoice.createdAt || nowIso,
    amount: verifiedAmount,
    status: 'pending',
    snapToken: String(snapData.token),
    redirectUrl: String(snapData.redirect_url),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await db.runTransaction(async (transaction) => {
    const freshInvoiceSnap = await transaction.get(invoiceRef);
    if (!freshInvoiceSnap.exists) {
      throw new Error('Tagihan tidak ditemukan saat menyimpan transaksi.');
    }
    if (freshInvoiceSnap.data()?.status === 'paid') {
      throw new Error('Tagihan sudah lunas.');
    }

    transaction.set(db.collection('payment_transactions').doc(orderId), txDoc);
    transaction.update(invoiceRef, {
      status: 'pending',
      lastOrderId: orderId,
      snapToken: String(snapData.token),
      snapRedirectUrl: String(snapData.redirect_url),
      updatedAt: nowIso,
    });
  });

  return {
    status: 200,
    body: {
      ok: true,
      reused: false,
      invoiceId: invoice.id,
      orderId,
      snapToken: String(snapData.token),
      redirectUrl: String(snapData.redirect_url),
      amount: verifiedAmount,
      clientKey: config.clientKey || undefined,
    },
  };
}

/**
 * Handler endpoint POST /api/midtrans/webhook (YG-04, SRS-14).
 * - Memverifikasi signature SHA-512 Midtrans.
 * - Memvalidasi kesesuaian nominal terhadap tagihan server.
 * - Idempoten: webhook duplikat tidak mengubah ulang status atau menurunkan status `paid`.
 * - Tidak pernah mengubah status kehadiran (`sessions` / `attendance`).
 */
async function handleMidtransWebhook({ db, body, config = getMidtransConfig() }) {
  if (!config.serverKey) {
    return {
      status: 503,
      body: { ok: false, reason: 'MIDTRANS_SERVER_KEY belum dikonfigurasi pada backend.' },
    };
  }

  if (!verifyMidtransSignature(body, config.serverKey)) {
    return {
      status: 403,
      body: { ok: false, reason: 'Signature Midtrans tidak valid.' },
    };
  }

  const orderId = String(body.order_id);
  const incomingMidtransStatus = String(body.transaction_status || '').toLowerCase();
  const incomingFraudStatus = body.fraud_status ? String(body.fraud_status).toLowerCase() : undefined;
  const incomingGrossAmount = Math.round(Number(body.gross_amount));
  const mapped = mapMidtransStatus({
    transactionStatus: incomingMidtransStatus,
    fraudStatus: incomingFraudStatus,
  });

  const txRef = db.collection('payment_transactions').doc(orderId);
  let resultPayload = null;

  try {
    await db.runTransaction(async (transaction) => {
      const txSnap = await transaction.get(txRef);
      if (!txSnap.exists) {
        const err = new Error(`Transaksi order_id ${orderId} tidak ditemukan.`);
        err.statusCode = 404;
        throw err;
      }

      const existingTx = txSnap.data() || {};
      const invoiceId = existingTx.invoiceId;
      const invoiceRef = db.collection('fines').doc(invoiceId);
      const invoiceSnap = await transaction.get(invoiceRef);

      if (!invoiceSnap.exists) {
        const err = new Error(`Tagihan ${invoiceId} tidak ditemukan.`);
        err.statusCode = 404;
        throw err;
      }

      const existingInvoice = invoiceSnap.data() || {};
      const expectedAmount = Math.round(Number(existingInvoice.amount || existingTx.amount));
      if (!Number.isFinite(incomingGrossAmount) || incomingGrossAmount !== expectedAmount) {
        const err = new Error('Nominal webhook tidak sesuai dengan tagihan di server.');
        err.statusCode = 422;
        throw err;
      }

      // Idempotensi: abaikan pengulangan event yang persis sama.
      if (
        existingTx.status === mapped.transactionStatus &&
        existingTx.midtransTransactionStatus === incomingMidtransStatus
      ) {
        resultPayload = {
          ok: true,
          alreadyProcessed: true,
          orderId,
          invoiceId,
          transactionStatus: existingTx.status,
          invoiceStatus: existingInvoice.status,
        };
        return;
      }

      // Jangan pernah menurunkan status tagihan yang sudah lunas (`paid`).
      const finalInvoiceStatus =
        existingInvoice.status === 'paid' ? 'paid' : mapped.invoiceStatus;

      const nowIso = new Date().toISOString();
      const failureReason =
        mapped.transactionStatus === 'failed'
          ? String(body.status_message || `Pembayaran ${incomingMidtransStatus || 'gagal'}`)
          : undefined;

      const txUpdates = {
        status: mapped.transactionStatus,
        midtransTransactionId: body.transaction_id ? String(body.transaction_id) : existingTx.midtransTransactionId || null,
        midtransTransactionStatus: incomingMidtransStatus,
        fraudStatus: incomingFraudStatus || null,
        paymentType: body.payment_type ? String(body.payment_type) : existingTx.paymentType || null,
        transactionTime: body.transaction_time ? String(body.transaction_time) : existingTx.transactionTime || null,
        settlementTime:
          mapped.transactionStatus === 'success'
            ? String(body.settlement_time || nowIso)
            : existingTx.settlementTime || null,
        failureReason: failureReason || null,
        updatedAt: nowIso,
      };

      const invoiceUpdates = {
        status: finalInvoiceStatus,
        paymentType: body.payment_type ? String(body.payment_type) : existingInvoice.paymentType || null,
        updatedAt: nowIso,
        ...(finalInvoiceStatus === 'paid' && !existingInvoice.paidAt
          ? { paidAt: String(body.settlement_time || nowIso) }
          : {}),
      };

      transaction.update(txRef, txUpdates);
      transaction.update(invoiceRef, invoiceUpdates);

      resultPayload = {
        ok: true,
        alreadyProcessed: false,
        orderId,
        invoiceId,
        transactionStatus: mapped.transactionStatus,
        invoiceStatus: finalInvoiceStatus,
      };
    });
  } catch (error) {
    const statusCode = error?.statusCode || 500;
    return {
      status: statusCode,
      body: {
        ok: false,
        reason: error instanceof Error ? error.message : 'Gagal memproses webhook Midtrans.',
      },
    };
  }

  return {
    status: 200,
    body: resultPayload,
  };
}

module.exports = {
  SANDBOX_SNAP_API_URL,
  PRODUCTION_SNAP_API_URL,
  getMidtransConfig,
  computeMidtransSignature,
  verifyMidtransSignature,
  mapMidtransStatus,
  buildOrderId,
  handleCreateTransaction,
  handleMidtransWebhook,
};
