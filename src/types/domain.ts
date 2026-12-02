/**
 * KANONIKAL DOMAIN MODEL — satu-satunya sumber tipe data aplikasi.
 *
 * Aturan:
 * - Semua layar dan service WAJIB memakai tipe dari file ini.
 * - Jangan membuat tipe duplikat di folder fitur.
 * - Nama field memakai bahasa Inggris, nilai enum memakai bahasa Indonesia
 *   agar konsisten dengan teks UI.
 *
 * Detail arsitektur & panduan integrasi: lihat AI_CONTEXT.md di root repo.
 */

/** Status sesi praktikum. Urutan alur: belum-dibuka -> berlangsung -> selesai. */
export type SessionStatus = 'belum-dibuka' | 'berlangsung' | 'selesai';

/** Status pengajuan izin praktikan. */
export type PermitStatus = 'menunggu' | 'diterima' | 'ditolak';

/** Sprint 4 — status kehadiran praktikan pada sebuah sesi (SRS-11, SRS-13). */
export type AttendanceStatus =
  | 'belum-hadir'
  | 'tepat-waktu'
  | 'terlambat'
  | 'izin'
  | 'alpa';

/**
 * Kategori hasil klasifikasi AI untuk alasan izin.
 * `belum-diklasifikasi` dipakai bila API AI belum dipanggil / gagal.
 */
export type PermitCategory =
  | 'sakit'
  | 'acara-kampus'
  | 'keluarga'
  | 'lainnya'
  | 'belum-diklasifikasi';

/** Kelas praktikum (FR-05). Satu kelas punya satu jadwal tetap + satu daftar peserta. */
export interface PracticumClass {
  id: string;
  /** Nama mata kuliah/praktikum, contoh: "Praktikum Pemrograman Mobile". */
  courseName: string;
  /** Kode kelas/mata kuliah, contoh: "IF-301". */
  code: string;
  /** Kelompok kelas, contoh: "Kelas A". */
  classGroup: string;
  /** Ruang default kelas, contoh: "Lab Komputer 3". */
  room: string;
  /** Nama asisten praktikum penanggung jawab. */
  asprakName: string;
  description?: string;
  /** ISO date string, contoh: "2026-10-20T09:00:00.000Z". */
  createdAt: string;
  /** Daftar peserta terdaftar (FR-06). */
  participants: Participant[];
}

/** Peserta terdaftar pada sebuah kelas (FR-06). */
export interface Participant {
  id: string;
  classId: string;
  name: string;
  nim: string;
}

/**
 * Peserta pada konteks satu sesi. `checkInAt` adalah catatan presensi
 * (null/undefined = belum hadir) — inilah data yang dipakai FR-12 & FR-13.
 */
export interface SessionParticipant extends Participant {
  /** Jam presensi format 24 jam, contoh: "08:12". */
  checkInAt?: string;
  /** Sprint 3 — metadata audit presensi (BR-05). */
  latitude?: number;
  longitude?: number;
  distanceMeters?: number;
  isWithinRadius?: boolean;
  verificationMethod?: AttendanceVerificationMethod;
  deviceInfo?: string;
  /** Sprint 4 — status keterlambatan, izin & relasi tagihan denda (SRS-11 s/d SRS-13). */
  attendanceStatus?: AttendanceStatus;
  lateMinutes?: number;
  fineInvoiceId?: string;
  permitApproved?: boolean;
}

/** Sesi praktikum (FR-07, FR-08). */
export interface PracticumSession {
  id: string;
  /** Relasi ke PracticumClass.id. */
  classId: string;
  /** Denormalisasi dari kelas agar daftar sesi tidak perlu join. */
  courseName: string;
  classGroup: string;
  room: string;
  /**
   * Relasi ke Laboratory.id (Sprint 3, FR-29/FR-31). Opsional agar sesi lama
   * tetap valid; bila kosong, aktivitas lab dicocokkan lewat nama `room`.
   */
  laboratoryId?: string;
  dayLabel: string;
  /** Tanggal yang sudah diformat untuk UI, contoh: "26 Oktober 2026". */
  dateLabel: string;
  /** Jam mulai "HH:MM". */
  startTime: string;
  /** Jam selesai "HH:MM". */
  endTime: string;
  asprakName: string;
  status: SessionStatus;
  openedAt?: string;
  /** Sprint 4 — timestamp ISO saat sesi dibuka untuk evaluasi grace period (SRS-11). */
  openedAtIso?: string;
  closedAt?: string;
  closingNote?: string;
  /** Sprint 4 — kebijakan toleransi keterlambatan & denda pada level sesi (SRS-02, SRS-11). */
  gracePeriodMinutes?: number;
  fineAmount?: number;
  /** Sprint 3 — salinan koordinat lab untuk validasi geofence (BR-02). */
  latitude?: number;
  longitude?: number;
  /** Sprint 3 — radius geofence dalam meter (BR-06: 15–200, default 50). */
  radius?: number;
  /** Sprint 3 — rahasia QR presensi dinamis (FR-34, opsional). */
  qrCodeSecret?: string;
  /** Salinan daftar peserta kelas + jam presensi pada sesi ini. */
  participants: SessionParticipant[];
}

/** Metode verifikasi presensi. */
export type AttendanceVerificationMethod = 'geofence' | 'qr_geofence' | 'manual';

/** Rekaman audit presensi berbasis lokasi (Sprint 3, BR-05, FR-28). */
export interface AttendanceAuditRecord {
  id?: string;
  sessionId: string;
  participantId: string;
  nim: string;
  name: string;
  checkInAt: string;
  status: 'hadir';
  latitude: number;
  longitude: number;
  distanceMeters: number;
  isWithinRadius: boolean;
  verificationMethod: AttendanceVerificationMethod;
  deviceInfo?: string;
}

/** Pengajuan izin praktikan + hasil klasifikasi AI (FR-16 – FR-21). */
export interface Permit {
  id: string;
  sessionId: string;
  classId: string;
  participantId: string;
  participantName: string;
  nim: string;
  courseName: string;
  /** Alasan ketidakhadiran yang ditulis praktikan. */
  reason: string;
  /** ISO date string. */
  submittedAt: string;
  /** Hasil klasifikasi API AI (FR-17/FR-18, milik modul Backend). */
  aiCategory: PermitCategory;
  /** Nilai 0–1, null bila belum diklasifikasi. */
  aiConfidence: number | null;
  /** Nama model AI yang dipakai, contoh: "llm-classifier-v1". */
  aiModel?: string;
  status: PermitStatus;
  decidedAt?: string;
  decidedBy?: string;
  decisionNote?: string;
}

/** Sprint 3 & 4 — jenis peristiwa yang memicu push notification (FR-32, SRS-15). */
export type PushNotificationType =
  | 'SESSION_OPENED'
  | 'SCHEDULE_CHANGED'
  | 'PERMIT_DECISION'
  | 'FINE_CREATED'
  | 'PAYMENT_SUCCESS'
  | 'PAYMENT_FAILED';

/** Sprint 3 & 4 — isi push notification. Semua nilai `data` berupa string (aturan FCM). */
export interface PushNotificationPayload {
  title: string;
  body: string;
  data: {
    type: PushNotificationType;
    sessionId?: string;
    permitId?: string;
    invoiceId?: string;
    orderId?: string;
    /** Rute tujuan deep link, contoh: "/praktikan/presensi/session-401". */
    screen: string;
    params?: Record<string, string>;
  };
}

/** Sprint 3 — dokumen token perangkat di `users/{uid}/fcmTokens/{tokenId}` (BR-09). */
export interface FcmTokenDoc {
  token: string;
  platform: 'android' | 'ios';
  deviceModel?: string;
  /** ISO date string. */
  lastActiveAt: string;
}

/** Bentuk state global yang dibaca UI (lihat src/services). */
export interface AppData {
  classes: PracticumClass[];
  sessions: PracticumSession[];
  permits: Permit[];
  laboratories?: Laboratory[];
  attendanceAudits?: Record<string, AttendanceAuditRecord[]>;
}

/**
 * Laboratorium + parameter geofencing (Sprint 3, FR-29 / JH-01).
 * Koleksi Firestore: `laboratories`. Radius default 50 m, rentang 15–200 m (BR-06).
 */
export interface Laboratory {
  id: string;
  /** Nama lengkap, contoh: "Laboratorium Rekayasa Perangkat Lunak". */
  name: string;
  /** Kode unik, contoh: "LAB-RPL". */
  code: string;
  /** Gedung & lantai, contoh: "Gedung E Lantai 2". */
  building: string;
  /** Derajat desimal WGS84, -90..90. */
  latitude: number;
  /** Derajat desimal WGS84, -180..180. */
  longitude: number;
  /** Radius geofencing dalam meter (15–200). */
  radius: number;
  /** Sprint 4 (LL-02/LL-04) — mata kuliah utama pengampu lab. */
  courseName?: string;
  /** Sprint 4 (LL-02) — batas toleransi keterlambatan (menit, default 15). */
  gracePeriodMinutes?: number;
  /** Sprint 4 (LL-02) — nominal denda keterlambatan per kejadian (IDR, default 10000). */
  fineAmount?: number;
  /** Kapasitas kursi/PC. */
  capacity?: number;
  description?: string;
  /** ISO date string. */
  updatedAt: string;
  /** UID Asprak/Aslab terakhir yang mengubah data. */
  updatedBy: string;
}

/** Sprint 4 (LL-02, SRS-02) — kebijakan presensi & denda per lab/sesi. */
export interface LabPolicy {
  laboratoryId: string;
  gracePeriodMinutes: number;
  fineAmount: number;
  radius: number;
}

/** Kontrak antarmuka yang diekspos oleh modul Lila (LL) untuk modul Hafidh (HF). */
export interface LabPolicyProvider {
  getSessionPolicy(laboratoryId?: string, roomName?: string): Promise<LabPolicy>;
}

/** Sprint 4 (LL-05/LL-06, SRS-05/07) — keanggotaan praktikan/asprak pada suatu lab. */
export type LabMemberRole = 'praktikan' | 'asprak';

export interface LabMember {
  id: string;
  laboratoryId: string;
  role: LabMemberRole;
  name: string;
  nim: string;
  email?: string;
  courseName?: string;
  joinedAt: string;
}

export interface LabTransferLog {
  id: string;
  memberId: string;
  memberName: string;
  nim: string;
  role: LabMemberRole;
  fromLabId: string;
  toLabId: string;
  transferredAt: string;
  transferredBy: string;
}

/** Sprint 4 (LL-08, SRS-09) — kontrak ringkasan keuangan denda dari Yoga (YG). */
export type FineFinancePeriod = 'day' | 'week' | 'month';

export interface FineFinanceEntry {
  id: string;
  studentName: string;
  nim: string;
  courseName: string;
  laboratoryName: string;
  amount: number;
  status: 'paid' | 'pending';
  dateIso: string;
}

export interface FineSummary {
  period: FineFinancePeriod;
  totalCollected: number;
  totalPending: number;
  transactionCount: number;
  entries: FineFinanceEntry[];
}

export interface FineSummaryProvider {
  getLabFineHistory(period: FineFinancePeriod): Promise<FineSummary>;
}

/**
 * Sprint 4 (YG-01 / YG-02, SRS-12, SRS-14) — status tagihan denda keterlambatan.
 * Catatan: pembayaran denda (`paid`) TIDAK PERNAH mengubah `attendanceStatus` (`terlambat`).
 */
export type FineInvoiceStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'expired';

/** Tagihan denda keterlambatan praktikan. Koleksi Firestore: `fines`. */
export interface FineInvoice {
  id: string;
  praktikanUid?: string;
  praktikanId: string;
  praktikanName: string;
  nim: string;
  sessionId: string;
  classId: string;
  laboratoryId?: string;
  laboratoryName?: string;
  courseName: string;
  classGroup: string;
  sessionDateLabel: string;
  attendanceId: string;
  checkInAt: string;
  lateMinutes: number;
  gracePeriodMinutes: number;
  amount: number;
  attendanceStatus: AttendanceStatus;
  status: FineInvoiceStatus;
  createdAt: string;
  updatedAt: string;
  paidAt?: string;
  lastOrderId?: string;
  provider?: 'xendit' | 'midtrans';
  xenditInvoiceId?: string;
  xenditStatus?: string;
  invoiceUrl?: string;
  invoiceExpiresAt?: string;
  paymentType?: string;
  /** @deprecated Hanya untuk membaca dokumen lama sebelum migrasi ke Xendit. */
  snapToken?: string;
  /** @deprecated Hanya untuk membaca dokumen lama sebelum migrasi ke Xendit. */
  snapRedirectUrl?: string;
}

/** Sprint 4 (YG-01 / YG-04, SRS-14, SRS-16) — status transaksi pembayaran. */
export type PaymentTransactionStatus = 'pending' | 'success' | 'failed';

/** Riwayat transaksi pembayaran denda. Koleksi Firestore: `payment_transactions`. */
export interface PaymentTransaction {
  id: string;
  orderId: string;
  invoiceId: string;
  provider?: 'xendit' | 'midtrans';
  xenditInvoiceId?: string;
  xenditStatus?: string;
  invoiceUrl?: string;
  praktikanUid?: string;
  praktikanId: string;
  praktikanName: string;
  nim: string;
  sessionId: string;
  courseName: string;
  classGroup: string;
  sessionDateLabel: string;
  invoiceCreatedAt: string;
  amount: number;
  status: PaymentTransactionStatus;
  paymentType?: string;
  transactionTime?: string;
  settlementTime?: string;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
  /** @deprecated Hanya untuk membaca dokumen lama sebelum migrasi ke Xendit. */
  midtransTransactionId?: string;
  /** @deprecated Hanya untuk membaca dokumen lama sebelum migrasi ke Xendit. */
  midtransTransactionStatus?: string;
  /** @deprecated Hanya untuk membaca dokumen lama sebelum migrasi ke Xendit. */
  fraudStatus?: string;
  /** @deprecated Hanya untuk membaca dokumen lama sebelum migrasi ke Xendit. */
  snapToken?: string;
  /** @deprecated Hanya untuk membaca dokumen lama sebelum migrasi ke Xendit. */
  redirectUrl?: string;
}

/** Titik koordinat WGS84 (kontrak SRS §10.2). */
export interface GeofenceCoordinate {
  latitude: number;
  longitude: number;
}

/** Hasil validasi posisi perangkat terhadap sebuah geofence (kontrak SRS §10.2). */
export interface GeofenceValidationResult {
  /** Jarak Haversine ke pusat geofence, meter. */
  distanceMeters: number;
  isWithinRadius: boolean;
  /** Akurasi horizontal GPS (meter); Infinity bila tidak diketahui. */
  accuracy: number;
  /** true bila OS menandai koordinat berasal dari mock provider. */
  isMocked: boolean;
}
