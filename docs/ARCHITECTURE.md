# Dokumentasi Arsitektur Sistem — UMKM Accounting

Dikembangkan oleh **Muhammad Choirul Anam** ([GitHub: MCAnam-07](https://github.com/MCAnam-07) | [m.choirulanam082007@gmail.com](mailto:m.choirulanam082007@gmail.com))

---

## 1. Gambaran Umum Arsitektur

UMKM Accounting dibangun dengan arsitektur berlapis (*Layered Clean Architecture*) di atas **Next.js App Router** dan **TypeScript** yang memisahkan secara tegas antara komponen antarmuka pengguna, validasi/otorisasi server, mesin logika akuntansi & persediaan murni, serta lapisan persistensi database.

```mermaid
flowchart TD
    subgraph Client["Presentation Layer (React + Tailwind CSS + Recharts)"]
        UI_Auth["Halaman Autentikasi & Profil"]
        UI_Dash["Dashboard Analitik Aktual"]
        UI_Master["Modul Master Data & CoA"]
        UI_Ops["Modul Penjualan, Pembelian, Persediaan, Resep"]
        UI_Acc["Modul Jurnal, Buku Besar, Neraca Saldo & Laporan"]
    end

    subgraph Server["Application & Security Layer (Next.js Route Handlers)"]
        AuthGuard["Session & Owner Authorization Guard"]
        ZodVal["Server-Side Zod Schema Validation"]
    end

    subgraph Domain["Core Accounting & Inventory Engine (Decimal.js)"]
        JournalEngine["Double-Entry Journal Engine (Debit = Kredit)"]
        InvEngine["Moving Weighted Average Inventory Engine"]
        RecipeEngine["Recipe, Unit Conversion & HPP Calculator"]
        ReportEngine["Real-Time Ledger & Financial Statement Builder"]
    end

    subgraph Data["Persistence Layer (Dual-Mode Adapter)"]
        SupabasePG["Supabase PostgreSQL + RLS + Atomic Triggers"]
        LocalSQLite["Local SQLite ACID Engine (Mode Pengembangan Lokal)"]
    end

    Client --> AuthGuard
    AuthGuard --> ZodVal
    ZodVal --> Domain
    Domain --> Data
```

---

## 2. Mode Backend Ganda (Supabase Cloud & Mode Pengembangan Lokal)

Sesuai spesifikasi sistem:
1. **Mode Cloud Supabase (`NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY` aktif):**
   - Menggunakan Supabase Auth dan PostgreSQL dengan *Row Level Security (RLS)* pada seluruh 31 tabel (`owner_id = auth.uid()`).
   - Menggunakan fungsi transaksi database dan trigger PostgreSQL untuk menjamin atomisitas jurnal berpasangan.
2. **Mode Pengembangan Lokal (ketika kredensial Supabase belum tersedia):**
   - Aplikasi secara otomatis mengaktifkan mesin relasional lokal berbasis SQLite bawaan Node.js 22 (`node:sqlite` `DatabaseSync`) pada direktori `.local-data/umkm-accounting.db` (atau `:memory:` saat pengujian otomatis).
   - Antarmuka menampilkan indikator status yang jujur: **"Mode Lokal Aktif — Data disimpan secara lokal (Cloud Supabase belum dikonfigurasi)"** tanpa pernah mengklaim sinkronisasi cloud yang belum aktif.
   - Seluruh password di-*hash* menggunakan algoritma kriptografi `scrypt` dengan *random salt* dan sesi disimpan dalam `HTTP-Only Cookie` bertanda tangan `HMAC-SHA256`.
   - Seluruh mutasi keuangan dijalankan di dalam blok `db.transaction()` (`BEGIN IMMEDIATE ... COMMIT / ROLLBACK`), sehingga kegagalan sekecil apa pun pada stok atau keseimbangan jurnal membatalkan keseluruhan transaksi secara utuh.

---

## 3. Alur Persediaan dan Perhitungan HPP (Mencegah Pengurangan Ganda)

Untuk mendukung karakteristik usaha kuliner Indonesia sekaligus ritel/kemasan tanpa risiko mengurangi bahan baku dua kali, setiap produk memiliki `inventory_mode`:

### Mode 1: `MADE_TO_ORDER` (Default Menu Kuliner Siap Saji)
Digunakan untuk menu yang dimasak/diracik saat dipesan pelanggan (contoh: *Ayam Geprek*, *Nasi Goreng*, *Es Kopi Susu*).
1. **Pembelian Bahan Baku:** Menambah stok `ingredients` dan memperbarui `avg_cost` dengan rumus *Moving Weighted Average*. Jurnal: `Debit Persediaan Bahan Baku (1-1400)`, `Kredit Kas/Bank/Utang Usaha`.
2. **Penjualan Produk:**
   - Sistem membaca resep aktif produk (`recipes` & `recipe_items`).
   - Menghitung kebutuhan tiap bahan baku:
     $$\text{Kebutuhan Bahan} = \frac{\text{Takaran Resep}}{\text{Hasil Porsi Resep}} \times \text{Kuantitas Terjual} \times \text{Faktor Konversi Satuan}$$
   - Memvalidasi `stok_tersedia >= kebutuhan_bahan` untuk seluruh komponen resep.
   - Mengurangi stok masing-masing bahan baku dan menghitung $\text{HPP Bahan} = \text{Kebutuhan Bahan} \times \text{Harga Rata-Rata Tertimbang Bahan}$.
   - Mencatat `inventory_movements` (`OUT`, `reference_type = 'SALE'`).
   - Membentuk jurnal penjualan & HPP otomatis:
     - `Debit Kas / Bank / Piutang Usaha`
     - `Debit Potongan Penjualan` *(jika ada diskon)*
     - `Kredit Pendapatan Penjualan`
     - `Kredit Utang Pajak Keluaran` *(jika ada pajak)*
     - `Debit Harga Pokok Penjualan (5-1100)`
     - `Kredit Persediaan Bahan Baku (1-1400)`

### Mode 2: `FINISHED_GOODS` (Stok Barang Jadi / Produksi Batch)
Digunakan untuk produk kemasan yang diproduksi terlebih dahulu dalam batch (contoh: *Sambal Botol*, *Keripik Kemasan*) atau barang dagangan siap jual (contoh: *Air Mineral Botol*).
1. **Saat Eksekusi Batch Produksi (`production_batches`):**
   - Mengurangi stok bahan baku sesuai resep dan menambah stok produk jadi (`products.current_stock`) serta menghitung ulang `products.avg_cost` menggunakan *Moving Weighted Average*.
   - Jurnal produksi: `Debit Persediaan Barang Jadi (1-1500)`, `Kredit Persediaan Bahan Baku (1-1400)` (dan `Kredit Kas/Bank` bila ada biaya tambahan tunai produksi).
2. **Saat Penjualan Produk:**
   - Sistem **tidak mengurangi bahan baku lagi**, melainkan hanya mengurangi `products.current_stock` pada `Persediaan Barang Jadi (1-1500)` sebesar kuantitas terjual dikali `products.avg_cost`.
   - Jurnal HPP penjualan: `Debit Harga Pokok Penjualan (5-1100)`, `Kredit Persediaan Barang Jadi (1-1500)`.

---

## 4. Rumus Penilaian Persediaan: Moving Weighted Average

Setiap kali terdapat barang masuk (Pembelian / Hasil Produksi / Penyesuaian Masuk):

$$\text{Nilai Baru} = (\text{Stok Lama} \times \text{Harga Rata-Rata Lama}) + \text{Nilai Perolehan Masuk Bersih}$$

$$\text{Stok Baru} = \text{Stok Lama} + \text{Kuantitas Masuk}$$

$$\text{Harga Rata-Rata Baru} = \frac{\text{Nilai Baru}}{\text{Stok Baru}}$$

Setiap kali terdapat barang keluar (Penjualan / Pemakaian Produksi / Penyesuaian Keluar):
- Validasi ketat: $\text{Kuantitas Keluar} \le \text{Stok Lama}$ (stok negatif ditolak).
- $\text{Nilai Keluar (HPP)} = \text{Kuantitas Keluar} \times \text{Harga Rata-Rata Lama}$ (atau tepat sama dengan sisa nilai persediaan jika stok habis menjadi $0$ untuk mencegah residu pembulatan).
- Harga rata-rata satuan tidak berubah saat barang keluar (kecuali stok menjadi $0$, nilai persediaan menjadi $0$).

---

## 5. Mesin Akuntansi Berpasangan (Double-Entry Bookkeeping)

1. **Aturan Validasi Jurnal:**
   - Minimal terdiri dari 2 baris jurnal (`journal_lines`).
   - Setiap baris hanya boleh memiliki `debit > 0` atau `credit > 0` (tidak boleh keduanya positif, tidak boleh bernilai negatif, tidak boleh keduanya nol).
   - $\sum \text{Debit} = \sum \text{Kredit}$ wajib bernilai sama persis menggunakan `Decimal.js`.
   - Tanggal jurnal tidak boleh berada pada periode akuntansi (`accounting_periods`) yang berstatus `CLOSED`.
   - Nomor jurnal unik per pemilik usaha (`owner_id`).
2. **Saldo Normal Akun:**
   - **Saldo Normal DEBIT:** `ASET`, `HPP`, `BEBAN`, serta akun kontra-pendapatan (`Retur Penjualan`, `Potongan Penjualan`).
   - **Saldo Normal KREDIT:** `LIABILITAS`, `EKUITAS` (kecuali akun kontra-ekuitas `Prive Pemilik` yang bersaldo normal DEBIT), `PENDAPATAN` (kecuali kontra-pendapatan), serta kontra-aset (`Akumulasi Penyusutan`).
3. **Jejak Audit & Imutabilitas:**
   - Jurnal dengan status `POSTED` tidak dapat dihapus atau diubah baris-barisnya.
   - Koreksi, retur, atau pembatalan transaksi menghasilkan entri baru bertipe `REVERSAL` yang membalik posisi Debit dan Kredit jurnal asal, serta menandai jurnal asal dengan `status = 'REVERSED'` dan referensi silang `reversed_by_id`.
