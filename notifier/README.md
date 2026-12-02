# SIPRAK Node.js Backend & Notifier Relay

Backend Node.js untuk SIPRAK Informatika Undip (pengganti Firebase Cloud Functions pada Spark Tier):

1. **Xendit Invoice API Server (`server.js` & `xendit.js`):**
   - `GET /health` — health check service, `provider: 'xendit'`, `environment` (`development` / `production`), dan status konfigurasi secret + callback token.
   - `POST /api/xendit/create-transaction` — verifikasi Firebase ID Token + kepemilikan invoice, membaca nominal resmi dari Firestore `fines/{invoiceId}`, memanggil `POST https://api.xendit.co/v2/invoices` memakai Basic Auth `XENDIT_SECRET_KEY`, lalu menyimpan transaksi `pending` ke `payment_transactions/{orderId}`.
   - `POST /api/xendit/webhook` — verifikasi header `x-callback-token` dengan `crypto.timingSafeEqual`, memverifikasi ulang status & nominal invoice via `GET https://api.xendit.co/v2/invoices/{id}` (*defense-in-depth*), serta memperbarui `fines` dan `payment_transactions` secara idempoten tanpa mengubah status kehadiran.

2. **FCM Firestore Relay (`index.js`):**
   - Memantau perubahan dokumen `sessions`, `permits`, dan `fines` secara real-time.
   - Mengirim push notification FCM untuk sesi dibuka, jadwal diubah, keputusan izin, tagihan denda baru dibuat (`FINE_CREATED`), pembayaran berhasil (`PAYMENT_SUCCESS`), dan pembayaran kedaluwarsa (`PAYMENT_FAILED`).

## Catatan Penting Perilaku Status Xendit
- **Test Mode vs Production:** Ditentukan oleh prefix key (`xnd_development_...` = Test Mode; `xnd_production_...` = Production), dengan base URL yang sama (`https://api.xendit.co`).
- **`PAYMENT_FAILED` dipicu oleh `EXPIRED`:** Pada level Invoice API Xendit, tidak ada status `FAILED` atau `DENY`. Bila percobaan pembayaran gagal di halaman checkout, invoice tetap berstatus `PENDING` hingga melewati masa berlaku (`invoice_duration`) lalu berubah menjadi `EXPIRED`. Saat status invoice menjadi `expired`, relay FCM memicu notifikasi `PAYMENT_FAILED` agar praktikan dapat membuat transaksi baru.

## Prasyarat & Setup Dashboard Xendit (Test Mode)
1. Kredensial Firebase Admin: simpan `notifier/serviceAccountKey.json` (gitignored) atau isi env `FIREBASE_SERVICE_ACCOUNT_JSON`.
2. Buat akun Xendit dan aktifkan **Test Mode** di [Xendit Dashboard](https://dashboard.xendit.co/).
3. Ambil **Secret Key** (`xnd_development_...`) di **Settings → API Keys**.
4. Ambil **Webhook Verification Token** di **Settings → Developers → Webhooks** dan daftarkan Webhook URL:
   - Event **Invoice Paid** (`PAID` / `SETTLED`): `https://<domain-backend-anda>/api/xendit/webhook`
   - Event **Invoice Expired** (`EXPIRED`): `https://<domain-backend-anda>/api/xendit/webhook`
   - Aktifkan opsi **Auto-retry** jika tersedia.
   - *(https://victoria-drivers-supports-legacy.trycloudflare.com)
5. Salin `notifier/.env.example` menjadi `notifier/.env` (atau atur di dashboard hosting):
   - `XENDIT_SECRET_KEY=xnd_development_...`
   - `XENDIT_CALLBACK_TOKEN=...`

## Menjalankan Lokal & Testing
```bash
cd notifier
npm install
npm test
npm start
```

## Pengujian dengan Test Mode Xendit
1. Jalankan backend dan ekspos lewat HTTPS publik (hosting atau tunnel sementara untuk dev).
2. Buat tagihan denda dan ketuk **Bayar via Xendit** dari aplikasi; buka `invoiceUrl` (`checkout-staging.xendit.co/...`).
3. Pada halaman checkout Test Mode Xendit, simulasikan pembayaran sukses (atau tunggu/simulasikan expired lewat Xendit Dashboard / API Test) dan pastikan webhook memicu pembaruan status `fines` dan `payment_transactions` di Firestore.
