import { D, Decimal, type DecimalInput, round2, round4, toMoneyNumber, toQtyNumber } from "@/lib/accounting/money";
import { AppError } from "@/lib/errors";
import { type ConversionRule, resolveConversionFactor } from "@/lib/inventory/unit-conversion";

export interface RecipeIngredientSpec {
  ingredientId: string;
  ingredientName: string;
  baseUnitId: string;
  baseUnitSymbol: string;
  avgCostPerBaseUnit: DecimalInput;
  currentStockInBaseUnit: DecimalInput;
  recipeQuantity: DecimalInput;
  recipeUnitId: string;
  recipeUnitSymbol: string;
}

export interface RecipeCalculationInput {
  yieldQty: DecimalInput;
  overheadCost: DecimalInput;
  sellingPrice: DecimalInput;
  items: RecipeIngredientSpec[];
  conversionRules: ConversionRule[];
  unitLabels?: Record<string, string>;
}

export interface CalculatedRecipeLine {
  ingredientId: string;
  ingredientName: string;
  recipeQuantity: number;
  recipeUnitSymbol: string;
  conversionFactorToBase: number;
  baseQuantityPerBatch: number;
  baseQuantityPerPortion: number;
  baseUnitSymbol: string;
  avgCostPerBaseUnit: number;
  batchLineCost: number;
  portionLineCost: number;
  currentStockInBaseUnit: number;
}

export interface CalculatedRecipeSummary {
  yieldQty: number;
  materialCostPerBatch: number;
  overheadCostPerBatch: number;
  totalBatchCost: number;
  hppPerUnit: number;
  sellingPrice: number;
  grossProfitPerUnit: number;
  grossMarginPercent: number;
  maxProduciblePortions: number;
  lines: CalculatedRecipeLine[];
}

/**
 * Calculates recipe breakdown, material HPP, overhead allocation, gross margin,
 * and maximum producible portions based on current ingredient stock.
 */
export function calculateRecipeCostSummary(input: RecipeCalculationInput): CalculatedRecipeSummary {
  const yieldQty = D(input.yieldQty);
  if (yieldQty.lte(0)) {
    throw new AppError("VALIDATION_ERROR", "Jumlah hasil porsi resep harus lebih besar dari 0.");
  }

  const overheadBatch = round2(input.overheadCost ?? 0);
  if (overheadBatch.lt(0)) {
    throw new AppError("VALIDATION_ERROR", "Biaya tambahan produksi tidak boleh negatif.");
  }

  const sellingPrice = round2(input.sellingPrice ?? 0);
  let materialBatchTotal = new Decimal(0);
  let maxPortions: Decimal | null = null;

  const lines: CalculatedRecipeLine[] = input.items.map((item) => {
    const recipeQty = D(item.recipeQuantity);
    if (recipeQty.lte(0)) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Takaran bahan "${item.ingredientName}" harus lebih besar dari 0.`,
      );
    }

    const factor = resolveConversionFactor(
      item.recipeUnitId,
      item.baseUnitId,
      input.conversionRules,
      input.unitLabels,
    );

    const baseQtyBatch = round4(recipeQty.mul(factor));
    const baseQtyPortion = round4(baseQtyBatch.div(yieldQty));
    const avgCost = D(item.avgCostPerBaseUnit);
    const batchLineCost = round2(baseQtyBatch.mul(avgCost));
    const portionLineCost = round2(batchLineCost.div(yieldQty));
    const stock = D(item.currentStockInBaseUnit);

    materialBatchTotal = materialBatchTotal.plus(batchLineCost);

    if (baseQtyPortion.gt(0)) {
      const possibleFromThisIngredient = stock.div(baseQtyPortion).floor();
      if (maxPortions === null || possibleFromThisIngredient.lt(maxPortions)) {
        maxPortions = Decimal.max(new Decimal(0), possibleFromThisIngredient);
      }
    }

    return {
      ingredientId: item.ingredientId,
      ingredientName: item.ingredientName,
      recipeQuantity: toQtyNumber(recipeQty),
      recipeUnitSymbol: item.recipeUnitSymbol,
      conversionFactorToBase: factor.toNumber(),
      baseQuantityPerBatch: toQtyNumber(baseQtyBatch),
      baseQuantityPerPortion: toQtyNumber(baseQtyPortion),
      baseUnitSymbol: item.baseUnitSymbol,
      avgCostPerBaseUnit: avgCost.toDecimalPlaces(4).toNumber(),
      batchLineCost: toMoneyNumber(batchLineCost),
      portionLineCost: toMoneyNumber(portionLineCost),
      currentStockInBaseUnit: toQtyNumber(stock),
    };
  });

  const totalBatchCost = round2(materialBatchTotal.plus(overheadBatch));
  const hppPerUnit = round2(totalBatchCost.div(yieldQty));
  const grossProfitPerUnit = round2(sellingPrice.minus(hppPerUnit));
  const grossMarginPercent = sellingPrice.gt(0)
    ? grossProfitPerUnit.div(sellingPrice).mul(100).toDecimalPlaces(2).toNumber()
    : 0;

  const portionCaps = input.items
    .map((item, idx) => {
      const line = lines[idx];
      if (!line || line.baseQuantityPerPortion <= 0) return null;
      return Math.max(0, Math.floor(Number(item.currentStockInBaseUnit) / line.baseQuantityPerPortion));
    })
    .filter((v): v is number => v !== null);

  return {
    yieldQty: toQtyNumber(yieldQty),
    materialCostPerBatch: toMoneyNumber(materialBatchTotal),
    overheadCostPerBatch: toMoneyNumber(overheadBatch),
    totalBatchCost: toMoneyNumber(totalBatchCost),
    hppPerUnit: toMoneyNumber(hppPerUnit),
    sellingPrice: toMoneyNumber(sellingPrice),
    grossProfitPerUnit: toMoneyNumber(grossProfitPerUnit),
    grossMarginPercent,
    maxProduciblePortions: portionCaps.length > 0 ? Math.min(...portionCaps) : 0,
    lines,
  };
}
