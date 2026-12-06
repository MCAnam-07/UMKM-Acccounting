# Rencana Implementasi (Implementation Plan) — UMKM Accounting

**Nama Aplikasi:** UMKM Accounting  
**Kategori:** Sistem Informasi Akuntansi dan Manajemen Keuangan UMKM (Fokus Awal: Kuliner Indonesia)  
**Pengembang:** Muhammad Choirul Anam ([MCAnam-07](https://github.com/MCAnam-07) | [m.choirulanam082007@gmail.com](mailto:m.choirulanam082007@gmail.com))

---

## 1. Hasil Pemeriksaan Repository Awal

- **Branch aktif:** `main` (`origin/main`)
- **Kondisi awal:** Repository baru dengan komit awal `1b98cb6` yang hanya berisi berkas `README.md` (`# UMKM-Acccounting`). Belum ada konfigurasi framework ataupun basis data sebelumnya, sehingga tidak ada konfigurasi lama yang terhapus.
- **Lingkungan eksekusi:** Node.js v22, npm v12, TypeScript, mendukung Next.js App Router, Tailwind CSS, Supabase SSR, serta mesin relasional lokal bawaan Node.js (`node:sqlite` `DatabaseSync`) dengan dukungan transaksi ACID penuh ketika kredensial cloud Supabase belum dikonfigurasi.

---

## 2. Prinsip Arsitektur & Keputusan Teknis Utama

1. **Pemisahan Tanggung Jawab (Clean Layered Architecture):**
   - **Presentation Layer (`src/app`, `src/components`):** Antarmuka pengguna responsif berbahasa Indonesia (Desktop Sidebar + Mobile Bottom Navigation, Light/Dark Mode, komponen modular).
   - **API & Server Guard Layer (`src/app/api`, `src/lib/auth`):** Validasi skema server menggunakan `Zod`, autentikasi sesi aman (`HTTP-Only HMAC Signed Cookie` pada mode lokal / `Supabase Auth` pada mode cloud), serta otorisasi ketat berbasis `owner_id`.
   - **Domain & Accounting Engine (`src/lib/accounting`, `src/lib/inventory`):** Mesin perhitungan murni tanpa efek samping menggunakan `Decimal.js` (menghindari kesalahan *floating-point* IEEE 754) untuk:
     - *Double-Entry Bookkeeping* (`Total Debit === Total Kredit`).
     - *Moving Weighted Average* (Rata-rata Tertimbang Bergerak) untuk penilaian persediaan.
     - Kalkulasi Resep multi-bahan baku dengan konversi satuan otomatis (`kg <-> gr`, `liter <-> ml`, dll.) dan HPP akurat.
     - Imutabilitas jurnal terposting dan mekanisme *Journal Reversal* (Jurnal Pembalik) untuk pembatalan/retur.
   - **Data Persistence & Transaction Layer (`src/lib/db`, `supabase/migrations`):**
     - Skema PostgreSQL penuh mencakup **31 tabel** relasional beserta *Row Level Security (RLS)* dan *Trigger* keseimbangan jurnal di `supabase/migrations/`.
     - Mode Pengembangan Lokal (*Local Relational Engine*) berbasis SQLite ACID (`BEGIN IMMEDIATE ... COMMIT / ROLLBACK`) sehingga seluruh transaksi penjualan, pembelian, persediaan, resep, dan jurnal berjalan 100% atomik dan teruji nyata tanpa mengklaim sinkronisasi cloud palsu saat kredensial Supabase belum diisi.

2. **Alur Tunggal Persediaan & Resep yang Konsisten (Mencegah Pengurangan Stok Ganda):**
   Setiap produk memiliki atribut `inventory_mode` yang eksplisit:
   - **`MADE_TO_ORDER` (Produksi Langsung Saat Penjualan — Default Menu Kuliner Siap Saji seperti Ayam Geprek / Es Kopi):**
     - Tidak menyimpan stok barang jadi terpisah.
     - Saat **Penjualan** terjadi: sistem menghitung kebutuhan bahan baku berdasarkan resep aktif (`(takaran_item / hasil_porsi_resep) * qty_terjual`), mengonversi satuan ke satuan dasar bahan baku, memvalidasi kecukupan stok tiap bahan baku, mengurangi stok `Persediaan Bahan Baku (1-1400)` menggunakan harga rata-rata tertimbang bergerak saat itu, dan mengakui nilai tersebut sebagai `Harga Pokok Penjualan (5-1100)`.
   - **`FINISHED_GOODS` (Stok Barang Jadi — Produk Kemasan / Batch Produksi / Barang Dagangan):**
     - Stok dikelola pada entitas produk (`Persediaan Barang Jadi 1-1500`).
     - Jika diproduksi melalui **Batch Produksi (`production_batches`)**: bahan baku dikurangi pada saat produksi (`Debit Persediaan Barang Jadi 1-1500`, `Kredit Persediaan Bahan Baku 1-1400`).
     - Saat **Penjualan** terjadi: sistem **hanya** mengurangi stok `Persediaan Barang Jadi (1-1500)` dan **tidak mengurangi bahan baku lagi**, sehingga mustahil terjadi pengurangan stok dua kali.

3. **Standar Akuntansi & Basis Akrual:**
   - Menggunakan *Chart of Accounts (CoA)* 6 kelompok utama: `ASET`, `LIABILITAS`, `EKUITAS`, `PENDAPATAN`, `HPP`, dan `BEBAN`.
   - Laporan Laba Rugi disusun dengan basis akrual dari buku besar aktual (bukan angka statis/dummy). Penjualan kredit langsung diakui sebagai Pendapatan dan Piutang Usaha; Pembelian kredit diakui sebagai Persediaan dan Utang Usaha.
   - Jurnal yang sudah berstatus `POSTED` tidak dapat dihapus atau diedit langsung; pembatalan/retur wajib melalui jurnal pembalik (`REVERSAL`).

---

## 3. Peta Jalan 8 Tahap Pengembangan

### Tahap 1: Analisis, Fondasi Aplikasi, dan Integrasi Inti *(Fokus Implementasi Saat Ini)*
- [x] Pemeriksaan repository & perencanaan arsitektur (`implementation_plan.md`, `docs/ARCHITECTURE.md`, `docs/DATABASE.md`).
- [x] Inisialisasi Next.js App Router, TypeScript, Tailwind CSS, sistem tema Light/Dark, komponen UI modular, serta manifest PWA dasar.
- [x] Perancangan 31 tabel PostgreSQL (`supabase/migrations/0001_initial_schema.sql`), kebijakan RLS & trigger integritas jurnal (`0002_rls_and_triggers.sql`), konfigurasi Supabase, serta mesin relasional lokal atomik.
- [x] Sistem Autentikasi (Registrasi + inisialisasi otomatis CoA/Satuan/Kategori usaha baru, Login, Logout, Lupa Kata Sandi, Profil Pengguna & Usaha, Ganti Kata Sandi) dan isolasi data `owner_id`.
- [x] Dashboard Responsif berbasis data aktual (filter periode, KPI Kas/Bank/Piutang/Utang/Persediaan/Pendapatan/HPP/Laba, grafik Recharts, produk terlaris, stok minimum, jatuh tempo).
- [x] Modul Master Data: Produk, Bahan Baku, Satuan & Konversi Satuan, Kategori Transaksi, Pelanggan & Pemasok, serta *Chart of Accounts (CoA)*.
- [x] Modul Persediaan (*Moving Weighted Average*, riwayat mutasi stok lengkap, penyesuaian stok wajib alasan + jurnal otomatis).
- [x] Modul Resep, Batch Produksi (`FINISHED_GOODS`), dan kalkulasi HPP real-time.
- [x] Modul Penjualan (Tunai, Transfer, Kredit/Piutang, diskon, pajak opsional, cetak struk, retur/pembatalan) & Modul Pembelian (Tunai, Transfer, Kredit/Utang, konversi satuan beli, retur/pembatalan) terintegrasi penuh dengan persediaan dan jurnal otomatis.
- [x] Modul Akuntansi Inti: Jurnal Umum, rincian jurnal otomatis per transaksi, pembuatan jurnal manual (Setoran Modal, Beban, Prive, Pelunasan), pembalikan jurnal (*Reversal*), Buku Besar, Neraca Saldo, serta Laporan Laba Rugi & Posisi Keuangan aktual.
- [x] Pengujian otomatis (Unit & Integration Tests menggunakan `Vitest`) untuk HPP, *Moving Weighted Average*, keseimbangan jurnal, skenario angka konkret akuntansi, pembatalan/retur, atomisitas transaksi, dan isolasi akses antar pengguna.

### Tahap 2–8: Pengembangan Lanjutan (Roadmap Terstruktur)
- **Tahap 2 (Penguatan PWA & Offline Queue):** IndexedDB *outbox sync queue* dengan `idempotency_key` saat koneksi terputus dan sinkronisasi otomatis ke Supabase.
- **Tahap 3 (Perluasan Master Data):** Manajemen multi-rekening kas/bank lanjutan, manajemen aset tetap & penyusutan otomatis.
- **Tahap 4 (Operasional Lengkap):** Modul Pengeluaran Operasional terdedikasi dengan lampiran bukti, Transfer Antar Kas/Bank & Rekonsiliasi, serta manajemen cicilan Utang & Piutang bertahap.
- **Tahap 5 (Siklus Akuntansi Penuh):** Jurnal Penutup akhir periode, penguncian `accounting_periods`, Laporan Arus Kas & Perubahan Modal, ekspor PDF/XLSX seluruh 12 laporan.
- **Tahap 6 (Analisis Bisnis):** Analisis *Break-Even Point (BEP)*, rasio perputaran persediaan, margin kontribusi per menu.
- **Tahap 7 (Keamanan & Backup Penuh):** Ekspor/Impor JSON terenkripsi/tervalidasi penuh, CSV/XLSX tabel, pemulihan database terkonfirmasi.
- **Tahap 8 (Optimasi & Deployment):** E2E browser testing penuh, optimasi indeks query skala besar, dan panduan deployment produksi Vercel + Supabase Free Tier.

---

## 4. Daftar Dependensi Utama

| Kategori | Paket | Tujuan |
|---|---|---|
| Core Framework | `next`, `react`, `react-dom`, `typescript` | Full-stack React dengan App Router & Server Route Handlers |
| Styling & Ikon | `tailwindcss`, `lucide-react`, `clsx`, `tailwind-merge` | Desain modern, responsif, bersih, mendukung Light & Dark Mode |
| Presisi Keuangan | `decimal.js` | Aritmetika desimal presisi tinggi untuk seluruh nilai uang & kuantitas |
| Validasi & Form | `zod`, `react-hook-form`, `@hookform/resolvers` | Validasi ketat di sisi klien dan server |
| Visualisasi & Tanggal | `recharts`, `date-fns` | Grafik interaktif keuangan dan manipulasi periode tanggal Indonesia |
| Backend & Database | `@supabase/supabase-js`, `@supabase/ssr`, `node:sqlite` | Integrasi PostgreSQL/Supabase Cloud serta mesin SQLite ACID bawaan Node 22 untuk Mode Lokal |
| Pengujian | `vitest` | Unit test & integration test untuk mesin akuntansi, persediaan, HPP, dan keamanan data |
