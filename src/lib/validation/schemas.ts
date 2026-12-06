import { z } from "zod";

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const isoDateSchema = z
  .string()
  .regex(isoDateRegex, "Format tanggal harus YYYY-MM-DD.");

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Nama lengkap minimal 2 karakter.").max(100),
  businessName: z.string().trim().min(2, "Nama usaha minimal 2 karakter.").max(120),
  businessType: z.string().trim().min(2).max(60).default("KULINER"),
  email: z.string().trim().email("Alamat email tidak valid.").toLowerCase(),
  phone: z.string().trim().max(30).optional().default(""),
  address: z.string().trim().max(255).optional().default(""),
  password: z
    .string()
    .min(8, "Kata sandi minimal 8 karakter.")
    .max(128, "Kata sandi terlalu panjang."),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Format email tidak valid.").toLowerCase(),
  password: z.string().min(1, "Kata sandi wajib diisi."),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Kata sandi saat ini wajib diisi."),
  newPassword: z.string().min(8, "Kata sandi baru minimal 8 karakter.").max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Format email tidak valid.").toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(10, "Token pemulihan tidak valid."),
  newPassword: z.string().min(8, "Kata sandi baru minimal 8 karakter.").max(128),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, "Nama pemilik minimal 2 karakter.").max(100),
  businessName: z.string().trim().min(2, "Nama usaha minimal 2 karakter.").max(120),
  businessType: z.string().trim().min(2).max(60),
  address: z.string().trim().max(300).default(""),
  phone: z.string().trim().max(40).default(""),
  email: z.string().trim().email("Email usaha tidak valid.").or(z.literal("")),
  logoUrl: z.string().trim().max(500).nullable().optional(),
  taxId: z.string().trim().max(60).nullable().optional(),
});

export const createAccountSchema = z.object({
  categoryId: z.string().min(1, "Kelompok akun wajib dipilih."),
  code: z.string().trim().min(2, "Kode akun wajib diisi.").max(20),
  name: z.string().trim().min(2, "Nama akun minimal 2 karakter.").max(120),
  accountGroup: z.enum(["ASSET", "LIABILITY", "EQUITY", "REVENUE", "COGS", "EXPENSE"]),
  normalBalance: z.enum(["DEBIT", "CREDIT"]),
  description: z.string().trim().max(255).optional().default(""),
});

export const createUnitSchema = z.object({
  name: z.string().trim().min(1, "Nama satuan wajib diisi.").max(60),
  symbol: z.string().trim().min(1, "Simbol satuan wajib diisi.").max(20),
  description: z.string().trim().max(200).optional().default(""),
});

export const createUnitConversionSchema = z
  .object({
    fromUnitId: z.string().min(1, "Satuan asal wajib dipilih."),
    toUnitId: z.string().min(1, "Satuan tujuan wajib dipilih."),
    multiplier: z.coerce.number().positive("Faktor konversi harus lebih besar dari 0."),
  })
  .refine((d) => d.fromUnitId !== d.toUnitId, {
    message: "Satuan asal dan satuan tujuan tidak boleh sama.",
    path: ["toUnitId"],
  });

export const createTransactionCategorySchema = z.object({
  name: z.string().trim().min(2, "Nama kategori minimal 2 karakter.").max(100),
  type: z.enum([
    "SALES",
    "PURCHASE",
    "OPERATIONAL_EXPENSE",
    "PRODUCTION_EXPENSE",
    "OTHER_INCOME",
    "OWNER_EQUITY",
  ]),
  defaultAccountId: z.string().nullable().optional(),
  description: z.string().trim().max(255).optional().default(""),
});

export const createContactSchema = z.object({
  code: z.string().trim().min(2, "Kode wajib diisi.").max(30),
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(120),
  phone: z.string().trim().max(40).optional().default(""),
  email: z.string().trim().max(120).optional().default(""),
  address: z.string().trim().max(300).optional().default(""),
  notes: z.string().trim().max(300).optional().default(""),
});

export const createCashAccountSchema = z.object({
  code: z.string().trim().min(2, "Kode kas/bank wajib diisi.").max(25),
  name: z.string().trim().min(2, "Nama rekening kas/bank wajib diisi.").max(120),
  accountType: z.enum(["CASH", "BANK", "EWALLET"]),
  bankName: z.string().trim().max(80).optional().default(""),
  accountNumber: z.string().trim().max(60).optional().default(""),
  ledgerAccountId: z.string().min(1, "Akun buku besar wajib dipilih."),
});

export const createIngredientSchema = z.object({
  code: z.string().trim().min(2, "Kode bahan baku wajib diisi.").max(30),
  name: z.string().trim().min(2, "Nama bahan baku minimal 2 karakter.").max(120),
  unitId: z.string().min(1, "Satuan dasar wajib dipilih."),
  preferredSupplierId: z.string().nullable().optional(),
  minStock: z.coerce.number().min(0, "Stok minimum tidak boleh negatif.").default(0),
  notes: z.string().trim().max(300).optional().default(""),
});

export const createProductSchema = z.object({
  sku: z.string().trim().min(2, "SKU / Kode produk wajib diisi.").max(30),
  name: z.string().trim().min(2, "Nama produk/menu minimal 2 karakter.").max(120),
  categoryId: z.string().nullable().optional(),
  unitId: z.string().min(1, "Satuan produk wajib dipilih."),
  inventoryMode: z.enum(["MADE_TO_ORDER", "FINISHED_GOODS"]).default("MADE_TO_ORDER"),
  sellingPrice: z.coerce.number().min(0, "Harga jual tidak boleh negatif."),
  minStock: z.coerce.number().min(0, "Stok minimum tidak boleh negatif.").default(0),
  description: z.string().trim().max(300).optional().default(""),
});

export const saveRecipeSchema = z.object({
  productId: z.string().min(1, "Produk wajib dipilih."),
  name: z.string().trim().min(2, "Nama resep wajib diisi.").max(120),
  yieldQty: z.coerce.number().positive("Hasil produksi resep harus lebih dari 0."),
  overheadCost: z.coerce.number().min(0, "Biaya tambahan produksi tidak boleh negatif.").default(0),
  notes: z.string().trim().max(300).optional().default(""),
  items: z
    .array(
      z.object({
        ingredientId: z.string().min(1, "Bahan baku wajib dipilih."),
        quantity: z.coerce.number().positive("Takaran bahan harus lebih dari 0."),
        unitId: z.string().min(1, "Satuan takaran wajib dipilih."),
        notes: z.string().trim().max(200).optional().default(""),
      }),
    )
    .min(1, "Resep wajib memiliki minimal 1 komposisi bahan baku."),
});

export const productionBatchSchema = z.object({
  batchNumber: z.string().trim().max(40).optional(),
  productionDate: isoDateSchema,
  productId: z.string().min(1, "Produk barang jadi wajib dipilih."),
  batchMultiplier: z.coerce.number().positive("Kelipatan batch produksi harus lebih dari 0."),
  additionalOverhead: z.coerce.number().min(0, "Biaya tambahan tidak boleh negatif.").optional(),
  cashAccountId: z.string().nullable().optional(),
  notes: z.string().trim().max(300).optional().default(""),
});

export const stockAdjustmentSchema = z.object({
  adjustmentNumber: z.string().trim().max(40).optional(),
  adjustmentDate: isoDateSchema,
  itemType: z.enum(["INGREDIENT", "PRODUCT"]),
  itemId: z.string().min(1, "Bahan baku atau produk wajib dipilih."),
  adjustmentType: z.enum(["OPENING_STOCK", "INCREASE", "DECREASE"]),
  quantity: z.coerce.number().positive("Kuantitas penyesuaian harus lebih dari 0."),
  unitCost: z.coerce.number().min(0, "Harga satuan tidak boleh negatif.").optional(),
  reasonCategory: z.enum([
    "STOK_AWAL",
    "SELISIH_OPNAME",
    "BAHAN_RUSAK_BASI",
    "PENYUSUTAN_TAKARAN",
    "KOREKSI_INPUT",
  ]),
  notes: z.string().trim().min(3, "Alasan penyesuaian stok wajib diisi minimal 3 karakter.").max(300),
});

export const createSaleSchema = z.object({
  invoiceNumber: z.string().trim().max(40).optional(),
  transactionDate: isoDateSchema,
  customerId: z.string().nullable().optional(),
  paymentMethod: z.enum(["CASH", "TRANSFER", "CREDIT"]),
  cashAccountId: z.string().nullable().optional(),
  dueDate: isoDateSchema.nullable().optional(),
  discountAmount: z.coerce.number().min(0, "Diskon tidak boleh negatif.").default(0),
  taxRate: z.coerce.number().min(0, "Tarif pajak tidak boleh negatif.").max(100).default(0),
  notes: z.string().trim().max(300).optional().default(""),
  idempotencyKey: z.string().max(100).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().min(1, "Produk wajib dipilih."),
        quantity: z.coerce.number().positive("Kuantitas penjualan harus lebih dari 0."),
        unitPrice: z.coerce.number().min(0, "Harga satuan tidak boleh negatif."),
        discountAmount: z.coerce.number().min(0, "Diskon baris tidak boleh negatif.").default(0),
      }),
    )
    .min(1, "Transaksi penjualan wajib memuat minimal 1 produk."),
});

export const createPurchaseSchema = z.object({
  invoiceNumber: z.string().trim().max(40).optional(),
  supplierInvoiceRef: z.string().trim().max(60).optional().default(""),
  transactionDate: isoDateSchema,
  supplierId: z.string().nullable().optional(),
  paymentMethod: z.enum(["CASH", "TRANSFER", "CREDIT"]),
  cashAccountId: z.string().nullable().optional(),
  dueDate: isoDateSchema.nullable().optional(),
  discountAmount: z.coerce.number().min(0, "Diskon tidak boleh negatif.").default(0),
  taxRate: z.coerce.number().min(0, "Tarif pajak tidak boleh negatif.").max(100).default(0),
  notes: z.string().trim().max(300).optional().default(""),
  idempotencyKey: z.string().max(100).optional(),
  items: z
    .array(
      z.object({
        itemType: z.enum(["INGREDIENT", "PRODUCT"]).default("INGREDIENT"),
        itemId: z.string().min(1, "Item pembelian wajib dipilih."),
        purchaseUnitId: z.string().min(1, "Satuan beli wajib dipilih."),
        quantity: z.coerce.number().positive("Kuantitas beli harus lebih dari 0."),
        unitPrice: z.coerce.number().min(0, "Harga beli satuan tidak boleh negatif."),
        discountAmount: z.coerce.number().min(0, "Diskon item tidak boleh negatif.").default(0),
      }),
    )
    .min(1, "Transaksi pembelian wajib memuat minimal 1 item."),
});

export const reverseDocumentSchema = z.object({
  reason: z.string().trim().min(3, "Alasan pembatalan/retur wajib diisi minimal 3 karakter.").max(300),
  reversalDate: isoDateSchema.optional(),
  mode: z.enum(["VOIDED", "RETURNED"]).optional().default("RETURNED"),
});

export const createExpenseSchema = z.object({
  expenseNumber: z.string().trim().max(40).optional(),
  transactionDate: isoDateSchema,
  expenseKind: z.enum(["OPERATIONAL", "PRODUCTION", "ASSET_PURCHASE", "OWNER_DRAWING"]),
  categoryId: z.string().nullable().optional(),
  targetAccountId: z.string().min(1, "Akun tujuan beban/aset/prive wajib dipilih."),
  cashAccountId: z.string().min(1, "Rekening kas/bank sumber dana wajib dipilih."),
  amount: z.coerce.number().positive("Nominal pengeluaran harus lebih besar dari Rp 0."),
  description: z.string().trim().min(3, "Keterangan pengeluaran wajib diisi.").max(300),
  attachmentUrl: z.string().trim().max(500).nullable().optional(),
});

export const cashOperationSchema = z.object({
  operationType: z.enum(["CAPITAL_IN", "TRANSFER", "OTHER_INCOME", "RECONCILIATION"]),
  transactionDate: isoDateSchema,
  sourceCashAccountId: z.string().nullable().optional(),
  destinationCashAccountId: z.string().nullable().optional(),
  counterAccountId: z.string().nullable().optional(),
  amount: z.coerce.number().min(0, "Nominal tidak boleh negatif."),
  actualPhysicalBalance: z.coerce.number().optional(),
  description: z.string().trim().min(3, "Keterangan transaksi kas/bank wajib diisi.").max(300),
});

export const debtPaymentSchema = z.object({
  targetId: z.string().min(1, "Tagihan wajib dipilih."),
  paymentDate: isoDateSchema,
  cashAccountId: z.string().min(1, "Rekening kas/bank wajib dipilih."),
  amount: z.coerce.number().positive("Nominal pembayaran harus lebih dari Rp 0."),
  notes: z.string().trim().max(250).optional().default(""),
});

export const manualJournalSchema = z.object({
  entryNumber: z.string().trim().max(40).optional(),
  entryDate: isoDateSchema,
  journalType: z.enum(["GENERAL", "ADJUSTMENT"]).default("GENERAL"),
  description: z.string().trim().min(3, "Deskripsi jurnal wajib diisi.").max(300),
  lines: z
    .array(
      z.object({
        accountId: z.string().min(1, "Akun wajib dipilih."),
        description: z.string().trim().max(250).optional().default(""),
        debit: z.coerce.number().min(0, "Debit tidak boleh negatif.").default(0),
        credit: z.coerce.number().min(0, "Kredit tidak boleh negatif.").default(0),
      }),
    )
    .min(2, "Jurnal minimal terdiri dari 2 baris."),
});

export const closePeriodSchema = z.object({
  name: z.string().trim().min(3, "Nama periode akuntansi wajib diisi.").max(100),
  startDate: isoDateSchema,
  endDate: isoDateSchema,
});

export const updateSettingsSchema = z.object({
  dateFormat: z.enum(["dd/MM/yyyy", "dd MMM yyyy", "yyyy-MM-dd"]).default("dd/MM/yyyy"),
  defaultTaxRate: z.coerce.number().min(0).max(100),
  taxEnabled: z.boolean(),
  taxName: z.string().trim().min(1).max(40),
  themePreference: z.enum(["light", "dark", "system"]),
});
