import type { CompanyDb } from '../db';
import type { Prisma } from '../generated/company';

type Db = CompanyDb | Prisma.TransactionClient;

export async function currentFinancialYear(db: Db) {
  const fy = await db.financialYear.findFirst({ where: { isCurrent: true } });
  if (!fy) throw new Error('No current financial year configured. Run the seed script.');
  return fy;
}

/** Financial year containing the given YYYY-MM-DD date (FR-A5). */
export async function financialYearForDate(db: Db, date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  return db.financialYear.findFirst({ where: { startDate: { lte: d }, endDate: { gte: d } } });
}
