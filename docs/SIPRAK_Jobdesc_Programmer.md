# Pembagian Kerja & Spesifikasi Tugas Programmer (Job Description)
## Sistem Informasi Manajemen Presensi Praktikum (SIPRAK) Informatika Undip
### Versi Dokumen: 4.1.0 — Sprint 4: Manajemen Laboratorium Aslab, Perhitungan Denda, Integrasi Midtrans Sandbox & Finalisasi UI/UX

---

## 1. Prinsip Pembagian & Strategi Dependensi Rendah

### 1.1 Prinsip Vertical Slice (Domain Ownership End-to-End)
Untuk memastikan seluruh anggota tim programmer dapat langsung bekerja secara paralel sejak hari pertama tanpa hambatan koordinasi (*blocking*) maupun konflik penggabungan kode (*merge conflicts*), pembagian kerja Sprint 4 menerapkan prinsip **Vertical Slice Domain Ownership**:
- Setiap programmer memiliki kepemilikan penuh secara vertikal dan horizontal atas domain fiturnya: **skema koleksi Firestore, backend/service logic, kontrak antarmuka, layar UI (screen), komponen spesifik, hingga pengujian mandiri**.
- Satu task hanya memiliki **tepat satu Primary Owner**.
- Pembagian kerja berbasis layer teknis (misal: satu orang membuat seluruh UI sementara orang lain membuat seluruh backend/logic untuk fitur yang sama) **dilarang keras** karena menciptakan *hard dependency* dan waktu tunggu antar-programmer.

### 1.2 Ringkasan Kepemilikan Domain Tim Programmer

| Programmer | Kode | Domain Utama | Cakupan SRS | Fokus & Beban Kerja |
|---|:---:|---|:---:|---|
| **Lila** | **LL** | **Role Baru Aslab, Manajemen Lab (3 Bulk Insert & Transfer) & Dashboard Keberlangsungan Lab** | `SRS-01` s/d `SRS-09` | Navigasi & RBAC role `aslab`, CRUD lab beserta setting radius & batas toleransi keterlambatan, 3 modul bulk/single insert terpisah (Lab, Praktikan, Asprak) + downloadable template + *interactive ScrollView staging*, transfer praktikan/asprak antar-lab, serta Dashboard Keberlangsungan Lab dengan filter waktu. |
| **Hafidh** | **HF** | **Pengelolaan Sesi Real-time Asprak, Kalkulasi Keterlambatan (Grace Period), Aturan Izin & Finalisasi UI/UX** | `SRS-10` s/d `SRS-13`, `SRS-17` | Manajemen kelas/jadwal/sesi tanggung jawab Asprak (`openSession`/`closeSession` real-time ke Praktikan), RBAC pembatasan wewenang Asprak, engine kalkulasi keterlambatan berbasis *grace period*, pengelolaan izin (*excused absence*) bebas denda, bridge pembuatan tagihan denda, serta finalisasi konsistensi antarmuka lintas peran. |
| **Yoga** | **YG** | **Sistem Tagihan Denda, Backend Midtrans Sandbox (Snap & Webhook), Riwayat Pembayaran & Notifikasi FCM** | `SRS-12`, `SRS-14` s/d `SRS-16` | Skema & engine tagihan denda idempoten, backend Cloud Functions/API pembuatan transaksi Midtrans Sandbox & verifikasi callback/webhook, layar tagihan & pembayaran Praktikan, riwayat pembayaran persisten, penyedia kontrak ringkasan keuangan Aslab, serta push notification siklus denda & pembayaran. |

---

## 2. Strategi Dependensi Minimum & Arsitektur Kontrak

### 2.1 Shared Foundation & Kontrak Antar-Programmer
Seluruh interaksi lintas-domain **HANYA DIPERBOLEHKAN** melalui antarmuka kontrak (*typed TypeScript interface*) yang dibekukan pada awal sprint (Fase 0). Konsumen (*consumer*) wajib menggunakan implementasi tiruan (*mock / stub*) lokal selama implementasi riil dari produsen (*owner*) masih dikerjakan, sehingga tidak ada programmer yang berhenti bekerja karena menunggu rekan tim lain.

```
       +-------------------------------------------------------+
       |             SHARED KERNEL (Owner: Yoga / YG)          |
       |  - src/types/domain.ts (Role Aslab, Fine, Payment)    |
       |  - src/context/auth-context.tsx (Multi-role Routing)  |
       |  - functions/ & app.json (Backend & Native Config)    |
       +-------------------------------------------------------+
                                |
        +-----------------------+-----------------------+
        |                                               |
        v                                               v
+-------------------------------+               +-------------------------------+
|  KONTRAK LILA (LL)            |               |  KONTRAK HAFIDZ / HAFIDH (HF) |
|  - LabPolicyProvider          |               |  - SessionRealtimeService     |
|    (gracePeriod & fineAmount) |               |  - LatenessEvaluator          |
+-------------------------------+               +-------------------------------+
        ^                                               |
        | (Dikonsumsi oleh HF)                          | (Memanggil BillingService)
        +-----------------------+-----------------------+
                                |
                                v
                +-------------------------------+
                |  KONTRAK YOGA (YG)            |
                |  - BillingService             |
                |    (createFineInvoice)        |
                |  - FineSummaryProvider        |
                |    (getDashboardFinance)      |
                +-------------------------------+
```

### 2.2 Dependency Matrix Antar-Programmer

| Konsumen (Consumer) | Kontrak yang Dibutuhkan | Pemilik Kontrak | Aturan Bila Belum Tersedia (Stub Rule) |
|---|---|:---:|---|
| **Hafidh (HF)** | `LabPolicyProvider.getSessionPolicy()` (`gracePeriodMinutes`, `fineAmount`) | **Lila (LL)** | Gunakan nilai default konstanta (`gracePeriodMinutes = 15`, `fineAmount = 10000`) melalui stub lokal `src/services/mock/lab-policy-stub.ts`. |
| **Hafidh (HF)** | `BillingService.createFineInvoice()` | **Yoga (YG)** | Panggil interface mock yang me-resolve `Promise.resolve({ invoiceId: 'mock-inv-01', created: true })` di `src/services/mock/billing-stub.ts`. |
| **Lila (LL)** | `FineSummaryProvider.getLabFineHistory()` | **Yoga (YG)** | Gunakan data dummy terstruktur `src/data/seed-fine-finance.ts` untuk merender widget riwayat keuangan pada Dashboard Aslab. |
| **Yoga (YG)** | Data `sessions` & `attendance` untuk relasi tagihan denda | **Hafidh (HF)** | Gunakan koleksi/seed standar `sessions` dan `attendance` di Firestore emulator atau `src/data/seed-fines.ts`. |

> **Analisis Hard Dependency:**
> Jumlah *hard dependency* lintas-owner pada saat pengembangan adalah **NOL (0)** karena seluruh titik temu telah dipisahkan menggunakan *TypeScript Interface* dan *local stub*. Ketiga programmer dapat langsung mengeksekusi task masing-masing sejak Hari ke-1 secara paralel penuh.

---

## 3. Rincian Penugasan Programmer (Task Breakdown)

### 3.1 Lila (Kode: LL)
**Domain Scope:** Role Baru Aslab, Manajemen Data Laboratorium, Pengaturan Radius & Toleransi Waktu, 3 Modul Bulk/Single Insert Terpisah (dengan Downloadable Template & Interactive Staging ScrollView), Transfer Praktikan/Asprak, serta Dashboard Keberlangsungan Laboratorium (`SRS-01` s/d `SRS-09`).

| Task ID | Kode SRS | Nama Task & Deskripsi Teknis | File Fisik Utama yang Dikerjakan | Hard Dependency | Output Kontrak |
|:---:|:---:|---|---|:---:|---|
| **LL-01** | `SRS-01` | **Arsitektur Role Aslab, Navigasi & RBAC Guard:** Penambahan stack navigasi khusus role `aslab` beserta proteksi rute agar tidak bercampur dengan role `asprak` maupun `praktikan`. | `src/app/aslab/_layout.tsx`<br>`src/app/aslab/(tabs)/_layout.tsx` | Tidak Ada | Struktur Navigasi Aslab |
| **LL-02** | `SRS-02` | **CRUD Master Laboratorium & Kebijakan Presensi:** Pengelolaan nama, lokasi, koordinat, cakupan radius lokasi presensi, serta pengaturan batasan keterlambatan waktu (*grace period*) dan nominal denda per lab/mata kuliah. | `src/services/aslab-lab.ts`<br>`src/app/aslab/lab/[id].tsx` | LL-01 | `LabPolicyProvider`<br>`AslabLabService` |
| **LL-03** | `SRS-03` | **Generator Template Unduhan (CSV/XLSX) Bulk Insert:** Pembuatan generator file template siap unduh untuk masing-masing dari 3 opsi fitur bulk insert yang terpisah. | `src/utils/bulk-template-generator.ts`<br>`src/components/aslab/template-download-bar.tsx` | Tidak Ada | 3 Template Downloadable |
| **LL-04** | `SRS-04`<br>`SRS-06` | **Bulk / Single Insert Laboratorium per Mata Kuliah:** Pembuatan banyak laboratorium sekaligus berdasarkan satu mata kuliah, dilengkapi *interactive ScrollView staging list* (accept/deny per baris, update & isi data kosong). | `src/app/aslab/lab/bulk-lab.tsx`<br>`src/components/aslab/bulk-staging-list.tsx` | LL-02, LL-03 | UI & Batch Insert Lab |
| **LL-05** | `SRS-05`<br>`SRS-06` | **Bulk / Single Insert Praktikan & Asprak (Terpisah):** Dua modul terpisah untuk memasukkan data praktikan ke lab tertentu dan data asprak ke lab tertentu dengan *interactive ScrollView staging list* (accept/deny, update, isi data kosong). | `src/app/aslab/lab/bulk-praktikan.tsx`<br>`src/app/aslab/lab/bulk-asprak.tsx`<br>`src/services/lab-roster.ts` | LL-02, LL-03 | UI & Batch Insert Roster |
| **LL-06** | `SRS-07` | **Perpindahan (Transfer) Praktikan & Asprak Antar-Lab:** Fitur memindahkan praktikan maupun asprak dari satu laboratorium ke laboratorium lain tanpa melakukan perpindahan jadwal praktikum. | `src/app/aslab/lab/transfer.tsx`<br>`src/components/aslab/member-transfer-modal.tsx` | LL-02 | Fitur Transfer Anggota Lab |
| **LL-07** | `SRS-08` | **Dashboard Keberlangsungan Laboratorium (Aktivitas & Jadwal):** Menampilkan jumlah lab & praktikan, status kegiatan per lab, info lokasi & waktu pelaksanaan, jadwal sedang berlangsung & akan datang, serta riwayat kegiatan lab berbasis data jadwal/sesi Firebase. | `src/app/aslab/(tabs)/dashboard.tsx`<br>`src/services/aslab-dashboard.ts` | LL-02 | UI Dashboard Aktivitas Lab |
| **LL-08** | `SRS-09` | **Widget Riwayat Keuangan Denda Dashboard & Unit Testing:** Integrasi bagian riwayat keuangan hasil denda praktikum dengan filter Hari, Minggu, dan Bulan pada Dashboard Aslab, serta unit test parser bulk insert & transfer. | `src/components/aslab/fine-finance-card.tsx`<br>`src/__tests__/aslab-lab-bulk.test.ts` | LL-07 (Pakai stub `FineSummaryProvider`) | Widget Keuangan & Test Suite |

- **Larangan Scope Lila:**
  - ❌ Dilarang memodifikasi logika buka/tutup sesi praktikum oleh Asprak maupun kalkulasi status terlambat saat check-in.
  - ❌ Dilarang menyentuh konfigurasi backend Midtrans Sandbox, webhook pembayaran, maupun trigger FCM.

---

### 3.2 Hafidh (Kode: HF)
**Domain Scope:** Pengelolaan Sesi Real-time oleh Asprak, Evaluasi Keterlambatan berbasis Grace Period, Pengelolaan Izin (*Excused Absence*) & Pembebasan Denda, Trigger Pembuatan Tagihan Denda, serta Finalisasi Antarmuka (UI/UX Polish) Lintas Peran (`SRS-10` s/d `SRS-13`, `SRS-17`).

| Task ID | Kode SRS | Nama Task & Deskripsi Teknis | File Fisik Utama yang Dikerjakan | Hard Dependency | Output Kontrak |
|:---:|:---:|---|---|:---:|---|
| **HF-01** | `SRS-10` | **Daftar Kelas, Jadwal & Pembatasan Wewenang Asprak:** Menampilkan daftar kelas, jadwal, dan sesi tanggung jawab Asprak, serta memastikan Asprak tidak memiliki akses ke distribusi praktikan maupun konfigurasi global laboratorium. | `src/app/asprak/(tabs)/index.tsx`<br>`src/features/asprak/session-scope-guard.ts` | Tidak Ada | UI Daftar Kelas & Guard Asprak |
| **HF-02** | `SRS-10` | **Pengelolaan Sesi Real-time (Buka, Pantau & Tutup Sesi):** Eksekusi `openSession` saat praktikum dimulai, pemantauan & pengelolaan presensi praktikan secara langsung, dan `closeSession` saat selesai dengan sinkronisasi real-time (`onSnapshot`) ke aplikasi Praktikan. | `src/services/session-realtime.ts`<br>`src/app/asprak/session/[sessionId].tsx` | HF-01 | `SessionRealtimeService` |
| **HF-03** | `SRS-11` | **Engine Perhitungan Keterlambatan (Grace Period):** Logika pembandingan waktu presensi praktikan terhadap waktu mulai sesi + durasi toleransi (*grace period*). Presensi $\le$ batas toleransi dicatat tepat waktu; presensi $>$ batas toleransi dicatat terlambat. | `src/services/lateness-evaluator.ts`<br>`src/utils/grace-period.ts` | Tidak Ada (Pakai stub `LabPolicyProvider`) | `LatenessEvaluator` |
| **HF-04** | `SRS-13` | **Pengelolaan Izin Praktikan (Excused Absence) & Bebas Denda:** Persetujuan izin oleh Asprak mencatat status tidak hadir dengan izin (`izin`), tidak pernah mengubah catatan kehadiran menjadi `hadir`, dan membebaskan praktikan dari denda keterlambatan. | `src/services/permit-attendance.ts`<br>`src/components/asprak/permit-approval-card.tsx` | HF-02 | `PermitAttendanceService` |
| **HF-05** | `SRS-12` | **Integrasi Pembuatan Tagihan Denda Otomatis:** Menghubungkan kejadian presensi terlambat (yang tidak berstatus izin) ke kontrak `BillingService.createFineInvoice()` dengan jaminan 1 kejadian hanya menghasilkan 1 tagihan. | `src/services/attendance-fine-bridge.ts` | HF-03 (Pakai stub `BillingService`) | Bridge Presensi $\rightarrow$ Tagihan |
| **HF-06** | `SRS-10`<br>`SRS-11` | **Pembaruan Layar Presensi Praktikan (Status Sesi Live & Toleransi):** Menampilkan indikator status sesi real-time dari Asprak, informasi sisa waktu *grace period*, serta umpan balik status tepat waktu atau terlambat saat check-in. | `src/app/praktikan/presensi/[sessionId].tsx`<br>`src/components/presensi/grace-period-banner.tsx` | HF-02, HF-03 | UI Presensi Real-time |
| **HF-07** | `SRS-17` | **Finalisasi & Konsistensi Antarmuka (UI/UX Polish Lintas Peran):** Penyempurnaan *design tokens*, tipografi, spacing, komponen kartu, *status badge*, *loading skeleton*, dan *empty state* agar tampilan modern dan konsisten pada seluruh peran (`aslab`, `asprak`, `praktikan`). | `src/constants/theme.ts`<br>`src/components/ui/screen-header.tsx`<br>`src/components/ui/status-badge.tsx`<br>`src/components/ui/empty-state.tsx` | Tidak Ada | Design System & UI Polish |
| **HF-08** | `SRS-10` s/d `SRS-13` | **Integration Testing Sesi Real-time, Grace Period & Izin:** Pengujian skenario batas toleransi keterlambatan, pembebasan denda untuk izin yang disetujui, serta sinkronisasi buka/tutup sesi. | `src/__tests__/lateness-session.test.ts` | HF-01 s/d HF-06 | Test Suite Passed |

- **Larangan Scope Hafidh:**
  - ❌ Dilarang mengubah struktur halaman `/aslab/` maupun skema bulk insert laboratorium/praktikan/asprak.
  - ❌ Dilarang menulis kode pemanggilan API Midtrans Sandbox atau mengubah status pembayaran invoice.

---

### 3.3 Yoga (Kode: YG)
**Domain Scope:** Infrastruktur & Skema Tagihan Denda, Backend Midtrans Sandbox Integration (Create Transaction & Webhook Callback Verifier), Halaman Tagihan & Checkout Praktikan, Halaman Riwayat Pembayaran Persisten, serta Push Notification Siklus Denda & Pembayaran (`SRS-12`, `SRS-14` s/d `SRS-16`).

| Task ID | Kode SRS | Nama Task & Deskripsi Teknis | File Fisik Utama yang Dikerjakan | Hard Dependency | Output Kontrak |
|:---:|:---:|---|---|:---:|---|
| **YG-01** | `SRS-01`<br>`SRS-12` | **Shared Kernel Sprint 4 & Update Multi-Role Auth:** Pembekuan tipe data baru (`aslab`, `FineInvoice`, `PaymentTransaction`, `LabTransferLog`) di `domain.ts`, pembaruan routing sesi login 3 role, serta konfigurasi environment. | `src/types/domain.ts`<br>`src/context/auth-context.tsx`<br>`app.json` | Tidak Ada | Domain Types & Auth 3 Role |
| **YG-02** | `SRS-12` | **Engine Tagihan Denda Idempoten & Kontrak Summary Keuangan:** Implementasi `BillingService` untuk mencatat tagihan denda terhubung ke `praktikanId`, `sessionId`, dan `attendanceId` (1 kejadian = 1 tagihan), aturan pembayaran tidak mengubah status kehadiran, serta `FineSummaryProvider` untuk Dashboard Aslab. | `src/services/billing.ts`<br>`src/services/fine-summary.ts` | YG-01 | `BillingService`<br>`FineSummaryProvider` |
| **YG-03** | `SRS-14` | **Backend Midtrans Sandbox Transaction Creator:** Pembuatan endpoint backend (Firebase Cloud Functions) untuk inisiasi transaksi Snap Midtrans Sandbox sehingga `MIDTRANS_SERVER_KEY` tersimpan aman di server dan tidak pernah terekspos di aplikasi React Native. | `functions/src/midtrans/create-transaction.ts`<br>`src/services/midtrans-client.ts` | YG-02 | Backend Endpoint Checkout |
| **YG-04** | `SRS-14` | **Backend Midtrans Callback / Webhook Verifier:** Endpoint backend untuk menerima notifikasi server-to-server Midtrans, memvalidasi *signature key*, dan memperbarui status tagihan (`pending`, `success`, `failed`) secara otoritatif di Firestore tanpa mengubah status kehadiran. | `functions/src/midtrans/webhook-handler.ts` | YG-03 | Webhook Verifier Midtrans |
| **YG-05** | `SRS-14` | **Halaman Daftar Tagihan Denda & Pembayaran Midtrans Praktikan:** Antarmuka daftar tagihan & rincian nominal denda praktikan, alur redirect/WebView ke halaman pembayaran Midtrans Sandbox, serta tampilan status pembayaran (`pending`, `success`, `failed`). | `src/app/praktikan/denda/index.tsx`<br>`src/app/praktikan/denda/pay/[invoiceId].tsx`<br>`src/components/payment/midtrans-webview-modal.tsx` | YG-02, YG-03 | UI Tagihan & Checkout |
| **YG-06** | `SRS-16` | **Halaman Riwayat Pembayaran Persisten Praktikan:** Menyediakan layar riwayat transaksi dan pembayaran yang menampilkan info sesi, tanggal tagihan, nominal, waktu transaksi, dan status pembayaran yang tersimpan persisten di Firestore saat aplikasi ditutup/dibuka kembali. | `src/app/praktikan/denda/history.tsx`<br>`src/components/payment/payment-history-card.tsx` | YG-02, YG-04 | UI Riwayat Pembayaran |
| **YG-07** | `SRS-15` | **Push Notification (FCM) Siklus Denda & Pembayaran + Deep Link:** Integrasi notifikasi otomatis ke perangkat praktikan saat: (1) tagihan denda baru dibuat, (2) pembayaran berhasil, dan (3) pembayaran gagal/butuh tindak lanjut, disertai deep link navigasi langsung ke detail tagihan/riwayat. | `src/services/triggers/payment-triggers.ts`<br>`src/utils/notification-deep-link.ts` | YG-02, YG-04 | FCM Payment Triggers |
| **YG-08** | `SRS-14` s/d `SRS-16` | **E2E Testing Midtrans Sandbox, Webhook & Notifikasi Denda:** Pengujian simulasi pembayaran Midtrans Sandbox, verifikasi signature webhook (`settlement`, `pending`, `expire`/`deny`), serta uji masuknya push notification. | `src/__tests__/midtrans-billing.test.ts` | YG-01 s/d YG-07 | Test Suite Passed |

- **Larangan Scope Yoga:**
  - ❌ Dilarang mengubah logika kalkulasi keterlambatan (*grace period*) maupun alur persetujuan izin oleh Asprak.
  - ❌ Dilarang memodifikasi layar manajemen laboratorium atau komponen bulk insert milik Lila.

---

## 4. Daftar Spesifikasi Kebutuhan (`SRS-XX`) & Master Traceability Matrix

Tabel berikut memetakan seluruh spesifikasi kebutuhan Sprint 4 (`SRS-01` s/d `SRS-17`) ke dalam Task ID, Pemilik (Owner), Antarmuka Layar / Endpoint, Koleksi Firestore, Berkas Fisik Utama, dan Kriteria Pengujian.

| Kode SRS | Deskripsi Spesifikasi Kebutuhan | Task ID | Owner | Layar / Endpoint API | Koleksi Firestore | Berkas Fisik Utama | Kriteria Pengujian / Acceptance |
|:---:|---|:---:|:---:|---|---|---|---|
| **SRS-01** | Role baru **Aslab** (`aslab`) beserta hak akses pengelolaan laboratorium dan distribusi praktikan sesuai mata kuliah tanggung jawabnya. | **LL-01**<br>**YG-01** | **Lila** | `/aslab/_layout`<br>`/aslab/(tabs)` | `users` | `src/app/aslab/_layout.tsx`<br>`src/context/auth-context.tsx` | Akun role `aslab` diarahkan ke dashboard Aslab dan terisolasi dari rute Asprak/Praktikan. |
| **SRS-02** | Pengelolaan master data laboratorium (nama, lokasi, koordinat, cakupan radius lokasi presensi, dan batasan keterlambatan waktu / *grace period*). | **LL-02** | **Lila** | `/aslab/(tabs)/lab`<br>`/aslab/lab/[id]` | `laboratories` | `src/services/aslab-lab.ts`<br>`src/app/aslab/lab/[id].tsx` | Aslab dapat menambah/mengedit info lab, radius geofence, dan batas toleransi keterlambatan. |
| **SRS-03** | Penyediaan *downloadable file template* insert untuk opsi fitur *bulk insert*. | **LL-03** | **Lila** | Komponen Download Template | N/A (File Export) | `src/utils/bulk-template-generator.ts`<br>`src/components/aslab/template-download-bar.tsx` | Tersedia 3 file template unduhan terpisah (Lab, Praktikan, Asprak) yang valid. |
| **SRS-04** | Fitur *bulk / single insert* terpisah untuk membuat sejumlah laboratorium sekaligus berdasarkan satu mata kuliah. | **LL-04** | **Lila** | `/aslab/lab/bulk-lab` | `laboratories` | `src/app/aslab/lab/bulk-lab.tsx` | Batch pembuatan banyak laboratorium untuk 1 mata kuliah berhasil disimpan ke Firestore. |
| **SRS-05** | Dua fitur *bulk / single insert* terpisah untuk memasukkan data praktikan ke lab tertentu dan data asprak ke lab tertentu. | **LL-05** | **Lila** | `/aslab/lab/bulk-praktikan`<br>`/aslab/lab/bulk-asprak` | `lab_members` | `src/app/aslab/lab/bulk-praktikan.tsx`<br>`src/app/aslab/lab/bulk-asprak.tsx` | Proses bulk insert praktikan dan asprak terpisah secara modul dan tersimpan ke lab tujuan. |
| **SRS-06** | Tampilan daftar interaktif berbasis `ScrollView` untuk tiap baris data *bulk insert* (dapat di-*accept/deny*, *update*, dan mengisi kolom yang kosong). | **LL-04**<br>**LL-05** | **Lila** | Staging List pada Layar Bulk | State Staging $\rightarrow$ Firestore | `src/components/aslab/bulk-staging-list.tsx` | Setiap baris data tampil di `ScrollView` dan dapat diubah, dilengkapi, diterima, atau ditolak sebelum simpan. |
| **SRS-07** | Perpindahan (*transfer*) praktikan dan asprak dari satu laboratorium ke laboratorium lain tanpa mengubah jadwal praktikum. | **LL-06** | **Lila** | `/aslab/lab/transfer` | `lab_members` | `src/app/aslab/lab/transfer.tsx`<br>`src/components/aslab/member-transfer-modal.tsx` | Praktikan/asprak berpindah ke laboratorium tujuan tanpa memodifikasi data jadwal praktikum. |
| **SRS-08** | Dashboard keberlangsungan laboratorium (jumlah lab & praktikan, status kegiatan per lab, lokasi & waktu, jadwal aktif/mendatang, riwayat kegiatan lab dari Firebase). | **LL-07** | **Lila** | `/aslab/(tabs)/dashboard` | `laboratories`, `sessions` | `src/app/aslab/(tabs)/dashboard.tsx`<br>`src/services/aslab-dashboard.ts` | Seluruh metrik kegiatan lab dan jadwal aktif/mendatang tampil akurat dari data Firebase. |
| **SRS-09** | Riwayat keuangan hasil denda praktikum pada Dashboard Aslab dengan filter berdasarkan hari, minggu, dan bulan. | **LL-08** | **Lila** | `/aslab/(tabs)/dashboard` | `fines` | `src/components/aslab/fine-finance-card.tsx` | Total & riwayat pemasukan denda terfilter akurat berdasarkan pilihan hari, minggu, dan bulan. |
| **SRS-10** | Pengelolaan sesi oleh Asprak (lihat daftar kelas/jadwal/sesi, buka sesi, pantau & kelola presensi, tutup sesi) tersinkronisasi *real-time* ke Praktikan, tanpa akses distribusi praktikan/konfigurasi global lab. | **HF-01**<br>**HF-02** | **Hafidh** | `/asprak/(tabs)/index`<br>`/asprak/session/[sessionId]` | `sessions`, `attendance` | `src/services/session-realtime.ts`<br>`src/features/asprak/session-scope-guard.ts` | Perubahan status buka/tutup sesi tampil *real-time* di layar Praktikan; rute manajemen global lab ditolak. |
| **SRS-11** | Perhitungan keterlambatan berbasis *grace period* yang dapat dikonfigurasi (presensi $\le$ batas toleransi = tepat waktu; $>$ batas toleransi = terlambat). | **HF-03**<br>**HF-06** | **Hafidh** | `evaluateCheckInLateness()`<br>`/praktikan/presensi/[sessionId]` | `attendance` | `src/services/lateness-evaluator.ts`<br>`src/utils/grace-period.ts` | Presensi di dalam atau tepat di akhir *grace period* tercatat tepat waktu; lewat batas tercatat terlambat. |
| **SRS-12** | Pengelolaan tagihan denda nominal tetap (1 kejadian terlambat = 1 tagihan, terhubung ke praktikan, sesi, & presensi; pembayaran denda tidak mengubah status kehadiran). | **HF-05**<br>**YG-02** | **Hafidh**<br>**Yoga** | `createFineInvoice()` | `fines`, `attendance` | `src/services/attendance-fine-bridge.ts`<br>`src/services/billing.ts` | Tidak ada tagihan ganda untuk 1 sesi terlambat; status kehadiran tetap tercatat terlambat meski denda lunas. |
| **SRS-13** | Pengelolaan izin praktikan (*excused absence*) oleh Asprak: dicatat tidak hadir dengan izin, tidak mengubah catatan kehadiran menjadi hadir, dan bebas denda keterlambatan. | **HF-04** | **Hafidh** | `approveExcusedPermit()` | `permits`, `attendance` | `src/services/permit-attendance.ts`<br>`src/components/asprak/permit-approval-card.tsx` | Izin disetujui menyimpan status `izin` (bukan `hadir`) dan tidak menerbitkan tagihan denda. |
| **SRS-14** | Integrasi Payment Gateway **Midtrans Sandbox** alur *client–server–payment gateway* (daftar tagihan & rincian, buat transaksi via backend tanpa *server key* di RN, halaman bayar Midtrans, verifikasi callback/webhook backend untuk status `pending`, `success`, `failed`). | **YG-03**<br>**YG-04**<br>**YG-05** | **Yoga** | Cloud Function `/createTransaction`<br>Cloud Function `/midtransWebhook`<br>`/praktikan/denda/pay/[invoiceId]` | `fines`, `payment_transactions` | `functions/src/midtrans/create-transaction.ts`<br>`functions/src/midtrans/webhook-handler.ts`<br>`src/app/praktikan/denda/pay/[invoiceId].tsx` | *Server key* aman di Cloud Functions; status tagihan hanya berubah oleh webhook terverifikasi. |
| **SRS-15** | Notifikasi *push* (FCM) kepada praktikan saat tagihan denda baru dibuat, pembayaran berhasil, dan pembayaran gagal/butuh penyelesaian lebih lanjut. | **YG-07** | **Yoga** | FCM Cloud Messaging | `users/{uid}/fcmTokens` | `src/services/triggers/payment-triggers.ts`<br>`src/utils/notification-deep-link.ts` | Notifikasi diterima perangkat praktikan pada ketiga event siklus denda & pembayaran. |
| **SRS-16** | Halaman riwayat pembayaran praktikan (menampilkan sesi, tanggal tagihan, nominal, waktu transaksi, status pembayaran) yang tetap tersedia setelah aplikasi ditutup dan dibuka kembali. | **YG-06** | **Yoga** | `/praktikan/denda/history` | `payment_transactions`, `fines` | `src/app/praktikan/denda/history.tsx`<br>`src/components/payment/payment-history-card.tsx` | Riwayat transaksi persisten di Firestore dan tetap tampil lengkap saat aplikasi di-restart. |
| **SRS-17** | Finalisasi antarmuka (*UI/UX polish*) seluruh aplikasi agar tampil modern, konsisten, dan mudah digunakan oleh seluruh peran pengguna (`aslab`, `asprak`, `praktikan`). | **HF-07** | **Hafidh** | Seluruh layar lintas peran | N/A (UI Layer) | `src/constants/theme.ts`<br>`src/components/ui/*` | Konsistensi komponen, warna, tipografi, dan tata letak terverifikasi pada seluruh peran pengguna. |

---

## 5. Physical File Ownership & No-Overlap Rule

### 5.1 Matriks Kepemilikan Berkas Fisik (Physical File Ownership)
Setiap berkas dalam repositori **HANYA MEMILIKI SATU PEMILIK UTAMA**. Dilarang mengedit berkas fisik milik programmer lain secara langsung; perubahan lintas-domain wajib dilakukan melalui kontrak antarmuka atau Pull Request review.

```
project-root/
├── functions/
│   └── src/
│       └── midtrans/                   --> PRIMARY OWNER: Yoga (YG)
│           ├── create-transaction.ts
│           └── webhook-handler.ts
│
└── src/
    ├── app/
    │   ├── aslab/                      --> PRIMARY OWNER: Lila (LL)
    │   │   ├── _layout.tsx
    │   │   ├── (tabs)/
    │   │   │   ├── _layout.tsx
    │   │   │   ├── dashboard.tsx
    │   │   │   └── lab.tsx
    │   │   └── lab/
    │   │       ├── [id].tsx
    │   │       ├── bulk-lab.tsx
    │   │       ├── bulk-praktikan.tsx
    │   │       ├── bulk-asprak.tsx
    │   │       └── transfer.tsx
    │   │
    │   ├── asprak/                     --> PRIMARY OWNER: Hafidh (HF)
    │   │   ├── (tabs)/
    │   │   │   └── index.tsx
    │   │   └── session/
    │   │       └── [sessionId].tsx
    │   │
    │   └── praktikan/
    │       ├── presensi/
    │       │   └── [sessionId].tsx     --> PRIMARY OWNER: Hafidh (HF)
    │       └── denda/                  --> PRIMARY OWNER: Yoga (YG)
    │           ├── index.tsx
    │           ├── history.tsx
    │           └── pay/
    │               └── [invoiceId].tsx
    │
    ├── components/
    │   ├── aslab/                      --> PRIMARY OWNER: Lila (LL)
    │   │   ├── template-download-bar.tsx
    │   │   ├── bulk-staging-list.tsx
    │   │   ├── member-transfer-modal.tsx
    │   │   └── fine-finance-card.tsx
    │   ├── asprak/                     --> PRIMARY OWNER: Hafidh (HF)
    │   │   └── permit-approval-card.tsx
    │   ├── presensi/                   --> PRIMARY OWNER: Hafidh (HF)
    │   │   └── grace-period-banner.tsx
    │   ├── payment/                    --> PRIMARY OWNER: Yoga (YG)
    │   │   ├── midtrans-webview-modal.tsx
    │   │   └── payment-history-card.tsx
    │   └── ui/                         --> PRIMARY OWNER: Hafidh (HF)
    │       ├── screen-header.tsx
    │       ├── status-badge.tsx
    │       └── empty-state.tsx
    │
    ├── services/
    │   ├── aslab-lab.ts                --> PRIMARY OWNER: Lila (LL)
    │   ├── lab-roster.ts               --> PRIMARY OWNER: Lila (LL)
    │   ├── aslab-dashboard.ts          --> PRIMARY OWNER: Lila (LL)
    │   ├── session-realtime.ts         --> PRIMARY OWNER: Hafidh (HF)
    │   ├── lateness-evaluator.ts       --> PRIMARY OWNER: Hafidh (HF)
    │   ├── permit-attendance.ts        --> PRIMARY OWNER: Hafidh (HF)
    │   ├── attendance-fine-bridge.ts   --> PRIMARY OWNER: Hafidh (HF)
    │   ├── billing.ts                  --> PRIMARY OWNER: Yoga (YG)
    │   ├── fine-summary.ts             --> PRIMARY OWNER: Yoga (YG)
    │   ├── midtrans-client.ts          --> PRIMARY OWNER: Yoga (YG)
    │   └── triggers/
    │       └── payment-triggers.ts     --> PRIMARY OWNER: Yoga (YG)
    │
    └── utils/
        ├── bulk-template-generator.ts  --> PRIMARY OWNER: Lila (LL)
        ├── grace-period.ts             --> PRIMARY OWNER: Hafidh (HF)
        └── notification-deep-link.ts   --> PRIMARY OWNER: Yoga (YG)
```

### 5.2 Berkas Bersama Rawan Konflik & Change Request Protocol (CRP)

| Berkas Rawan Konflik | Primary Gatekeeper | Aturan Perubahan bagi Non-Owner |
|---|:---:|---|
| `src/types/domain.ts` | **Yoga (YG)** | Penambahan interface entitas Sprint 4 dilakukan di Fase 0 (*Contract Freeze*). Perubahan lanjutan wajib melalui PR review. |
| `src/context/auth-context.tsx` | **Yoga (YG)** | Penambahan pengalihan rute login untuk role `aslab` dikelola terpusat oleh Yoga. |
| `src/constants/theme.ts` | **Hafidh (HF)** | Penyempurnaan *design tokens* dan palet warna UI/UX final dikelola oleh Hafidh agar tidak terjadi tabrakan gaya antar-halaman. |
| `package.json` & `app.json` | **Yoga (YG)** | Penambahan library pendukung (seperti parser CSV/XLSX atau WebView) menggunakan `npx expo install` dan dikoordinasikan ke Yoga. |

---

## 6. Aturan No-Overlap & Konvensi Git

1. **Aturan 1 Berkas 1 Pemilik (No-Overlap Rule):**
   Tidak ada dua programmer yang melakukan *commit* pada berkas fisik yang sama dalam satu sprint. Interaksi antar-modul dilakukan murni melalui pemanggilan kontrak interface.
2. **Konvensi Branch:**
   Setiap task wajib dikerjakan pada branch terpisah dengan format:
   - Lila: `feat/ll-<nomor_task>-<deskripsi_singkat>` (contoh: `feat/ll-04-bulk-insert-lab`)
   - Hafidh: `feat/hf-<nomor_task>-<deskripsi_singkat>` (contoh: `feat/hf-03-grace-period-lateness`)
   - Yoga: `feat/yg-<nomor_task>-<deskripsi_singkat>` (contoh: `feat/yg-03-midtrans-webhook`)
3. **Prosedur Penambahan Dependency:**
   - Wajib menggunakan `npx expo install <package_name>` untuk paket Expo/React Native agar kompatibel dengan versi SDK proyek.
4. **Protokol Anti-Waiting (Stub First):**
   - Programmer dilarang berhenti bekerja dengan alasan menunggu modul programmer lain selesai. Gunakan file stub pada `src/services/mock/` hingga modul asli ter-merge ke `develop`.

---

## 7. Urutan Implementasi per Fase (Execution Roadmap)

```
[FASE 0: Contract Freeze & Environment Setup]
├── Yoga: Freeze domain types (role aslab, FineInvoice, PaymentTransaction) & setup env Midtrans Sandbox.
├── Lila & Hafidh: Setup stub lokal untuk LabPolicyProvider, BillingService, dan FineSummaryProvider.
└── Durasi: Hari ke-1

[FASE 1: Pengembangan Paralel Independen (Zero-Wait Execution)]
├── Lila: Bangun role Aslab (SRS-01), CRUD Lab + setting toleransi/radius (SRS-02), 3 template unduhan & 3 modul bulk insert (SRS-03 s/d SRS-06).
├── Hafidh: Bangun pengelolaan sesi real-time Asprak (SRS-10), engine grace period keterlambatan (SRS-11), dan aturan izin bebas denda (SRS-13).
├── Yoga: Bangun engine tagihan denda idempoten (SRS-12), Cloud Functions Midtrans Sandbox creator & webhook verifier (SRS-14).
└── Durasi: Hari ke-2 s/d Hari ke-4

[FASE 2: Dashboard, Checkout Pembayaran, Notifikasi & UI Polish]
├── Lila: Selesaikan fitur transfer praktikan/asprak antar-lab (SRS-07) & Dashboard Keberlangsungan Lab + filter waktu (SRS-08, SRS-09).
├── Hafidh: Hubungkan bridge keterlambatan ke BillingService (SRS-12) & lakukan finalisasi konsistensi UI/UX seluruh peran (SRS-17).
├── Yoga: Bangun UI daftar tagihan & checkout Midtrans Praktikan (SRS-14), riwayat pembayaran persisten (SRS-16), dan push notification FCM (SRS-15).
└── Durasi: Hari ke-5 s/d Hari ke-7

[FASE 3: Integrasi Kontrak, End-to-End Testing & Quality Gate]
├── Seluruh Tim: Ganti mock stub dengan implementasi kontrak asli & uji alur penuh (Aslab -> Asprak -> Praktikan -> Midtrans -> FCM).
├── Penegakan Quality Gate: npx tsc --noEmit && npx expo lint bebas error.
└── Durasi: Hari ke-8
```

---

## 8. Definition of Done (DoD)

Sebuah tugas (Task) dinyatakan **DONE** apabila memenuhi seluruh kriteria berikut:
1. **Fungsionalitas Terverifikasi:** Seluruh spesifikasi `SRS-01` s/d `SRS-17` berjalan sesuai kriteria penerimaan tanpa regresi fitur Sprint 1–3.
2. **Keamanan & Integritas Transaksi Midtrans (`SRS-14`):** Tidak ada *Server Key* Midtrans di dalam kode aplikasi React Native, dan status pembayaran hanya berubah berdasarkan verifikasi callback/webhook backend.
3. **Integritas Aturan Presensi & Denda (`SRS-11`, `SRS-12`, `SRS-13`):** Presensi dalam *grace period* tercatat tepat waktu; presensi terlambat menghasilkan maksimal 1 tagihan denda; status izin (*excused absence*) bebas denda dan tidak berubah menjadi hadir; pembayaran lunas tidak mengubah status kehadiran.
4. **Responsivitas Real-time & Persistensi (`SRS-10`, `SRS-16`):** Buka/tutup sesi Asprak langsung tersinkronisasi ke Praktikan, dan riwayat pembayaran tetap utuh setelah aplikasi ditutup lalu dibuka kembali.
5. **Quality Gates Passed:**
   - Eksekusi `npx tsc --noEmit` menghasilkan **0 error**.
   - Eksekusi `npx expo lint` menghasilkan **0 error**.
6. **Clean Git PR:** Seluruh branch task di-merge ke `develop` melalui Pull Request yang telah lolos review tanpa konflik merge.

---
*Dokumen Job Description ini mengikat seluruh programmer tim SIPRAK Informatika Undip pada Sprint 4.*