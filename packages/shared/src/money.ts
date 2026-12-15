import Decimal from 'decimal.js';

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export { Decimal };
export type MoneyInput = Decimal.Value;

export const D = (v: MoneyInput): Decimal => new Decimal(v);

/** Round to 2 decimal places (half-up). */
export const round2 = (v: MoneyInput): Decimal => D(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/**
 * BR-08: round a bill total to the nearest rupee and expose the round-off separately.
 * roundOff = rounded - exact (may be negative). total = exact + roundOff.
 */
export function roundToRupee(exact: MoneyInput): { total: Decimal; roundOff: Decimal } {
  const e = round2(exact);
  const total = e.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  return { total, roundOff: total.minus(e) };
}
