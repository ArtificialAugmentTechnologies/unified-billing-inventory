import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boot } from './helpers';
import type { Harness } from './helpers';
import { allocateNumber } from '../src/services/numbering';

let h: Harness;
beforeAll(async () => { h = await boot(); });
afterAll(async () => { await h.close(); });

describe('number series allocation (critical rule 2)', () => {
  it('issues unique, gap-free numbers under heavy concurrency', async () => {
    const db = h.registry.company('ANGALAMMAN');
    const fy = await db.financialYear.findFirstOrThrow({ where: { isCurrent: true } });
    const results = await Promise.all(
      Array.from({ length: 25 }, () => db.$transaction((tx) => allocateNumber(tx, 'PURCHASE_ORDER', fy.id))),
    );
    const nums = results.map((r) => r.number).sort((a, b) => a - b);
    expect(nums).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(new Set(results.map((r) => r.formatted)).size).toBe(25);
  });

  it('formats like the BRD examples (386/2026-27, H-1843, 264/2026)', async () => {
    const db = h.registry.company('ANGALAMMAN');
    const fy = await db.financialYear.findFirstOrThrow({ where: { isCurrent: true } });
    const yr = fy.startDate.getUTCFullYear();
    await db.numberSeries.updateMany({ where: { docType: 'SALE_GST', financialYearId: fy.id }, data: { nextNumber: 386 } });
    const gst = await db.$transaction((tx) => allocateNumber(tx, 'SALE_GST', fy.id));
    expect(gst.formatted).toBe(`386/${yr}-${String((yr + 1) % 100).padStart(2, '0')}`);

    await db.numberSeries.updateMany({ where: { docType: 'ESTIMATE', financialYearId: fy.id }, data: { nextNumber: 1843 } });
    expect((await db.$transaction((tx) => allocateNumber(tx, 'ESTIMATE', fy.id))).formatted).toBe('H-1843');

    const bh = h.registry.company('BHAGAVATHI');
    const bfy = await bh.financialYear.findFirstOrThrow({ where: { isCurrent: true } });
    await bh.numberSeries.updateMany({ where: { docType: 'SALE_HARDWARE', financialYearId: bfy.id }, data: { nextNumber: 264 } });
    expect((await bh.$transaction((tx) => allocateNumber(tx, 'SALE_HARDWARE', bfy.id))).formatted).toBe(`264/${yr}`);
  });

  it('releases the number when the saving transaction rolls back (no gaps)', async () => {
    const db = h.registry.company('BHAGAVATHI');
    const fy = await db.financialYear.findFirstOrThrow({ where: { isCurrent: true } });
    const before = await db.numberSeries.findFirstOrThrow({ where: { docType: 'SALE_EXPORT', financialYearId: fy.id } });
    await expect(
      db.$transaction(async (tx) => {
        await allocateNumber(tx, 'SALE_EXPORT', fy.id);
        throw new Error('bill save failed');
      }),
    ).rejects.toThrow('bill save failed');
    const after = await db.numberSeries.findFirstOrThrow({ where: { docType: 'SALE_EXPORT', financialYearId: fy.id } });
    expect(after.nextNumber).toBe(before.nextNumber);
    const n = await db.$transaction((tx) => allocateNumber(tx, 'SALE_EXPORT', fy.id));
    expect(n.number).toBe(before.nextNumber);
  });

  it('keeps series separate per financial year and per company', async () => {
    const a = h.registry.company('ANGALAMMAN');
    const fys = await a.financialYear.findMany({ orderBy: { startDate: 'asc' } });
    const first = fys[0]!;
    const second = fys[1]!;
    const x = await a.$transaction((tx) => allocateNumber(tx, 'SALES_ORDER', first.id));
    const y = await a.$transaction((tx) => allocateNumber(tx, 'SALES_ORDER', second.id));
    expect([x.number, y.number]).toEqual([1, 1]);
    const b = h.registry.company('BHAGAVATHI');
    const bfy = await b.financialYear.findFirstOrThrow({ where: { isCurrent: true } });
    expect((await b.$transaction((tx) => allocateNumber(tx, 'SALES_ORDER', bfy.id))).number).toBe(1);
  });
});
