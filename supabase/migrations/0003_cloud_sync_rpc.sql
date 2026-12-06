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
