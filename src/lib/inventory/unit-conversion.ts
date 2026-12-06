import { D, Decimal, type DecimalInput, round4, round6 } from "@/lib/accounting/money";
import { AppError } from "@/lib/errors";

export interface ConversionRule {
  fromUnitId: string;
  toUnitId: string;
  multiplier: DecimalInput;
}

/**
 * Resolves conversion factor from `fromUnitId` to `toUnitId` using direct, inverse,
 * or transitive BFS rules (e.g. kg -> gr -> mg).
 * Meaning: 1 [fromUnit] = factor [toUnit].
 */
export function resolveConversionFactor(
  fromUnitId: string,
  toUnitId: string,
  rules: ConversionRule[],
  unitLabels?: Record<string, string>,
): Decimal {
  if (fromUnitId === toUnitId) {
    return new Decimal(1);
  }

  const adjacency = new Map<string, Array<{ target: string; factor: Decimal }>>();
  const addEdge = (source: string, target: string, factor: Decimal) => {
    const list = adjacency.get(source) ?? [];
    list.push({ target, factor });
    adjacency.set(source, list);
  };

  for (const rule of rules) {
    const mult = D(rule.multiplier);
    if (mult.lte(0)) continue;
    addEdge(rule.fromUnitId, rule.toUnitId, mult);
    addEdge(rule.toUnitId, rule.fromUnitId, new Decimal(1).div(mult));
  }

  const visited = new Set<string>([fromUnitId]);
  const queue: Array<{ unitId: string; factor: Decimal; depth: number }> = [
    { unitId: fromUnitId, factor: new Decimal(1), depth: 0 },
  ];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.depth >= 5) continue;

    const neighbors = adjacency.get(current.unitId) ?? [];
    for (const edge of neighbors) {
      if (visited.has(edge.target)) continue;
      const nextFactor = current.factor.mul(edge.factor);
      if (edge.target === toUnitId) {
        return round6(nextFactor);
      }
      visited.add(edge.target);
      queue.push({
        unitId: edge.target,
        factor: nextFactor,
        depth: current.depth + 1,
      });
    }
  }

  const fromName = unitLabels?.[fromUnitId] ?? fromUnitId;
  const toName = unitLabels?.[toUnitId] ?? toUnitId;
  throw new AppError(
    "INVALID_CONVERSION",
    `Konversi satuan dari "${fromName}" ke "${toName}" belum ditemukan. Silakan tambahkan aturan konversi satuan di menu Master Data > Satuan.`,
    400,
  );
}

export function convertQuantity(
  quantity: DecimalInput,
  fromUnitId: string,
  toUnitId: string,
  rules: ConversionRule[],
  unitLabels?: Record<string, string>,
): { convertedQuantity: Decimal; factor: Decimal } {
  const qty = D(quantity);
  if (qty.lte(0)) {
    throw new AppError("VALIDATION_ERROR", "Kuantitas konversi harus lebih besar dari 0.");
  }
  const factor = resolveConversionFactor(fromUnitId, toUnitId, rules, unitLabels);
  return {
    factor,
    convertedQuantity: round4(qty.mul(factor)),
  };
}
