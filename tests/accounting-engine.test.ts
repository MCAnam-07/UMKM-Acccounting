import { describe, expect, it } from "vitest";
import {
  buildReversalLines,
  computeSignedBalance,
  validateDoubleEntryLines,
} from "@/lib/accounting/journal-validator";
import { D, round2 } from "@/lib/accounting/money";
import {
  computePurchaseReturnOut,
  computeStockIn,
  computeStockOut,
} from "@/lib/inventory/moving-average";
import { calculateRecipeCostSummary } from "@/lib/inventory/recipe-calculator";
import { convertQuantity, resolveConversionFactor } from "@/lib/inventory/unit-conversion";

describe("Core Accounting & Inventory Mathematical Engine (Decimal.js)", () => {
  it("hindari galat floating-point IEEE 754 (0.1 + 0.2 === 0.30)", () => {
    const res = round2(D("0.1").plus("0.2"));
    expect(res.toFixed(2)).toBe("0.30");
  });

  it("memvalidasi keseimbangan jurnal berpasangan dan menolak jurnal tidak seimbang / negatif", () => {
    const valid = validateDoubleEntryLines([
      { accountId: "acc-cash", description: "Kas masuk", debit: 150000, credit: 0 },
      { accountId: "acc-rev", description: "Penjualan", debit: 0, credit: 150000 },
    ]);
    expect(valid.totalDebitNumber).toBe(150000);
    expect(valid.totalCreditNumber).toBe(150000);

    expect(() =>
      validateDoubleEntryLines([
        { accountId: "acc-cash", debit: 150000, credit: 0 },
        { accountId: "acc-rev", debit: 0, credit: 149999.99 },
      ]),
    ).toThrow(/tidak seimbang/i);

    expect(() =>
      validateDoubleEntryLines([
        { accountId: "acc-cash", debit: -5000, credit: 0 },
        { accountId: "acc-rev", debit: 0, credit: -5000 },
      ]),
    ).toThrow(/negatif/i);

    expect(() =>
      validateDoubleEntryLines([{ accountId: "acc-cash", debit: 10000, credit: 0 }]),
    ).toThrow(/minimal 2 baris/i);
  });

  it("menghitung Moving Weighted Average secara presisi saat pembelian bertahap, penjualan, dan retur", () => {
    // Pembelian 1: 10.000 gr Ayam senilai Rp 350.000 -> Rp 35 / gr
    const in1 = computeStockIn({ currentStock: 0, avgCost: 0 }, 10000, 350000, "Daging Ayam");
    expect(in1.qtyAfter.toNumber()).toBe(10000);
    expect(in1.avgCostAfter.toNumber()).toBe(35);

    // Pembelian 2: 10.000 gr Ayam senilai Rp 390.000 -> (350.000 + 390.000) / 20.000 = Rp 37 / gr
    const in2 = computeStockIn(
      { currentStock: in1.qtyAfter, avgCost: in1.avgCostAfter },
      10000,
      390000,
      "Daging Ayam",
    );
    expect(in2.qtyAfter.toNumber()).toBe(20000);
    expect(in2.avgCostAfter.toNumber()).toBe(37);

    // Pemakaian 750 gr untuk 5 porsi Ayam Geprek -> HPP = 750 * 37 = Rp 27.750
    const out1 = computeStockOut(
      { currentStock: in2.qtyAfter, avgCost: in2.avgCostAfter },
      750,
      "Daging Ayam",
    );
    expect(out1.totalCost.toNumber()).toBe(27750);
    expect(out1.qtyAfter.toNumber()).toBe(19250);
    expect(out1.avgCostAfter.toNumber()).toBe(37);

    // Menolak stok negatif
    expect(() =>
      computeStockOut({ currentStock: out1.qtyAfter, avgCost: out1.avgCostAfter }, 25000, "Ayam"),
    ).toThrow(/tidak mencukupi/i);

    // Retur pembelian kembali dari posisi 20.000 gr @ Rp 37 (retur 10.000 gr senilai Rp 390.000) -> kembali ke Rp 35/gr
    const ret = computePurchaseReturnOut(
      { currentStock: 20000, avgCost: 37 },
      10000,
      390000,
      "Daging Ayam",
    );
    expect(ret.qtyAfter.toNumber()).toBe(10000);
    expect(ret.avgCostAfter.toNumber()).toBe(35);
  });

  it("menyelesaikan konversi satuan bertingkat (kg <-> gr <-> mg) dan HPP resep Ayam Geprek", () => {
    const rules = [
      { fromUnitId: "u-kg", toUnitId: "u-gr", multiplier: 1000 },
      { fromUnitId: "u-gr", toUnitId: "u-mg", multiplier: 1000 },
      { fromUnitId: "u-liter", toUnitId: "u-ml", multiplier: 1000 },
    ];

    expect(resolveConversionFactor("u-kg", "u-mg", rules).toNumber()).toBe(1_000_000);
    expect(convertQuantity(2.5, "u-kg", "u-gr", rules).convertedQuantity.toNumber()).toBe(2500);

    const summary = calculateRecipeCostSummary({
      yieldQty: 1,
      overheadCost: 500,
      sellingPrice: 18000,
      conversionRules: rules,
      items: [
        {
          ingredientId: "i-ayam",
          ingredientName: "Daging Ayam",
          baseUnitId: "u-gr",
          baseUnitSymbol: "gr",
          avgCostPerBaseUnit: 37, // Rp 37/gr
          currentStockInBaseUnit: 1500,
          recipeQuantity: 0.15, // 0.15 kg = 150 gr -> Rp 5.550
          recipeUnitId: "u-kg",
          recipeUnitSymbol: "kg",
        },
        {
          ingredientId: "i-minyak",
          ingredientName: "Minyak Goreng",
          baseUnitId: "u-ml",
          baseUnitSymbol: "ml",
          avgCostPerBaseUnit: 18, // Rp 18/ml
          currentStockInBaseUnit: 2000,
          recipeQuantity: 50, // 50 ml -> Rp 900
          recipeUnitId: "u-ml",
          recipeUnitSymbol: "ml",
        },
      ],
    });

    // Material = 5.550 + 900 = 6.450; Overhead = 500; Total HPP/porsi = 6.950
    expect(summary.materialCostPerBatch).toBe(6450);
    expect(summary.hppPerUnit).toBe(6950);
    expect(summary.grossProfitPerUnit).toBe(11050);
    expect(summary.maxProduciblePortions).toBe(10); // 1.500 gr / 150 gr = 10 porsi

    // Cek helper pembalik jurnal & saldo normal
    const rev = buildReversalLines(
      [{ accountId: "a1", description: "Tes", debit: 10000, credit: 0 }],
      "Koreksi",
    );
    expect(D(rev[0].credit).toNumber()).toBe(10000);
    expect(computeSignedBalance("CREDIT", 2000, 10000).toNumber()).toBe(8000);
  });
});
