/**
 * Seed koleksi Firestore `fines` (+ `payment_transactions` untuk tagihan yang sudah dibayar/pending/gagal).
 *
 * Cara pakai (dari root repo, setelah `cd notifier && npm install`):
 *   node scripts/seed-fines.js --dry-run     # hanya cetak dokumen
 *   node scripts/seed-fines.js               # tulis ke Firestore
 *
 * Kredensial: sama dengan backend notifier (FIREBASE_SERVICE_ACCOUNT_JSON atau
 * notifier/serviceAccountKey.json). Admin SDK melewati firestore.rules, jadi status
 * `paid`/`failed`/`expired` boleh ditulis dari sini (client sendiri hanya boleh membuat `unpaid`).
 *
 * ID dokumen mengikuti buildFineInvoiceId(): fine_<sessionId>_<attendanceId> -> idempoten,
 * dijalankan berulang kali tidak membuat dokumen ganda.
 */
const path = require('path');

const DRY_RUN = process.argv.includes('--dry-run');
const GRACE = 15; // menit, default LabPolicyProvider
const AMOUNT = 10000; // Rp, default fineAmount

const iso = (d) => new Date(d).toISOString();

const SESSIONS = {
  'ses-basisdata-1': {
    classId: 'cls-basisdata-b',
    courseName: 'Praktikum Basis Data',
    classGroup: 'Kelas B',
    sessionDateLabel: '27 Oktober 2026',
    start: '2026-10-27T10:00:00+07:00',
  },
};

// Peserta cls-basisdata-b persis seperti di Firestore (collection classes).
const STUDENTS = {
  p9: { praktikanId: 'p9', praktikanName: 'Indah Permata', nim: '240601221401001' },
  p10: { praktikanId: 'p10', praktikanName: 'Joko Susilo', nim: '240601221401002' },
  p11: { praktikanId: 'p11', praktikanName: 'Kartika Sari', nim: '240601221401003' },
  p12: { praktikanId: 'p12', praktikanName: 'Lukman Hakim', nim: '240601221401004' },
  p13: { praktikanId: 'p13', praktikanName: 'Maya Anggraini', nim: '240601221401005' },
  p14: { praktikanId: 'p14', praktikanName: 'Naufal Rizki', nim: '240601221401006' },
  p15: { praktikanId: 'p15', praktikanName: 'Olivia Sanjaya', nim: '240601221401007' },
  'par-mwus1bpe-6pz2': { praktikanId: 'par-mwus1bpe-6pz2', praktikanName: 'ratu', nim: '24060144140140' },
};

// [sessionId, studentKey, jam check-in "HH:mm", status, waktu bayar]
const ROWS = [
  ['ses-basisdata-1', 'p9', '10:21', 'paid', '2026-10-28T10:15:00+07:00'],
  ['ses-basisdata-1', 'p10', '10:27', 'paid', '2026-10-29T14:40:00+07:00'],
  ['ses-basisdata-1', 'p11', '10:35', 'pending', null],
  ['ses-basisdata-1', 'p12', '10:50', 'unpaid', null],
  ['ses-basisdata-1', 'p13', '10:19', 'failed', null],
  ['ses-basisdata-1', 'p14', '10:24', 'unpaid', null],
  ['ses-basisdata-1', 'p15', '10:31', 'expired', null],
  ['ses-basisdata-1', 'par-mwus1bpe-6pz2', '10:42', 'paid', '2026-10-28T09:05:00+07:00'],
];

function buildId(sessionId, attendanceId) {
  const s = (x) => x.trim().replace(/[^A-Za-z0-9_-]/g, '_');
  return `fine_${s(sessionId)}_${s(attendanceId)}`;
}

function build() {
  const fines = [];
  const transactions = [];

  for (const [sessionId, key, hhmm, status, settledAt] of ROWS) {
    const ses = SESSIONS[sessionId];
    const stu = STUDENTS[key];
    const attendanceId = `att_${sessionId}_${stu.praktikanId}`;
    const id = buildId(sessionId, attendanceId);

    const day = ses.start.slice(0, 10);
    const checkIn = new Date(`${day}T${hhmm}:00+07:00`);
    const lateMinutes = Math.round((checkIn - new Date(ses.start)) / 60000); // menit sejak jam mulai
    const createdAt = iso(checkIn);

    const doc = {
      id,
      praktikanId: stu.praktikanId,
      praktikanName: stu.praktikanName,
      nim: stu.nim,
      sessionId,
      classId: ses.classId,
      courseName: ses.courseName,
      classGroup: ses.classGroup,
      sessionDateLabel: ses.sessionDateLabel,
      attendanceId,
      checkInAt: createdAt,
      lateMinutes,
      gracePeriodMinutes: GRACE,
      amount: AMOUNT,
      attendanceStatus: 'terlambat', // pembayaran TIDAK mengubah ini
      status,
      createdAt,
      updatedAt: settledAt ? iso(settledAt) : createdAt,
    };

    if (status !== 'unpaid') {
      const orderId = `${id}_1`;
      const xenditInvoiceId = `seed-xnd-${id}`;
      doc.provider = 'xendit';
      doc.lastOrderId = orderId;
      doc.xenditInvoiceId = xenditInvoiceId;
      doc.xenditStatus = { paid: 'PAID', pending: 'PENDING', failed: 'FAILED', expired: 'EXPIRED' }[status];
      doc.invoiceUrl = `https://checkout-staging.xendit.co/web/${xenditInvoiceId}`;
      doc.invoiceExpiresAt = iso(new Date(checkIn.getTime() + 24 * 3600 * 1000));
      if (status === 'paid') {
        doc.paidAt = iso(settledAt);
        doc.paymentType = 'QRIS';
      }

      transactions.push({
        id: orderId,
        orderId,
        invoiceId: id,
        provider: 'xendit',
        xenditInvoiceId,
        xenditStatus: doc.xenditStatus,
        invoiceUrl: doc.invoiceUrl,
        praktikanId: stu.praktikanId,
        praktikanName: stu.praktikanName,
        nim: stu.nim,
        sessionId,
        courseName: ses.courseName,
        classGroup: ses.classGroup,
        sessionDateLabel: ses.sessionDateLabel,
        invoiceCreatedAt: createdAt,
        amount: AMOUNT,
        // PaymentTransactionStatus: pending | success | failed
        status: status === 'paid' ? 'success' : status === 'pending' ? 'pending' : 'failed',
        ...(status === 'paid' && { paymentType: 'QRIS', transactionTime: iso(settledAt), settlementTime: iso(settledAt) }),
        ...(status === 'failed' && { failureReason: 'Pembayaran ditolak oleh penyedia pembayaran' }),
        ...(status === 'expired' && { failureReason: 'Invoice kedaluwarsa' }),
        createdAt: iso(settledAt ?? checkIn),
        updatedAt: iso(settledAt ?? checkIn),
      });
    }

    fines.push(doc);
  }
  return { fines, transactions };
}

async function main() {
  const { fines, transactions } = build();

  if (DRY_RUN) {
    console.log(JSON.stringify({ fines, payment_transactions: transactions }, null, 2));
    console.log(`\n[dry-run] ${fines.length} fines, ${transactions.length} payment_transactions`);
    return;
  }

  const { ensureFirebaseAdmin } = require(path.join(__dirname, '..', 'notifier', 'firebase-admin'));
  const db = ensureFirebaseAdmin().firestore();
  const batch = db.batch();
  for (const f of fines) batch.set(db.collection('fines').doc(f.id), f);
  for (const t of transactions) batch.set(db.collection('payment_transactions').doc(t.id), t);
  await batch.commit();
  console.log(`Selesai: ${fines.length} dokumen fines, ${transactions.length} dokumen payment_transactions.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
