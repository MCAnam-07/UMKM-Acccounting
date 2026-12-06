export const SQLITE_SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS _restore_context (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  active INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO _restore_context (id, active) VALUES (1, 0);

-- 1. users
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  password_hash TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. business_profiles
CREATE TABLE IF NOT EXISTS business_profiles (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  business_name TEXT NOT NULL,
  business_type TEXT NOT NULL DEFAULT 'KULINER',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  logo_url TEXT,
  tax_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 3. account_categories
CREATE TABLE IF NOT EXISTS account_categories (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  account_group TEXT NOT NULL CHECK (account_group IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'COGS', 'EXPENSE')),
  normal_balance TEXT NOT NULL CHECK (normal_balance IN ('DEBIT', 'CREDIT')),
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, code)
);

-- 4. accounts
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id TEXT NOT NULL REFERENCES account_categories(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  account_group TEXT NOT NULL CHECK (account_group IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'COGS', 'EXPENSE')),
  normal_balance TEXT NOT NULL CHECK (normal_balance IN ('DEBIT', 'CREDIT')),
  system_key TEXT,
  is_system INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, code)
);
CREATE INDEX IF NOT EXISTS idx_accounts_owner_group ON accounts(owner_id, account_group);

-- 5. transaction_categories
CREATE TABLE IF NOT EXISTS transaction_categories (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('SALES', 'PURCHASE', 'OPERATIONAL_EXPENSE', 'PRODUCTION_EXPENSE', 'OTHER_INCOME', 'OWNER_EQUITY')),
  default_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, name, type)
);

-- 8. units
CREATE TABLE IF NOT EXISTS units (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, symbol)
);

-- 9. unit_conversions
CREATE TABLE IF NOT EXISTS unit_conversions (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  to_unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  multiplier REAL NOT NULL CHECK (multiplier > 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, from_unit_id, to_unit_id),
  CHECK (from_unit_id <> to_unit_id)
);

-- 12. customers
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, code)
);

-- 13. suppliers
CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, code)
);

-- 6. products
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category_id TEXT REFERENCES transaction_categories(id) ON DELETE SET NULL,
  unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
  inventory_mode TEXT NOT NULL DEFAULT 'MADE_TO_ORDER' CHECK (inventory_mode IN ('MADE_TO_ORDER', 'FINISHED_GOODS')),
  selling_price REAL NOT NULL CHECK (selling_price >= 0),
  current_stock REAL NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  min_stock REAL NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  avg_cost REAL NOT NULL DEFAULT 0 CHECK (avg_cost >= 0),
  description TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, sku)
);
CREATE INDEX IF NOT EXISTS idx_products_owner_active ON products(owner_id, is_active);

-- 7. ingredients
CREATE TABLE IF NOT EXISTS ingredients (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
  preferred_supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  current_stock REAL NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  min_stock REAL NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  avg_cost REAL NOT NULL DEFAULT 0 CHECK (avg_cost >= 0),
  last_purchase_price REAL NOT NULL DEFAULT 0 CHECK (last_purchase_price >= 0),
  is_active INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, code)
);
CREATE INDEX IF NOT EXISTS idx_ingredients_owner_active ON ingredients(owner_id, is_active);

-- 10. recipes
CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL UNIQUE REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  yield_qty REAL NOT NULL DEFAULT 1 CHECK (yield_qty > 0),
  overhead_cost REAL NOT NULL DEFAULT 0 CHECK (overhead_cost >= 0),
  notes TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 11. recipe_items
CREATE TABLE IF NOT EXISTS recipe_items (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  ingredient_id TEXT NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (recipe_id, ingredient_id)
);

-- 21. cash_accounts
CREATE TABLE IF NOT EXISTS cash_accounts (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('CASH', 'BANK', 'EWALLET')),
  bank_name TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  ledger_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, code)
);

-- 29. accounting_periods
CREATE TABLE IF NOT EXISTS accounting_periods (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  closed_at TEXT,
  closing_journal_id TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (start_date <= end_date),
  UNIQUE (owner_id, start_date, end_date)
);

-- 22. journal_entries
CREATE TABLE IF NOT EXISTS journal_entries (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_number TEXT NOT NULL,
  entry_date TEXT NOT NULL,
  journal_type TEXT NOT NULL CHECK (journal_type IN ('GENERAL', 'SALES', 'PURCHASE', 'CASH_RECEIPT', 'CASH_DISBURSEMENT', 'PRODUCTION', 'ADJUSTMENT', 'CLOSING', 'REVERSAL')),
  reference_type TEXT NOT NULL DEFAULT 'MANUAL',
  reference_id TEXT,
  description TEXT NOT NULL,
  total_debit REAL NOT NULL CHECK (total_debit > 0),
  total_credit REAL NOT NULL CHECK (total_credit > 0 AND ABS(total_debit - total_credit) < 0.005),
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED', 'REVERSED')),
  reverses_entry_id TEXT REFERENCES journal_entries(id) ON DELETE RESTRICT,
  reversed_by_id TEXT REFERENCES journal_entries(id) ON DELETE RESTRICT,
  idempotency_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, entry_number),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_journal_entries_owner_date ON journal_entries(owner_id, entry_date DESC);

-- 23. journal_lines
CREATE TABLE IF NOT EXISTS journal_lines (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  line_order INTEGER NOT NULL DEFAULT 1,
  description TEXT NOT NULL DEFAULT '',
  debit REAL NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit REAL NOT NULL DEFAULT 0 CHECK (credit >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);
CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON journal_lines(journal_entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines(owner_id, account_id);

-- Immutability triggers for posted journals & journal lines
CREATE TRIGGER IF NOT EXISTS trg_prevent_journal_delete
BEFORE DELETE ON journal_entries
WHEN (SELECT active FROM _restore_context WHERE id = 1) = 0
BEGIN
  SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: Jurnal yang sudah diposting tidak dapat dihapus secara langsung. Gunakan Jurnal Pembalik (Reversal).');
END;

CREATE TRIGGER IF NOT EXISTS trg_prevent_journal_amount_mutation
BEFORE UPDATE ON journal_entries
WHEN (SELECT active FROM _restore_context WHERE id = 1) = 0
  AND (OLD.total_debit <> NEW.total_debit OR OLD.total_credit <> NEW.total_credit OR OLD.entry_date <> NEW.entry_date)
BEGIN
  SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: Nilai dan tanggal jurnal yang sudah diposting tidak dapat diubah secara langsung.');
END;

CREATE TRIGGER IF NOT EXISTS trg_prevent_journal_line_update
BEFORE UPDATE ON journal_lines
WHEN (SELECT active FROM _restore_context WHERE id = 1) = 0
BEGIN
  SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: Baris jurnal yang sudah diposting bersifat permanen.');
END;

CREATE TRIGGER IF NOT EXISTS trg_prevent_journal_line_delete
BEFORE DELETE ON journal_lines
WHEN (SELECT active FROM _restore_context WHERE id = 1) = 0
BEGIN
  SELECT RAISE(ABORT, 'IMMUTABLE_RECORD: Baris jurnal yang sudah diposting tidak dapat dihapus.');
END;

-- 14. sales
CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  transaction_date TEXT NOT NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH', 'TRANSFER', 'CREDIT')),
  cash_account_id TEXT REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  due_date TEXT,
  subtotal REAL NOT NULL CHECK (subtotal >= 0),
  discount_amount REAL NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_rate REAL NOT NULL DEFAULT 0 CHECK (tax_rate >= 0),
  tax_amount REAL NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount REAL NOT NULL CHECK (total_amount >= 0),
  total_cogs REAL NOT NULL DEFAULT 0 CHECK (total_cogs >= 0),
  status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'VOIDED', 'RETURNED')),
  journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  reversal_journal_id TEXT REFERENCES journal_entries(id) ON DELETE RESTRICT,
  notes TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, invoice_number),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_sales_owner_date ON sales(owner_id, transaction_date DESC);

-- 15. sale_items
CREATE TABLE IF NOT EXISTS sale_items (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name_snapshot TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_price REAL NOT NULL CHECK (unit_price >= 0),
  discount_amount REAL NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  line_subtotal REAL NOT NULL CHECK (line_subtotal >= 0),
  unit_cogs REAL NOT NULL DEFAULT 0 CHECK (unit_cogs >= 0),
  line_cogs REAL NOT NULL DEFAULT 0 CHECK (line_cogs >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);

-- 16. purchases
CREATE TABLE IF NOT EXISTS purchases (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  supplier_invoice_ref TEXT NOT NULL DEFAULT '',
  transaction_date TEXT NOT NULL,
  supplier_id TEXT REFERENCES suppliers(id) ON DELETE SET NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH', 'TRANSFER', 'CREDIT')),
  cash_account_id TEXT REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  due_date TEXT,
  subtotal REAL NOT NULL CHECK (subtotal >= 0),
  discount_amount REAL NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_rate REAL NOT NULL DEFAULT 0 CHECK (tax_rate >= 0),
  tax_amount REAL NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount REAL NOT NULL CHECK (total_amount >= 0),
  status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'VOIDED', 'RETURNED')),
  journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  reversal_journal_id TEXT REFERENCES journal_entries(id) ON DELETE RESTRICT,
  notes TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, invoice_number),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_purchases_owner_date ON purchases(owner_id, transaction_date DESC);

-- 17. purchase_items
CREATE TABLE IF NOT EXISTS purchase_items (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purchase_id TEXT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL DEFAULT 'INGREDIENT' CHECK (item_type IN ('INGREDIENT', 'PRODUCT')),
  ingredient_id TEXT REFERENCES ingredients(id) ON DELETE RESTRICT,
  product_id TEXT REFERENCES products(id) ON DELETE RESTRICT,
  item_name_snapshot TEXT NOT NULL,
  purchase_unit_id TEXT NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
  quantity REAL NOT NULL CHECK (quantity > 0),
  conversion_factor REAL NOT NULL DEFAULT 1 CHECK (conversion_factor > 0),
  base_quantity REAL NOT NULL CHECK (base_quantity > 0),
  unit_price REAL NOT NULL CHECK (unit_price >= 0),
  discount_amount REAL NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  net_subtotal REAL NOT NULL CHECK (net_subtotal >= 0),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (item_type = 'INGREDIENT' AND ingredient_id IS NOT NULL AND product_id IS NULL) OR
    (item_type = 'PRODUCT' AND product_id IS NOT NULL AND ingredient_id IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase ON purchase_items(purchase_id);

-- 18. expenses
CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expense_number TEXT NOT NULL,
  transaction_date TEXT NOT NULL,
  expense_kind TEXT NOT NULL CHECK (expense_kind IN ('OPERATIONAL', 'PRODUCTION', 'ASSET_PURCHASE', 'OWNER_DRAWING')),
  category_id TEXT REFERENCES transaction_categories(id) ON DELETE SET NULL,
  target_account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  cash_account_id TEXT NOT NULL REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  amount REAL NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL,
  attachment_url TEXT,
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED', 'VOIDED')),
  journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  reversal_journal_id TEXT REFERENCES journal_entries(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, expense_number)
);

-- 19. inventory_movements
CREATE TABLE IF NOT EXISTS inventory_movements (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movement_date TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('INGREDIENT', 'PRODUCT')),
  ingredient_id TEXT REFERENCES ingredients(id) ON DELETE RESTRICT,
  product_id TEXT REFERENCES products(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('IN', 'OUT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT')),
  reference_type TEXT NOT NULL CHECK (reference_type IN ('PURCHASE', 'PURCHASE_RETURN', 'SALE', 'SALE_RETURN', 'PRODUCTION', 'STOCK_ADJUSTMENT')),
  reference_id TEXT NOT NULL,
  reference_number TEXT NOT NULL,
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_cost REAL NOT NULL CHECK (unit_cost >= 0),
  total_cost REAL NOT NULL CHECK (total_cost >= 0),
  qty_before REAL NOT NULL,
  qty_after REAL NOT NULL CHECK (qty_after >= 0),
  avg_cost_before REAL NOT NULL,
  avg_cost_after REAL NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (
    (item_type = 'INGREDIENT' AND ingredient_id IS NOT NULL AND product_id IS NULL) OR
    (item_type = 'PRODUCT' AND product_id IS NOT NULL AND ingredient_id IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_inv_movements_owner_date ON inventory_movements(owner_id, movement_date DESC, created_at DESC);

-- 20. production_batches
CREATE TABLE IF NOT EXISTS production_batches (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  batch_number TEXT NOT NULL,
  production_date TEXT NOT NULL,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE RESTRICT,
  batch_multiplier REAL NOT NULL CHECK (batch_multiplier > 0),
  output_quantity REAL NOT NULL CHECK (output_quantity > 0),
  material_cost REAL NOT NULL CHECK (material_cost >= 0),
  overhead_cost REAL NOT NULL DEFAULT 0 CHECK (overhead_cost >= 0),
  total_cost REAL NOT NULL CHECK (total_cost >= 0),
  unit_cost REAL NOT NULL CHECK (unit_cost >= 0),
  cash_account_id TEXT REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, batch_number)
);

-- 24. receivables
CREATE TABLE IF NOT EXISTS receivables (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sale_id TEXT NOT NULL UNIQUE REFERENCES sales(id) ON DELETE CASCADE,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL,
  transaction_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  principal_amount REAL NOT NULL CHECK (principal_amount > 0),
  paid_amount REAL NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  remaining_amount REAL NOT NULL CHECK (remaining_amount >= 0),
  status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID', 'PARTIAL', 'PAID', 'VOIDED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_receivables_owner_status ON receivables(owner_id, status, due_date);

-- 25. receivable_payments
CREATE TABLE IF NOT EXISTS receivable_payments (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receivable_id TEXT NOT NULL REFERENCES receivables(id) ON DELETE CASCADE,
  payment_number TEXT NOT NULL,
  payment_date TEXT NOT NULL,
  cash_account_id TEXT NOT NULL REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  amount REAL NOT NULL CHECK (amount > 0),
  journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, payment_number)
);

-- 26. payables
CREATE TABLE IF NOT EXISTS payables (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purchase_id TEXT NOT NULL UNIQUE REFERENCES purchases(id) ON DELETE CASCADE,
  supplier_id TEXT NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL,
  transaction_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  principal_amount REAL NOT NULL CHECK (principal_amount > 0),
  paid_amount REAL NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  remaining_amount REAL NOT NULL CHECK (remaining_amount >= 0),
  status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID', 'PARTIAL', 'PAID', 'VOIDED')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_payables_owner_status ON payables(owner_id, status, due_date);

-- 27. payable_payments
CREATE TABLE IF NOT EXISTS payable_payments (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  payable_id TEXT NOT NULL REFERENCES payables(id) ON DELETE CASCADE,
  payment_number TEXT NOT NULL,
  payment_date TEXT NOT NULL,
  cash_account_id TEXT NOT NULL REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  amount REAL NOT NULL CHECK (amount > 0),
  journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, payment_number)
);

-- 28. stock_adjustments
CREATE TABLE IF NOT EXISTS stock_adjustments (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  adjustment_number TEXT NOT NULL,
  adjustment_date TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('INGREDIENT', 'PRODUCT')),
  ingredient_id TEXT REFERENCES ingredients(id) ON DELETE RESTRICT,
  product_id TEXT REFERENCES products(id) ON DELETE RESTRICT,
  adjustment_type TEXT NOT NULL CHECK (adjustment_type IN ('OPENING_STOCK', 'INCREASE', 'DECREASE')),
  quantity REAL NOT NULL CHECK (quantity > 0),
  unit_cost REAL NOT NULL CHECK (unit_cost >= 0),
  total_value REAL NOT NULL CHECK (total_value >= 0),
  reason_category TEXT NOT NULL CHECK (reason_category IN ('STOK_AWAL', 'SELISIH_OPNAME', 'BAHAN_RUSAK_BASI', 'PENYUSUTAN_TAKARAN', 'KOREKSI_INPUT')),
  notes TEXT NOT NULL,
  journal_entry_id TEXT NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (owner_id, adjustment_number)
);

-- 30. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_owner_created ON audit_logs(owner_id, created_at DESC);

-- 31. app_settings
CREATE TABLE IF NOT EXISTS app_settings (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  date_format TEXT NOT NULL DEFAULT 'dd/MM/yyyy',
  default_tax_rate REAL NOT NULL DEFAULT 0 CHECK (default_tax_rate >= 0),
  tax_enabled INTEGER NOT NULL DEFAULT 0,
  tax_name TEXT NOT NULL DEFAULT 'PB1 / PPN',
  inventory_valuation_method TEXT NOT NULL DEFAULT 'MOVING_WEIGHTED_AVERAGE' CHECK (inventory_valuation_method IN ('MOVING_WEIGHTED_AVERAGE')),
  theme_preference TEXT NOT NULL DEFAULT 'system' CHECK (theme_preference IN ('light', 'dark', 'system')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;
