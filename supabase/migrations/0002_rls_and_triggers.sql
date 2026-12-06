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
      'CREATE POLICY %I ON %I FOR ALL USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());',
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

CREATE TRIGGER trg_protect_posted_journals
BEFORE UPDATE OR DELETE ON journal_entries
FOR EACH ROW EXECUTE FUNCTION protect_posted_journal_entries();

CREATE OR REPLACE FUNCTION protect_posted_journal_lines()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Baris jurnal yang telah diposting bersifat permanen. Gunakan Jurnal Pembalik (Reversal) untuk koreksi.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_posted_journal_lines
BEFORE UPDATE OR DELETE ON journal_lines
FOR EACH ROW EXECUTE FUNCTION protect_posted_journal_lines();
