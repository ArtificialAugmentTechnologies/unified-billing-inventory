import { D, round2, roundToRupee } from './money';
import type { MoneyInput } from './money';
import type { TaxMode } from './region';

export interface CalcLineInput {
  itemId: string;
  description: string;
  hsn: string;
  gstPercent: MoneyInput;
  qty: MoneyInput;
  unitId: string;
  rate: MoneyInput;
  discountPct?: MoneyInput;
  discountAmt?: MoneyInput;
}

export interface CalcLineOutput {
  sno: number;
  itemId: string;
  description: string;
  hsn: string;
  gstPercent: string;
  qty: string;
  unitId: string;
  rate: string;
  discountPct: string;
  discountAmt: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  amount: string;
}

export interface CalcTaxSummary {
  hsn: string;
  gstPercent: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  totalTax: string;
}

export interface CalcBillResult {
  lines: CalcLineOutput[];
  taxSummary: CalcTaxSummary[];
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  roundOff: string;
  total: string;
}

/**
 * Computes bill line totals, HSN-wise tax summary, and rupee-rounded grand total (BR-07, BR-08).
 * Uses decimal.js exclusively (no JS floats).
 */
export function calculateBill(opts: {
  lines: CalcLineInput[];
  taxMode: TaxMode;
  isEstimate?: boolean;
  freight?: MoneyInput;
  otherCharges?: MoneyInput;
}): CalcBillResult {
  const effectiveMode: TaxMode = opts.isEstimate ? 'EXEMPT' : opts.taxMode;

  let sumTaxable = D(0);
  let sumCgst = D(0);
  let sumSgst = D(0);
  let sumIgst = D(0);

  const summaryMap = new Map<
    string,
    { hsn: string; gstPercent: string; taxable: ReturnType<typeof D>; cgst: ReturnType<typeof D>; sgst: ReturnType<typeof D>; igst: ReturnType<typeof D> }
  >();

  const outLines: CalcLineOutput[] = opts.lines.map((l, idx) => {
    const qty = D(l.qty);
    const rate = D(l.rate);
    const gstPct = effectiveMode === 'EXEMPT' ? D(0) : D(l.gstPercent);

    const gross = round2(qty.times(rate));
    let discPct = D(l.discountPct ?? 0);
    let discAmt: ReturnType<typeof D>;
    if (l.discountAmt !== undefined && String(l.discountAmt).trim() !== '') {
      const rawAmt = round2(D(l.discountAmt));
      discAmt = rawAmt.lt(0) ? D(0) : rawAmt.gt(gross) ? gross : rawAmt;
      discPct = gross.gt(0) ? round2(discAmt.div(gross).times(100)) : D(0);
    } else {
      discAmt = round2(gross.times(discPct).div(100));
    }
    const taxable = round2(gross.minus(discAmt));

    let cgst = D(0);
    let sgst = D(0);
    let igst = D(0);

    if (effectiveMode === 'CGST_SGST' && !gstPct.isZero()) {
      const half = gstPct.div(2);
      cgst = round2(taxable.times(half).div(100));
      sgst = round2(taxable.times(half).div(100));
    } else if (effectiveMode === 'IGST' && !gstPct.isZero()) {
      igst = round2(taxable.times(gstPct).div(100));
    }

    const lineAmt = round2(taxable.plus(cgst).plus(sgst).plus(igst));

    sumTaxable = sumTaxable.plus(taxable);
    sumCgst = sumCgst.plus(cgst);
    sumSgst = sumSgst.plus(sgst);
    sumIgst = sumIgst.plus(igst);

    const key = `${l.hsn}__${gstPct.toFixed(2)}`;
    const prev = summaryMap.get(key) ?? {
      hsn: l.hsn,
      gstPercent: gstPct.toFixed(2),
      taxable: D(0),
      cgst: D(0),
      sgst: D(0),
      igst: D(0),
    };
    prev.taxable = prev.taxable.plus(taxable);
    prev.cgst = prev.cgst.plus(cgst);
    prev.sgst = prev.sgst.plus(sgst);
    prev.igst = prev.igst.plus(igst);
    summaryMap.set(key, prev);

    return {
      sno: idx + 1,
      itemId: l.itemId,
      description: l.description,
      hsn: l.hsn,
      gstPercent: gstPct.toFixed(2),
      qty: qty.toFixed(3),
      unitId: l.unitId,
      rate: round2(rate).toFixed(2),
      discountPct: round2(discPct).toFixed(2),
      discountAmt: discAmt.toFixed(2),
      taxable: taxable.toFixed(2),
      cgst: cgst.toFixed(2),
      sgst: sgst.toFixed(2),
      igst: igst.toFixed(2),
      amount: lineAmt.toFixed(2),
    };
  });

  const freight = round2(opts.freight ?? 0);
  const other = round2(opts.otherCharges ?? 0);
  const exactTotal = sumTaxable.plus(sumCgst).plus(sumSgst).plus(sumIgst).plus(freight).plus(other);
  const { total, roundOff } = roundToRupee(exactTotal);

  const taxSummary: CalcTaxSummary[] = [...summaryMap.values()].map((s) => ({
    hsn: s.hsn,
    gstPercent: s.gstPercent,
    taxable: s.taxable.toFixed(2),
    cgst: s.cgst.toFixed(2),
    sgst: s.sgst.toFixed(2),
    igst: s.igst.toFixed(2),
    totalTax: s.cgst.plus(s.sgst).plus(s.igst).toFixed(2),
  }));

  return {
    lines: outLines,
    taxSummary,
    taxable: sumTaxable.toFixed(2),
    cgst: sumCgst.toFixed(2),
    sgst: sumSgst.toFixed(2),
    igst: sumIgst.toFixed(2),
    roundOff: roundOff.toFixed(2),
    total: total.toFixed(2),
  };
}
