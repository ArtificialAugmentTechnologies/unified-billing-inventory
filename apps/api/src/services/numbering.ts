import { financialYearFromStart, formatSeriesNumber } from '@ubi/shared';
import type { Prisma } from '../generated/company';
import type { DocType } from '../generated/company';

interface SeriesRow {
  id: string;
  prefix: string;
  format: string;
  padding: number;
  nextNumber: number;
}

export interface AllocatedNumber {
  number: number;
  formatted: string;
}

/**
 * Allocates the next document number for (docType, financialYear).
 *
 * MUST be called inside the same transaction that saves the document, so a rollback releases the
 * number again (no gaps) and the row lock serialises concurrent saves (no duplicates).
 * Deliberately NOT a Postgres sequence: sequences are not transactional and leave gaps on rollback.
 */
export async function allocateNumber(
  tx: Prisma.TransactionClient,
  docType: DocType,
  financialYearId: string,
): Promise<AllocatedNumber> {
  const fy = await tx.financialYear.findUniqueOrThrow({ where: { id: financialYearId } });

  // Make sure the row exists (idempotent), then lock it.
  await tx.numberSeries.upsert({
    where: { docType_financialYearId: { docType, financialYearId } },
    update: {},
    create: { docType, financialYearId },
  });
  const rows = await tx.$queryRaw<SeriesRow[]>`
    SELECT "id", "prefix", "format", "padding", "nextNumber"
    FROM "NumberSeries"
    WHERE "docType" = ${docType}::"DocType" AND "financialYearId" = ${financialYearId}::uuid
    FOR UPDATE`;
  const row = rows[0];
  if (!row) throw new Error('Number series row missing after upsert');

  await tx.numberSeries.update({
    where: { id: row.id },
    data: { nextNumber: row.nextNumber + 1 },
  });

  const info = financialYearFromStart(fy.startDate.getUTCFullYear());
  return {
    number: row.nextNumber,
    formatted: formatSeriesNumber(row.format, {
      prefix: row.prefix,
      number: row.nextNumber,
      fy: info,
      padding: row.padding,
    }),
  };
}
