import { format, startOfMonth, startOfWeek, startOfYear, subDays, subMonths } from "date-fns";
import { computeSignedBalance } from "@/lib/accounting/journal-validator";
import { D, Decimal, round2, toMoneyNumber, toQtyNumber } from "@/lib/accounting/money";
import { getDb } from "@/lib/db/sqlite";
import type { AccountGroup, NormalBalance, ReportType } from "@/lib/types/domain";
import { formatRupiah, todayIsoDate } from "@/lib/utils/format";

export function resolveDateRange(
  preset?: string,
  customStart?: string,
  customEnd?: string,
): { startDate: string; endDate: string; preset: string } {
  const now = new Date();
  const today = todayIsoDate();

  if (preset === "custom" && customStart && customEnd) {
    return { startDate: customStart, endDate: customEnd, preset: "custom" };
  }
  if (preset === "today") {
    return { startDate: today, endDate: today, preset: "today" };
  }
  if (preset === "week") {
    return {
      startDate: format(startOfWeek(now, { weekStartsOn: 1 }), "yyyy-MM-dd"),
      endDate: today,
      preset: "week",
    };
  }
  if (preset === "year") {
    return {
      startDate: format(startOfYear(now), "yyyy-MM-dd"),
      endDate: today,
      preset: "year",
    };
  }
  // Default: month
  return {
    startDate: customStart || format(startOfMonth(now), "yyyy-MM-dd"),
    endDate: customEnd || today,
    preset: preset || "month",
  };
}

function queryIncomeSummary(ownerId: string, startDate: string, endDate: string) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT a.id, a.code, a.name, a.account_group, a.normal_balance,
              COALESCE(SUM(jl.debit), 0) AS debit,
              COALESCE(SUM(jl.credit), 0) AS credit
         FROM accounts a
         LEFT JOIN journal_lines jl ON jl.account_id = a.id AND jl.owner_id = a.owner_id
         LEFT JOIN journal_entries je ON je.id = jl.journal_entry_id
              AND je.entry_date >= ?
              AND je.entry_date <= ?
              AND je.journal_type <> 'CLOSING'
        WHERE a.owner_id = ?
          AND a.account_group IN ('REVENUE', 'COGS', 'EXPENSE')
        GROUP BY a.id
        ORDER BY a.code ASC`,
    )
    .all(startDate, endDate, ownerId) as Array<{
    id: string;
    code: string;
    name: string;
    account_group: AccountGroup;
    normal_balance: NormalBalance;
    debit: number;
    credit: number;
  }>;

  let totalRevenue = new Decimal(0);
  let totalCogs = new Decimal(0);
  let totalOperatingExpense = new Decimal(0);

  const revenueRows: Array<{ code: string; name: string; amount: number }> = [];
  const cogsRows: Array<{ code: string; name: string; amount: number }> = [];
  const expenseRows: Array<{ code: string; name: string; amount: number }> = [];

  for (const r of rows) {
    // Contribution to Revenue is Credit - Debit (so contra-revenue like Sales Discount/Return naturally subtracts!)
    if (r.account_group === "REVENUE") {
      const netRev = round2(D(r.credit).minus(r.debit));
      if (!netRev.isZero()) {
        totalRevenue = totalRevenue.plus(netRev);
        revenueRows.push({ code: r.code, name: r.name, amount: toMoneyNumber(netRev) });
      }
    } else if (r.account_group === "COGS") {
      const netCogs = round2(D(r.debit).minus(r.credit));
      if (!netCogs.isZero()) {
        totalCogs = totalCogs.plus(netCogs);
        cogsRows.push({ code: r.code, name: r.name, amount: toMoneyNumber(netCogs) });
      }
    } else if (r.account_group === "EXPENSE") {
      const netExp = round2(D(r.debit).minus(r.credit));
      if (!netExp.isZero()) {
        totalOperatingExpense = totalOperatingExpense.plus(netExp);
        expenseRows.push({ code: r.code, name: r.name, amount: toMoneyNumber(netExp) });
      }
    }
  }

  const grossProfit = round2(totalRevenue.minus(totalCogs));
  const netProfit = round2(grossProfit.minus(totalOperatingExpense));

  return {
    totalRevenue: toMoneyNumber(totalRevenue),
    totalCogs: toMoneyNumber(totalCogs),
    grossProfit: toMoneyNumber(grossProfit),
    totalOperatingExpense: toMoneyNumber(totalOperatingExpense),
    totalOutflowPnl: toMoneyNumber(totalCogs.plus(totalOperatingExpense)),
    netProfit: toMoneyNumber(netProfit),
    revenueRows,
    cogsRows,
    expenseRows,
  };
}

export function getDashboardData(
  ownerId: string,
  params?: { preset?: string; startDate?: string; endDate?: string },
) {
  const db = getDb();
  const range = resolveDateRange(params?.preset, params?.startDate, params?.endDate);
  const pnl = queryIncomeSummary(ownerId, range.startDate, range.endDate);

  // Cash vs Bank balances (as of today / all posted entries)
  const cashByType = db
    .prepare(
      `SELECT ca.account_type AS accountType,
              COALESCE(SUM(jl.debit), 0) - COALESCE(SUM(jl.credit), 0) AS balance
         FROM cash_accounts ca
         LEFT JOIN journal_lines jl ON jl.account_id = ca.ledger_account_id AND jl.owner_id = ca.owner_id
        WHERE ca.owner_id = ? AND ca.is_active = 1
        GROUP BY ca.account_type`,
    )
    .all(ownerId) as Array<{ accountType: string; balance: number }>;

  let cashBalance = 0;
  let bankBalance = 0;
  for (const row of cashByType) {
    if (row.accountType === "CASH") {
      cashBalance = toMoneyNumber(cashBalance + Number(row.balance));
    } else {
      bankBalance = toMoneyNumber(bankBalance + Number(row.balance));
    }
  }

  const arRow = db
    .prepare(
      `SELECT COALESCE(SUM(remaining_amount), 0) AS total
         FROM receivables
        WHERE owner_id = ? AND status IN ('UNPAID', 'PARTIAL')`,
    )
    .get(ownerId) as { total: number };

  const apRow = db
    .prepare(
      `SELECT COALESCE(SUM(remaining_amount), 0) AS total
         FROM payables
        WHERE owner_id = ? AND status IN ('UNPAID', 'PARTIAL')`,
    )
    .get(ownerId) as { total: number };

  const invRawRow = db
    .prepare(
      `SELECT COALESCE(SUM(current_stock * avg_cost), 0) AS total
         FROM ingredients
        WHERE owner_id = ? AND is_active = 1`,
    )
    .get(ownerId) as { total: number };

  const invFgRow = db
    .prepare(
      `SELECT COALESCE(SUM(current_stock * avg_cost), 0) AS total
         FROM products
        WHERE owner_id = ? AND is_active = 1 AND inventory_mode = 'FINISHED_GOODS'`,
    )
    .get(ownerId) as { total: number };

  const inventoryValue = toMoneyNumber(Number(invRawRow.total) + Number(invFgRow.total));

  // Sales count & average ticket in range
  const salesAgg = db
    .prepare(
      `SELECT COUNT(*) AS count, COALESCE(SUM(total_amount), 0) AS omzet
         FROM sales
        WHERE owner_id = ? AND status = 'COMPLETED'
          AND transaction_date >= ? AND transaction_date <= ?`,
    )
    .get(ownerId, range.startDate, range.endDate) as { count: number; omzet: number };

  // Daily/date trend within range
  const trendRows = db
    .prepare(
      `SELECT je.entry_date AS date,
              COALESCE(SUM(CASE WHEN a.account_group = 'REVENUE' THEN (jl.credit - jl.debit) ELSE 0 END), 0) AS revenue,
              COALESCE(SUM(CASE WHEN a.account_group IN ('COGS', 'EXPENSE') THEN (jl.debit - jl.credit) ELSE 0 END), 0) AS expense
         FROM journal_entries je
         JOIN journal_lines jl ON jl.journal_entry_id = je.id
         JOIN accounts a ON a.id = jl.account_id
        WHERE je.owner_id = ?
          AND je.entry_date >= ?
          AND je.entry_date <= ?
          AND je.journal_type <> 'CLOSING'
        GROUP BY je.entry_date
        ORDER BY je.entry_date ASC`,
    )
    .all(ownerId, range.startDate, range.endDate) as Array<{
    date: string;
    revenue: number;
    expense: number;
  }>;

  const chartSeries = trendRows.map((t) => ({
    date: t.date,
    pendapatan: toMoneyNumber(t.revenue),
    pengeluaran: toMoneyNumber(t.expense),
    laba: toMoneyNumber(t.revenue - t.expense),
  }));

  // Top-selling products in range
  const topProducts = db
    .prepare(
      `SELECT si.product_name_snapshot AS productName,
              SUM(si.quantity) AS qtySold,
              SUM(si.line_subtotal) AS revenue,
              SUM(si.line_subtotal - si.line_cogs) AS grossProfit
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
        WHERE si.owner_id = ?
          AND s.status = 'COMPLETED'
          AND s.transaction_date >= ?
          AND s.transaction_date <= ?
        GROUP BY si.product_id, si.product_name_snapshot
        ORDER BY qtySold DESC, revenue DESC
        LIMIT 5`,
    )
    .all(ownerId, range.startDate, range.endDate);

  // Recent journal transactions
  const recentTransactions = db
    .prepare(
      `SELECT id, entry_number AS entryNumber, entry_date AS entryDate,
              journal_type AS journalType, reference_type AS referenceType,
              description, total_debit AS amount, status
         FROM journal_entries
        WHERE owner_id = ?
        ORDER BY entry_date DESC, created_at DESC
        LIMIT 8`,
    )
    .all(ownerId);

  // Low stock alerts
  const lowStockItems = db
    .prepare(
      `SELECT i.id, i.name, 'Bahan Baku' AS kind, i.current_stock AS currentStock,
              i.min_stock AS minStock, u.symbol AS unitSymbol
         FROM ingredients i
         JOIN units u ON u.id = i.unit_id
        WHERE i.owner_id = ? AND i.is_active = 1 AND i.current_stock <= i.min_stock
       UNION ALL
       SELECT p.id, p.name, 'Barang Jadi' AS kind, p.current_stock AS currentStock,
              p.min_stock AS minStock, u.symbol AS unitSymbol
         FROM products p
         JOIN units u ON u.id = p.unit_id
        WHERE p.owner_id = ? AND p.is_active = 1
          AND p.inventory_mode = 'FINISHED_GOODS'
          AND p.current_stock <= p.min_stock
        LIMIT 10`,
    )
    .all(ownerId, ownerId);

  // Due-soon / Overdue AR & AP alerts
  const today = todayIsoDate();
  const dueAlerts = db
    .prepare(
      `SELECT r.id, 'PIUTANG' AS kind, r.invoice_number AS invoiceNumber,
              c.name AS partyName, r.due_date AS dueDate, r.remaining_amount AS remainingAmount,
              CASE WHEN r.due_date < ? THEN 'TERLAMBAT' ELSE 'MENDEKATI_JATUH_TEMPO' END AS urgency
         FROM receivables r
         JOIN customers c ON c.id = r.customer_id
        WHERE r.owner_id = ? AND r.status IN ('UNPAID', 'PARTIAL')
          AND r.due_date <= date(?, '+7 days')
       UNION ALL
       SELECT p.id, 'UTANG' AS kind, p.invoice_number AS invoiceNumber,
              s.name AS partyName, p.due_date AS dueDate, p.remaining_amount AS remainingAmount,
              CASE WHEN p.due_date < ? THEN 'TERLAMBAT' ELSE 'MENDEKATI_JATUH_TEMPO' END AS urgency
         FROM payables p
         JOIN suppliers s ON s.id = p.supplier_id
        WHERE p.owner_id = ? AND p.status IN ('UNPAID', 'PARTIAL')
          AND p.due_date <= date(?, '+7 days')
        ORDER BY dueDate ASC
        LIMIT 10`,
    )
    .all(today, ownerId, today, today, ownerId, today);

  return {
    range,
    kpis: {
      totalRevenue: pnl.totalRevenue,
      totalExpense: pnl.totalOutflowPnl,
      totalCogs: pnl.totalCogs,
      operatingExpense: pnl.totalOperatingExpense,
      grossProfit: pnl.grossProfit,
      netProfit: pnl.netProfit,
      cashBalance,
      bankBalance,
      totalReceivable: toMoneyNumber(arRow.total),
      totalPayable: toMoneyNumber(apRow.total),
      inventoryValue,
      salesCount: Number(salesAgg.count),
      salesOmzet: toMoneyNumber(salesAgg.omzet),
    },
    chartSeries,
    topProducts,
    recentTransactions,
    lowStockItems,
    dueAlerts,
  };
}

export interface GeneratedReportPayload {
  reportType: ReportType;
  title: string;
  subtitle: string;
  startDate: string;
  endDate: string;
  generatedAt: string;
  balanced: boolean;
  summaryCards: Array<{ label: string; value: string; rawValue?: number }>;
  columns: Array<{ key: string; label: string; align?: "left" | "right" | "center" }>;
  rows: Array<Record<string, string | number>>;
  extraData?: unknown;
}

/**
 * Generates any of the 12 core Financial & Operational Reports directly from live database transactions.
 */
export function generateFinancialReport(
  ownerId: string,
  params: {
    reportType: ReportType;
    startDate?: string;
    endDate?: string;
    accountId?: string;
  },
): GeneratedReportPayload {
  const db = getDb();
  const range = resolveDateRange("custom", params.startDate, params.endDate);
  const startDate = params.startDate || format(startOfMonth(new Date()), "yyyy-MM-dd");
  const endDate = params.endDate || range.endDate;
  const generatedAt = new Date().toISOString();

  switch (params.reportType) {
    case "INCOME_STATEMENT": {
      const pnl = queryIncomeSummary(ownerId, startDate, endDate);
      const rows: Array<Record<string, string | number>> = [];

      rows.push({ kode: "", keterangan: "PENDAPATAN USAHA", nominal: "" });
      for (const r of pnl.revenueRows) {
        rows.push({ kode: r.code, keterangan: `  ${r.name}`, nominal: r.amount });
      }
      rows.push({ kode: "", keterangan: "Total Pendapatan Bersih", nominal: pnl.totalRevenue });

      rows.push({ kode: "", keterangan: "HARGA POKOK PENJUALAN (HPP)", nominal: "" });
      for (const c of pnl.cogsRows) {
        rows.push({ kode: c.code, keterangan: `  ${c.name}`, nominal: c.amount });
      }
      rows.push({ kode: "", keterangan: "Total Harga Pokok Penjualan", nominal: pnl.totalCogs });
      rows.push({ kode: "", keterangan: "LABA KOTOR", nominal: pnl.grossProfit });

      rows.push({ kode: "", keterangan: "BEBAN OPERASIONAL", nominal: "" });
      for (const e of pnl.expenseRows) {
        rows.push({ kode: e.code, keterangan: `  ${e.name}`, nominal: e.amount });
      }
      rows.push({ kode: "", keterangan: "Total Beban Operasional", nominal: pnl.totalOperatingExpense });
      rows.push({ kode: "", keterangan: "LABA / (RUGI) BERSIH USAHA", nominal: pnl.netProfit });

      return {
        reportType: "INCOME_STATEMENT",
        title: "Laporan Laba Rugi",
        subtitle: `Basis Akrual — Periode ${startDate} s/d ${endDate}`,
        startDate,
        endDate,
        generatedAt,
        balanced: true,
        summaryCards: [
          { label: "Total Pendapatan", value: formatRupiah(pnl.totalRevenue), rawValue: pnl.totalRevenue },
          { label: "Total HPP", value: formatRupiah(pnl.totalCogs), rawValue: pnl.totalCogs },
          { label: "Laba Kotor", value: formatRupiah(pnl.grossProfit), rawValue: pnl.grossProfit },
          { label: "Laba Bersih", value: formatRupiah(pnl.netProfit), rawValue: pnl.netProfit },
        ],
        columns: [
          { key: "kode", label: "Kode Akun", align: "left" },
          { key: "keterangan", label: "Uraian Akun", align: "left" },
          { key: "nominal", label: "Nominal (Rp)", align: "right" },
        ],
        rows,
        extraData: pnl,
      };
    }

    case "BALANCE_SHEET": {
      const accRows = db
        .prepare(
          `SELECT a.code, a.name, a.account_group, a.normal_balance,
                  COALESCE(SUM(jl.debit), 0) AS debit,
                  COALESCE(SUM(jl.credit), 0) AS credit
             FROM accounts a
             LEFT JOIN journal_lines jl ON jl.account_id = a.id AND jl.owner_id = a.owner_id
             LEFT JOIN journal_entries je ON je.id = jl.journal_entry_id AND je.entry_date <= ?
            WHERE a.owner_id = ?
            GROUP BY a.id
            ORDER BY a.code ASC`,
        )
        .all(endDate, ownerId) as Array<{
        code: string;
        name: string;
        account_group: AccountGroup;
        normal_balance: NormalBalance;
        debit: number;
        credit: number;
      }>;

      let totalAssets = new Decimal(0);
      let totalLiabilities = new Decimal(0);
      let permanentEquity = new Decimal(0);
      let unclosedNetIncome = new Decimal(0);

      const assetLines: Array<Record<string, string | number>> = [];
      const liabLines: Array<Record<string, string | number>> = [];
      const eqLines: Array<Record<string, string | number>> = [];

      for (const r of accRows) {
        const debit = D(r.debit);
        const credit = D(r.credit);
        if (r.account_group === "ASSET") {
          const val = round2(debit.minus(credit));
          if (!val.isZero()) {
            totalAssets = totalAssets.plus(val);
            assetLines.push({ kode: r.code, akun: `  ${r.name}`, saldo: toMoneyNumber(val) });
          }
        } else if (r.account_group === "LIABILITY") {
          const val = round2(credit.minus(debit));
          if (!val.isZero()) {
            totalLiabilities = totalLiabilities.plus(val);
            liabLines.push({ kode: r.code, akun: `  ${r.name}`, saldo: toMoneyNumber(val) });
          }
        } else if (r.account_group === "EQUITY") {
          const val = round2(credit.minus(debit)); // Prive (debit > credit) naturally shows negative equity reduction
          if (!val.isZero()) {
            permanentEquity = permanentEquity.plus(val);
            eqLines.push({ kode: r.code, akun: `  ${r.name}`, saldo: toMoneyNumber(val) });
          }
        } else if (r.account_group === "REVENUE") {
          unclosedNetIncome = unclosedNetIncome.plus(credit.minus(debit));
        } else if (r.account_group === "COGS" || r.account_group === "EXPENSE") {
          unclosedNetIncome = unclosedNetIncome.minus(debit.minus(credit));
        }
      }

      unclosedNetIncome = round2(unclosedNetIncome);
      if (!unclosedNetIncome.isZero()) {
        eqLines.push({
          kode: "3-9999",
          akun: "  Laba / (Rugi) Periode Berjalan (Belum Ditutup)",
          saldo: toMoneyNumber(unclosedNetIncome),
        });
      }

      const totalEquity = round2(permanentEquity.plus(unclosedNetIncome));
      const totalLiabAndEquity = round2(totalLiabilities.plus(totalEquity));
      const isBalanced = totalAssets.equals(totalLiabAndEquity);

      const rows: Array<Record<string, string | number>> = [
        { kode: "", akun: "ASET", saldo: "" },
        ...assetLines,
        { kode: "", akun: "TOTAL ASET", saldo: toMoneyNumber(totalAssets) },
        { kode: "", akun: "LIABILITAS", saldo: "" },
        ...liabLines,
        { kode: "", akun: "TOTAL LIABILITAS", saldo: toMoneyNumber(totalLiabilities) },
        { kode: "", akun: "EKUITAS PEMILIK", saldo: "" },
        ...eqLines,
        { kode: "", akun: "TOTAL EKUITAS", saldo: toMoneyNumber(totalEquity) },
        { kode: "", akun: "TOTAL LIABILITAS DAN EKUITAS", saldo: toMoneyNumber(totalLiabAndEquity) },
      ];

      return {
        reportType: "BALANCE_SHEET",
        title: "Laporan Posisi Keuangan (Neraca)",
        subtitle: `Per Tanggal ${endDate}`,
        startDate,
        endDate,
        generatedAt,
        balanced: isBalanced,
        summaryCards: [
          { label: "Total Aset", value: formatRupiah(toMoneyNumber(totalAssets)) },
          { label: "Total Liabilitas", value: formatRupiah(toMoneyNumber(totalLiabilities)) },
          { label: "Total Ekuitas", value: formatRupiah(toMoneyNumber(totalEquity)) },
          {
            label: "Status Neraca",
            value: isBalanced ? "Seimbang (Aset = Pasiva)" : "Selisih",
          },
        ],
        columns: [
          { key: "kode", label: "Kode Akun", align: "left" },
          { key: "akun", label: "Pos Neraca", align: "left" },
          { key: "saldo", label: "Saldo Akhir (Rp)", align: "right" },
        ],
        rows,
      };
    }

    case "CASH_FLOW": {
      const cashLedgerRows = db
        .prepare("SELECT ledger_account_id FROM cash_accounts WHERE owner_id = ?")
        .all(ownerId) as Array<{ ledger_account_id: string }>;
      const cashIds = Array.from(new Set(cashLedgerRows.map((c) => c.ledger_account_id)));

      if (cashIds.length === 0) {
        return {
          reportType: "CASH_FLOW",
          title: "Laporan Arus Kas",
          subtitle: `Periode ${startDate} s/d ${endDate}`,
          startDate,
          endDate,
          generatedAt,
          balanced: true,
          summaryCards: [],
          columns: [
            { key: "aktivitas", label: "Aktivitas Arus Kas", align: "left" },
            { key: "nominal", label: "Nominal (Rp)", align: "right" },
          ],
          rows: [],
        };
      }

      const ph = cashIds.map(() => "?").join(",");
      const openRow = db
        .prepare(
          `SELECT COALESCE(SUM(jl.debit - jl.credit), 0) AS opening
             FROM journal_lines jl
             JOIN journal_entries je ON je.id = jl.journal_entry_id
            WHERE jl.owner_id = ? AND jl.account_id IN (${ph}) AND je.entry_date < ?`,
        )
        .get(ownerId, ...cashIds, startDate) as { opening: number };

      const cashEntries = db
        .prepare(
          `SELECT je.id, je.reference_type, je.description,
                  SUM(jl.debit - jl.credit) AS net_cash
             FROM journal_entries je
             JOIN journal_lines jl ON jl.journal_entry_id = je.id
            WHERE je.owner_id = ?
              AND jl.account_id IN (${ph})
              AND je.entry_date >= ?
              AND je.entry_date <= ?
            GROUP BY je.id`,
        )
        .all(ownerId, ...cashIds, startDate, endDate) as Array<{
        id: string;
        reference_type: string;
        description: string;
        net_cash: number;
      }>;

      let opIn = new Decimal(0);
      let opOut = new Decimal(0);
      let invFlow = new Decimal(0);
      let finCapital = new Decimal(0);
      let finDrawing = new Decimal(0);

      for (const ce of cashEntries) {
        const net = round2(ce.net_cash);
        if (net.isZero()) continue; // e.g., internal CASH_TRANSFER nets to 0 across all cash accounts!

        // Inspect counter accounts for precise classification
        const counterGroups = db
          .prepare(
            `SELECT a.account_group, a.system_key
               FROM journal_lines jl
               JOIN accounts a ON a.id = jl.account_id
              WHERE jl.journal_entry_id = ? AND jl.owner_id = ?
                AND jl.account_id NOT IN (${ph})`,
          )
          .all(ce.id, ownerId, ...cashIds) as Array<{
          account_group: string;
          system_key: string | null;
        }>;

        const hasEquipmentAsset = counterGroups.some((g) => g.system_key === "EQUIPMENT");
        const hasCapital = counterGroups.some((g) => g.system_key === "EQUITY_CAPITAL");
        const hasDrawing = counterGroups.some((g) => g.system_key === "EQUITY_DRAWING");

        if (hasEquipmentAsset) {
          invFlow = invFlow.plus(net);
        } else if (hasCapital) {
          finCapital = finCapital.plus(net);
        } else if (hasDrawing) {
          finDrawing = finDrawing.plus(net);
        } else {
          if (net.gt(0)) opIn = opIn.plus(net);
          else opOut = opOut.plus(net);
        }
      }

      const netOperating = round2(opIn.plus(opOut));
      const netFinancing = round2(finCapital.plus(finDrawing));
      const netChange = round2(netOperating.plus(invFlow).plus(netFinancing));
      const openingCash = round2(openRow.opening);
      const endingCash = round2(openingCash.plus(netChange));

      const rows: Array<Record<string, string | number>> = [
        { aktivitas: "ARUS KAS DARI AKTIVITAS OPERASIONAL", nominal: "" },
        { aktivitas: "  Penerimaan Kas dari Penjualan & Pelanggan", nominal: toMoneyNumber(opIn) },
        { aktivitas: "  Pengeluaran Kas untuk Pembelian & Beban Operasional", nominal: toMoneyNumber(opOut) },
        { aktivitas: "Arus Kas Bersih dari Aktivitas Operasional", nominal: toMoneyNumber(netOperating) },
        { aktivitas: "ARUS KAS DARI AKTIVITAS INVESTASI", nominal: "" },
        { aktivitas: "  Pembelian / Pelepasan Aset Peralatan Usaha", nominal: toMoneyNumber(invFlow) },
        { aktivitas: "Arus Kas Bersih dari Aktivitas Investasi", nominal: toMoneyNumber(invFlow) },
        { aktivitas: "ARUS KAS DARI AKTIVITAS PENDANAAN", nominal: "" },
        { aktivitas: "  Setoran Modal Pemilik", nominal: toMoneyNumber(finCapital) },
        { aktivitas: "  Penarikan Pribadi Pemilik (Prive)", nominal: toMoneyNumber(finDrawing) },
        { aktivitas: "Arus Kas Bersih dari Aktivitas Pendanaan", nominal: toMoneyNumber(netFinancing) },
        { aktivitas: "KENAIKAN / (PENURUNAN) BERSIH KAS DAN BANK", nominal: toMoneyNumber(netChange) },
        { aktivitas: "Saldo Kas dan Bank Awal Periode", nominal: toMoneyNumber(openingCash) },
        { aktivitas: "SALDO KAS DAN BANK AKHIR PERIODE", nominal: toMoneyNumber(endingCash) },
      ];

      return {
        reportType: "CASH_FLOW",
        title: "Laporan Arus Kas",
        subtitle: `Metode Langsung — Periode ${startDate} s/d ${endDate} (Transfer antar rekening dikecualikan)`,
        startDate,
        endDate,
        generatedAt,
        balanced: true,
        summaryCards: [
          { label: "Saldo Kas Awal", value: formatRupiah(toMoneyNumber(openingCash)) },
          { label: "Arus Kas Operasi", value: formatRupiah(toMoneyNumber(netOperating)) },
          { label: "Perubahan Kas Bersih", value: formatRupiah(toMoneyNumber(netChange)) },
          { label: "Saldo Kas Akhir", value: formatRupiah(toMoneyNumber(endingCash)) },
        ],
        columns: [
          { key: "aktivitas", label: "Uraian Aktivitas Kas", align: "left" },
          { key: "nominal", label: "Nominal (Rp)", align: "right" },
        ],
        rows,
      };
    }

    case "EQUITY_CHANGES": {
      // Opening Equity before startDate (Permanent Equity + Prior Unclosed Net Income)
      const priorRows = db
        .prepare(
          `SELECT a.account_group,
                  COALESCE(SUM(jl.debit), 0) AS debit,
                  COALESCE(SUM(jl.credit), 0) AS credit
             FROM accounts a
             JOIN journal_lines jl ON jl.account_id = a.id
             JOIN journal_entries je ON je.id = jl.journal_entry_id
            WHERE a.owner_id = ? AND je.owner_id = ? AND je.entry_date < ?
              AND a.account_group IN ('EQUITY', 'REVENUE', 'COGS', 'EXPENSE')
            GROUP BY a.account_group`,
        )
        .all(ownerId, ownerId, startDate) as Array<{
        account_group: AccountGroup;
        debit: number;
        credit: number;
      }>;

      let openingEquity = new Decimal(0);
      for (const r of priorRows) {
        if (r.account_group === "EQUITY" || r.account_group === "REVENUE") {
          openingEquity = openingEquity.plus(D(r.credit).minus(r.debit));
        } else {
          openingEquity = openingEquity.minus(D(r.debit).minus(r.credit));
        }
      }
      openingEquity = round2(openingEquity);

      // Period movements (excluding CLOSING entries so Capital, Net Income, and Prive appear distinctly)
      const capRow = db
        .prepare(
          `SELECT COALESCE(SUM(jl.credit - jl.debit), 0) AS val
             FROM journal_lines jl
             JOIN journal_entries je ON je.id = jl.journal_entry_id
             JOIN accounts a ON a.id = jl.account_id
            WHERE jl.owner_id = ? AND a.system_key = 'EQUITY_CAPITAL'
              AND je.entry_date >= ? AND je.entry_date <= ?
              AND je.journal_type <> 'CLOSING'`,
        )
        .get(ownerId, startDate, endDate) as { val: number };

      const drawRow = db
        .prepare(
          `SELECT COALESCE(SUM(jl.debit - jl.credit), 0) AS val
             FROM journal_lines jl
             JOIN journal_entries je ON je.id = jl.journal_entry_id
             JOIN accounts a ON a.id = jl.account_id
            WHERE jl.owner_id = ? AND a.system_key = 'EQUITY_DRAWING'
              AND je.entry_date >= ? AND je.entry_date <= ?
              AND je.journal_type <> 'CLOSING'`,
        )
        .get(ownerId, startDate, endDate) as { val: number };

      const pnl = queryIncomeSummary(ownerId, startDate, endDate);
      const capitalAdded = round2(capRow.val);
      const drawings = round2(drawRow.val);
      const netProfit = round2(pnl.netProfit);
      const endingEquity = round2(
        openingEquity.plus(capitalAdded).plus(netProfit).minus(drawings),
      );

      return {
        reportType: "EQUITY_CHANGES",
        title: "Laporan Perubahan Modal",
        subtitle: `Periode ${startDate} s/d ${endDate}`,
        startDate,
        endDate,
        generatedAt,
        balanced: true,
        summaryCards: [
          { label: "Modal Awal Periode", value: formatRupiah(toMoneyNumber(openingEquity)) },
          { label: "Tambahan Modal", value: formatRupiah(toMoneyNumber(capitalAdded)) },
          { label: "Laba Bersih Periode", value: formatRupiah(toMoneyNumber(netProfit)) },
          { label: "Modal Akhir Periode", value: formatRupiah(toMoneyNumber(endingEquity)) },
        ],
        columns: [
          { key: "komponen", label: "Komponen Perubahan Ekuitas", align: "left" },
          { key: "nominal", label: "Nominal (Rp)", align: "right" },
        ],
        rows: [
          { komponen: "Modal Awal Pemilik", nominal: toMoneyNumber(openingEquity) },
          { komponen: "Setoran Modal & Saldo Awal Persediaan", nominal: toMoneyNumber(capitalAdded) },
          { komponen: "Laba / (Rugi) Bersih Periode Berjalan", nominal: toMoneyNumber(netProfit) },
          { komponen: "Dikurangi: Penarikan Pribadi Pemilik (Prive)", nominal: -toMoneyNumber(drawings) },
          { komponen: "MODAL AKHIR PEMILIK", nominal: toMoneyNumber(endingEquity) },
        ],
      };
    }

    case "TRIAL_BALANCE": {
      const tbRows = db
        .prepare(
          `SELECT a.code, a.name, a.account_group, a.normal_balance,
                  COALESCE(SUM(CASE WHEN je.entry_date < ? THEN jl.debit ELSE 0 END), 0) AS open_debit,
                  COALESCE(SUM(CASE WHEN je.entry_date < ? THEN jl.credit ELSE 0 END), 0) AS open_credit,
                  COALESCE(SUM(CASE WHEN je.entry_date >= ? AND je.entry_date <= ? THEN jl.debit ELSE 0 END), 0) AS mut_debit,
                  COALESCE(SUM(CASE WHEN je.entry_date >= ? AND je.entry_date <= ? THEN jl.credit ELSE 0 END), 0) AS mut_credit,
                  COALESCE(SUM(CASE WHEN je.entry_date <= ? THEN jl.debit ELSE 0 END), 0) AS end_debit,
                  COALESCE(SUM(CASE WHEN je.entry_date <= ? THEN jl.credit ELSE 0 END), 0) AS end_credit
             FROM accounts a
             LEFT JOIN journal_lines jl ON jl.account_id = a.id AND jl.owner_id = a.owner_id
             LEFT JOIN journal_entries je ON je.id = jl.journal_entry_id
            WHERE a.owner_id = ?
            GROUP BY a.id
            ORDER BY a.code ASC`,
        )
        .all(
          startDate,
          startDate,
          startDate,
          endDate,
          startDate,
          endDate,
          endDate,
          endDate,
          ownerId,
        ) as Array<Record<string, unknown>>;

      let sumEndDebitCol = new Decimal(0);
      let sumEndCreditCol = new Decimal(0);
      const rows: Array<Record<string, string | number>> = [];

      for (const r of tbRows) {
        const netEnd = round2(D(Number(r.end_debit)).minus(Number(r.end_credit)));
        const mutD = round2(Number(r.mut_debit));
        const mutC = round2(Number(r.mut_credit));
        if (netEnd.isZero() && mutD.isZero() && mutC.isZero()) continue;

        const debitEnd = netEnd.gt(0) ? netEnd : new Decimal(0);
        const creditEnd = netEnd.lt(0) ? netEnd.abs() : new Decimal(0);
        sumEndDebitCol = sumEndDebitCol.plus(debitEnd);
        sumEndCreditCol = sumEndCreditCol.plus(creditEnd);

        const openSigned = computeSignedBalance(
          r.normal_balance as NormalBalance,
          Number(r.open_debit),
          Number(r.open_credit),
        );

        rows.push({
          kode: String(r.code),
          akun: String(r.name),
          saldoAwal: toMoneyNumber(openSigned),
          mutasiDebit: toMoneyNumber(mutD),
          mutasiKredit: toMoneyNumber(mutC),
          saldoDebit: toMoneyNumber(debitEnd),
          saldoKredit: toMoneyNumber(creditEnd),
        });
      }

      const balanced = sumEndDebitCol.equals(sumEndCreditCol);
      rows.push({
        kode: "",
        akun: "TOTAL NERACA SALDO",
        saldoAwal: "",
        mutasiDebit: "",
        mutasiKredit: "",
        saldoDebit: toMoneyNumber(sumEndDebitCol),
        saldoKredit: toMoneyNumber(sumEndCreditCol),
      });

      return {
        reportType: "TRIAL_BALANCE",
        title: "Neraca Saldo (Trial Balance)",
        subtitle: `Periode ${startDate} s/d ${endDate}`,
        startDate,
        endDate,
        generatedAt,
        balanced,
        summaryCards: [
          { label: "Total Saldo Debit", value: formatRupiah(toMoneyNumber(sumEndDebitCol)) },
          { label: "Total Saldo Kredit", value: formatRupiah(toMoneyNumber(sumEndCreditCol)) },
          { label: "Keseimbangan", value: balanced ? "Seimbang (Debit = Kredit)" : "Tidak Seimbang" },
        ],
        columns: [
          { key: "kode", label: "Kode", align: "left" },
          { key: "akun", label: "Nama Akun", align: "left" },
          { key: "saldoAwal", label: "Saldo Awal", align: "right" },
          { key: "mutasiDebit", label: "Mutasi Debit", align: "right" },
          { key: "mutasiKredit", label: "Mutasi Kredit", align: "right" },
          { key: "saldoDebit", label: "Akhir Debit", align: "right" },
          { key: "saldoKredit", label: "Akhir Kredit", align: "right" },
        ],
        rows,
      };
    }

    case "GENERAL_LEDGER": {
      const accCond = params.accountId ? "AND a.id = ?" : "";
      const accArgs = params.accountId ? [ownerId, params.accountId] : [ownerId];
      const accounts = db
        .prepare(
          `SELECT id, code, name, normal_balance FROM accounts WHERE owner_id = ? ${accCond} ORDER BY code ASC`,
        )
        .all(...accArgs) as Array<{
        id: string;
        code: string;
        name: string;
        normal_balance: NormalBalance;
      }>;

      const rows: Array<Record<string, string | number>> = [];
      let totalMutDebit = new Decimal(0);
      let totalMutCredit = new Decimal(0);

      for (const acc of accounts) {
        const openRow = db
          .prepare(
            `SELECT COALESCE(SUM(jl.debit), 0) AS d, COALESCE(SUM(jl.credit), 0) AS c
               FROM journal_lines jl
               JOIN journal_entries je ON je.id = jl.journal_entry_id
              WHERE jl.owner_id = ? AND jl.account_id = ? AND je.entry_date < ?`,
          )
          .get(ownerId, acc.id, startDate) as { d: number; c: number };

        const lines = db
          .prepare(
            `SELECT je.entry_date, je.entry_number,
                    COALESCE(NULLIF(jl.description, ''), je.description) AS descr,
                    jl.debit, jl.credit
               FROM journal_lines jl
               JOIN journal_entries je ON je.id = jl.journal_entry_id
              WHERE jl.owner_id = ? AND jl.account_id = ?
                AND je.entry_date >= ? AND je.entry_date <= ?
              ORDER BY je.entry_date ASC, je.created_at ASC`,
          )
          .all(ownerId, acc.id, startDate, endDate) as Array<{
          entry_date: string;
          entry_number: string;
          descr: string;
          debit: number;
          credit: number;
        }>;

        let running = computeSignedBalance(acc.normal_balance, openRow.d, openRow.c);
        if (running.isZero() && lines.length === 0) continue;

        rows.push({
          tanggal: startDate,
          nomorJurnal: acc.code,
          uraian: `[${acc.code} - ${acc.name}] Saldo Awal (${acc.normal_balance})`,
          debit: 0,
          kredit: 0,
          saldo: toMoneyNumber(running),
        });

        for (const l of lines) {
          totalMutDebit = totalMutDebit.plus(l.debit);
          totalMutCredit = totalMutCredit.plus(l.credit);
          const delta =
            acc.normal_balance === "DEBIT"
              ? D(l.debit).minus(l.credit)
              : D(l.credit).minus(l.debit);
          running = round2(running.plus(delta));

          rows.push({
            tanggal: l.entry_date,
            nomorJurnal: l.entry_number,
            uraian: `  ${l.descr}`,
            debit: toMoneyNumber(l.debit),
            kredit: toMoneyNumber(l.credit),
            saldo: toMoneyNumber(running),
          });
        }
      }

      return {
        reportType: "GENERAL_LEDGER",
        title: "Buku Besar (General Ledger)",
        subtitle: `Periode ${startDate} s/d ${endDate}`,
        startDate,
        endDate,
        generatedAt,
        balanced: params.accountId ? true : totalMutDebit.equals(totalMutCredit),
        summaryCards: [
          { label: "Total Mutasi Debit", value: formatRupiah(toMoneyNumber(totalMutDebit)) },
          { label: "Total Mutasi Kredit", value: formatRupiah(toMoneyNumber(totalMutCredit)) },
        ],
        columns: [
          { key: "tanggal", label: "Tanggal", align: "left" },
          { key: "nomorJurnal", label: "No. Jurnal / Kode", align: "left" },
          { key: "uraian", label: "Akun & Keterangan", align: "left" },
          { key: "debit", label: "Debit (Rp)", align: "right" },
          { key: "kredit", label: "Kredit (Rp)", align: "right" },
          { key: "saldo", label: "Saldo Akhir (Rp)", align: "right" },
        ],
        rows,
      };
    }

    case "GENERAL_JOURNAL": {
      const jRows = db
        .prepare(
          `SELECT je.entry_date, je.entry_number, je.journal_type, je.status,
                  a.code AS account_code, a.name AS account_name,
                  COALESCE(NULLIF(jl.description, ''), je.description) AS descr,
                  jl.debit, jl.credit
             FROM journal_entries je
             JOIN journal_lines jl ON jl.journal_entry_id = je.id
             JOIN accounts a ON a.id = jl.account_id
            WHERE je.owner_id = ? AND je.entry_date >= ? AND je.entry_date <= ?
            ORDER BY je.entry_date ASC, je.entry_number ASC, jl.line_order ASC`,
        )
        .all(ownerId, startDate, endDate) as Array<Record<string, unknown>>;

      let sumD = new Decimal(0);
      let sumC = new Decimal(0);
      const rows = jRows.map((r) => {
        sumD = sumD.plus(Number(r.debit));
        sumC = sumC.plus(Number(r.credit));
        return {
          tanggal: String(r.entry_date),
          nomor: String(r.entry_number),
          tipe: String(r.journal_type),
          akun: `${String(r.account_code)} - ${String(r.account_name)}`,
          keterangan: String(r.descr),
          debit: toMoneyNumber(Number(r.debit)),
          kredit: toMoneyNumber(Number(r.credit)),
        };
      });

      const balanced = round2(sumD).equals(round2(sumC));
      return {
        reportType: "GENERAL_JOURNAL",
        title: "Laporan Jurnal Umum",
        subtitle: `Periode ${startDate} s/d ${endDate}`,
        startDate,
        endDate,
        generatedAt,
        balanced,
        summaryCards: [
          { label: "Total Debit", value: formatRupiah(toMoneyNumber(sumD)) },
          { label: "Total Kredit", value: formatRupiah(toMoneyNumber(sumC)) },
          { label: "Status Jurnal", value: balanced ? "Seimbang" : "Tidak Seimbang" },
        ],
        columns: [
          { key: "tanggal", label: "Tanggal", align: "left" },
          { key: "nomor", label: "No. Jurnal", align: "left" },
          { key: "tipe", label: "Tipe", align: "left" },
          { key: "akun", label: "Akun", align: "left" },
          { key: "keterangan", label: "Keterangan", align: "left" },
          { key: "debit", label: "Debit (Rp)", align: "right" },
          { key: "kredit", label: "Kredit (Rp)", align: "right" },
        ],
        rows,
      };
    }

    case "SALES_REPORT": {
      const sRows = db
        .prepare(
          `SELECT s.transaction_date, s.invoice_number, COALESCE(c.name, 'Pelanggan Umum') AS customer,
                  s.payment_method, s.subtotal, s.discount_amount, s.tax_amount,
                  s.total_amount, s.total_cogs, s.status
             FROM sales s
             LEFT JOIN customers c ON c.id = s.customer_id
            WHERE s.owner_id = ? AND s.transaction_date >= ? AND s.transaction_date <= ?
            ORDER BY s.transaction_date ASC, s.invoice_number ASC`,
        )
        .all(ownerId, startDate, endDate) as Array<Record<string, unknown>>;

      const activeSales = sRows.filter((r) => r.status === "COMPLETED");
      const totalOmzet = toMoneyNumber(
        activeSales.reduce((acc, r) => acc + Number(r.total_amount), 0),
      );
      const totalHpp = toMoneyNumber(
        activeSales.reduce((acc, r) => acc + Number(r.total_cogs), 0),
      );
      const totalNetRev = toMoneyNumber(
        activeSales.reduce((acc, r) => acc + Number(r.subtotal) - Number(r.discount_amount), 0),
      );

      return {
        reportType: "SALES_REPORT",
        title: "Laporan Penjualan",
        subtitle: `Periode ${startDate} s/d ${endDate}`,
        startDate,
        endDate,
        generatedAt,
        balanced: true,
        summaryCards: [
          { label: "Transaksi Selesai", value: `${activeSales.length} Nota` },
          { label: "Penjualan Bersih", value: formatRupiah(totalNetRev) },
          { label: "Total Tagihan (Termasuk Pajak)", value: formatRupiah(totalOmzet) },
          { label: "Laba Kotor Penjualan", value: formatRupiah(totalNetRev - totalHpp) },
        ],
        columns: [
          { key: "tanggal", label: "Tanggal", align: "left" },
          { key: "nota", label: "No. Nota", align: "left" },
          { key: "pelanggan", label: "Pelanggan", align: "left" },
          { key: "metode", label: "Pembayaran", align: "left" },
          { key: "status", label: "Status", align: "center" },
          { key: "total", label: "Total (Rp)", align: "right" },
          { key: "hpp", label: "HPP (Rp)", align: "right" },
        ],
        rows: sRows.map((r) => ({
          tanggal: String(r.transaction_date),
          nota: String(r.invoice_number),
          pelanggan: String(r.customer),
          metode: String(r.payment_method),
          status: String(r.status),
          total: toMoneyNumber(Number(r.total_amount)),
          hpp: toMoneyNumber(Number(r.total_cogs)),
        })),
      };
    }

    case "PURCHASE_REPORT": {
      const pRows = db
        .prepare(
          `SELECT p.transaction_date, p.invoice_number, COALESCE(s.name, 'Pemasok Umum') AS supplier,
                  p.payment_method, p.subtotal, p.discount_amount, p.tax_amount,
                  p.total_amount, p.status
             FROM purchases p
             LEFT JOIN suppliers s ON s.id = p.supplier_id
            WHERE p.owner_id = ? AND p.transaction_date >= ? AND p.transaction_date <= ?
            ORDER BY p.transaction_date ASC, p.invoice_number ASC`,
        )
        .all(ownerId, startDate, endDate) as Array<Record<string, unknown>>;

      const completed = pRows.filter((r) => r.status === "COMPLETED");
      const totalSpend = toMoneyNumber(
        completed.reduce((acc, r) => acc + Number(r.total_amount), 0),
      );

      return {
        reportType: "PURCHASE_REPORT",
        title: "Laporan Pembelian",
        subtitle: `Periode ${startDate} s/d ${endDate}`,
        startDate,
        endDate,
        generatedAt,
        balanced: true,
        summaryCards: [
          { label: "Faktur Pembelian Aktif", value: `${completed.length} Faktur` },
          { label: "Total Nilai Pembelian", value: formatRupiah(totalSpend) },
        ],
        columns: [
          { key: "tanggal", label: "Tanggal", align: "left" },
          { key: "faktur", label: "No. Pembelian", align: "left" },
          { key: "pemasok", label: "Pemasok", align: "left" },
          { key: "metode", label: "Pembayaran", align: "left" },
          { key: "status", label: "Status", align: "center" },
          { key: "total", label: "Total (Rp)", align: "right" },
        ],
        rows: pRows.map((r) => ({
          tanggal: String(r.transaction_date),
          faktur: String(r.invoice_number),
          pemasok: String(r.supplier),
          metode: String(r.payment_method),
          status: String(r.status),
          total: toMoneyNumber(Number(r.total_amount)),
        })),
      };
    }

    case "INVENTORY_REPORT": {
      const items = db
        .prepare(
          `SELECT i.code, i.name, 'Bahan Baku' AS kategori, u.symbol AS satuan,
                  i.current_stock AS stok, i.avg_cost AS hargaRata,
                  ROUND(i.current_stock * i.avg_cost, 2) AS nilai
             FROM ingredients i
             JOIN units u ON u.id = i.unit_id
            WHERE i.owner_id = ? AND i.is_active = 1
           UNION ALL
           SELECT p.sku AS code, p.name, 'Barang Jadi' AS kategori, u.symbol AS satuan,
                  p.current_stock AS stok, p.avg_cost AS hargaRata,
                  ROUND(p.current_stock * p.avg_cost, 2) AS nilai
             FROM products p
             JOIN units u ON u.id = p.unit_id
            WHERE p.owner_id = ? AND p.is_active = 1 AND p.inventory_mode = 'FINISHED_GOODS'
            ORDER BY kategori ASC, name ASC`,
        )
        .all(ownerId, ownerId) as Array<Record<string, unknown>>;

      const totalVal = toMoneyNumber(items.reduce((acc, r) => acc + Number(r.nilai), 0));

      return {
        reportType: "INVENTORY_REPORT",
        title: "Laporan Nilai Persediaan",
        subtitle: "Metode Rata-Rata Tertimbang Bergerak (Moving Weighted Average)",
        startDate,
        endDate,
        generatedAt,
        balanced: true,
        summaryCards: [
          { label: "Jumlah SKU Persediaan", value: `${items.length} Item` },
          { label: "Total Nilai Persediaan", value: formatRupiah(totalVal) },
        ],
        columns: [
          { key: "kode", label: "Kode", align: "left" },
          { key: "nama", label: "Nama Barang / Bahan", align: "left" },
          { key: "kategori", label: "Jenis", align: "left" },
          { key: "stok", label: "Stok", align: "right" },
          { key: "satuan", label: "Satuan", align: "center" },
          { key: "hargaRata", label: "HPP Rata-Rata (Rp)", align: "right" },
          { key: "nilai", label: "Nilai Persediaan (Rp)", align: "right" },
        ],
        rows: items.map((r) => ({
          kode: String(r.code),
          nama: String(r.name),
          kategori: String(r.kategori),
          stok: toQtyNumber(Number(r.stok)),
          satuan: String(r.satuan),
          hargaRata: toMoneyNumber(Number(r.hargaRata)),
          nilai: toMoneyNumber(Number(r.nilai)),
        })),
      };
    }

    case "COGS_REPORT": {
      const cogsItems = db
        .prepare(
          `SELECT si.product_name_snapshot AS produk,
                  SUM(si.quantity) AS qtyTerjual,
                  SUM(si.line_subtotal) AS omzetBersih,
                  SUM(si.line_cogs) AS totalHpp,
                  SUM(si.line_subtotal - si.line_cogs) AS labaKotor
             FROM sale_items si
             JOIN sales s ON s.id = si.sale_id
            WHERE si.owner_id = ? AND s.status = 'COMPLETED'
              AND s.transaction_date >= ? AND s.transaction_date <= ?
            GROUP BY si.product_id, si.product_name_snapshot
            ORDER BY totalHpp DESC`,
        )
        .all(ownerId, startDate, endDate) as Array<Record<string, unknown>>;

      const pnl = queryIncomeSummary(ownerId, startDate, endDate);

      return {
        reportType: "COGS_REPORT",
        title: "Laporan Harga Pokok Penjualan (HPP)",
        subtitle: `Rincian HPP per Menu & Beban Produksi — Periode ${startDate} s/d ${endDate}`,
        startDate,
        endDate,
        generatedAt,
        balanced: true,
        summaryCards: [
          { label: "Total HPP Buku Besar", value: formatRupiah(pnl.totalCogs) },
          { label: "Pendapatan Bersih", value: formatRupiah(pnl.totalRevenue) },
          { label: "Laba Kotor", value: formatRupiah(pnl.grossProfit) },
        ],
        columns: [
          { key: "produk", label: "Produk / Menu", align: "left" },
          { key: "qtyTerjual", label: "Qty Terjual", align: "right" },
          { key: "omzetBersih", label: "Penjualan Bersih (Rp)", align: "right" },
          { key: "totalHpp", label: "Total HPP Bahan/Stok (Rp)", align: "right" },
          { key: "labaKotor", label: "Kontribusi Laba Kotor (Rp)", align: "right" },
        ],
        rows: cogsItems.map((r) => ({
          produk: String(r.produk),
          qtyTerjual: toQtyNumber(Number(r.qtyTerjual)),
          omzetBersih: toMoneyNumber(Number(r.omzetBersih)),
          totalHpp: toMoneyNumber(Number(r.totalHpp)),
          labaKotor: toMoneyNumber(Number(r.labaKotor)),
        })),
      };
    }

    case "AR_AP_REPORT": {
      const arApRows = db
        .prepare(
          `SELECT 'Piutang Pelanggan' AS jenis, r.invoice_number AS nomor,
                  c.name AS pihak, r.transaction_date AS tanggal, r.due_date AS jatuhTempo,
                  r.principal_amount AS pokok, r.paid_amount AS terbayar,
                  r.remaining_amount AS sisa, r.status
             FROM receivables r
             JOIN customers c ON c.id = r.customer_id
            WHERE r.owner_id = ? AND r.status <> 'VOIDED'
           UNION ALL
           SELECT 'Utang Pemasok' AS jenis, p.invoice_number AS nomor,
                  s.name AS pihak, p.transaction_date AS tanggal, p.due_date AS jatuhTempo,
                  p.principal_amount AS pokok, p.paid_amount AS terbayar,
                  p.remaining_amount AS sisa, p.status
             FROM payables p
             JOIN suppliers s ON s.id = p.supplier_id
            WHERE p.owner_id = ? AND p.status <> 'VOIDED'
            ORDER BY jenis ASC, jatuhTempo ASC`,
        )
        .all(ownerId, ownerId) as Array<Record<string, unknown>>;

      const totalAr = toMoneyNumber(
        arApRows
          .filter((r) => r.jenis === "Piutang Pelanggan")
          .reduce((a, r) => a + Number(r.sisa), 0),
      );
      const totalAp = toMoneyNumber(
        arApRows
          .filter((r) => r.jenis === "Utang Pemasok")
          .reduce((a, r) => a + Number(r.sisa), 0),
      );

      return {
        reportType: "AR_AP_REPORT",
        title: "Laporan Utang dan Piutang Usaha",
        subtitle: `Status Tagihan per ${endDate}`,
        startDate,
        endDate,
        generatedAt,
        balanced: true,
        summaryCards: [
          { label: "Sisa Piutang Pelanggan", value: formatRupiah(totalAr) },
          { label: "Sisa Utang Pemasok", value: formatRupiah(totalAp) },
          { label: "Posisi Bersih (Piutang - Utang)", value: formatRupiah(totalAr - totalAp) },
        ],
        columns: [
          { key: "jenis", label: "Jenis", align: "left" },
          { key: "nomor", label: "No. Faktur", align: "left" },
          { key: "pihak", label: "Pelanggan / Pemasok", align: "left" },
          { key: "jatuhTempo", label: "Jatuh Tempo", align: "center" },
          { key: "status", label: "Status", align: "center" },
          { key: "pokok", label: "Pokok (Rp)", align: "right" },
          { key: "terbayar", label: "Terbayar (Rp)", align: "right" },
          { key: "sisa", label: "Sisa (Rp)", align: "right" },
        ],
        rows: arApRows.map((r) => ({
          jenis: String(r.jenis),
          nomor: String(r.nomor),
          pihak: String(r.pihak),
          jatuhTempo: String(r.jatuhTempo),
          status: String(r.status),
          pokok: toMoneyNumber(Number(r.pokok)),
          terbayar: toMoneyNumber(Number(r.terbayar)),
          sisa: toMoneyNumber(Number(r.sisa)),
        })),
      };
    }
  }
}

/**
 * Computes honest, data-driven business decision analytics without fabricating conclusions
 * when underlying transaction history is still empty or insufficient.
 */
export function getBusinessAnalytics(ownerId: string, params?: { startDate?: string; endDate?: string }) {
  const db = getDb();
  const now = new Date();
  const endDate = params?.endDate || todayIsoDate();
  const startDate = params?.startDate || format(startOfMonth(now), "yyyy-MM-dd");

  // Calculate previous period of equal length for Sales Growth comparison
  const msSpan = Math.max(
    86_400_000,
    new Date(endDate).getTime() - new Date(startDate).getTime() + 86_400_000,
  );
  const daysSpan = Math.round(msSpan / 86_400_000);
  const prevEnd = format(subDays(new Date(startDate), 1), "yyyy-MM-dd");
  const prevStart = format(subDays(new Date(startDate), daysSpan), "yyyy-MM-dd");

  const currentPnl = queryIncomeSummary(ownerId, startDate, endDate);
  const previousPnl = queryIncomeSummary(ownerId, prevStart, prevEnd);

  const salesGrowthPercent =
    previousPnl.totalRevenue > 0
      ? D(currentPnl.totalRevenue - previousPnl.totalRevenue)
          .div(previousPnl.totalRevenue)
          .mul(100)
          .toDecimalPlaces(2)
          .toNumber()
      : null;

  const grossMarginPercent =
    currentPnl.totalRevenue > 0
      ? D(currentPnl.grossProfit)
          .div(currentPnl.totalRevenue)
          .mul(100)
          .toDecimalPlaces(2)
          .toNumber()
      : null;

  const netMarginPercent =
    currentPnl.totalRevenue > 0
      ? D(currentPnl.netProfit)
          .div(currentPnl.totalRevenue)
          .mul(100)
          .toDecimalPlaces(2)
          .toNumber()
      : null;

  const opexRatioPercent =
    currentPnl.totalRevenue > 0
      ? D(currentPnl.totalOperatingExpense)
          .div(currentPnl.totalRevenue)
          .mul(100)
          .toDecimalPlaces(2)
          .toNumber()
      : null;

  // Product profitability & volume
  const productPerf = db
    .prepare(
      `SELECT si.product_id AS productId,
              si.product_name_snapshot AS productName,
              SUM(si.quantity) AS totalQty,
              SUM(si.line_subtotal) AS netRevenue,
              SUM(si.line_cogs) AS totalCogs,
              SUM(si.line_subtotal - si.line_cogs) AS grossProfit
         FROM sale_items si
         JOIN sales s ON s.id = si.sale_id
        WHERE si.owner_id = ? AND s.status = 'COMPLETED'
          AND s.transaction_date >= ? AND s.transaction_date <= ?
        GROUP BY si.product_id, si.product_name_snapshot`,
    )
    .all(ownerId, startDate, endDate) as Array<{
    productId: string;
    productName: string;
    totalQty: number;
    netRevenue: number;
    totalCogs: number;
    grossProfit: number;
  }>;

  const mostProfitableProducts = [...productPerf]
    .sort((a, b) => b.grossProfit - a.grossProfit)
    .slice(0, 5)
    .map((p) => ({
      ...p,
      marginPercent:
        p.netRevenue > 0 ? Number(((p.grossProfit / p.netRevenue) * 100).toFixed(1)) : 0,
    }));

  const highestVolumeProducts = [...productPerf]
    .sort((a, b) => b.totalQty - a.totalQty)
    .slice(0, 5);

  // 6-month monthly revenue & expense trend
  const sixMonthsStart = format(startOfMonth(subMonths(now, 5)), "yyyy-MM-dd");
  const monthlyRows = db
    .prepare(
      `SELECT substr(je.entry_date, 1, 7) AS month,
              COALESCE(SUM(CASE WHEN a.account_group = 'REVENUE' THEN (jl.credit - jl.debit) ELSE 0 END), 0) AS revenue,
              COALESCE(SUM(CASE WHEN a.account_group = 'COGS' THEN (jl.debit - jl.credit) ELSE 0 END), 0) AS cogs,
              COALESCE(SUM(CASE WHEN a.account_group = 'EXPENSE' THEN (jl.debit - jl.credit) ELSE 0 END), 0) AS opex
         FROM journal_entries je
         JOIN journal_lines jl ON jl.journal_entry_id = je.id
         JOIN accounts a ON a.id = jl.account_id
        WHERE je.owner_id = ?
          AND je.entry_date >= ?
          AND je.journal_type <> 'CLOSING'
        GROUP BY substr(je.entry_date, 1, 7)
        ORDER BY month ASC`,
    )
    .all(ownerId, sixMonthsStart) as Array<{
    month: string;
    revenue: number;
    cogs: number;
    opex: number;
  }>;

  const monthlyTrends = monthlyRows.map((m) => ({
    month: m.month,
    pendapatan: toMoneyNumber(m.revenue),
    pengeluaran: toMoneyNumber(m.cogs + m.opex),
    labaBersih: toMoneyNumber(m.revenue - m.cogs - m.opex),
  }));

  // Inventory Turnover = COGS / Current Inventory Value (only if both > 0)
  const invRow = db
    .prepare(
      `SELECT (
         COALESCE((SELECT SUM(current_stock * avg_cost) FROM ingredients WHERE owner_id = ?), 0) +
         COALESCE((SELECT SUM(current_stock * avg_cost) FROM products WHERE owner_id = ? AND inventory_mode = 'FINISHED_GOODS'), 0)
       ) AS inv_val`,
    )
    .get(ownerId, ownerId) as { inv_val: number };

  const currentInventoryValue = toMoneyNumber(invRow.inv_val);
  const inventoryTurnover =
    currentInventoryValue > 0 && currentPnl.totalCogs > 0
      ? Number((currentPnl.totalCogs / currentInventoryValue).toFixed(2))
      : null;

  // Break-Even Point (BEP) in Rupiah = Total Operating Fixed Expenses / Gross Margin Ratio
  let bepRupiah: number | null = null;
  let bepStatusNote = "";

  if (currentPnl.totalRevenue <= 0) {
    bepStatusNote =
      "Belum ada data pendapatan pada periode ini sehingga Titik Impas (BEP) belum dapat dihitung.";
  } else if (currentPnl.grossProfit <= 0) {
    bepStatusNote =
      "Margin kontribusi kotor saat ini bernilai <= 0 (HPP melebihi harga jual), sehingga titik impas tidak tercapai sebelum margin harga diperbaiki.";
  } else if (currentPnl.totalOperatingExpense <= 0) {
    bepRupiah = 0;
    bepStatusNote =
      "Belum terdapat pencatatan beban operasional tetap pada periode ini.";
  } else {
    const contributionRatio = D(currentPnl.grossProfit).div(currentPnl.totalRevenue);
    bepRupiah = toMoneyNumber(D(currentPnl.totalOperatingExpense).div(contributionRatio));
    bepStatusNote =
      currentPnl.totalRevenue >= bepRupiah
        ? `Penjualan aktual telah melampaui Titik Impas sebesar ${formatRupiah(currentPnl.totalRevenue - bepRupiah)}.`
        : `Dibutuhkan tambahan omzet sekitar ${formatRupiah(bepRupiah - currentPnl.totalRevenue)} untuk mencapai Titik Impas.`;
  }

  return {
    period: { startDate, endDate, prevStart, prevEnd },
    metrics: {
      totalRevenue: currentPnl.totalRevenue,
      previousRevenue: previousPnl.totalRevenue,
      salesGrowthPercent,
      grossMarginPercent,
      netMarginPercent,
      operatingExpense: currentPnl.totalOperatingExpense,
      opexRatioPercent,
      inventoryTurnover,
      currentInventoryValue,
      bepRupiah,
      bepStatusNote,
    },
    mostProfitableProducts,
    highestVolumeProducts,
    monthlyTrends,
  };
}
