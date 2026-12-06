-- ============================================================================
-- UMKM Accounting — SKRIP SETUP LENGKAP SUPABASE (Idempotent All-in-One)
-- Salin & Jalankan seluruh isi file ini pada menu SQL Editor di Supabase Dashboard
-- Developed by Muhammad Choirul Anam (GitHub: MCAnam-07)
-- ============================================================================

-- ============================================================================
-- UMKM Accounting — PostgreSQL Initial Schema Migration (31 Core Tables)
-- Developed by Muhammad Choirul Anam (GitHub: MCAnam-07)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper function for updated_at timestamps
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. users
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  password_hash TEXT, -- Used only in standalone mode; NULL when managed by Supabase auth.users
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. business_profiles
CREATE TABLE IF NOT EXISTS business_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  business_name TEXT NOT NULL,
  business_type TEXT NOT NULL DEFAULT 'KULINER',
  address TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  logo_url TEXT,
  tax_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. account_categories
CREATE TABLE IF NOT EXISTS account_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  account_group TEXT NOT NULL CHECK (account_group IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'COGS', 'EXPENSE')),
  normal_balance TEXT NOT NULL CHECK (normal_balance IN ('DEBIT', 'CREDIT')),
  display_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, code)
);

-- 4. accounts (Chart of Accounts)
CREATE TABLE IF NOT EXISTS accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES account_categories(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  account_group TEXT NOT NULL CHECK (account_group IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'COGS', 'EXPENSE')),
  normal_balance TEXT NOT NULL CHECK (normal_balance IN ('DEBIT', 'CREDIT')),
  system_key TEXT, -- e.g. CASH, BANK, AR, INV_RAW, INV_FG, AP, TAX_PAYABLE, EQUITY_CAPITAL, EQUITY_DRAWING, SALES_REV, SALES_RETURN, SALES_DISCOUNT, COGS, INV_VARIANCE
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, code)
);
CREATE INDEX IF NOT EXISTS idx_accounts_owner_group ON accounts(owner_id, account_group);

-- 5. transaction_categories
CREATE TABLE IF NOT EXISTS transaction_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('SALES', 'PURCHASE', 'OPERATIONAL_EXPENSE', 'PRODUCTION_EXPENSE', 'OTHER_INCOME', 'OWNER_EQUITY')),
  default_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, name, type)
);

-- 8. units (Created before products & ingredients for FK reference)
CREATE TABLE IF NOT EXISTS units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, symbol)
);

-- 9. unit_conversions
CREATE TABLE IF NOT EXISTS unit_conversions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  to_unit_id UUID NOT NULL REFERENCES units(id) ON DELETE CASCADE,
  multiplier NUMERIC(20, 6) NOT NULL CHECK (multiplier > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, from_unit_id, to_unit_id),
  CHECK (from_unit_id <> to_unit_id)
);

-- 12. customers
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, code)
);

-- 13. suppliers
CREATE TABLE IF NOT EXISTS suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, code)
);

-- 6. products
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  name TEXT NOT NULL,
  category_id UUID REFERENCES transaction_categories(id) ON DELETE SET NULL,
  unit_id UUID NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
  inventory_mode TEXT NOT NULL DEFAULT 'MADE_TO_ORDER' CHECK (inventory_mode IN ('MADE_TO_ORDER', 'FINISHED_GOODS')),
  selling_price NUMERIC(20, 2) NOT NULL CHECK (selling_price >= 0),
  current_stock NUMERIC(20, 4) NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  min_stock NUMERIC(20, 4) NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  avg_cost NUMERIC(20, 4) NOT NULL DEFAULT 0 CHECK (avg_cost >= 0),
  description TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, sku)
);
CREATE INDEX IF NOT EXISTS idx_products_owner_active ON products(owner_id, is_active);

-- 7. ingredients
CREATE TABLE IF NOT EXISTS ingredients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  unit_id UUID NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
  preferred_supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  current_stock NUMERIC(20, 4) NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  min_stock NUMERIC(20, 4) NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  avg_cost NUMERIC(20, 4) NOT NULL DEFAULT 0 CHECK (avg_cost >= 0),
  last_purchase_price NUMERIC(20, 4) NOT NULL DEFAULT 0 CHECK (last_purchase_price >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, code)
);
CREATE INDEX IF NOT EXISTS idx_ingredients_owner_active ON ingredients(owner_id, is_active);

-- 10. recipes
CREATE TABLE IF NOT EXISTS recipes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL UNIQUE REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  yield_qty NUMERIC(20, 4) NOT NULL DEFAULT 1 CHECK (yield_qty > 0),
  overhead_cost NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (overhead_cost >= 0),
  notes TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. recipe_items
CREATE TABLE IF NOT EXISTS recipe_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  ingredient_id UUID NOT NULL REFERENCES ingredients(id) ON DELETE RESTRICT,
  quantity NUMERIC(20, 4) NOT NULL CHECK (quantity > 0),
  unit_id UUID NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (recipe_id, ingredient_id)
);

-- 21. cash_accounts
CREATE TABLE IF NOT EXISTS cash_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  account_type TEXT NOT NULL CHECK (account_type IN ('CASH', 'BANK', 'EWALLET')),
  bank_name TEXT NOT NULL DEFAULT '',
  account_number TEXT NOT NULL DEFAULT '',
  ledger_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, code)
);

-- 29. accounting_periods
CREATE TABLE IF NOT EXISTS accounting_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  closed_at TIMESTAMPTZ,
  closing_journal_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (start_date <= end_date),
  UNIQUE (owner_id, start_date, end_date)
);

-- 22. journal_entries
CREATE TABLE IF NOT EXISTS journal_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_number TEXT NOT NULL,
  entry_date DATE NOT NULL,
  journal_type TEXT NOT NULL CHECK (journal_type IN ('GENERAL', 'SALES', 'PURCHASE', 'CASH_RECEIPT', 'CASH_DISBURSEMENT', 'PRODUCTION', 'ADJUSTMENT', 'CLOSING', 'REVERSAL')),
  reference_type TEXT NOT NULL DEFAULT 'MANUAL',
  reference_id UUID,
  description TEXT NOT NULL,
  total_debit NUMERIC(20, 2) NOT NULL CHECK (total_debit > 0),
  total_credit NUMERIC(20, 2) NOT NULL CHECK (total_credit > 0 AND total_debit = total_credit),
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED', 'REVERSED')),
  reverses_entry_id UUID REFERENCES journal_entries(id) ON DELETE RESTRICT,
  reversed_by_id UUID REFERENCES journal_entries(id) ON DELETE RESTRICT,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, entry_number),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_journal_entries_owner_date ON journal_entries(owner_id, entry_date DESC);

-- 23. journal_lines
CREATE TABLE IF NOT EXISTS journal_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  line_order INT NOT NULL DEFAULT 1,
  description TEXT NOT NULL DEFAULT '',
  debit NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);
CREATE INDEX IF NOT EXISTS idx_journal_lines_entry ON journal_lines(journal_entry_id);
CREATE INDEX IF NOT EXISTS idx_journal_lines_account ON journal_lines(owner_id, account_id);

-- 14. sales
CREATE TABLE IF NOT EXISTS sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  transaction_date DATE NOT NULL,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH', 'TRANSFER', 'CREDIT')),
  cash_account_id UUID REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  due_date DATE,
  subtotal NUMERIC(20, 2) NOT NULL CHECK (subtotal >= 0),
  discount_amount NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_rate NUMERIC(8, 4) NOT NULL DEFAULT 0 CHECK (tax_rate >= 0),
  tax_amount NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount NUMERIC(20, 2) NOT NULL CHECK (total_amount >= 0),
  total_cogs NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (total_cogs >= 0),
  status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'VOIDED', 'RETURNED')),
  journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  reversal_journal_id UUID REFERENCES journal_entries(id) ON DELETE RESTRICT,
  notes TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, invoice_number),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_sales_owner_date ON sales(owner_id, transaction_date DESC);

-- 15. sale_items
CREATE TABLE IF NOT EXISTS sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sale_id UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  product_name_snapshot TEXT NOT NULL,
  quantity NUMERIC(20, 4) NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(20, 2) NOT NULL CHECK (unit_price >= 0),
  discount_amount NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  line_subtotal NUMERIC(20, 2) NOT NULL CHECK (line_subtotal >= 0),
  unit_cogs NUMERIC(20, 4) NOT NULL DEFAULT 0 CHECK (unit_cogs >= 0),
  line_cogs NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (line_cogs >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);

-- 16. purchases
CREATE TABLE IF NOT EXISTS purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invoice_number TEXT NOT NULL,
  supplier_invoice_ref TEXT NOT NULL DEFAULT '',
  transaction_date DATE NOT NULL,
  supplier_id UUID REFERENCES suppliers(id) ON DELETE SET NULL,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('CASH', 'TRANSFER', 'CREDIT')),
  cash_account_id UUID REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  due_date DATE,
  subtotal NUMERIC(20, 2) NOT NULL CHECK (subtotal >= 0),
  discount_amount NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_rate NUMERIC(8, 4) NOT NULL DEFAULT 0 CHECK (tax_rate >= 0),
  tax_amount NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  total_amount NUMERIC(20, 2) NOT NULL CHECK (total_amount >= 0),
  status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'VOIDED', 'RETURNED')),
  journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  reversal_journal_id UUID REFERENCES journal_entries(id) ON DELETE RESTRICT,
  notes TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, invoice_number),
  UNIQUE (owner_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_purchases_owner_date ON purchases(owner_id, transaction_date DESC);

-- 17. purchase_items
CREATE TABLE IF NOT EXISTS purchase_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purchase_id UUID NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL DEFAULT 'INGREDIENT' CHECK (item_type IN ('INGREDIENT', 'PRODUCT')),
  ingredient_id UUID REFERENCES ingredients(id) ON DELETE RESTRICT,
  product_id UUID REFERENCES products(id) ON DELETE RESTRICT,
  item_name_snapshot TEXT NOT NULL,
  purchase_unit_id UUID NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
  quantity NUMERIC(20, 4) NOT NULL CHECK (quantity > 0),
  conversion_factor NUMERIC(20, 6) NOT NULL DEFAULT 1 CHECK (conversion_factor > 0),
  base_quantity NUMERIC(20, 4) NOT NULL CHECK (base_quantity > 0),
  unit_price NUMERIC(20, 4) NOT NULL CHECK (unit_price >= 0),
  discount_amount NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  net_subtotal NUMERIC(20, 2) NOT NULL CHECK (net_subtotal >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (item_type = 'INGREDIENT' AND ingredient_id IS NOT NULL AND product_id IS NULL) OR
    (item_type = 'PRODUCT' AND product_id IS NOT NULL AND ingredient_id IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_purchase_items_purchase ON purchase_items(purchase_id);

-- 18. expenses
CREATE TABLE IF NOT EXISTS expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expense_number TEXT NOT NULL,
  transaction_date DATE NOT NULL,
  expense_kind TEXT NOT NULL CHECK (expense_kind IN ('OPERATIONAL', 'PRODUCTION', 'ASSET_PURCHASE', 'OWNER_DRAWING')),
  category_id UUID REFERENCES transaction_categories(id) ON DELETE SET NULL,
  target_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  cash_account_id UUID NOT NULL REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  amount NUMERIC(20, 2) NOT NULL CHECK (amount > 0),
  description TEXT NOT NULL,
  attachment_url TEXT,
  status TEXT NOT NULL DEFAULT 'POSTED' CHECK (status IN ('POSTED', 'VOIDED')),
  journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  reversal_journal_id UUID REFERENCES journal_entries(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, expense_number)
);

-- 19. inventory_movements
CREATE TABLE IF NOT EXISTS inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movement_date DATE NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('INGREDIENT', 'PRODUCT')),
  ingredient_id UUID REFERENCES ingredients(id) ON DELETE RESTRICT,
  product_id UUID REFERENCES products(id) ON DELETE RESTRICT,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('IN', 'OUT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT')),
  reference_type TEXT NOT NULL CHECK (reference_type IN ('PURCHASE', 'PURCHASE_RETURN', 'SALE', 'SALE_RETURN', 'PRODUCTION', 'STOCK_ADJUSTMENT')),
  reference_id UUID NOT NULL,
  reference_number TEXT NOT NULL,
  quantity NUMERIC(20, 4) NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(20, 4) NOT NULL CHECK (unit_cost >= 0),
  total_cost NUMERIC(20, 2) NOT NULL CHECK (total_cost >= 0),
  qty_before NUMERIC(20, 4) NOT NULL,
  qty_after NUMERIC(20, 4) NOT NULL CHECK (qty_after >= 0),
  avg_cost_before NUMERIC(20, 4) NOT NULL,
  avg_cost_after NUMERIC(20, 4) NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (
    (item_type = 'INGREDIENT' AND ingredient_id IS NOT NULL AND product_id IS NULL) OR
    (item_type = 'PRODUCT' AND product_id IS NOT NULL AND ingredient_id IS NULL)
  )
);
CREATE INDEX IF NOT EXISTS idx_inv_movements_owner_date ON inventory_movements(owner_id, movement_date DESC, created_at DESC);

-- 20. production_batches
CREATE TABLE IF NOT EXISTS production_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  batch_number TEXT NOT NULL,
  production_date DATE NOT NULL,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE RESTRICT,
  batch_multiplier NUMERIC(20, 4) NOT NULL CHECK (batch_multiplier > 0),
  output_quantity NUMERIC(20, 4) NOT NULL CHECK (output_quantity > 0),
  material_cost NUMERIC(20, 2) NOT NULL CHECK (material_cost >= 0),
  overhead_cost NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (overhead_cost >= 0),
  total_cost NUMERIC(20, 2) NOT NULL CHECK (total_cost >= 0),
  unit_cost NUMERIC(20, 4) NOT NULL CHECK (unit_cost >= 0),
  cash_account_id UUID REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, batch_number)
);

-- 24. receivables
CREATE TABLE IF NOT EXISTS receivables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sale_id UUID NOT NULL UNIQUE REFERENCES sales(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL,
  transaction_date DATE NOT NULL,
  due_date DATE NOT NULL,
  principal_amount NUMERIC(20, 2) NOT NULL CHECK (principal_amount > 0),
  paid_amount NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  remaining_amount NUMERIC(20, 2) NOT NULL CHECK (remaining_amount >= 0),
  status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID', 'PARTIAL', 'PAID', 'VOIDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_receivables_owner_status ON receivables(owner_id, status, due_date);

-- 25. receivable_payments
CREATE TABLE IF NOT EXISTS receivable_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receivable_id UUID NOT NULL REFERENCES receivables(id) ON DELETE CASCADE,
  payment_number TEXT NOT NULL,
  payment_date DATE NOT NULL,
  cash_account_id UUID NOT NULL REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  amount NUMERIC(20, 2) NOT NULL CHECK (amount > 0),
  journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, payment_number)
);

-- 26. payables
CREATE TABLE IF NOT EXISTS payables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purchase_id UUID NOT NULL UNIQUE REFERENCES purchases(id) ON DELETE CASCADE,
  supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  invoice_number TEXT NOT NULL,
  transaction_date DATE NOT NULL,
  due_date DATE NOT NULL,
  principal_amount NUMERIC(20, 2) NOT NULL CHECK (principal_amount > 0),
  paid_amount NUMERIC(20, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  remaining_amount NUMERIC(20, 2) NOT NULL CHECK (remaining_amount >= 0),
  status TEXT NOT NULL DEFAULT 'UNPAID' CHECK (status IN ('UNPAID', 'PARTIAL', 'PAID', 'VOIDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payables_owner_status ON payables(owner_id, status, due_date);

-- 27. payable_payments
CREATE TABLE IF NOT EXISTS payable_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  payable_id UUID NOT NULL REFERENCES payables(id) ON DELETE CASCADE,
  payment_number TEXT NOT NULL,
  payment_date DATE NOT NULL,
  cash_account_id UUID NOT NULL REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  amount NUMERIC(20, 2) NOT NULL CHECK (amount > 0),
  journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, payment_number)
);

-- 28. stock_adjustments
CREATE TABLE IF NOT EXISTS stock_adjustments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  adjustment_number TEXT NOT NULL,
  adjustment_date DATE NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('INGREDIENT', 'PRODUCT')),
  ingredient_id UUID REFERENCES ingredients(id) ON DELETE RESTRICT,
  product_id UUID REFERENCES products(id) ON DELETE RESTRICT,
  adjustment_type TEXT NOT NULL CHECK (adjustment_type IN ('OPENING_STOCK', 'INCREASE', 'DECREASE')),
  quantity NUMERIC(20, 4) NOT NULL CHECK (quantity > 0),
  unit_cost NUMERIC(20, 4) NOT NULL CHECK (unit_cost >= 0),
  total_value NUMERIC(20, 2) NOT NULL CHECK (total_value >= 0),
  reason_category TEXT NOT NULL CHECK (reason_category IN ('STOK_AWAL', 'SELISIH_OPNAME', 'BAHAN_RUSAK_BASI', 'PENYUSUTAN_TAKARAN', 'KOREKSI_INPUT')),
  notes TEXT NOT NULL,
  journal_entry_id UUID NOT NULL REFERENCES journal_entries(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_id, adjustment_number)
);

-- 30. audit_logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_owner_created ON audit_logs(owner_id, created_at DESC);

-- 31. app_settings
CREATE TABLE IF NOT EXISTS app_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  currency_code TEXT NOT NULL DEFAULT 'IDR',
  date_format TEXT NOT NULL DEFAULT 'dd/MM/yyyy',
  default_tax_rate NUMERIC(8, 4) NOT NULL DEFAULT 0 CHECK (default_tax_rate >= 0),
  tax_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  tax_name TEXT NOT NULL DEFAULT 'PPN / PB1',
  inventory_valuation_method TEXT NOT NULL DEFAULT 'MOVING_WEIGHTED_AVERAGE' CHECK (inventory_valuation_method IN ('MOVING_WEIGHTED_AVERAGE')),
  theme_preference TEXT NOT NULL DEFAULT 'system' CHECK (theme_preference IN ('light', 'dark', 'system')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- ============================================================================
-- UMKM Accounting — Row Level Security (RLS) & Double-Entry Integrity Triggers
-- Developed by Muhammad Choirul Anam (GitHub: MCAnam-07)
-- ============================================================================

-- 1. Enable RLS on all 31 tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE transaction_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE units ENABLE ROW LEVEL SECURITY;
ALTER TABLE unit_conversions ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipes ENABLE ROW LEVEL SECURITY;
ALTER TABLE recipe_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE production_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE receivables ENABLE ROW LEVEL SECURITY;
ALTER TABLE receivable_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payables ENABLE ROW LEVEL SECURITY;
ALTER TABLE payable_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

-- 2. Strict Owner Isolation Policies (users table checks id = auth.uid(), all others check owner_id = auth.uid())
DROP POLICY IF EXISTS users_self_policy ON users;
CREATE POLICY users_self_policy ON users
  FOR ALL USING (id = auth.uid()) WITH CHECK (id = auth.uid());

DO $$
DECLARE
  tbl TEXT;
  tenant_tables TEXT[] := ARRAY[
    'business_profiles', 'account_categories', 'accounts', 'transaction_categories',
    'units', 'unit_conversions', 'customers', 'suppliers', 'products', 'ingredients',
    'recipes', 'recipe_items', 'cash_accounts', 'accounting_periods', 'journal_entries',
    'journal_lines', 'sales', 'sale_items', 'purchases', 'purchase_items', 'expenses',
    'inventory_movements', 'production_batches', 'receivables', 'receivable_payments',
    'payables', 'payable_payments', 'stock_adjustments', 'audit_logs', 'app_settings'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %1$I ON %2$I; CREATE POLICY %1$I ON %2$I FOR ALL USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());',
      tbl || '_owner_isolation',
      tbl
    );
  END LOOP;
END $$;

-- 3. Deferred Constraint Trigger: Enforce Double-Entry Balance (SUM(debit) = SUM(credit))
CREATE OR REPLACE FUNCTION verify_journal_entry_balance()
RETURNS TRIGGER AS $$
DECLARE
  v_entry_id UUID;
  v_sum_debit NUMERIC(20, 2);
  v_sum_credit NUMERIC(20, 2);
  v_line_count INT;
  v_header_debit NUMERIC(20, 2);
  v_header_credit NUMERIC(20, 2);
BEGIN
  v_entry_id := COALESCE(NEW.journal_entry_id, OLD.journal_entry_id);

  SELECT total_debit, total_credit
    INTO v_header_debit, v_header_credit
    FROM journal_entries
   WHERE id = v_entry_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*)
    INTO v_sum_debit, v_sum_credit, v_line_count
    FROM journal_lines
   WHERE journal_entry_id = v_entry_id;

  IF v_line_count < 2 THEN
    RAISE EXCEPTION 'Jurnal akuntansi harus memiliki minimal 2 baris (debit dan kredit).';
  END IF;

  IF v_sum_debit <> v_sum_credit THEN
    RAISE EXCEPTION 'Jurnal tidak seimbang: Total Debit (%) tidak sama dengan Total Kredit (%).', v_sum_debit, v_sum_credit;
  END IF;

  IF v_sum_debit <> v_header_debit OR v_sum_credit <> v_header_credit THEN
    RAISE EXCEPTION 'Header jurnal (%) tidak cocok dengan penjumlahan baris jurnal (%).', v_header_debit, v_sum_debit;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_verify_journal_lines_balance ON journal_lines;
CREATE CONSTRAINT TRIGGER trg_verify_journal_lines_balance
AFTER INSERT OR UPDATE OR DELETE ON journal_lines
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION verify_journal_entry_balance();

-- 4. Immutability Trigger: Posted Journal Entries Cannot Be Deleted; Only Status -> REVERSED Allowed
CREATE OR REPLACE FUNCTION protect_posted_journal_entries()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Jurnal yang telah diposting tidak dapat dihapus secara langsung. Gunakan mekanisme Jurnal Pembalik (Reversal).';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.total_debit <> NEW.total_debit OR OLD.total_credit <> NEW.total_credit OR OLD.entry_date <> NEW.entry_date THEN
      RAISE EXCEPTION 'Nilai dan tanggal jurnal yang telah diposting tidak boleh diubah secara langsung.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_posted_journals ON journal_entries;
CREATE TRIGGER trg_protect_posted_journals
BEFORE UPDATE OR DELETE ON journal_entries
FOR EACH ROW EXECUTE FUNCTION protect_posted_journal_entries();

CREATE OR REPLACE FUNCTION protect_posted_journal_lines()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Baris jurnal yang telah diposting bersifat permanen. Gunakan Jurnal Pembalik (Reversal) untuk koreksi.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_posted_journal_lines ON journal_lines;
CREATE TRIGGER trg_protect_posted_journal_lines
BEFORE UPDATE OR DELETE ON journal_lines
FOR EACH ROW EXECUTE FUNCTION protect_posted_journal_lines();


-- ============================================================================
-- UMKM Accounting — Supabase Cloud Atomic Workspace & Mutation RPCs
-- Developed by Muhammad Choirul Anam (GitHub: MCAnam-07)
-- ============================================================================

-- Allow transaction-local restore flag (app.restore_active = '1') for validated JSON backup restore
CREATE OR REPLACE FUNCTION protect_posted_journal_entries()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('app.restore_active', true) = '1' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Jurnal yang telah diposting tidak dapat dihapus secara langsung. Gunakan mekanisme Jurnal Pembalik (Reversal).';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.total_debit <> NEW.total_debit OR OLD.total_credit <> NEW.total_credit OR OLD.entry_date <> NEW.entry_date THEN
      RAISE EXCEPTION 'Nilai dan tanggal jurnal yang telah diposting tidak boleh diubah secara langsung.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION protect_posted_journal_lines()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('app.restore_active', true) = '1' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Baris jurnal yang telah diposting bersifat permanen. Gunakan Jurnal Pembalik (Reversal) untuk koreksi.';
END;
$$ LANGUAGE plpgsql;

-- 1. Single-roundtrip workspace loader (enforces auth.uid() & RLS)
CREATE OR REPLACE FUNCTION public.get_owner_workspace()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_result JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Sesi autentikasi Supabase tidak ditemukan.';
  END IF;

  SELECT jsonb_build_object(
    'users', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM users WHERE id = v_uid) t), '[]'::jsonb),
    'business_profiles', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM business_profiles WHERE owner_id = v_uid) t), '[]'::jsonb),
    'app_settings', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM app_settings WHERE owner_id = v_uid) t), '[]'::jsonb),
    'account_categories', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM account_categories WHERE owner_id = v_uid) t), '[]'::jsonb),
    'accounts', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM accounts WHERE owner_id = v_uid) t), '[]'::jsonb),
    'transaction_categories', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM transaction_categories WHERE owner_id = v_uid) t), '[]'::jsonb),
    'units', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM units WHERE owner_id = v_uid) t), '[]'::jsonb),
    'unit_conversions', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM unit_conversions WHERE owner_id = v_uid) t), '[]'::jsonb),
    'customers', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM customers WHERE owner_id = v_uid) t), '[]'::jsonb),
    'suppliers', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM suppliers WHERE owner_id = v_uid) t), '[]'::jsonb),
    'products', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM products WHERE owner_id = v_uid) t), '[]'::jsonb),
    'ingredients', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM ingredients WHERE owner_id = v_uid) t), '[]'::jsonb),
    'recipes', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM recipes WHERE owner_id = v_uid) t), '[]'::jsonb),
    'recipe_items', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM recipe_items WHERE owner_id = v_uid) t), '[]'::jsonb),
    'cash_accounts', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM cash_accounts WHERE owner_id = v_uid) t), '[]'::jsonb),
    'accounting_periods', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM accounting_periods WHERE owner_id = v_uid) t), '[]'::jsonb),
    'journal_entries', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM journal_entries WHERE owner_id = v_uid) t), '[]'::jsonb),
    'journal_lines', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM journal_lines WHERE owner_id = v_uid) t), '[]'::jsonb),
    'sales', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM sales WHERE owner_id = v_uid) t), '[]'::jsonb),
    'sale_items', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM sale_items WHERE owner_id = v_uid) t), '[]'::jsonb),
    'purchases', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM purchases WHERE owner_id = v_uid) t), '[]'::jsonb),
    'purchase_items', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM purchase_items WHERE owner_id = v_uid) t), '[]'::jsonb),
    'expenses', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM expenses WHERE owner_id = v_uid) t), '[]'::jsonb),
    'inventory_movements', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM inventory_movements WHERE owner_id = v_uid) t), '[]'::jsonb),
    'production_batches', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM production_batches WHERE owner_id = v_uid) t), '[]'::jsonb),
    'receivables', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM receivables WHERE owner_id = v_uid) t), '[]'::jsonb),
    'receivable_payments', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM receivable_payments WHERE owner_id = v_uid) t), '[]'::jsonb),
    'payables', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM payables WHERE owner_id = v_uid) t), '[]'::jsonb),
    'payable_payments', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM payable_payments WHERE owner_id = v_uid) t), '[]'::jsonb),
    'stock_adjustments', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM stock_adjustments WHERE owner_id = v_uid) t), '[]'::jsonb),
    'audit_logs', COALESCE((SELECT jsonb_agg(row_to_json(t)) FROM (SELECT * FROM audit_logs WHERE owner_id = v_uid) t), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

-- 2. Single-transaction atomic mutation applier (enforces RLS, FKs, & Deferred Double-Entry Balance Trigger)
CREATE OR REPLACE FUNCTION public.commit_owner_mutations(
  p_mutations JSONB,
  p_is_restore BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_item JSONB;
  v_op TEXT;
  v_tbl TEXT;
  v_row_id TEXT;
  v_row JSONB;
  v_set_clause TEXT;
  v_applied INT := 0;
  v_allowed_tables TEXT[] := ARRAY[
    'users', 'business_profiles', 'app_settings', 'account_categories', 'accounts',
    'transaction_categories', 'units', 'unit_conversions', 'customers', 'suppliers',
    'products', 'ingredients', 'recipes', 'recipe_items', 'cash_accounts',
    'accounting_periods', 'journal_entries', 'journal_lines', 'sales', 'sale_items',
    'purchases', 'purchase_items', 'expenses', 'inventory_movements', 'production_batches',
    'receivables', 'receivable_payments', 'payables', 'payable_payments',
    'stock_adjustments', 'audit_logs'
  ];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHORIZED: Sesi autentikasi Supabase tidak ditemukan.';
  END IF;

  SET CONSTRAINTS ALL DEFERRED;

  IF p_is_restore THEN
    PERFORM set_config('app.restore_active', '1', true);
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_mutations) LOOP
    v_op := v_item->>'op';
    v_tbl := v_item->>'table';
    v_row_id := v_item->>'rowId';
    v_row := v_item->'row';

    IF NOT (v_tbl = ANY(v_allowed_tables)) THEN
      RAISE EXCEPTION 'Tabel tidak diizinkan: %', v_tbl;
    END IF;

    IF v_op = 'DELETE' THEN
      IF v_tbl <> 'users' THEN
        EXECUTE format('DELETE FROM %I WHERE id = ($1)::uuid AND owner_id = $2', v_tbl)
          USING v_row_id, v_uid;
        v_applied := v_applied + 1;
      END IF;
    ELSIF v_op IN ('INSERT', 'UPDATE') THEN
      IF v_tbl = 'users' THEN
        v_row := jsonb_set(v_row, '{id}', to_jsonb(v_uid::text));
      ELSE
        v_row := jsonb_set(v_row, '{owner_id}', to_jsonb(v_uid::text));
      END IF;

      SELECT string_agg(format('%I = EXCLUDED.%I', column_name, column_name), ', ')
        INTO v_set_clause
        FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = v_tbl
         AND column_name <> 'id';

      EXECUTE format(
        'INSERT INTO %I SELECT * FROM jsonb_populate_record(NULL::%I, $1) ON CONFLICT (id) DO UPDATE SET %s',
        v_tbl, v_tbl, v_set_clause
      ) USING v_row;

      v_applied := v_applied + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'applied', v_applied);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_owner_workspace() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.commit_owner_mutations(JSONB, BOOLEAN) TO authenticated, service_role;
