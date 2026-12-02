# SIPRAK Node.js Backend & Notifier Relay

Backend Node.js untuk SIPRAK Informatika Undip (pengganti Firebase Cloud Functions pada Spark Tier):
1. **Midtrans Sandbox API Server (`server.js` & `midtrans.js`):**
   - `GET /health` — health check service & status konfigurasi Midtrans Sandbox.
   - `POST /api/midtrans/create-transaction` — verifikasi Firebase ID Token + kepemilikan invoice, membaca nominal resmi dari Firestore `fines/{invoiceId}`, memanggil Midtrans Snap Sandbox API, lalu menyimpan transaksi `pending` ke `payment_transactions/{orderId}`.
   - `POST /api/midtrans/webhook` — verifikasi SHA-512 `signature_key` Midtrans, cek kesesuaian `gross_amount`, dan pembaruan idempoten status `fines` + `payment_transactions` tanpa mengubah status kehadiran.
2. **FCM Firestore Relay (`index.js`):**
   - Memantau perubahan dokumen `sessions`, `permits`, dan `fines` secara real-time.
   - Mengirim push notification FCM untuk sesi dibuka, jadwal diubah, keputusan izin, tagihan denda baru dibuat (`FINE_CREATED`), pembayaran berhasil (`PAYMENT_SUCCESS`), dan pembayaran gagal/kedaluwarsa (`PAYMENT_FAILED`).

## Prasyarat
1. File service account private key dari Firebase Console (`Project Settings` → `Service accounts` → `Generate new private key`) disimpan sebagai `notifier/serviceAccountKey.json`, **atau** isi environment variable `FIREBASE_SERVICE_ACCOUNT_JSON` (untuk cloud hosting).
2. Salin `notifier/.env.example` menjadi `notifier/.env` (atau isi di dashboard hosting) dengan `MIDTRANS_SERVER_KEY` dan `MIDTRANS_CLIENT_KEY` dari Midtrans Sandbox (`MIDTRANS_IS_PRODUCTION=false`).

## Menjalankan Lokal & Testing
```bash
cd notifier
npm install
npm test
npm start
```
