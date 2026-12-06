# UMKM Accounting

**Sistem Informasi Akuntansi dan Manajemen Keuangan Terintegrasi untuk UMKM Indonesia (Fokus Awal: Usaha Kuliner)**

---

## Identitas Pengembang

- **Developed by Muhammad Choirul Anam**
- **GitHub:** [MCAnam-07](https://github.com/MCAnam-07)
- **Email:** [m.choirulanam082007@gmail.com](mailto:m.choirulanam082007@gmail.com)

---

## Fitur Utama Terintegrasi

1. **Autentikasi & Isolasi Akun (`owner_id`)**:
   - Registrasi usaha baru (otomatis menginisialisasi Daftar Akun/CoA standar Indonesia, satuan bahan kuliner, aturan konversi satuan, rekening kas/bank awal, dan periode akuntansi aktif).
   - Login, Logout, Profil Pemilik & Usaha, Ganti Kata Sandi, serta Pemulihan Kata Sandi.
   - Proteksi akses ketat berbasis pemilik usaha (`owner_id` + PostgreSQL Row Level Security).
2. **Dashboard Analitik Real-Time**:
   - Filter periode (*Hari Ini*, *Minggu Ini*, *Bulan Ini*, *Tahun Ini*, *Rentang Khusus*).
   - Ringkasan Pendapatan Bersih (basis akrual), HPP & Beban, Laba Bersih, Kas Tunai, Rekening Bank/QRIS, Piutang, Utang, Nilai Persediaan, Grafik Recharts, Produk Terlaris, Peringatan Stok Minimum, dan Peringatan Jatuh Tempo.
3. **Master Data Lengkap**:
   - Produk/Menu, Bahan Baku, Daftar Akun (*Chart of Accounts*), Satuan & Konversi Satuan (`kg <-> gr`, `liter <-> ml`, `lusin <-> pcs`, dll.), Kategori Transaksi, Pelanggan, Pemasok, serta Kas & Rekening Bank.
4. **Resep Kuliner, Produksi & HPP Otomatis (Alur Persediaan Tunggal Anti-Ganda)**:
   - **`MADE_TO_ORDER`** (Menu Masak Saat Terjual, cth. *Ayam Geprek*): kebutuhan bahan baku dihitung berdasarkan resep & faktor konversi satuan, dipotong langsung dari `Persediaan Bahan Baku (1-1400)` saat penjualan terjadi.
   - **`FINISHED_GOODS`** (Stok Barang Jadi / Kemasan, cth. *Sambal Botol*): bahan baku dipotong saat eksekusi **Batch Produksi** ke `Persediaan Barang Jadi (1-1500)`, dan saat penjualan hanya memotong stok barang jadi sehingga **bahan baku tidak pernah terpotong dua kali**.
5. **Persediaan *Moving Weighted Average***:
   - Penilaian rata-rata tertimbang bergerak presisi tinggi (`Decimal.js`), buku mutasi stok lengkap, dan penyesuaian stok wajib alasan yang menghasilkan jurnal otomatis.
6. **Penjualan, Pembelian, Biaya Operasional, Kas/Bank, serta Utang & Piutang**:
   - Cetak struk penjualan, diskon, pajak fleksibel, retur/pembatalan penjualan & pembelian dengan pemulihan stok dan jurnal pembalik otomatis.
   - Pemisahan tegas antara **Biaya Operasional**, **Beban Produksi**, **Pembelian Aset** (Neraca), dan **Prive Pemilik** (Ekuitas), serta **Transfer Antar Rekening Kas/Bank** yang tidak pernah dihitung sebagai pendapatan maupun beban.
   - Pembayaran sebagian (cicilan) maupun pelunasan penuh Utang & Piutang beserta validasi anti-*overpayment*.
7. **Akuntansi Berpasangan (*Double-Entry Bookkeeping*) & 12 Laporan Keuangan**:
   - Validasi ketat `Total Debit = Total Kredit`, imutabilitas jurnal terposting (koreksi melalui *Journal Reversal*), serta fitur **Tutup Buku Periode** (*Closing Journal*).
   - **12 Laporan Keuangan & Operasional** aktual yang dapat diunduh ke **PDF**, **Excel (.xlsx)**, dan **CSV**: Laba Rugi, Neraca, Arus Kas, Perubahan Modal, Buku Besar, Neraca Saldo, Jurnal Umum, Laporan Penjualan, Laporan Pembelian, Laporan Persediaan, Laporan HPP, serta Laporan Utang & Piutang.
8. **Analisis Bisnis, PWA Offline Queue & Backup JSON**:
   - Analisis Pertumbuhan Penjualan, Margin Laba Kotor & Bersih, Rasio Beban Operasional, Perputaran Persediaan, dan **Titik Impas (*Break-Even Point*)**.
   - Dukungan PWA (`manifest.webmanifest`, Service Worker, dan antrean sinkronisasi offline IndexedDB).
   - Ekspor & Pemulihan Backup penuh `.json` dengan validasi keseimbangan jurnal dan konfirmasi eksplisit.

---

## Cara Menjalankan di Lokal & Menghubungkan ke Cloud Supabase (Vercel)

### A. Koneksi ke Cloud Supabase & Deployment Vercel (Direkomendasikan untuk Produksi)

1. Buka [Supabase Dashboard](https://supabase.com/dashboard) dan buat proyek baru (paket gratis / Free Tier).
2. Buka menu **SQL Editor** → **New Query**, salin seluruh isi berkas [`supabase/setup_supabase.sql`](./supabase/setup_supabase.sql), lalu klik **Run**. Skrip ini membuat 31 tabel relasional, kebijakan *Row Level Security (RLS)*, trigger keseimbangan jurnal berpasangan, serta fungsi RPC transaksi atomik.
3. Buka **Project Settings → API** di Supabase, lalu salin:
   - `Project URL` → masukkan sebagai `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` / `publishable` key → masukkan sebagai `NEXT_PUBLIC_SUPABASE_ANON_KEY`
4. Pada **Vercel Dashboard → Project Settings → Environment Variables**, tambahkan:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SESSION_SECRET` (string acak minimal 32 karakter)
5. Lakukan **Redeploy** pada Vercel. Anda dapat memverifikasi status koneksi kapan saja melalui endpoint `/api/health/supabase`.

### B. Mode Pengembangan Lokal

```bash
# 1. Instalasi dependensi
npm install

# 2. Salin contoh environment (.env.local)
cp .env.example .env.local
# Isi NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY untuk terhubung ke Supabase,
# atau kosongkan keduanya untuk menjalankan Mode Pengembangan Lokal (SQLite ACID).

# 3. Jalankan server pengembangan
npm run dev

# 4. Pemeriksaan kualitas kode, tipe TypeScript & pengujian otomatis
npm run lint
npm run typecheck
npm test

# 5. Build produksi
npm run build
```

## Dokumentasi Teknis Tambahan

- [Rencana Implementasi](./implementation_plan.md)
- [Arsitektur Sistem & Logika Akuntansi](./docs/ARCHITECTURE.md)
- [Struktur 31 Tabel Database & ERD](./docs/DATABASE.md)
- [Skrip Setup Lengkap Supabase (All-in-One SQL)](./supabase/setup_supabase.sql)
- [Migrasi Bertahap PostgreSQL & RLS](./supabase/migrations/)
