# Sprint 4 Progress Log — Programmer: Yoga (YG)

**Proyek:** Sistem Informasi Manajemen Presensi Praktikum (SIPRAK) Informatika Undip  
**Repository:** `D:\UNDIP\PPK\Mobile\Aplikasi-Manajemen-Absensi-Praktikum`  
**Owner:** Laurensius Brian Prayoga (YG)  
**Cakupan:** `YG-01` s/d `YG-09` (`SRS-01`, `SRS-12`, `SRS-14`, `SRS-15`, `SRS-16`, Migrasi Payment Gateway ke Xendit Test Mode)  
**Terakhir Diperbarui:** 2026-12-02

---

## 1. Ringkasan Audit & Keputusan Arsitektur (Xendit Migration)

1. **Backend Node.js (`notifier/`) vs Cloud Functions (`functions/`):**
   - Repository aktual memakai backend Node.js di folder `notifier/` (`siprak-notifier-relay`) dengan `firebase-admin` + `serviceAccountKey.json`.
   - Seluruh endpoint pembayaran Xendit (`POST /api/xendit/create-transaction`, `POST /api/xendit/webhook`, `GET /health`) serta trigger FCM siklus denda berada di `notifier/` (`notifier/server.js`, `notifier/xendit.js`, `notifier/index.js`).
2. **Migrasi Midtrans Sandbox → Xendit Invoice API (Test Mode):**
   - Menggunakan **Opsi 1 (Penggantian Penuh ke Xendit)**: `notifier/midtrans.js`, `src/services/midtrans-client.ts`, `midtrans-webview-modal.tsx`, dan test Midtrans digantikan oleh modul Xendit.
   - Pembuatan invoice memanggil `POST https://api.xendit.co/v2/invoices` dengan Basic Auth `XENDIT_SECRET_KEY` (`xnd_development_...` untuk Test Mode).
   - Verifikasi webhook memeriksa header `x-callback-token` secara *constant-time* (`crypto.timingSafeEqual`) lalu melakukan *defense-in-depth* memanggil `GET /v2/invoices/{id}` ke Xendit sebagai sumber kebenaran status (`PAID`, `SETTLED`, `EXPIRED`, `PENDING`) dan nominal.
   - `tsx` dipindahkan ke `dependencies` pada `notifier/package.json` agar `npm start` berjalan di production hosting.
3. **Checkout Hosted Xendit (`YG-05`):**
   - [payment-webview-modal.tsx](file:///d:/UNDIP/PPK/Mobile/Aplikasi-Manajemen-Absensi-Praktikum/src/components/payment/payment-webview-modal.tsx) membuka `invoiceUrl` melalui `react-native-webview` bila terpasang atau fallback in-app browser `expo-web-browser`. Aplikasi tidak menentukan hasil pembayaran dari redirect URL — status dibaca langsung dari Firestore (`onSnapshot`).

---

## 2. Daftar File yang Dibuat & Dimodifikasi

### File Baru / Pengganti
- `notifier/xendit.js`
- `notifier/tests/xendit.test.js`
- `src/services/payment-client.ts`
- `src/components/payment/payment-webview-modal.tsx`
- `src/__tests__/payment-billing.test.ts`

### File Dimodifikasi
- `notifier/server.js`
- `notifier/package.json`
- `notifier/.env.example`
- `notifier/README.md`
- `src/types/domain.ts`
- `src/services/billing.ts`
- `src/services/triggers/payment-triggers.ts`
- `src/app/praktikan/denda/pay/[invoiceId].tsx`
- `src/components/payment/fine-list-view.tsx`
- `firestore.rules`
- `.env.example`
- `AI_CONTEXT.md`
- `SPRINT4_YG_PROGRESS.md`

### File Dihapus
- `notifier/midtrans.js`
- `notifier/tests/midtrans.test.js`
- `src/services/midtrans-client.ts`
- `src/components/payment/midtrans-webview-modal.tsx`
- `src/__tests__/midtrans-billing.test.ts`

---

## 3. Status Task (`YG-01` s/d `YG-09`)

| Task ID | Nama Task | Status | Keterangan |
|:---:|---|:---:|---|
| **YG-01** | Shared Kernel & Update Multi-Role Auth | **PARTIAL** | Kode `domain.ts` (field Xendit + field legacy deprecated), `auth-context.tsx`, `labels.ts`, `AI_CONTEXT.md` selesai; verifikasi akun riil `aslab` di Firestore menunggu akun uji manual. |
| **YG-02** | Billing Engine & Fine Summary | **DONE** (Kode + Unit Test) | `BillingService` idempoten (1 kejadian = 1 invoice), `FineSummaryProvider` kompatibel dengan modul Lila & kontrak Sprint 4. |
| **YG-03** | Xendit Invoice Creator | **PARTIAL** | Kode `notifier/xendit.js` + `notifier/server.js` + `src/services/payment-client.ts` selesai & lolos unit test. Menunggu `XENDIT_SECRET_KEY` Test Mode & URL hosting publik (`EXPO_PUBLIC_BACKEND_URL`). |
| **YG-04** | Xendit Webhook Verifier | **PARTIAL** | Verifikasi `x-callback-token`, *defense-in-depth* `GET /v2/invoices/{id}`, validasi nominal server, & pembaruan idempoten selesai & lolos unit test. Menunggu deployment backend HTTPS & pendaftaran Webhook URL di Xendit Dashboard. |
| **YG-05** | Halaman Tagihan & Checkout Praktikan | **PARTIAL** | Layar `/praktikan/denda`, `/praktikan/denda/pay/[invoiceId]`, tab `Denda`, dan `PaymentWebViewModal` selesai. Uji checkout live Xendit Test Mode menunggu backend online & `EXPO_PUBLIC_BACKEND_URL`. |
| **YG-06** | Halaman Riwayat Pembayaran Persisten | **PARTIAL** | Layar `/praktikan/denda/history` & `PaymentHistoryCard` membaca `payment_transactions` Firestore selesai; menunggu uji persistensi restart app pada Android build dengan transaksi live. |
| **YG-07** | FCM Siklus Denda & Deep Link | **PARTIAL** | Trigger `FINE_CREATED`, `PAYMENT_SUCCESS`, `PAYMENT_FAILED` (dipicu saat `EXPIRED`), parser notifikasi, deep link, dan watcher `fines` di `notifier/index.js` selesai; uji FCM perangkat nyata menunggu build/relay aktif. |
| **YG-08 / YG-09** | Integration & E2E Testing (Xendit) | **PARTIAL** | `src/__tests__/payment-billing.test.ts` & `notifier/tests/xendit.test.js` lolos seluruhnya dengan mock Firestore/Xendit; E2E live Test Mode + device tetap menunggu aksi manual eksternal. |

---

## 4. Manual Action Checklist (`BLOCKED - MANUAL ACTION REQUIRED`)

1. **Buat Akun Xendit & Ambil Test Secret Key (`YG-03`, `YG-04`):**
   - Dashboard: `https://dashboard.xendit.co/` (pastikan toggle **Test Mode** aktif) → **Settings → API Keys**
   - Salin **Secret Key** test mode (`xnd_development_...`) dan siapkan khusus untuk backend (`notifier/`). Jangan taruh di `.env.local` / `EXPO_PUBLIC_*`.
2. **Deploy Backend Node.js (`notifier/`) & Isi Environment Variables (`YG-03`, `YG-04`, `YG-07`):**
   - Deploy folder `notifier/` ke hosting HTTPS publik (mis. Railway / Render / Fly.io / VPS HTTPS).
   - Isi env backend: `XENDIT_SECRET_KEY`, `XENDIT_CALLBACK_TOKEN`, `FIREBASE_SERVICE_ACCOUNT_JSON` (atau `notifier/serviceAccountKey.json`), `PORT`.
   - Isi env client `.env.local` & `eas.json`: `EXPO_PUBLIC_BACKEND_URL=https://<domain-backend-anda>`.
3. **Daftarkan Webhook URL & Verification Token di Xendit Dashboard (`YG-04`):**
   - Dashboard: `https://dashboard.xendit.co/` (Test Mode) → **Settings → Developers → Webhooks**
   - Salin **Webhook Verification Token** ke env `XENDIT_CALLBACK_TOKEN` pada backend.
   - Daftarkan URL `https://<domain-backend-anda>/api/xendit/webhook` pada event **Invoice Paid** (`PAID` / `SETTLED`) dan **Invoice Expired** (`EXPIRED`), serta aktifkan auto-retry. *(https://victoria-drivers-supports-legacy.trycloudflare.com)
4. **Publish Firestore Rules & Indexes (`YG-01`, `YG-02`, `YG-04`, `YG-06`):**
   - Dashboard: Firebase Console (`amap-ppk`) → **Build → Firestore Database → Rules & Indexes** (atau `npx firebase deploy --only firestore`).
5. **Rebuild Development Build & Uji End-to-End di Perangkat Android (`YG-01`, `YG-05` s/d `YG-09`):**
   - Jika `EXPO_PUBLIC_BACKEND_URL` diinjeksikan lewat `eas.json` atau ada perubahan konfigurasi native/env build, jalankan rebuild development build (`eas build --profile development` / `npx expo run:android`).
   - Pastikan akun uji `praktikan`, `asprak`, dan `aslab` di Firestore `users/{uid}` memiliki `role` & `nim` yang benar, lalu uji alur penuh dengan Xendit Test Mode.
