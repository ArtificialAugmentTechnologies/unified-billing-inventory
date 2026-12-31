import { describe, expect, it } from 'vitest';
import { calculateBill } from '../src';

describe('calculateBill (BR-07, BR-08)', () => {
  it('computes mixed 5% and 18% GST with HSN summary and rupee rounding', () => {
    const r = calculateBill({
      taxMode: 'CGST_SGST',
      lines: [
        { itemId: '1', description: 'Rod', hsn: '8311', gstPercent: '5.00', qty: '10', unitId: 'u1', rate: '45.225' },
        { itemId: '2', description: 'Wheel', hsn: '6804', gstPercent: '18.00', qty: '5', unitId: 'u1', rate: '110.16' },
      ],
    });
    expect(r.taxable).toBe('1003.05');
    expect(r.cgst).toBe('60.88');
    expect(r.sgst).toBe('60.88');
    expect(r.igst).toBe('0.00');
    expect(r.total).toBe('1125.00');
    expect(r.roundOff).toBe('0.19');
    expect(r.taxSummary).toHaveLength(2);
  });

  it('computes IGST for SECONDARY and zero tax for EXEMPT/ESTIMATE', () => {
    const igst = calculateBill({
      taxMode: 'IGST',
      lines: [{ itemId: '1', description: 'Bumper', hsn: '8714', gstPercent: '18.00', qty: '2', unitId: 'u1', rate: '500' }],
    });
    expect(igst.igst).toBe('180.00');
    expect(igst.cgst).toBe('0.00');
    expect(igst.total).toBe('1180.00');

    const est = calculateBill({
      taxMode: 'CGST_SGST',
      isEstimate: true,
      lines: [{ itemId: '1', description: 'Bumper', hsn: '8714', gstPercent: '18.00', qty: '2', unitId: 'u1', rate: '500' }],
    });
    expect(est.cgst).toBe('0.00');
    expect(est.total).toBe('1000.00');
  });
});
