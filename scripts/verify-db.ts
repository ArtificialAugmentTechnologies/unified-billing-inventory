import { COMPANY_CODES } from '@ubi/shared';
import { env } from '../apps/api/src/config';
import { DbRegistry } from '../apps/api/src/db';
import { allocateNumber } from '../apps/api/src/services/numbering';

async function main(): Promise<void> {
  const e = env();
  const registry = new DbRegistry(e);
  let passed = true;

  try {
    // 1. Verify System DB
    const sys = registry.system();
    const sysTables = await sys.$queryRaw<{ TABLE_NAME: string }[]>`
      SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME`;
    const authCount = await sys.authAccount.count();
    const sessionCount = await sys.session.count();
    console.log(`[PASS] ubi_system connected (${sysTables.length} tables): AuthAccount=${authCount}, Session=${sessionCount}`);

    // 2. Verify both Company DBs
    for (const code of COMPANY_CODES) {
      const db = registry.company(code);
      const tables = await db.$queryRaw<{ TABLE_NAME: string }[]>`
        SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_NAME`;
      const [ledgers, items, bills, series] = await Promise.all([
        db.ledger.count(),
        db.item.count(),
        db.bill.count(),
        db.numberSeries.count(),
      ]);
      console.log(
        `[PASS] ${code} connected (${tables.length} tables): Ledger=${ledgers}, Item=${items}, Bill=${bills}, NumberSeries=${series}`,
      );

      // 3. Create and roll back a test bill inside a transaction
      const party = await db.ledger.findFirst({ where: { isActive: true } });
      const item = await db.item.findFirst({ where: { isActive: true } });
      const fy = await db.financialYear.findFirst({ where: { isCurrent: true } });
      if (!party || !item || !fy) {
        throw new Error(`${code}: missing seeded party/item/financialYear for rollback test`);
      }

      const testDocType = code === 'ANGALAMMAN' ? 'SALE_GST' : 'SALE_HARDWARE';
      const beforeSeries = await db.numberSeries.findUniqueOrThrow({
        where: { docType_financialYearId: { docType: testDocType, financialYearId: fy.id } },
      });

      const ROLLBACK_SENTINEL = 'VERIFY_DB_ROLLBACK';
      try {
        await db.$transaction(async (tx) => {
          const allocated = await allocateNumber(tx, testDocType, fy.id);
          await tx.bill.create({
            data: {
              docType: testDocType,
              billNumber: allocated.formatted,
              seriesNumber: allocated.number,
              date: new Date(),
              financialYearId: fy.id,
              partyId: party.id,
              region: party.region,
              taxMode: 'CGST_SGST',
              taxable: '100.00',
              cgst: '9.00',
              sgst: '9.00',
              total: '118.00',
              lines: {
                create: [{
                  sno: 1,
                  itemId: item.id,
                  description: item.name,
                  hsn: item.hsn,
                  gstPercent: item.gstPercent,
                  qty: '1.000',
                  unitId: item.unitId,
                  rate: '100.00',
                  taxable: '100.00',
                  cgst: '9.00',
                  sgst: '9.00',
                  amount: '118.00',
                }],
              },
            },
          });
          throw new Error(ROLLBACK_SENTINEL);
        });
      } catch (err) {
        if (!(err instanceof Error) || err.message !== ROLLBACK_SENTINEL) throw err;
      }

      const afterSeries = await db.numberSeries.findUniqueOrThrow({
        where: { docType_financialYearId: { docType: testDocType, financialYearId: fy.id } },
      });
      const afterBills = await db.bill.count();
      if (afterSeries.nextNumber !== beforeSeries.nextNumber || afterBills !== bills) {
        throw new Error(`${code}: rollback check failed (series ${beforeSeries.nextNumber}->${afterSeries.nextNumber}, bills ${bills}->${afterBills})`);
      }
      console.log(`[PASS] ${code} transactional bill create + rollback verified (nextNumber=${afterSeries.nextNumber})`);
    }
  } catch (err) {
    passed = false;
    console.error('[FAIL] verify-db failed:', err);
  } finally {
    await registry.disconnectAll();
  }

  console.log(passed ? 'OVERALL: PASS' : 'OVERALL: FAIL');
  if (!passed) process.exit(1);
}

main();
