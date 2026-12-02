# Sprint 4 Progress Log — Programmer: Yoga (YG)

**Proyek:** Sistem Informasi Manajemen Presensi Praktikum (SIPRAK) Informatika Undip  
**Repository:** `D:\UNDIP\PPK\Mobile\Aplikasi-Manajemen-Absensi-Praktikum`  
**Owner:** Laurensius Brian Prayoga (YG)  
**Cakupan:** `YG-01` s/d `YG-08` (`SRS-01`, `SRS-12`, `SRS-14`, `SRS-15`, `SRS-16`)  
**Terakhir Diperbarui:** 2026-12-02

---

## 1. Ringkasan Audit Fase 0 & Keputusan Arsitektur

1. **Backend Node.js (`notifier/`) vs Cloud Functions (`functions/`):**
   - Repository aktual tidak menggunakan Firebase Cloud Functions (kendala Spark/free tier), melainkan backend Node.js di folder `notifier/` (`siprak-notifier-relay`) dengan `firebase-admin` + `serviceAccountKey.json`.
   - Seluruh endpoint Midtrans Sandbox (`POST /api/midtrans/create-transaction`, `POST /api/midtrans/webhook`, `GET /health`) serta trigger FCM siklus denda ditambahkan ke `notifier/` tanpa membuat backend kedua.
2. **Shared Kernel & Kontrak Antar-Programmer:**
   - `src/types/domain.ts` sudah memuat entitas Sprint 4 dari Lila (`Laboratory`, `LabPolicy`, `LabPolicyProvider`, `LabMember`, `LabTransferLog`, `FineFinancePeriod`, `FineFinanceEntry`, `FineSummary`, `FineSummaryProvider`).
   - Ditambahkan `AttendanceStatus`, `FineInvoiceStatus`, `FineInvoice`, `PaymentTransactionStatus`, `PaymentTransaction`, field Sprint 4 pada `SessionParticipant` & `PracticumSession`, serta `PushNotificationType` untuk siklus denda (`FINE_CREATED`, `PAYMENT_SUCCESS`, `PAYMENT_FAILED`).
   - `src/services/contracts/sprint4-contracts.ts` kini terkompilasi bersih (`0` error `tsc`).
3. **WebView Pembayaran (`YG-05`):**
   - `package.json` belum menginstal `react-native-webview`, sedangkan `expo-web-browser` sudah terpasang di development build. `src/components/payment/midtrans-webview-modal.tsx` mendukung `react-native-webview` bila terpasang dan fallback ke `expo-web-browser` tanpa memaksa rebuild native sekarang.

---

## 2. Daftar File yang Dibuat & Dimodifikasi

### File Baru
- `src/services/billing.ts`
- `src/services/fine-summary.ts`
- `src/services/midtrans-client.ts`
- `src/services/triggers/payment-triggers.ts`
- `src/components/payment/payment-status-badge.tsx`
- `src/components/payment/midtrans-webview-modal.tsx`
- `src/components/payment/payment-history-card.tsx`
- `src/components/payment/fine-list-view.tsx`
- `src/app/praktikan/denda/index.tsx`
- `src/app/praktikan/denda/history.tsx`
- `src/app/praktikan/denda/pay/[invoiceId].tsx`
- `src/app/praktikan/(tabs)/denda-tab.tsx`
- `notifier/firebase-admin.js`
- `notifier/midtrans.js`
- `notifier/server.js`
- `notifier/.env.example`
- `notifier/tests/midtrans.test.js`
- `src/__tests__/midtrans-billing.test.ts`
- `SPRINT4_YG_PROGRESS.md`

### File Dimodifikasi
- `src/types/domain.ts`
- `src/constants/labels.ts`
- `src/context/auth-context.tsx`
- `src/services/notification.ts`
- `src/utils/notification-deep-link.ts`
- `src/components/notifications/in-app-toast.tsx`
- `src/components/tab-bar-icon.tsx`
- `src/app/praktikan/_layout.tsx`
- `src/app/praktikan/(tabs)/_layout.tsx`
- `notifier/index.js`
- `notifier/package.json`
- `notifier/README.md`
- `firestore.rules`
- `firestore.indexes.json`
- `.env.example`
- `AI_CONTEXT.md`

---

## 3. Status Task (`YG-01` s/d `YG-08`)

> Catatan: Task yang memerlukan kredensial eksternal, deployment hosting publik, publish Firestore Rules, atau pengujian perangkat nyata ditandai **PARTIAL / BLOCKED - MANUAL ACTION REQUIRED** sampai langkah manual selesai diverifikasi.

| Task ID | Nama Task | Status | Keterangan |
|:---:|---|:---:|---|
| **YG-01** | Shared Kernel & Multi-Role Auth | **PARTIAL** | Kode `domain.ts`, `auth-context.tsx`, `labels.ts`, `AI_CONTEXT.md` selesai; verifikasi login akun real `aslab` di Firestore menunggu akun uji manual. |
| **YG-02** | Billing Engine & Fine Summary | **DONE** (Kode + Unit Test) | `BillingService` idempoten (1 kejadian = 1 invoice), `FineSummaryProvider` kompatibel dengan modul Lila & kontrak Sprint 4. Swap `fineSummaryStub` ke `fineSummaryProvider` dilakukan pada Fase 3 bersama tim/PR. |
| **YG-03** | Midtrans Sandbox Transaction Creator | **PARTIAL** | Kode `notifier/midtrans.js` + `notifier/server.js` + `src/services/midtrans-client.ts` selesai & lolos unit test. Menunggu kredensial Midtrans Sandbox (`MIDTRANS_SERVER_KEY`) & URL hosting publik (`EXPO_PUBLIC_BACKEND_URL`). |
| **YG-04** | Midtrans Webhook Verifier | **PARTIAL** | Verifikasi signature SHA-512, validasi nominal server, & pembaruan idempoten selesai & lolos unit test. Menunggu deployment backend HTTPS & pendaftaran Payment Notification URL di Midtrans Sandbox Dashboard. |
| **YG-05** | Halaman Tagihan & Checkout Praktikan | **PARTIAL** | Layar `/praktikan/denda`, `/praktikan/denda/pay/[invoiceId]`, tab `Denda`, dan `MidtransWebViewModal` selesai. Uji checkout live Midtrans Sandbox menunggu backend online & `EXPO_PUBLIC_BACKEND_URL`. |
| **YG-06** | Halaman Riwayat Pembayaran Persisten | **PARTIAL** | Layar `/praktikan/denda/history` & `PaymentHistoryCard` membaca `payment_transactions` Firestore selesai; menunggu uji persistensi restart app pada Android build dengan transaksi live. |
| **YG-07** | FCM Siklus Denda & Deep Link | **PARTIAL** | Trigger `FINE_CREATED`, `PAYMENT_SUCCESS`, `PAYMENT_FAILED`, parser notifikasi, deep link, dan watcher `fines` di `notifier/index.js` selesai; uji FCM perangkat nyata menunggu build/relay aktif. |
| **YG-08** | Integration & E2E Testing | **PARTIAL** | `src/__tests__/midtrans-billing.test.ts` & `notifier/tests/midtrans.test.js` lolos seluruhnya dengan mock Firestore/Midtrans; E2E live Sandbox + device tetap menunggu aksi manual eksternal. |

---

## 4. Manual Action Checklist (`BLOCKED - MANUAL ACTION REQUIRED`)

1. **Midtrans Sandbox Credentials (`YG-03`, `YG-04`):**
   - Dashboard: `https://dashboard.sandbox.midtrans.com/` → **Settings → Access Keys**
   - Siapkan `MIDTRANS_SERVER_KEY` (khusus backend) dan `MIDTRANS_CLIENT_KEY` (mode Sandbox).
2. **Hosting Backend Node.js (`notifier/`) & Environment Variables (`YG-03`, `YG-04`, `YG-07`):**
   - Deploy folder `notifier/` ke hosting HTTPS publik (mis. Railway / Render / Fly.io / VPS HTTPS).
   - Isi env backend: `MIDTRANS_SERVER_KEY`, `MIDTRANS_CLIENT_KEY`, `MIDTRANS_IS_PRODUCTION=false`, `FIREBASE_SERVICE_ACCOUNT_JSON` (atau `notifier/serviceAccountKey.json`), `PORT`.
   - Isi env client `.env.local` & `eas.json`: `EXPO_PUBLIC_BACKEND_URL=https://<domain-backend-anda>`.
3. **Midtrans Payment Notification / Webhook URL (`YG-04`):**
   - Dashboard: `https://dashboard.sandbox.midtrans.com/` → **Settings → Configuration / Payment → Notification URL**
   - Daftarkan: `https://<domain-backend-anda>/api/midtrans/webhook`.
4. **Publish Firestore Rules & Indexes (`YG-01`, `YG-02`, `YG-04`, `YG-06`):**
   - Dashboard: Firebase Console (`amap-ppk`) → **Build → Firestore Database → Rules & Indexes** (atau `npx firebase deploy --only firestore`).
5. **Akun Uji Multi-Role & Uji Perangkat Android (`YG-01`, `YG-05` s/d `YG-08`):**
   - Pastikan akun uji `praktikan`, `asprak`, dan `aslab` di Firestore `users/{uid}` memiliki `role` & `nim` yang benar, lalu uji alur penuh di Android Development Build.
