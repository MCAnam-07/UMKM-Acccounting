import { beforeEach, describe, expect, it } from "vitest";
import { createIsolatedSqliteDb, getDb, setTestDb } from "@/lib/db/sqlite";
import { buildReportPdfBuffer } from "@/lib/export/pdf";
import { buildReportCsvString, buildReportXlsxBuffer } from "@/lib/export/xlsx";
import { registerOwnerAccount } from "@/lib/services/auth-service";
import { exportOwnerBackupJson, restoreOwnerBackupJson } from "@/lib/services/backup-service";
import {
  createExpense,
  executeCashOperation,
  getReceivablesAndPayables,
  recordPayablePayment,
  recordReceivablePayment,
} from "@/lib/services/finance-service";
import { createStockAdjustment, getInventoryOverview } from "@/lib/services/inventory-service";
import { closeAccountingPeriod, listJournalEntries } from "@/lib/services/journal-service";
import { createMasterEntity, getMasterDataSnapshot } from "@/lib/services/master-service";
import { createPurchase, reversePurchase } from "@/lib/services/purchase-service";
import {
  executeProductionBatch,
  saveProductRecipe,
} from "@/lib/services/recipe-production-service";
import {
  generateFinancialReport,
  getBusinessAnalytics,
  getDashboardData,
} from "@/lib/services/report-service";
import { createSale, reverseSale } from "@/lib/services/sales-service";

describe("End-to-End Culinary UMKM Accounting Integration, Atomicity & Tenant Isolation", () => {
  beforeEach(() => {
    const memDb = createIsolatedSqliteDb(":memory:");
    setTestDb(memDb);
  });

  it("menjalankan siklus lengkap usaha kuliner (Modal, Pembelian, Resep Ayam Geprek, Batch Sambal Botol, Penjualan, Beban, Prive, Aset, Transfer, Utang/Piutang, Retur, & 12 Laporan Seimbang)", async () => {
    // 1. Registrasi Pemilik UMKM
    const { user: owner } = await registerOwnerAccount({
      fullName: "Budi Santoso",
      businessName: "Warung Geprek Nusantara",
      businessType: "KULINER",
      email: "budi@gepreknusantara.id",
      password: "PasswordAman123!",
    });

    const master = getMasterDataSnapshot(owner.id);
    const cashLaci = master.cashAccounts.find((c) => c.accountType === "CASH")!;
    const bankUtama = master.cashAccounts.find((c) => c.accountType === "BANK")!;
    const unitKg = master.units.find((u) => u.symbol === "kg")!;
    const unitGr = master.units.find((u) => u.symbol === "gr")!;
    const unitPorsi = master.units.find((u) => u.symbol === "porsi")!;
    const unitBotol = master.units.find((u) => u.symbol === "botol")!;
    const supplier = (master.suppliers[0] as { id: string }).id;
    const customer = (master.customers[0] as { id: string }).id;

    // 2. Setoran Modal Awal Rp 10.000.000 ke Kas Tunai
    executeCashOperation(owner.id, {
      operationType: "CAPITAL_IN",
      transactionDate: "2026-06-01",
      destinationCashAccountId: cashLaci.id,
      amount: 10_000_000,
      description: "Setoran modal awal pembukaan warung",
    });

    // 3. Transfer Antar Rekening Rp 4.000.000 dari Kas ke Bank (TIDAK boleh menambah pendapatan/beban!)
    executeCashOperation(owner.id, {
      operationType: "TRANSFER",
      transactionDate: "2026-06-01",
      sourceCashAccountId: cashLaci.id,
      destinationCashAccountId: bankUtama.id,
      amount: 4_000_000,
      description: "Setor tunai ke rekening operasional bank",
    });

    // 4. Buat Bahan Baku & Produk (MADE_TO_ORDER Ayam Geprek + FINISHED_GOODS Sambal Botol)
    const ingAyam = createMasterEntity(owner.id, "ingredient", {
      code: "BB-AYAM",
      name: "Daging Ayam Segar",
      unitId: unitGr.id,
      minStock: 1000,
    });
    const ingCabai = createMasterEntity(owner.id, "ingredient", {
      code: "BB-CABAI",
      name: "Cabai Rawit Merah",
      unitId: unitGr.id,
      minStock: 500,
    });

    const prodGeprek = createMasterEntity(owner.id, "product", {
      sku: "MNU-01",
      name: "Ayam Geprek Spesial",
      unitId: unitPorsi.id,
      inventoryMode: "MADE_TO_ORDER",
      sellingPrice: 20_000,
      minStock: 0,
    });

    const prodSambalBotol = createMasterEntity(owner.id, "product", {
      sku: "KMS-01",
      name: "Sambal Bawang Botol",
      unitId: unitBotol.id,
      inventoryMode: "FINISHED_GOODS",
      sellingPrice: 25_000,
      minStock: 5,
    });

    // 5. Pembelian Bahan Baku:
    // - Tunai: 10 kg Ayam (= 10.000 gr) @ Rp 36.000/kg = Rp 360.000 (Rp 36/gr)
    createPurchase(owner.id, {
      transactionDate: "2026-06-02",
      supplierId: supplier,
      paymentMethod: "CASH",
      cashAccountId: cashLaci.id,
      items: [
        {
          itemType: "INGREDIENT",
          itemId: ingAyam.id,
          purchaseUnitId: unitKg.id,
          quantity: 10,
          unitPrice: 36_000,
          discountAmount: 0,
        },
      ],
    });

    // - Kredit (Utang Usaha): 5 kg Cabai (= 5.000 gr) @ Rp 50.000/kg = Rp 250.000 (Rp 50/gr)
    createPurchase(owner.id, {
      transactionDate: "2026-06-02",
      supplierId: supplier,
      paymentMethod: "CREDIT",
      dueDate: "2026-06-15",
      items: [
        {
          itemType: "INGREDIENT",
          itemId: ingCabai.id,
          purchaseUnitId: unitKg.id,
          quantity: 5,
          unitPrice: 50_000,
          discountAmount: 0,
        },
      ],
    });

    // 6. Simpan Resep Ayam Geprek (MADE_TO_ORDER): 150 gr Ayam + 20 gr Cabai -> HPP bahan = (150*36) + (20*50) = 5.400 + 1.000 = Rp 6.400/porsi
    saveProductRecipe(owner.id, {
      productId: prodGeprek.id,
      name: "Resep Standar Ayam Geprek",
      yieldQty: 1,
      overheadCost: 0,
      items: [
        { ingredientId: ingAyam.id, quantity: 150, unitId: unitGr.id },
        { ingredientId: ingCabai.id, quantity: 20, unitId: unitGr.id },
      ],
    });

    // Simpan Resep Sambal Botol (FINISHED_GOODS): 1 batch menghasilkan 10 botol dari 1.000 gr Cabai (Rp 50.000) -> Rp 5.000/botol
    saveProductRecipe(owner.id, {
      productId: prodSambalBotol.id,
      name: "Resep Batch Sambal Botol",
      yieldQty: 10,
      overheadCost: 0,
      items: [{ ingredientId: ingCabai.id, quantity: 1000, unitId: unitGr.id }],
    });

    // Pastikan MADE_TO_ORDER ditolak jika dipaksa masuk Batch Produksi (mencegah pemotongan stok dua kali!)
    expect(() =>
      executeProductionBatch(owner.id, {
        productionDate: "2026-06-03",
        productId: prodGeprek.id,
        batchMultiplier: 1,
      }),
    ).toThrow(/MADE_TO_ORDER/i);

    // Eksekusi Batch Produksi Sambal Botol (10 botol): Cabai berkurang 1.000 gr (sisa 4.000 gr), stok Sambal Botol = 10 botol @ Rp 5.000
    const batch = executeProductionBatch(owner.id, {
      productionDate: "2026-06-03",
      productId: prodSambalBotol.id,
      batchMultiplier: 1,
    });
    expect(batch.outputQuantity).toBe(10);
    expect(batch.unitCost).toBe(5000);

    // 7. Penjualan 1 (Tunai): 10 porsi Ayam Geprek @ Rp 20.000 + 2 botol Sambal Botol @ Rp 25.000 = Rp 250.000
    // - Ayam Geprek (MADE_TO_ORDER): kurangi 1.500 gr Ayam (Rp 54.000) + 200 gr Cabai (Rp 10.000) = HPP Rp 64.000
    // - Sambal Botol (FINISHED_GOODS): kurangi 2 botol barang jadi (Rp 10.000) — TIDAK mengurangi Cabai lagi!
    // Total HPP = Rp 74.000; Sisa Cabai wajib tepat 5.000 - 1.000 (batch) - 200 (geprek) = 3.800 gr!
    const sale1 = createSale(owner.id, {
      transactionDate: "2026-06-04",
      customerId: customer,
      paymentMethod: "CASH",
      cashAccountId: cashLaci.id,
      discountAmount: 10_000,
      taxRate: 10, // Net sales = 240.000, Tax = 24.000, Total = 264.000
      items: [
        { productId: prodGeprek.id, quantity: 10, unitPrice: 20_000, discountAmount: 0 },
        { productId: prodSambalBotol.id, quantity: 2, unitPrice: 25_000, discountAmount: 0 },
      ],
    });
    expect(sale1.totalAmount).toBe(264_000);
    expect(sale1.totalCogs).toBe(74_000);

    const invAfterSale1 = getInventoryOverview(owner.id);
    const cabaiState = invAfterSale1.ingredients.find((i) => i.id === ingCabai.id)!;
    const sambalState = invAfterSale1.finishedProducts.find((p) => p.id === prodSambalBotol.id)!;
    expect(Number(cabaiState.currentStock)).toBe(3800); // Bukti nyata stok bahan baku TIDAK terpotong dua kali!
    expect(Number(sambalState.currentStock)).toBe(8);

    // 8. Penjualan 2 (Kredit / Piutang) yang kemudian Diretur / Dibatalkan
    const sale2 = createSale(owner.id, {
      transactionDate: "2026-06-05",
      customerId: customer,
      paymentMethod: "CREDIT",
      dueDate: "2026-06-20",
      items: [{ productId: prodSambalBotol.id, quantity: 3, unitPrice: 25_000, discountAmount: 0 }],
    });
    expect(
      Number(
        getInventoryOverview(owner.id).finishedProducts.find((p) => p.id === prodSambalBotol.id)!
          .currentStock,
      ),
    ).toBe(5);

    reverseSale(owner.id, sale2.id, {
      reason: "Pesanan dibatalkan pelanggan sebelum pengiriman",
      reversalDate: "2026-06-05",
      mode: "RETURNED",
    });
    // Stok Sambal Botol kembali utuh menjadi 8 botol!
    expect(
      Number(
        getInventoryOverview(owner.id).finishedProducts.find((p) => p.id === prodSambalBotol.id)!
          .currentStock,
      ),
    ).toBe(8);

    // 9. Pengeluaran: Beban Listrik (Rp 50.000), Pembelian Aset Kompor (Rp 1.200.000), Prive Pemilik (Rp 300.000)
    const freshMaster = getMasterDataSnapshot(owner.id);
    const accListrik = freshMaster.accounts.find((a) => a.systemKey === "EXP_ELECTRICITY")!;
    const accEquipment = freshMaster.accounts.find((a) => a.systemKey === "EQUIPMENT")!;
    const accPrive = freshMaster.accounts.find((a) => a.systemKey === "EQUITY_DRAWING")!;

    createExpense(owner.id, {
      transactionDate: "2026-06-06",
      expenseKind: "OPERATIONAL",
      targetAccountId: accListrik.id,
      cashAccountId: cashLaci.id,
      amount: 50_000,
      description: "Token listrik warung bulan Juni",
    });

    createExpense(owner.id, {
      transactionDate: "2026-06-06",
      expenseKind: "ASSET_PURCHASE",
      targetAccountId: accEquipment.id,
      cashAccountId: bankUtama.id,
      amount: 1_200_000,
      description: "Pembelian kompor high-pressure baru",
    });

    createExpense(owner.id, {
      transactionDate: "2026-06-06",
      expenseKind: "OWNER_DRAWING",
      targetAccountId: accPrive.id,
      cashAccountId: cashLaci.id,
      amount: 300_000,
      description: "Penarikan pribadi pemilik",
    });

    // 10. Pembayaran Sebagian Utang Usaha (Rp 100.000 dari Rp 250.000) & Tolak Overpayment
    const arApBefore = getReceivablesAndPayables(owner.id);
    const payableId = String(arApBefore.payables[0].id);

    expect(() =>
      recordPayablePayment(owner.id, {
        targetId: payableId,
        paymentDate: "2026-06-07",
        cashAccountId: bankUtama.id,
        amount: 300_000, // Melebihi tagihan Rp 250.000!
      }),
    ).toThrow(/melebihi sisa utang/i);

    const payRes = recordPayablePayment(owner.id, {
      targetId: payableId,
      paymentDate: "2026-06-07",
      cashAccountId: bankUtama.id,
      amount: 100_000,
      notes: "Cicilan pertama cabai",
    });
    expect(payRes.status).toBe("PARTIAL");
    expect(payRes.remainingAmount).toBe(150_000);

    // 11. Verifikasi Laporan Laba Rugi, Neraca, Neraca Saldo, dan Arus Kas!
    // Laba Rugi:
    // - Pendapatan Bersih = 250.000 - 10.000 (diskon) = Rp 240.000 (Transfer Rp 4jt TIDAK dihitung pendapatan!)
    // - HPP = Rp 74.000
    // - Laba Kotor = Rp 166.000
    // - Beban Operasional = Rp 50.000 (Beli Kompor Rp 1,2jt & Prive Rp 300rb TIDAK dianggap beban!)
    // - Laba Bersih = 166.000 - 50.000 = Rp 116.000!
    const incomeStmt = generateFinancialReport(owner.id, {
      reportType: "INCOME_STATEMENT",
      startDate: "2026-06-01",
      endDate: "2026-06-30",
    });
    const dash = getDashboardData(owner.id, {
      preset: "custom",
      startDate: "2026-06-01",
      endDate: "2026-06-30",
    });
    expect(dash.kpis.totalRevenue).toBe(240_000);
    expect(dash.kpis.totalCogs).toBe(74_000);
    expect(dash.kpis.operatingExpense).toBe(50_000);
    expect(dash.kpis.netProfit).toBe(116_000);

    const balanceSheet = generateFinancialReport(owner.id, {
      reportType: "BALANCE_SHEET",
      startDate: "2026-06-01",
      endDate: "2026-06-30",
    });
    expect(balanceSheet.balanced).toBe(true);

    const trialBalance = generateFinancialReport(owner.id, {
      reportType: "TRIAL_BALANCE",
      startDate: "2026-06-01",
      endDate: "2026-06-30",
    });
    expect(trialBalance.balanced).toBe(true);

    const analytics = getBusinessAnalytics(owner.id, {
      startDate: "2026-06-01",
      endDate: "2026-06-30",
    });
    expect(analytics.metrics.bepRupiah).toBeGreaterThan(0);

    // 12. Verifikasi Ekspor PDF, XLSX, CSV & Imutabilitas Jurnal DB Trigger
    const pdfBuf = buildReportPdfBuffer(incomeStmt, owner.businessName);
    expect(pdfBuf.subarray(0, 8).toString("utf8")).toContain("%PDF-1.4");

    const xlsxBuf = buildReportXlsxBuffer(balanceSheet, owner.businessName);
    expect(xlsxBuf[0]).toBe(0x50); // 'P'
    expect(xlsxBuf[1]).toBe(0x4b); // 'K' (ZIP magic header)

    const csvStr = buildReportCsvString(trialBalance, owner.businessName);
    expect(csvStr).toContain("TOTAL NERACA SALDO");

    // Pastikan jurnal terposting TIDAK BISA dihapus langsung di level SQLite!
    const allJournals = listJournalEntries(owner.id);
    expect(allJournals.length).toBeGreaterThan(5);
    expect(() =>
      getDb().prepare("DELETE FROM journal_entries WHERE id = ?").run(allJournals[0].id),
    ).toThrow(/IMMUTABLE_RECORD/);

    // 13. Tutup Buku Periode Akuntansi & Tolak Transaksi Baru pada Periode Tertutup
    closeAccountingPeriod(owner.id, {
      name: "Juni 2026",
      startDate: "2026-06-01",
      endDate: "2026-06-30",
    });

    expect(() =>
      createExpense(owner.id, {
        transactionDate: "2026-06-15",
        expenseKind: "OPERATIONAL",
        targetAccountId: accListrik.id,
        cashAccountId: cashLaci.id,
        amount: 25_000,
        description: "Transaksi susulan pada bulan yang sudah ditutup",
      }),
    ).toThrow(/ditutup buku/i);

    // Neraca tetap seimbang setelah Jurnal Penutup!
    const bsAfterClose = generateFinancialReport(owner.id, {
      reportType: "BALANCE_SHEET",
      startDate: "2026-06-01",
      endDate: "2026-06-30",
    });
    expect(bsAfterClose.balanced).toBe(true);

    // 14. Backup & Validated Restore
    const backup = exportOwnerBackupJson(owner.id);
    expect(() => restoreOwnerBackupJson(owner.id, backup, "SALAH KONFIRMASI")).toThrow(
      /PULIHKAN DATA/,
    );
    const restored = restoreOwnerBackupJson(owner.id, backup, "PULIHKAN DATA");
    expect(restored.journalCount).toBeGreaterThan(5);
  });

  it("menjamin atomisitas transaksi (rollback penuh saat stok bahan ke-2 kurang) dan isolasi penuh antar akun pemilik usaha", async () => {
    const { user: ownerA } = await registerOwnerAccount({
      fullName: "Pemilik A",
      businessName: "Kuliner A",
      businessType: "KULINER",
      email: "a@umkm.id",
      password: "PasswordAman123!",
    });
    const { user: ownerB } = await registerOwnerAccount({
      fullName: "Pemilik B",
      businessName: "Kuliner B",
      businessType: "KULINER",
      email: "b@umkm.id",
      password: "PasswordAman123!",
    });

    const masterA = getMasterDataSnapshot(ownerA.id);
    const masterB = getMasterDataSnapshot(ownerB.id);
    const unitGrA = masterA.units.find((u) => u.symbol === "gr")!;
    const unitPcsA = masterA.units.find((u) => u.symbol === "pcs")!;
    const cashA = masterA.cashAccounts[0]!;

    const ing1 = createMasterEntity(ownerA.id, "ingredient", {
      code: "ING-1",
      name: "Tepung",
      unitId: unitGrA.id,
      minStock: 0,
    });
    const ing2 = createMasterEntity(ownerA.id, "ingredient", {
      code: "ING-2",
      name: "Keju",
      unitId: unitGrA.id,
      minStock: 0,
    });

    // Isi stok awal Tepung cukup (1.000 gr), tapi Keju hanya 10 gr
    createStockAdjustment(ownerA.id, {
      adjustmentDate: "2026-07-01",
      itemType: "INGREDIENT",
      itemId: ing1.id,
      adjustmentType: "OPENING_STOCK",
      quantity: 1000,
      unitCost: 15,
      reasonCategory: "STOK_AWAL",
      notes: "Stok awal tepung",
    });
    createStockAdjustment(ownerA.id, {
      adjustmentDate: "2026-07-01",
      itemType: "INGREDIENT",
      itemId: ing2.id,
      adjustmentType: "OPENING_STOCK",
      quantity: 10,
      unitCost: 120,
      reasonCategory: "STOK_AWAL",
      notes: "Stok awal keju sedikit",
    });

    const prod = createMasterEntity(ownerA.id, "product", {
      sku: "ROTI-KEJU",
      name: "Roti Keju",
      unitId: unitPcsA.id,
      inventoryMode: "MADE_TO_ORDER",
      sellingPrice: 15_000,
      minStock: 0,
    });

    saveProductRecipe(ownerA.id, {
      productId: prod.id,
      name: "Resep Roti Keju",
      yieldQty: 1,
      overheadCost: 0,
      items: [
        { ingredientId: ing1.id, quantity: 100, unitId: unitGrA.id },
        { ingredientId: ing2.id, quantity: 50, unitId: unitGrA.id }, // Butuh 50 gr, tersedia hanya 10 gr!
      ],
    });

    const journalCountBefore = listJournalEntries(ownerA.id).length;

    // Penjualan harus GAGAL karena Keju kurang, dan stok Tepung WAJIB tetap 1.000 gr (rollback atomik!)
    expect(() =>
      createSale(ownerA.id, {
        transactionDate: "2026-07-02",
        paymentMethod: "CASH",
        cashAccountId: cashA.id,
        items: [{ productId: prod.id, quantity: 1, unitPrice: 15_000, discountAmount: 0 }],
      }),
    ).toThrow(/Keju.*tidak mencukupi/i);

    const invAfterRollback = getInventoryOverview(ownerA.id);
    const tepungAfter = invAfterRollback.ingredients.find((i) => i.id === ing1.id)!;
    expect(Number(tepungAfter.currentStock)).toBe(1000);
    expect(listJournalEntries(ownerA.id).length).toBe(journalCountBefore);

    // Verifikasi Isolasi Data: Pemilik B tidak boleh melihat produk, bahan baku, atau jurnal Pemilik A
    expect(masterB.products.length).toBe(0);
    expect(listJournalEntries(ownerB.id).length).toBe(0);

    // Pemilik B tidak boleh menggunakan akun milik Pemilik A
    expect(() =>
      createExpense(ownerB.id, {
        transactionDate: "2026-07-02",
        expenseKind: "OPERATIONAL",
        targetAccountId: masterA.accounts.find((a) => a.accountGroup === "EXPENSE")!.id,
        cashAccountId: masterB.cashAccounts[0]!.id,
        amount: 20_000,
        description: "Percobaan akses lintas akun",
      }),
    ).toThrow();

    // Tambahan: tes pelunasan piutang & retur pembelian pada Pemilik A
    const custA = createMasterEntity(ownerA.id, "customer", {
      code: "CUST-02",
      name: "Katering Maju",
    });
    const supA = createMasterEntity(ownerA.id, "supplier", {
      code: "SUP-02",
      name: "Distributor Keju",
    });

    const purKeju = createPurchase(ownerA.id, {
      transactionDate: "2026-07-02",
      supplierId: supA.id,
      paymentMethod: "CASH",
      cashAccountId: cashA.id,
      items: [
        {
          itemType: "INGREDIENT",
          itemId: ing2.id,
          purchaseUnitId: unitGrA.id,
          quantity: 500,
          unitPrice: 120,
          discountAmount: 0,
        },
      ],
    });

    // Sekarang penjualan kredit Roti Keju berhasil!
    createSale(ownerA.id, {
      transactionDate: "2026-07-03",
      customerId: custA.id,
      paymentMethod: "CREDIT",
      dueDate: "2026-07-10",
      items: [{ productId: prod.id, quantity: 2, unitPrice: 15_000, discountAmount: 0 }],
    });

    const arList = getReceivablesAndPayables(ownerA.id).receivables;
    expect(arList.length).toBe(1);
    const recPay = recordReceivablePayment(ownerA.id, {
      targetId: String(arList[0].id),
      paymentDate: "2026-07-04",
      cashAccountId: cashA.id,
      amount: 30_000,
      notes: "Pelunasan penuh katering",
    });
    expect(recPay.status).toBe("PAID");

    // Retur pembelian keju gagal jika stok tersisa < 500 gr (karena sudah dipakai 100 gr dari 510 gr -> sisa 410 gr)
    expect(() =>
      reversePurchase(ownerA.id, purKeju.id, {
        reason: "Coba retur padahal sudah terpakai",
      }),
    ).toThrow(/terpakai/i);
  });
});
