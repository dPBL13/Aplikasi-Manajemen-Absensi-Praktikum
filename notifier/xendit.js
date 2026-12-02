const crypto = require('crypto');

const DEFAULT_XENDIT_API_BASE_URL = 'https://api.xendit.co';
const DEFAULT_INVOICE_DURATION_SECONDS = 86400; // 24 jam (satuan detik sesuai Xendit v2/invoices)

function getXenditConfig(env = process.env) {
  const secretKey = (env.XENDIT_SECRET_KEY || '').trim();
  const callbackToken = (env.XENDIT_CALLBACK_TOKEN || '').trim();
  const apiBaseUrl = (env.XENDIT_API_BASE_URL || DEFAULT_XENDIT_API_BASE_URL)
    .trim()
    .replace(/\/+$/, '');

  const rawDuration = Number(env.XENDIT_INVOICE_DURATION_SECONDS);
  const invoiceDurationSeconds =
    Number.isInteger(rawDuration) && rawDuration > 0
      ? rawDuration
      : DEFAULT_INVOICE_DURATION_SECONDS;

  const successRedirectUrl = sanitizeHttpsUrl(env.XENDIT_SUCCESS_REDIRECT_URL);
  const failureRedirectUrl = sanitizeHttpsUrl(env.XENDIT_FAILURE_REDIRECT_URL);

  const isDevelopment = secretKey.startsWith('xnd_development_');
  const isProduction = secretKey.startsWith('xnd_production_');

  return {
    secretKey,
    callbackToken,
    apiBaseUrl,
    invoiceDurationSeconds,
    successRedirectUrl,
    failureRedirectUrl,
    environment: isProduction ? 'production' : isDevelopment ? 'development' : 'unconfigured',
  };
}

function sanitizeHttpsUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  return /^https:\/\/.+/i.test(trimmed) ? trimmed : undefined;
}

/**
 * Verifikasi header `x-callback-token` dari webhook Xendit menggunakan constant-time comparison.
 * Menolak permintaan apabila callback token server belum dikonfigurasi atau tidak cocok.
 */
function verifyXenditCallbackToken(headers, expectedCallbackToken) {
  const expected = typeof expectedCallbackToken === 'string' ? expectedCallbackToken.trim() : '';
  if (!expected || !headers || typeof headers !== 'object') {
    return false;
  }

  let rawIncoming = '';
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'x-callback-token') {
      rawIncoming = Array.isArray(value) ? String(value[0] || '') : String(value || '');
      break;
    }
  }

  const incoming = rawIncoming.trim();
  if (!incoming) {
    return false;
  }

  const incomingBuf = Buffer.from(incoming, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (incomingBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(incomingBuf, expectedBuf);
}

/**
 * Memetakan status Xendit Invoice API v2 (`PENDING`, `PAID`, `SETTLED`, `EXPIRED`)
 * ke status internal SIPRAK (`payment_transactions` & `fines`).
 *
 * Catatan: Xendit tidak memiliki status `FAILED`/`DENY` di level invoice — kegagalan
 * pembayaran membuat invoice tetap `PENDING` hingga kedaluwarsa (`EXPIRED`).
 */
function mapXenditStatus(status) {
  const normalized = String(status || '').trim().toUpperCase();

  if (normalized === 'PAID' || normalized === 'SETTLED') {
    return { transactionStatus: 'success', invoiceStatus: 'paid' };
  }

  if (normalized === 'EXPIRED') {
    return { transactionStatus: 'failed', invoiceStatus: 'expired' };
  }

  if (normalized === 'PENDING') {
    return { transactionStatus: 'pending', invoiceStatus: 'pending' };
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

function isInvoiceSessionReusable(invoice, nowMs = Date.now()) {
  if (!invoice || invoice.status !== 'pending') return false;
  const activeUrl = invoice.invoiceUrl || invoice.snapRedirectUrl;
  if (!invoice.lastOrderId || !activeUrl) return false;

  if (invoice.invoiceExpiresAt) {
    const expiryMs = Date.parse(invoice.invoiceExpiresAt);
    if (!Number.isFinite(expiryMs) || expiryMs <= nowMs) {
      return false;
    }
  }

  return true;
}

/**
 * Handler endpoint POST /api/xendit/create-transaction (YG-03, SRS-14).
 * - Wajib token Firebase Auth.
 * - Verifikasi kepemilikan invoice (`praktikanUid` atau `nim`).
 * - Mengambil nominal resmi dari Firestore `fines/{invoiceId}` (menolak manipulasi nominal client).
 * - XENDIT_SECRET_KEY hanya digunakan di backend ini.
 */
async function handleCreateTransaction({
  db,
  auth,
  authorizationHeader,
  body,
  config = getXenditConfig(),
  fetchFn = globalThis.fetch,
}) {
  if (!config.secretKey) {
    return {
      status: 503,
      body: {
        ok: false,
        reason: 'XENDIT_SECRET_KEY belum dikonfigurasi pada backend.',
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

  // Reuse sesi pending hanya jika URL masih ada dan belum kedaluwarsa.
  if (!forceNew && isInvoiceSessionReusable(invoice)) {
    const reusedUrl = invoice.invoiceUrl || invoice.snapRedirectUrl;
    return {
      status: 200,
      body: {
        ok: true,
        reused: true,
        invoiceId: invoice.id,
        orderId: invoice.lastOrderId,
        xenditInvoiceId: invoice.xenditInvoiceId || undefined,
        invoiceUrl: reusedUrl,
        amount: verifiedAmount,
        expiresAt: invoice.invoiceExpiresAt || undefined,
      },
    };
  }

  const externalId = buildOrderId(invoice.id);
  const authHeader = Buffer.from(`${config.secretKey}:`).toString('base64');

  const xenditRequestPayload = {
    external_id: externalId,
    amount: verifiedAmount,
    currency: 'IDR',
    description: `Denda keterlambatan ${invoice.courseName || 'Praktikum'} (${
      invoice.classGroup || '-'
    }) - ${invoice.sessionDateLabel || invoice.sessionId || ''}`.slice(0, 250),
    invoice_duration: config.invoiceDurationSeconds,
    customer: {
      given_names: String(invoice.praktikanName || 'Praktikan').slice(0, 100),
      ...(callerEmail ? { email: callerEmail } : {}),
    },
    items: [
      {
        name: `Denda ${invoice.courseName || 'Praktikum'}`.slice(0, 100),
        quantity: 1,
        price: verifiedAmount,
      },
    ],
    ...(config.successRedirectUrl ? { success_redirect_url: config.successRedirectUrl } : {}),
    ...(config.failureRedirectUrl ? { failure_redirect_url: config.failureRedirectUrl } : {}),
  };

  let xenditData;
  try {
    const response = await fetchFn(`${config.apiBaseUrl}/v2/invoices`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Basic ${authHeader}`,
      },
      body: JSON.stringify(xenditRequestPayload),
    });

    xenditData = await response.json().catch(() => ({}));
    if (!response.ok || !xenditData?.id || !xenditData?.invoice_url) {
      const xenditMessage =
        xenditData?.message ||
        xenditData?.error_code ||
        `Xendit HTTP ${response.status}`;
      return {
        status: 502,
        body: {
          ok: false,
          reason: `Gagal membuat invoice Xendit: ${xenditMessage}`,
        },
      };
    }
  } catch (error) {
    return {
      status: 502,
      body: {
        ok: false,
        reason: `Tidak dapat menghubungi Xendit API: ${
          error instanceof Error ? error.message : String(error)
        }`,
      },
    };
  }

  const nowIso = new Date().toISOString();
  const xenditInvoiceId = String(xenditData.id);
  const invoiceUrl = String(xenditData.invoice_url);
  const invoiceExpiresAt =
    typeof xenditData.expiry_date === 'string'
      ? xenditData.expiry_date
      : new Date(Date.now() + config.invoiceDurationSeconds * 1000).toISOString();
  const xenditStatus = String(xenditData.status || 'PENDING').toUpperCase();

  const txDoc = {
    orderId: externalId,
    invoiceId: invoice.id,
    provider: 'xendit',
    xenditInvoiceId,
    xenditStatus,
    invoiceUrl,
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

    transaction.set(db.collection('payment_transactions').doc(externalId), txDoc);
    transaction.update(invoiceRef, {
      provider: 'xendit',
      status: 'pending',
      lastOrderId: externalId,
      xenditInvoiceId,
      xenditStatus,
      invoiceUrl,
      invoiceExpiresAt,
      updatedAt: nowIso,
    });
  });

  return {
    status: 200,
    body: {
      ok: true,
      reused: false,
      invoiceId: invoice.id,
      orderId: externalId,
      xenditInvoiceId,
      invoiceUrl,
      amount: verifiedAmount,
      expiresAt: invoiceExpiresAt,
    },
  };
}

/**
 * Handler endpoint POST /api/xendit/webhook (YG-04, SRS-14).
 * - Memverifikasi header `x-callback-token` (tolak jika belum diset atau tidak cocok).
 * - Defense-in-depth: memanggil GET /v2/invoices/{id} ke Xendit sebagai sumber kebenaran status & nominal.
 * - Idempoten: mengabaikan pengulangan webhook yang sama dan tidak pernah menurunkan status `paid`.
 * - Tidak pernah mengubah status kehadiran (`sessions` / `attendance`).
 */
async function handleXenditWebhook({
  db,
  headers,
  body,
  config = getXenditConfig(),
  fetchFn = globalThis.fetch,
}) {
  if (!config.secretKey || !config.callbackToken) {
    return {
      status: 503,
      body: {
        ok: false,
        reason: 'XENDIT_SECRET_KEY atau XENDIT_CALLBACK_TOKEN belum dikonfigurasi pada backend.',
      },
    };
  }

  if (!verifyXenditCallbackToken(headers, config.callbackToken)) {
    return {
      status: 403,
      body: { ok: false, reason: 'Token callback Xendit tidak valid.' },
    };
  }

  if (typeof fetchFn !== 'function') {
    return {
      status: 500,
      body: { ok: false, reason: 'Runtime Node.js tidak mendukung fetch.' },
    };
  }

  const externalId = typeof body?.external_id === 'string' ? body.external_id.trim() : '';
  if (!externalId) {
    return {
      status: 400,
      body: { ok: false, reason: 'external_id wajib ada pada payload webhook.' },
    };
  }

  const txRef = db.collection('payment_transactions').doc(externalId);
  const preTxSnap = await txRef.get();
  if (!preTxSnap.exists) {
    // Balas 200 agar Xendit tidak melakukan retry berulang sampai 6x untuk event asing/lama.
    console.warn(`[XENDIT WEBHOOK] external_id tidak dikenal, diabaikan: ${externalId}`);
    return {
      status: 200,
      body: {
        ok: true,
        ignored: true,
        orderId: externalId,
        reason: 'external_id tidak dikenal.',
      },
    };
  }

  const preTx = preTxSnap.data() || {};
  const xenditInvoiceId = String(preTx.xenditInvoiceId || body?.id || '').trim();
  if (!xenditInvoiceId) {
    return {
      status: 400,
      body: { ok: false, reason: 'ID invoice Xendit tidak ditemukan.' },
    };
  }

  // Defense-in-depth: verifikasi status & nominal langsung ke Xendit REST API.
  const authHeader = Buffer.from(`${config.secretKey}:`).toString('base64');
  let verifiedXenditInvoice;
  try {
    const verifyRes = await fetchFn(
      `${config.apiBaseUrl}/v2/invoices/${encodeURIComponent(xenditInvoiceId)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Basic ${authHeader}`,
        },
      },
    );

    verifiedXenditInvoice = await verifyRes.json().catch(() => ({}));
    if (!verifyRes.ok || !verifiedXenditInvoice?.status) {
      return {
        status: 502,
        body: {
          ok: false,
          reason: `Gagal memverifikasi invoice ke Xendit (HTTP ${verifyRes.status}).`,
        },
      };
    }
  } catch (error) {
    return {
      status: 502,
      body: {
        ok: false,
        reason: `Gagal menghubungi Xendit untuk verifikasi invoice: ${
          error instanceof Error ? error.message : String(error)
        }`,
      },
    };
  }

  if (
    verifiedXenditInvoice.external_id &&
    String(verifiedXenditInvoice.external_id) !== externalId
  ) {
    return {
      status: 422,
      body: { ok: false, reason: 'external_id pada API Xendit tidak cocok.' },
    };
  }

  const verifiedStatus = String(verifiedXenditInvoice.status).trim().toUpperCase();
  const mapped = mapXenditStatus(verifiedStatus);
  const verifiedAmount = Math.round(
    Number(verifiedXenditInvoice.paid_amount ?? verifiedXenditInvoice.amount),
  );

  let resultPayload = null;

  try {
    await db.runTransaction(async (transaction) => {
      const txSnap = await transaction.get(txRef);
      if (!txSnap.exists) {
        const err = new Error(`Transaksi ${externalId} tidak ditemukan.`);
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
      if (!Number.isFinite(verifiedAmount) || verifiedAmount !== expectedAmount) {
        const err = new Error('Nominal invoice Xendit tidak sesuai dengan tagihan di server.');
        err.statusCode = 422;
        throw err;
      }

      // Idempotensi: abaikan event persis sama yang sudah diproses.
      if (
        existingTx.status === mapped.transactionStatus &&
        existingTx.xenditStatus === verifiedStatus
      ) {
        resultPayload = {
          ok: true,
          alreadyProcessed: true,
          orderId: externalId,
          invoiceId,
          xenditInvoiceId,
          transactionStatus: existingTx.status,
          invoiceStatus: existingInvoice.status,
        };
        return;
      }

      // Jangan pernah menurunkan status tagihan yang sudah lunas (`paid`).
      const finalInvoiceStatus =
        existingInvoice.status === 'paid' ? 'paid' : mapped.invoiceStatus;

      const nowIso = new Date().toISOString();
      const paymentChannel =
        verifiedXenditInvoice.payment_channel ||
        verifiedXenditInvoice.payment_method ||
        body?.payment_channel ||
        body?.payment_method ||
        existingTx.paymentType ||
        null;

      const paidAtIso =
        mapped.transactionStatus === 'success'
          ? String(
              verifiedXenditInvoice.paid_at ||
                body?.paid_at ||
                existingTx.settlementTime ||
                nowIso,
            )
          : existingTx.settlementTime || null;

      const failureReason =
        mapped.transactionStatus === 'failed'
          ? verifiedStatus === 'EXPIRED'
            ? 'Invoice pembayaran kedaluwarsa sebelum dibayar.'
            : `Pembayaran ${verifiedStatus}`
          : null;

      transaction.update(txRef, {
        provider: 'xendit',
        xenditInvoiceId,
        xenditStatus: verifiedStatus,
        status: mapped.transactionStatus,
        paymentType: paymentChannel ? String(paymentChannel) : null,
        settlementTime: paidAtIso,
        failureReason,
        updatedAt: nowIso,
      });

      transaction.update(invoiceRef, {
        provider: 'xendit',
        status: finalInvoiceStatus,
        xenditInvoiceId,
        xenditStatus: verifiedStatus,
        paymentType: paymentChannel ? String(paymentChannel) : existingInvoice.paymentType || null,
        updatedAt: nowIso,
        ...(finalInvoiceStatus === 'paid' && !existingInvoice.paidAt
          ? { paidAt: paidAtIso || nowIso }
          : {}),
      });

      resultPayload = {
        ok: true,
        alreadyProcessed: false,
        orderId: externalId,
        invoiceId,
        xenditInvoiceId,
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
        reason: error instanceof Error ? error.message : 'Gagal memproses webhook Xendit.',
      },
    };
  }

  return {
    status: 200,
    body: resultPayload,
  };
}

module.exports = {
  DEFAULT_XENDIT_API_BASE_URL,
  DEFAULT_INVOICE_DURATION_SECONDS,
  getXenditConfig,
  verifyXenditCallbackToken,
  mapXenditStatus,
  buildOrderId,
  isInvoiceSessionReusable,
  handleCreateTransaction,
  handleXenditWebhook,
};
