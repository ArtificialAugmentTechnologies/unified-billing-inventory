import { describe, expect, it } from 'vitest';
import {
  amountInWords,
  deriveRegion,
  financialYearOf,
  formatDate,
  formatINR,
  formatSeriesNumber,
  integerToWords,
  ledgerInputSchema,
  parseDate,
  roundToRupee,
} from '../src';

describe('formatINR', () => {
  it('groups in Indian style', () => {
    expect(formatINR('5276735')).toBe('52,76,735.00');
    expect(formatINR('0')).toBe('0.00');
    expect(formatINR('999.5')).toBe('999.50');
    expect(formatINR('1000')).toBe('1,000.00');
    expect(formatINR('100000')).toBe('1,00,000.00');
    expect(formatINR('12345678.9')).toBe('1,23,45,678.90');
  });
  it('handles negatives and zero decimals', () => {
    expect(formatINR('-1234567.891')).toBe('-12,34,567.89');
    expect(formatINR('1234567', 0)).toBe('12,34,567');
  });
  it('does not lose precision beyond float range', () => {
    expect(formatINR('9007199254740993.10')).toBe('9,00,71,99,25,47,40,993.10');
  });
});

describe('amountInWords', () => {
  it('writes rupees only', () => {
    expect(amountInWords('0')).toBe('Rupees Zero Only');
    expect(amountInWords('1')).toBe('Rupees One Only');
    expect(amountInWords('118')).toBe('Rupees One Hundred and Eighteen Only');
    expect(amountInWords('1000')).toBe('Rupees One Thousand Only');
  });
  it('writes lakhs and crores', () => {
    expect(amountInWords('5276735')).toBe(
      'Rupees Fifty Two Lakh Seventy Six Thousand Seven Hundred and Thirty Five Only',
    );
    expect(amountInWords('10000000')).toBe('Rupees One Crore Only');
  });
  it('includes paise', () => {
    expect(amountInWords('1.5')).toBe('Rupees One and Fifty Paise Only');
    expect(amountInWords('0.02')).toBe('Rupees Zero and Two Paise Only');
  });
  it('integerToWords validates input', () => {
    expect(() => integerToWords(-1)).toThrow();
    expect(integerToWords(21)).toBe('Twenty One');
  });
});

describe('dates', () => {
  it('formats dd/mm/yyyy', () => {
    expect(formatDate('2026-04-01')).toBe('01/04/2026');
    expect(formatDate(new Date('2026-12-15T10:00:00Z'))).toBe('15/12/2026');
  });
  it('uses IST for Date objects', () => {
    expect(formatDate(new Date('2026-03-31T20:00:00Z'))).toBe('01/04/2026');
  });
  it('parses dd/mm/yyyy', () => {
    expect(parseDate('5/4/2026')).toBe('2026-04-05');
    expect(parseDate('31/02/2026')).toBeNull();
    expect(parseDate('abc')).toBeNull();
  });
});

describe('financial year and series', () => {
  it('derives FY boundaries', () => {
    expect(financialYearOf('2026-03-31').label).toBe('2025-26');
    expect(financialYearOf('2026-04-01').label).toBe('2026-27');
    expect(financialYearOf('2026-04-01').end).toBe('2027-03-31');
  });
  it('formats series numbers', () => {
    const fy = financialYearOf('2026-08-01');
    expect(formatSeriesNumber('{number}/{fy}', { prefix: '', number: 386, fy })).toBe('386/2026-27');
    expect(formatSeriesNumber('{prefix}{number}', { prefix: 'H-', number: 1843, fy })).toBe('H-1843');
    expect(formatSeriesNumber('{number}/{fyStart}', { prefix: '', number: 264, fy })).toBe('264/2026');
    expect(formatSeriesNumber('{prefix}{number}', { prefix: 'A', number: 7, fy, padding: 4 })).toBe('A0007');
  });
});

describe('roundToRupee (BR-08)', () => {
  it('rounds and exposes round-off', () => {
    const r = roundToRupee('1234.98');
    expect(r.total.toString()).toBe('1235');
    expect(r.roundOff.toFixed(2)).toBe('0.02');
    const s = roundToRupee('1234.40');
    expect(s.total.toString()).toBe('1234');
    expect(s.roundOff.toFixed(2)).toBe('-0.40');
  });
  it('rounds .50 up', () => {
    expect(roundToRupee('10.50').total.toString()).toBe('11');
  });
});

describe('deriveRegion (BR-06)', () => {
  it('maps regions', () => {
    expect(deriveRegion('India', '33')).toBe('PRIMARY');
    expect(deriveRegion('india', '29')).toBe('SECONDARY');
    expect(deriveRegion('UAE', null)).toBe('THIRD');
  });
});

describe('ledgerInputSchema (BR-04)', () => {
  const base = {
    name: ' sri murugan motors ',
    category: 'BUYER',
    addressLine1: '12 Main Road',
    stateCode: '33',
    mobile: '9876543210',
  };
  it('upper-cases the name', () => {
    const r = ledgerInputSchema.parse(base);
    expect(r.name).toBe('SRI MURUGAN MOTORS');
    expect(r.country).toBe('India');
  });
  it('validates GSTIN and PIN', () => {
    expect(ledgerInputSchema.safeParse({ ...base, gstin: '33ABCDE1234F1Z5' }).success).toBe(true);
    expect(ledgerInputSchema.safeParse({ ...base, gstin: 'URD' }).success).toBe(true);
    expect(ledgerInputSchema.safeParse({ ...base, gstin: '' }).success).toBe(true);
    expect(ledgerInputSchema.safeParse({ ...base, gstin: 'BAD' }).success).toBe(false);
    expect(ledgerInputSchema.safeParse({ ...base, pin: '12' }).success).toBe(false);
  });
});
