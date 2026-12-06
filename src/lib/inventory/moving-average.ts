import { Decimal, type DecimalInput, round2, round4, round6 } from "@/lib/accounting/money";
import { AppError } from "@/lib/errors";

export interface StockState {
  currentStock: DecimalInput;
  avgCost: DecimalInput;
}

export interface StockMutationResult {
  qtyBefore: Decimal;
  qtyAfter: Decimal;
  avgCostBefore: Decimal;
  avgCostAfter: Decimal;
  unitCost: Decimal;
  totalCost: Decimal;
}

/**
 * Moving Weighted Average (Rata-Rata Tertimbang Bergerak) on Stock In:
 * New Value = (Old Stock * Old Avg Cost) + Net Acquisition Cost
 * New Stock = Old Stock + In Quantity
 * New Avg Cost = New Value / New Stock
 */
export function computeStockIn(
  state: StockState,
  inQuantity: DecimalInput,
  netAcquisitionTotalCost: DecimalInput,
  itemName = "Item",
): StockMutationResult {
  const qtyBefore = round4(state.currentStock);
  const avgCostBefore = round6(state.avgCost);
  const qtyIn = round4(inQuantity);
  const totalCost = round2(netAcquisitionTotalCost);

  if (qtyIn.lte(0)) {
    throw new AppError("VALIDATION_ERROR", `Kuantitas masuk untuk "${itemName}" harus lebih dari 0.`);
  }
  if (totalCost.lt(0)) {
    throw new AppError("VALIDATION_ERROR", `Nilai perolehan untuk "${itemName}" tidak boleh negatif.`);
  }

  const valueBefore = round2(qtyBefore.mul(avgCostBefore));
  const valueAfter = valueBefore.plus(totalCost);
  const qtyAfter = round4(qtyBefore.plus(qtyIn));
  const avgCostAfter = qtyAfter.gt(0) ? round6(valueAfter.div(qtyAfter)) : new Decimal(0);
  const unitCost = round6(totalCost.div(qtyIn));

  return {
    qtyBefore,
    qtyAfter,
    avgCostBefore,
    avgCostAfter,
    unitCost,
    totalCost,
  };
}

/**
 * Moving Weighted Average on Stock Out (Sale / Production Consumption / Decrease Adjustment):
 * - Strictly forbids negative stock (qtyOut <= qtyBefore)
 * - Uses current avgCost
 * - If stock becomes exactly 0, takes full remaining book value to prevent rounding residue
 */
export function computeStockOut(
  state: StockState,
  outQuantity: DecimalInput,
  itemName = "Item",
): StockMutationResult {
  const qtyBefore = round4(state.currentStock);
  const avgCostBefore = round6(state.avgCost);
  const qtyOut = round4(outQuantity);

  if (qtyOut.lte(0)) {
    throw new AppError("VALIDATION_ERROR", `Kuantitas keluar untuk "${itemName}" harus lebih dari 0.`);
  }

  if (qtyOut.gt(qtyBefore)) {
    throw new AppError(
      "INSUFFICIENT_STOCK",
      `Stok "${itemName}" tidak mencukupi. Tersedia: ${qtyBefore.toNumber()}, dibutuhkan: ${qtyOut.toNumber()}.`,
      400,
    );
  }

  const qtyAfter = round4(qtyBefore.minus(qtyOut));
  const valueBefore = round2(qtyBefore.mul(avgCostBefore));
  const totalCost = qtyAfter.isZero() ? valueBefore : round2(qtyOut.mul(avgCostBefore));

  // Keep last avgCost reference if stock reaches 0 (inventory value 0 * avgCost = 0)
  const avgCostAfter = avgCostBefore;

  return {
    qtyBefore,
    qtyAfter,
    avgCostBefore,
    avgCostAfter,
    unitCost: avgCostBefore,
    totalCost,
  };
}

/**
 * Reverses a previous purchase (Purchase Return / Void):
 * Removes the returned quantity and returned acquisition cost while keeping average cost non-negative.
 */
export function computePurchaseReturnOut(
  state: StockState,
  returnBaseQty: DecimalInput,
  originalNetCost: DecimalInput,
  itemName = "Item",
): StockMutationResult {
  const qtyBefore = round4(state.currentStock);
  const avgCostBefore = round6(state.avgCost);
  const qtyOut = round4(returnBaseQty);
  const targetReturnCost = round2(originalNetCost);

  if (qtyOut.lte(0)) {
    throw new AppError("VALIDATION_ERROR", `Kuantitas retur pembelian "${itemName}" harus lebih dari 0.`);
  }
  if (qtyOut.gt(qtyBefore)) {
    throw new AppError(
      "INSUFFICIENT_STOCK",
      `Tidak dapat meretur pembelian "${itemName}" karena sebagian stok telah terpakai. Sisa stok: ${qtyBefore.toNumber()}, kuantitas retur: ${qtyOut.toNumber()}.`,
      400,
    );
  }

  const valueBefore = round2(qtyBefore.mul(avgCostBefore));
  const qtyAfter = round4(qtyBefore.minus(qtyOut));
  const deductedValue = Decimal.min(valueBefore, targetReturnCost);
  const valueAfter = Decimal.max(new Decimal(0), valueBefore.minus(deductedValue));
  const avgCostAfter = qtyAfter.gt(0) ? round6(valueAfter.div(qtyAfter)) : new Decimal(0);
  const unitCost = round6(deductedValue.div(qtyOut));

  return {
    qtyBefore,
    qtyAfter,
    avgCostBefore,
    avgCostAfter,
    unitCost,
    totalCost: deductedValue,
  };
}
