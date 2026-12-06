# Dokumentasi Struktur Database — UMKM Accounting

Dikembangkan oleh **Muhammad Choirul Anam** ([GitHub: MCAnam-07](https://github.com/MCAnam-07) | [m.choirulanam082007@gmail.com](mailto:m.choirulanam082007@gmail.com))

---

## 1. Prinsip Desain Skema Database

1. **Multi-Tenant Single-Owner Isolation:** Seluruh 30 tabel data usaha memiliki kolom `owner_id UUID NOT NULL REFERENCES users(id)` yang dilindungi oleh **Row Level Security (RLS)** di PostgreSQL (`owner_id = auth.uid()`) dan filter `owner_id` wajib di lapisan server aplikasi.
2. **Tipe Data Presisi Keuangan:** Seluruh nilai mata uang dan kuantitas persediaan menggunakan `NUMERIC(20, 4)` / `NUMERIC(20, 2)` di PostgreSQL dan direpresentasikan sebagai string desimal yang diproses melalui `Decimal.js` di aplikasi untuk menghindari galat *floating-point*.
3. **Integritas Referensial & Constraint:** Menggunakan *Primary Key*, *Foreign Key*, *Unique Constraint* per pemilik akun (contoh: `UNIQUE(owner_id, code)` pada `accounts`, `UNIQUE(owner_id, invoice_number)` pada `sales`), serta *Check Constraint* (`debit >= 0`, `credit >= 0`, `quantity > 0`, `current_stock >= 0`).
4. **Konsistensi Atomik:** Penjualan, pembelian, produksi, penyesuaian stok, dan jurnal akuntansi dieksekusi dalam satu transaksi database atomik (`BEGIN ... COMMIT / ROLLBACK`).

---

## 2. Diagram Relasi Entitas Inti (ERD)

```mermaid
erDiagram
    users ||--|| business_profiles : "memiliki"
    users ||--|| app_settings : "mengatur"
    users ||--o{ accounts : "mengelola"
    account_categories ||--o{ accounts : "mengelompokkan"
    users ||--o{ units : "mengelola"
    units ||--o{ unit_conversions : "dikonversi"
    users ||--o{ ingredients : "menyimpan"
    users ||--o{ products : "menjual"
    products ||--o{ recipes : "memiliki resep"
    recipes ||--|{ recipe_items : "terdiri dari"
    ingredients ||--o{ recipe_items : "digunakan pada"
    customers ||--o{ sales : "membeli"
    sales ||--|{ sale_items : "memuat"
    sales ||--o| receivables : "menimbulkan piutang"
    receivables ||--o{ receivable_payments : "dilunasi melalui"
    suppliers ||--o{ purchases : "memasok"
    purchases ||--|{ purchase_items : "memuat"
    purchases ||--o| payables : "menimbulkan utang"
    payables ||--o{ payable_payments : "dibayar melalui"
    journal_entries ||--|{ journal_lines : "memiliki baris"
    accounts ||--o{ journal_lines : "dicatat pada"
    users ||--o{ inventory_movements : "mencatat mutasi"
    users ||--o{ audit_logs : "merekam audit"
```

---

## 3. Daftar Lengkap 31 Tabel Relasional

| No | Nama Tabel | Fungsi Utama | Kunci Unik & Relasi Utama |
|---|---|---|---|
| 1 | `users` | Data akun pemilik UMKM (tersinkron dengan `auth.users` pada Supabase) | `PRIMARY KEY (id)`, `UNIQUE (email)` |
| 2 | `business_profiles` | Identitas usaha (nama usaha, jenis usaha kuliner, alamat, telepon, email, NPWP opsional, logo) | `UNIQUE (owner_id)` -> `users(id)` |
| 3 | `account_categories` | Kelompok utama akun standar (`ASSET`, `LIABILITY`, `EQUITY`, `REVENUE`, `COGS`, `EXPENSE`) | `UNIQUE (owner_id, code)` |
| 4 | `accounts` | Daftar Akun (*Chart of Accounts*) termasuk saldo normal (`DEBIT`/`CREDIT`) dan penanda akun sistem | `UNIQUE (owner_id, code)`, FK `category_id` -> `account_categories` |
| 5 | `transaction_categories` | Kategori operasional pemasukan, pembelian, dan biaya yang terhubung ke akun CoA | `UNIQUE (owner_id, name, type)`, FK `default_account_id` -> `accounts` |
| 6 | `products` | Master produk/menu kuliner, harga jual, `inventory_mode` (`MADE_TO_ORDER` / `FINISHED_GOODS`), stok & `avg_cost` | `UNIQUE (owner_id, sku)`, FK `unit_id` -> `units` |
| 7 | `ingredients` | Master bahan baku, satuan dasar, stok saat ini, stok minimum, dan `avg_cost` (*Moving Weighted Average*) | `UNIQUE (owner_id, code)`, FK `unit_id` -> `units` |
| 8 | `units` | Master satuan pengukuran (`kg`, `gr`, `liter`, `ml`, `pcs`, `porsi`, dll.) | `UNIQUE (owner_id, symbol)` |
| 9 | `unit_conversions` | Faktor konversi antar satuan (`from_unit_id`, `to_unit_id`, `multiplier`) | `UNIQUE (owner_id, from_unit_id, to_unit_id)` |
| 10 | `recipes` | Header resep produk kuliner (`yield_qty`, biaya tambahan/overhead per batch, status aktif) | `UNIQUE (owner_id, product_id)` aktif, FK `product_id` -> `products` |
| 11 | `recipe_items` | Rincian komposisi bahan baku, takaran, dan satuan pada suatu resep | FK `recipe_id` -> `recipes`, FK `ingredient_id` -> `ingredients`, FK `unit_id` -> `units` |
| 12 | `customers` | Data pelanggan untuk penjualan langsung maupun penjualan kredit (piutang) | `UNIQUE (owner_id, code)` |
| 13 | `suppliers` | Data pemasok bahan baku dan barang dagangan | `UNIQUE (owner_id, code)` |
| 14 | `sales` | Header transaksi penjualan (nomor nota, tanggal, subtotal, diskon, pajak, total, total HPP, metode bayar, status) | `UNIQUE (owner_id, invoice_number)`, FK `journal_entry_id` -> `journal_entries` |
| 15 | `sale_items` | Detail produk terjual beserta kuantitas, harga jual, diskon, HPP satuan, dan total HPP baris | FK `sale_id` -> `sales`, FK `product_id` -> `products` |
| 16 | `purchases` | Header transaksi pembelian bahan baku/produk (nomor faktur, pemasok, diskon, pajak, total, metode bayar, status) | `UNIQUE (owner_id, invoice_number)`, FK `journal_entry_id` -> `journal_entries` |
| 17 | `purchase_items` | Detail item dibeli, satuan beli, faktor konversi ke satuan dasar, harga bersih, subtotal | FK `purchase_id` -> `purchases`, FK `ingredient_id` / `product_id` |
| 18 | `expenses` | Pencatatan pengeluaran & biaya operasional, beban produksi, pembelian aset, atau prive | `UNIQUE (owner_id, expense_number)`, FK `journal_entry_id` -> `journal_entries` |
| 19 | `inventory_movements` | Buku besar mutasi stok (`IN`, `OUT`, `ADJUSTMENT`) dengan jejak sumber transaksi, stok sebelum/sesudah, dan `avg_cost` | FK `ingredient_id` / `product_id`, indeks waktu & referensi |
| 20 | `production_batches` | Pencatatan eksekusi produksi batch dari bahan baku menjadi stok barang jadi (`FINISHED_GOODS`) | `UNIQUE (owner_id, batch_number)`, FK `recipe_id`, FK `journal_entry_id` |
| 21 | `cash_accounts` | Master kas tunai dan rekening bank yang terhubung langsung ke akun buku besar (`accounts`) | `UNIQUE (owner_id, code)`, FK `account_id` -> `accounts` |
| 22 | `journal_entries` | Header jurnal akuntansi berpasangan (`entry_number`, `entry_date`, `journal_type`, `status`, `reverses_entry_id`, `idempotency_key`) | `UNIQUE (owner_id, entry_number)`, `UNIQUE (owner_id, idempotency_key)` |
| 23 | `journal_lines` | Baris debit dan kredit jurnal berpasangan yang merujuk ke `accounts` | FK `journal_entry_id` -> `journal_entries`, FK `account_id` -> `accounts` |
| 24 | `receivables` | Tagihan piutang pelanggan dari penjualan kredit beserta jatuh tempo dan sisa tagihan | FK `sale_id` -> `sales`, FK `customer_id` -> `customers` |
| 25 | `receivable_payments` | Riwayat pembayaran sebagian atau pelunasan piutang pelanggan | FK `receivable_id` -> `receivables`, FK `journal_entry_id` -> `journal_entries` |
| 26 | `payables` | Kewajiban utang usaha ke pemasok dari pembelian kredit beserta jatuh tempo dan sisa utang | FK `purchase_id` -> `purchases`, FK `supplier_id` -> `suppliers` |
| 27 | `payable_payments` | Riwayat pembayaran sebagian atau pelunasan utang pemasok | FK `payable_id` -> `payables`, FK `journal_entry_id` -> `journal_entries` |
| 28 | `stock_adjustments` | Dokumen penyesuaian stok fisik (stok opname, rusak/basi, stok awal) yang wajib memuat alasan | `UNIQUE (owner_id, adjustment_number)`, FK `journal_entry_id` -> `journal_entries` |
| 29 | `accounting_periods` | Periode akuntansi bulanan/tahunan (`OPEN` / `CLOSED`) untuk mencegah perubahan transaksi periode tutup buku | `UNIQUE (owner_id, start_date, end_date)` |
| 30 | `audit_logs` | Rekam jejak seluruh tindakan penting (pembuatan transaksi, pembalikan jurnal, penyesuaian stok, perubahan pengaturan) | FK `owner_id` -> `users(id)`, indeks `created_at` |
| 31 | `app_settings` | Konfigurasi mata uang (`IDR`), format tanggal, tarif pajak opsional, metode persediaan (`MOVING_WEIGHTED_AVERAGE`), dan preferensi tema | `UNIQUE (owner_id)` -> `users(id)` |

---

## 4. Kebijakan Keamanan (Row Level Security & Triggers)

1. **Row Level Security (RLS):**
   - Seluruh tabel mengaktifkan `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`.
   - Kebijakan `SELECT`, `INSERT`, `UPDATE`, dan `DELETE` membatasi baris hanya apabila `owner_id = auth.uid()` (atau `id = auth.uid()` pada tabel `users`).
2. **Constraint Trigger Keseimbangan Jurnal (`check_journal_entry_balanced`):**
   - Dieksekusi sebagai `CONSTRAINT TRIGGER ... DEFERRABLE INITIALLY DEFERRED` di akhir setiap transaksi PostgreSQL untuk memastikan setiap `journal_entries` memiliki minimal 2 baris dan `SUM(debit) = SUM(credit) > 0`.
3. **Proteksi Imutabilitas Jurnal (`prevent_posted_journal_mutation`):**
   - Menolak `DELETE` pada `journal_entries` berstatus `POSTED`/`REVERSED` serta menolak perubahan nominal `journal_lines` yang sudah diposting.
