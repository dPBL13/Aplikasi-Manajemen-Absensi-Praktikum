import type {
  AttendanceStatus,
  FineInvoiceStatus,
  PaymentTransactionStatus,
  PermitCategory,
  PermitStatus,
  SessionStatus,
} from '@/types/domain';

/**
 * Label teks semua enum domain. Ubah teks UI di sini, bukan di layar.
 */

export const SESSION_STATUS_LABEL: Record<SessionStatus, string> = {
  'belum-dibuka': 'Belum Dibuka',
  berlangsung: 'Sedang Berlangsung',
  selesai: 'Selesai',
};

export const PERMIT_STATUS_LABEL: Record<PermitStatus, string> = {
  menunggu: 'Menunggu',
  diterima: 'Diterima',
  ditolak: 'Ditolak',
};

export const PERMIT_CATEGORY_LABEL: Record<PermitCategory, string> = {
  sakit: 'Sakit',
  'acara-kampus': 'Acara Kampus',
  keluarga: 'Keluarga',
  lainnya: 'Lainnya',
  'belum-diklasifikasi': 'Belum Diklasifikasi',
};

export const ATTENDANCE_STATUS_LABEL: Record<AttendanceStatus, string> = {
  'belum-hadir': 'Belum Hadir',
  'tepat-waktu': 'Tepat Waktu',
  terlambat: 'Terlambat',
  izin: 'Izin',
  alpa: 'Alpa',
};

export const FINE_INVOICE_STATUS_LABEL: Record<FineInvoiceStatus, string> = {
  unpaid: 'Belum Dibayar',
  pending: 'Menunggu Pembayaran',
  paid: 'Lunas',
  failed: 'Gagal',
  expired: 'Kedaluwarsa',
};

export const PAYMENT_TRANSACTION_STATUS_LABEL: Record<PaymentTransactionStatus, string> = {
  pending: 'Menunggu',
  success: 'Berhasil',
  failed: 'Gagal',
};
