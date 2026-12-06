import type { DatabaseSync } from "node:sqlite";
import type { AccountGroup, NormalBalance } from "@/lib/types/domain";

interface CategorySeed {
  code: string;
  name: string;
  accountGroup: AccountGroup;
  normalBalance: NormalBalance;
  order: number;
}

interface AccountSeed {
  categoryCode: string;
  code: string;
  name: string;
  accountGroup: AccountGroup;
  normalBalance: NormalBalance;
  systemKey: string | null;
  isSystem: boolean;
  description: string;
}

const DEFAULT_CATEGORIES: CategorySeed[] = [
  { code: "10", name: "Aset Lancar & Kas", accountGroup: "ASSET", normalBalance: "DEBIT", order: 1 },
  { code: "12", name: "Aset Tetap", accountGroup: "ASSET", normalBalance: "DEBIT", order: 2 },
  { code: "20", name: "Liabilitas Jangka Pendek", accountGroup: "LIABILITY", normalBalance: "CREDIT", order: 3 },
  { code: "30", name: "Ekuitas Pemilik", accountGroup: "EQUITY", normalBalance: "CREDIT", order: 4 },
  { code: "40", name: "Pendapatan Usaha", accountGroup: "REVENUE", normalBalance: "CREDIT", order: 5 },
  { code: "50", name: "Harga Pokok Penjualan (HPP)", accountGroup: "COGS", normalBalance: "DEBIT", order: 6 },
  { code: "60", name: "Beban Operasional & Produksi", accountGroup: "EXPENSE", normalBalance: "DEBIT", order: 7 },
];

const DEFAULT_ACCOUNTS: AccountSeed[] = [
  // ASET LANCAR
  {
    categoryCode: "10",
    code: "1-1100",
    name: "Kas Tunai",
    accountGroup: "ASSET",
    normalBalance: "DEBIT",
    systemKey: "CASH",
    isSystem: true,
    description: "Uang tunai di laci kasir / operasional harian",
  },
  {
    categoryCode: "10",
    code: "1-1200",
    name: "Rekening Bank Utama",
    accountGroup: "ASSET",
    normalBalance: "DEBIT",
    systemKey: "BANK",
    isSystem: true,
    description: "Saldo rekening bank usaha untuk transfer pelanggan & pemasok",
  },
  {
    categoryCode: "10",
    code: "1-1250",
    name: "Dompet Digital / QRIS",
    accountGroup: "ASSET",
    normalBalance: "DEBIT",
    systemKey: "EWALLET",
    isSystem: true,
    description: "Saldo penerimaan QRIS atau dompet elektronik usaha",
  },
  {
    categoryCode: "10",
    code: "1-1300",
    name: "Piutang Usaha",
    accountGroup: "ASSET",
    normalBalance: "DEBIT",
    systemKey: "AR",
    isSystem: true,
    description: "Tagihan penjualan kredit kepada pelanggan yang belum dilunasi",
  },
  {
    categoryCode: "10",
    code: "1-1400",
    name: "Persediaan Bahan Baku",
    accountGroup: "ASSET",
    normalBalance: "DEBIT",
    systemKey: "INV_RAW",
    isSystem: true,
    description: "Nilai stok bahan baku kuliner (Moving Weighted Average)",
  },
  {
    categoryCode: "10",
    code: "1-1500",
    name: "Persediaan Barang Jadi",
    accountGroup: "ASSET",
    normalBalance: "DEBIT",
    systemKey: "INV_FG",
    isSystem: true,
    description: "Nilai stok produk kemasan / barang jadi siap jual",
  },
  {
    categoryCode: "10",
    code: "1-1600",
    name: "Pajak Dibayar Dimuka / Pajak Masukan",
    accountGroup: "ASSET",
    normalBalance: "DEBIT",
    systemKey: "TAX_INPUT",
    isSystem: true,
    description: "Pajak atas pembelian yang dapat diperhitungkan",
  },
  // ASET TETAP
  {
    categoryCode: "12",
    code: "1-2100",
    name: "Peralatan Dapur & Usaha",
    accountGroup: "ASSET",
    normalBalance: "DEBIT",
    systemKey: "EQUIPMENT",
    isSystem: true,
    description: "Kompor, kulkas, etalase, mesin kasir, dan peralatan produksi",
  },
  {
    categoryCode: "12",
    code: "1-2190",
    name: "Akumulasi Penyusutan Peralatan",
    accountGroup: "ASSET",
    normalBalance: "CREDIT",
    systemKey: "ACCUM_DEPR",
    isSystem: true,
    description: "Akun kontra-aset untuk penyusutan peralatan usaha",
  },
  // LIABILITAS
  {
    categoryCode: "20",
    code: "2-1100",
    name: "Utang Usaha",
    accountGroup: "LIABILITY",
    normalBalance: "CREDIT",
    systemKey: "AP",
    isSystem: true,
    description: "Kewajiban pembelian bahan baku / barang secara kredit ke pemasok",
  },
  {
    categoryCode: "20",
    code: "2-1200",
    name: "Utang Pajak Penjualan (PB1 / PPN)",
    accountGroup: "LIABILITY",
    normalBalance: "CREDIT",
    systemKey: "TAX_PAYABLE",
    isSystem: true,
    description: "Pajak yang dipungut dari transaksi penjualan",
  },
  // EKUITAS
  {
    categoryCode: "30",
    code: "3-1100",
    name: "Modal Pemilik",
    accountGroup: "EQUITY",
    normalBalance: "CREDIT",
    systemKey: "EQUITY_CAPITAL",
    isSystem: true,
    description: "Setoran modal awal dan tambahan modal pemilik UMKM",
  },
  {
    categoryCode: "30",
    code: "3-1200",
    name: "Prive Pemilik",
    accountGroup: "EQUITY",
    normalBalance: "DEBIT",
    systemKey: "EQUITY_DRAWING",
    isSystem: true,
    description: "Penarikan kas/aset untuk keperluan pribadi pemilik (bukan beban usaha)",
  },
  {
    categoryCode: "30",
    code: "3-1300",
    name: "Laba Ditahan",
    accountGroup: "EQUITY",
    normalBalance: "CREDIT",
    systemKey: "RETAINED_EARNINGS",
    isSystem: true,
    description: "Akumulasi laba bersih periode yang telah ditutup buku",
  },
  // PENDAPATAN
  {
    categoryCode: "40",
    code: "4-1100",
    name: "Penjualan Makanan & Minuman",
    accountGroup: "REVENUE",
    normalBalance: "CREDIT",
    systemKey: "SALES_REV",
    isSystem: true,
    description: "Pendapatan kotor atas penjualan produk/menu usaha",
  },
  {
    categoryCode: "40",
    code: "4-1200",
    name: "Retur Penjualan",
    accountGroup: "REVENUE",
    normalBalance: "DEBIT",
    systemKey: "SALES_RETURN",
    isSystem: true,
    description: "Pengurang pendapatan atas pengembalian penjualan",
  },
  {
    categoryCode: "40",
    code: "4-1300",
    name: "Potongan Penjualan",
    accountGroup: "REVENUE",
    normalBalance: "DEBIT",
    systemKey: "SALES_DISCOUNT",
    isSystem: true,
    description: "Diskon promosi atau potongan harga penjualan",
  },
  {
    categoryCode: "40",
    code: "4-2100",
    name: "Pendapatan Lain-lain",
    accountGroup: "REVENUE",
    normalBalance: "CREDIT",
    systemKey: "OTHER_INCOME",
    isSystem: true,
    description: "Pendapatan jasa giro, penjualan kardus bekas, atau selisih kas lebih",
  },
  // HPP
  {
    categoryCode: "50",
    code: "5-1100",
    name: "Harga Pokok Penjualan (HPP)",
    accountGroup: "COGS",
    normalBalance: "DEBIT",
    systemKey: "COGS",
    isSystem: true,
    description: "Biaya pokok bahan baku & produk yang terjual",
  },
  {
    categoryCode: "50",
    code: "5-1200",
    name: "Beban Produksi & Dapur Langsung",
    accountGroup: "COGS",
    normalBalance: "DEBIT",
    systemKey: "PROD_OVERHEAD",
    isSystem: true,
    description: "Biaya gas LPG dapur, minyak produksi umum, dan overhead produksi",
  },
  {
    categoryCode: "50",
    code: "5-1300",
    name: "Beban Selisih & Kerusakan Persediaan",
    accountGroup: "COGS",
    normalBalance: "DEBIT",
    systemKey: "INV_VARIANCE",
    isSystem: true,
    description: "Penyesuaian bahan baku rusak/basi atau selisih stok opname",
  },
  // BEBAN OPERASIONAL
  {
    categoryCode: "60",
    code: "6-1100",
    name: "Beban Gaji & Upah Karyawan",
    accountGroup: "EXPENSE",
    normalBalance: "DEBIT",
    systemKey: "EXP_SALARY",
    isSystem: false,
    description: "Gaji juru masak, kasir, dan staf operasional",
  },
  {
    categoryCode: "60",
    code: "6-1200",
    name: "Beban Sewa Tempat",
    accountGroup: "EXPENSE",
    normalBalance: "DEBIT",
    systemKey: "EXP_RENT",
    isSystem: false,
    description: "Biaya sewa kios, ruko, atau lapak usaha",
  },
  {
    categoryCode: "60",
    code: "6-1300",
    name: "Beban Listrik",
    accountGroup: "EXPENSE",
    normalBalance: "DEBIT",
    systemKey: "EXP_ELECTRICITY",
    isSystem: false,
    description: "Tagihan token atau pascabayar listrik PLN",
  },
  {
    categoryCode: "60",
    code: "6-1400",
    name: "Beban Air",
    accountGroup: "EXPENSE",
    normalBalance: "DEBIT",
    systemKey: "EXP_WATER",
    isSystem: false,
    description: "Tagihan air PDAM atau air bersih operasional",
  },
  {
    categoryCode: "60",
    code: "6-1500",
    name: "Beban Internet & Komunikasi",
    accountGroup: "EXPENSE",
    normalBalance: "DEBIT",
    systemKey: "EXP_INTERNET",
    isSystem: false,
    description: "Paket data kasir dan Wi-Fi tempat usaha",
  },
  {
    categoryCode: "60",
    code: "6-1600",
    name: "Beban Transportasi & Pengiriman",
    accountGroup: "EXPENSE",
    normalBalance: "DEBIT",
    systemKey: "EXP_TRANSPORT",
    isSystem: false,
    description: "Ongkos belanja pasar, bensin kurir, dan pengiriman",
  },
  {
    categoryCode: "60",
    code: "6-1700",
    name: "Beban Pemasaran & Promosi",
    accountGroup: "EXPENSE",
    normalBalance: "DEBIT",
    systemKey: "EXP_MARKETING",
    isSystem: false,
    description: "Iklan media sosial, spanduk, dan promosi penjualan",
  },
  {
    categoryCode: "60",
    code: "6-1800",
    name: "Beban Administrasi & Bank",
    accountGroup: "EXPENSE",
    normalBalance: "DEBIT",
    systemKey: "EXP_ADMIN",
    isSystem: false,
    description: "Alat tulis kasir, kertas struk, biaya admin bank/QRIS",
  },
  {
    categoryCode: "60",
    code: "6-1900",
    name: "Beban Perawatan & Kebersihan",
    accountGroup: "EXPENSE",
    normalBalance: "DEBIT",
    systemKey: "EXP_MAINTENANCE",
    isSystem: false,
    description: "Servis kompor/kulkas dan perlengkapan kebersihan",
  },
  {
    categoryCode: "60",
    code: "6-2000",
    name: "Beban Operasional Lainnya",
    accountGroup: "EXPENSE",
    normalBalance: "DEBIT",
    systemKey: "EXP_OTHER",
    isSystem: true,
    description: "Biaya operasional umum lainnya",
  },
];

const DEFAULT_UNITS = [
  { symbol: "gr", name: "Gram", description: "Satuan berat dasar bahan dapur (gram)" },
  { symbol: "kg", name: "Kilogram", description: "1 kilogram = 1.000 gram" },
  { symbol: "mg", name: "Miligram", description: "1 gram = 1.000 miligram" },
  { symbol: "ml", name: "Mililiter", description: "Satuan volume cairan dasar (mililiter)" },
  { symbol: "liter", name: "Liter", description: "1 liter = 1.000 mililiter" },
  { symbol: "pcs", name: "Pieces / Buah", description: "Satuan hitung per buah/kemasan" },
  { symbol: "porsi", name: "Porsi", description: "Satuan sajian menu kuliner" },
  { symbol: "lusin", name: "Lusin", description: "1 lusin = 12 pcs" },
  { symbol: "butir", name: "Butir", description: "Satuan telur atau bahan butiran" },
  { symbol: "bungkus", name: "Bungkus / Pack", description: "Satuan kemasan bungkus" },
  { symbol: "botol", name: "Botol", description: "Satuan kemasan botol" },
  { symbol: "sdm", name: "Sendok Makan", description: "1 sdm setara +/- 15 ml" },
  { symbol: "sdt", name: "Sendok Teh", description: "1 sdt setara +/- 5 ml" },
];

export function initializeOwnerDefaults(
  db: DatabaseSync,
  params: {
    ownerId: string;
    businessName: string;
    businessType?: string;
    email: string;
    phone?: string;
    address?: string;
  },
): void {
  const { ownerId, businessName, businessType = "KULINER", email, phone = "", address = "" } = params;

  // 1. Business Profile
  db.prepare(
    `INSERT INTO business_profiles (id, owner_id, business_name, business_type, address, phone, email)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(crypto.randomUUID(), ownerId, businessName, businessType, address, phone, email);

  // 2. App Settings
  db.prepare(
    `INSERT INTO app_settings (id, owner_id, currency_code, date_format, default_tax_rate, tax_enabled, tax_name, inventory_valuation_method, theme_preference)
     VALUES (?, ?, 'IDR', 'dd/MM/yyyy', 0, 0, 'PB1 / PPN', 'MOVING_WEIGHTED_AVERAGE', 'system')`,
  ).run(crypto.randomUUID(), ownerId);

  // 3. Account Categories
  const categoryIdsByCode = new Map<string, string>();
  const insertCat = db.prepare(
    `INSERT INTO account_categories (id, owner_id, code, name, account_group, normal_balance, display_order)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const cat of DEFAULT_CATEGORIES) {
    const id = crypto.randomUUID();
    categoryIdsByCode.set(cat.code, id);
    insertCat.run(id, ownerId, cat.code, cat.name, cat.accountGroup, cat.normalBalance, cat.order);
  }

  // 4. Chart of Accounts
  const accountIdsByKey = new Map<string, string>();
  const insertAcc = db.prepare(
    `INSERT INTO accounts (id, owner_id, category_id, code, name, account_group, normal_balance, system_key, is_system, is_active, description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
  );
  for (const acc of DEFAULT_ACCOUNTS) {
    const id = crypto.randomUUID();
    const catId = categoryIdsByCode.get(acc.categoryCode)!;
    insertAcc.run(
      id,
      ownerId,
      catId,
      acc.code,
      acc.name,
      acc.accountGroup,
      acc.normalBalance,
      acc.systemKey,
      acc.isSystem ? 1 : 0,
      acc.description,
    );
    if (acc.systemKey) {
      accountIdsByKey.set(acc.systemKey, id);
    }
  }

  // 5. Cash & Bank Accounts
  const insertCash = db.prepare(
    `INSERT INTO cash_accounts (id, owner_id, code, name, account_type, bank_name, account_number, ledger_account_id, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  );
  insertCash.run(
    crypto.randomUUID(),
    ownerId,
    "KAS-01",
    "Kas Tunai Operasional",
    "CASH",
    "Kas Laci",
    "-",
    accountIdsByKey.get("CASH")!,
  );
  insertCash.run(
    crypto.randomUUID(),
    ownerId,
    "BNK-01",
    "Rekening Bank Utama",
    "BANK",
    "Bank Umum",
    "",
    accountIdsByKey.get("BANK")!,
  );
  insertCash.run(
    crypto.randomUUID(),
    ownerId,
    "EWL-01",
    "Dompet Digital / QRIS",
    "EWALLET",
    "QRIS Merchant",
    "",
    accountIdsByKey.get("EWALLET")!,
  );

  // 6. Transaction Categories
  const txCategories: Array<{
    name: string;
    type: string;
    accountKey: string;
    description: string;
  }> = [
    { name: "Penjualan Dine-In & Takeaway", type: "SALES", accountKey: "SALES_REV", description: "Penjualan makanan & minuman langsung" },
    { name: "Penjualan Pesan Antar / Online", type: "SALES", accountKey: "SALES_REV", description: "Penjualan pesanan pengantaran" },
    { name: "Pembelian Bahan Baku Dapur", type: "PURCHASE", accountKey: "INV_RAW", description: "Belanja daging, sayur, bumbu, dan kemasan" },
    { name: "Biaya Sewa Tempat", type: "OPERATIONAL_EXPENSE", accountKey: "EXP_RENT", description: "Sewa ruko atau lapak" },
    { name: "Biaya Listrik", type: "OPERATIONAL_EXPENSE", accountKey: "EXP_ELECTRICITY", description: "Token atau tagihan PLN" },
    { name: "Biaya Air", type: "OPERATIONAL_EXPENSE", accountKey: "EXP_WATER", description: "Air bersih / PDAM" },
    { name: "Biaya Internet", type: "OPERATIONAL_EXPENSE", accountKey: "EXP_INTERNET", description: "Internet kasir & operasional" },
    { name: "Gaji & Upah Karyawan", type: "OPERATIONAL_EXPENSE", accountKey: "EXP_SALARY", description: "Gaji staf dapur & pelayanan" },
    { name: "Biaya Transportasi", type: "OPERATIONAL_EXPENSE", accountKey: "EXP_TRANSPORT", description: "Bensin & ongkos angkut belanja" },
    { name: "Biaya Pemasaran", type: "OPERATIONAL_EXPENSE", accountKey: "EXP_MARKETING", description: "Promosi & iklan usaha" },
    { name: "Biaya Administrasi", type: "OPERATIONAL_EXPENSE", accountKey: "EXP_ADMIN", description: "Kertas struk & admin bank" },
    { name: "Biaya Perawatan", type: "OPERATIONAL_EXPENSE", accountKey: "EXP_MAINTENANCE", description: "Perawatan alat dapur & kebersihan" },
    { name: "Gas LPG & Overhead Dapur", type: "PRODUCTION_EXPENSE", accountKey: "PROD_OVERHEAD", description: "Biaya produksi langsung non-resep" },
    { name: "Setoran Modal Pemilik", type: "OWNER_EQUITY", accountKey: "EQUITY_CAPITAL", description: "Tambahan modal usaha" },
  ];

  const insertTxCat = db.prepare(
    `INSERT INTO transaction_categories (id, owner_id, name, type, default_account_id, description, is_active)
     VALUES (?, ?, ?, ?, ?, ?, 1)`,
  );
  for (const tc of txCategories) {
    insertTxCat.run(
      crypto.randomUUID(),
      ownerId,
      tc.name,
      tc.type,
      accountIdsByKey.get(tc.accountKey) ?? null,
      tc.description,
    );
  }

  // 7. Units & Conversions
  const unitIdsBySymbol = new Map<string, string>();
  const insertUnit = db.prepare(
    `INSERT INTO units (id, owner_id, name, symbol, description) VALUES (?, ?, ?, ?, ?)`,
  );
  for (const u of DEFAULT_UNITS) {
    const id = crypto.randomUUID();
    unitIdsBySymbol.set(u.symbol, id);
    insertUnit.run(id, ownerId, u.name, u.symbol, u.description);
  }

  const insertConv = db.prepare(
    `INSERT INTO unit_conversions (id, owner_id, from_unit_id, to_unit_id, multiplier) VALUES (?, ?, ?, ?, ?)`,
  );
  const defaultConversions: Array<[string, string, number]> = [
    ["kg", "gr", 1000],
    ["gr", "mg", 1000],
    ["liter", "ml", 1000],
    ["lusin", "pcs", 12],
    ["sdm", "ml", 15],
    ["sdt", "ml", 5],
  ];
  for (const [fromSym, toSym, mult] of defaultConversions) {
    insertConv.run(
      crypto.randomUUID(),
      ownerId,
      unitIdsBySymbol.get(fromSym)!,
      unitIdsBySymbol.get(toSym)!,
      mult,
    );
  }

  // 8. Default Walk-In Customer & General Supplier
  db.prepare(
    `INSERT INTO customers (id, owner_id, code, name, phone, address, notes, is_active)
     VALUES (?, ?, 'CUST-UMUM', 'Pelanggan Umum (Langsung)', '', '', 'Pelanggan kasir langsung', 1)`,
  ).run(crypto.randomUUID(), ownerId);

  db.prepare(
    `INSERT INTO suppliers (id, owner_id, code, name, phone, address, notes, is_active)
     VALUES (?, ?, 'SUP-PASAR', 'Pemasok Umum / Pasar', '', '', 'Pemasok bahan baku umum', 1)`,
  ).run(crypto.randomUUID(), ownerId);

  // 9. Current Year Accounting Period (OPEN)
  const year = new Date().getFullYear();
  db.prepare(
    `INSERT INTO accounting_periods (id, owner_id, name, start_date, end_date, status)
     VALUES (?, ?, ?, ?, ?, 'OPEN')`,
  ).run(crypto.randomUUID(), ownerId, `Tahun Buku ${year}`, `${year}-01-01`, `${year}-12-31`);
}
