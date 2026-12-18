import { Decimal } from '@ubi/shared';
import type { Prisma } from '../generated/company';
import type { CompanyDb } from '../db';
import { currentFinancialYear } from './financialYear';

type Db = CompanyDb | Prisma.TransactionClient;

export interface StatementRow {
  date: string;
  particulars: string;
  refNo: string;
  debit: string;
  credit: string;
  balance: string;
  balanceType: 'DR' | 'CR';
}

/**
 * Computes a party's current balance (signed: +ve = DR receivable, -ve = CR payable)
 * from FY opening balance + active bills + active vouchers.
 */
export async function getPartyBalance(
  db: Db,
  ledgerId: string,
  financialYearId?: string,
): Promise<{ amount: string; type: 'DR' | 'CR'; signed: string }> {
  const fyId = financialYearId ?? (await currentFinancialYear(db)).id;

  const ob = await db.ledgerOpeningBalance.findUnique({
    where: { ledgerId_financialYearId: { ledgerId, financialYearId: fyId } },
  });
  let net = new Decimal(ob?.amount ?? 0);
  if (ob?.type === 'CR') net = net.negated();

  const bills = await db.bill.findMany({
    where: { partyId: ledgerId, financialYearId: fyId, status: 'ACTIVE' },
    select: { docType: true, total: true, received: true },
  });

  for (const b of bills) {
    if (['SALE_GST', 'SALE_HARDWARE', 'SALE_EXPORT'].includes(b.docType)) {
      net = net.plus(b.total).minus(b.received);
    } else if (b.docType === 'SALE_RETURN') {
      net = net.minus(b.total);
    } else if (['PURCHASE', 'RCM'].includes(b.docType)) {
      net = net.minus(b.total).plus(b.received);
    } else if (b.docType === 'PURCHASE_RETURN') {
      net = net.plus(b.total);
    }
  }

  const vLines = await db.voucherLine.findMany({
    where: {
      ledgerId,
      voucher: { financialYearId: fyId, status: 'ACTIVE' },
    },
    select: { type: true, amount: true },
  });
  for (const vl of vLines) {
    net = vl.type === 'DR' ? net.plus(vl.amount) : net.minus(vl.amount);
  }

  return {
    amount: net.abs().toFixed(2),
    type: net.isNegative() ? 'CR' : 'DR',
    signed: net.toFixed(2),
  };
}

/** FR-C5: Date-wise debit / credit / running balance statement for any party. */
export async function getLedgerStatement(
  db: Db,
  ledgerId: string,
  opts: { from?: string; to?: string; financialYearId?: string },
): Promise<{ opening: { amount: string; type: 'DR' | 'CR' }; rows: StatementRow[]; closing: { amount: string; type: 'DR' | 'CR' } }> {
  const fyId = opts.financialYearId ?? (await currentFinancialYear(db)).id;
  const ob = await db.ledgerOpeningBalance.findUnique({
    where: { ledgerId_financialYearId: { ledgerId, financialYearId: fyId } },
  });
  let running = new Decimal(ob?.amount ?? 0);
  if (ob?.type === 'CR') running = running.negated();

  const events: { date: string; particulars: string; refNo: string; dr: Decimal; cr: Decimal }[] = [];

  const bills = await db.bill.findMany({
    where: {
      partyId: ledgerId,
      financialYearId: fyId,
      status: 'ACTIVE',
      docType: { in: ['SALE_GST', 'SALE_HARDWARE', 'SALE_EXPORT', 'SALE_RETURN', 'PURCHASE', 'PURCHASE_RETURN', 'RCM'] },
    },
    orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
  });

  for (const b of bills) {
    const dt = b.date.toISOString().slice(0, 10);
    if (['SALE_GST', 'SALE_HARDWARE', 'SALE_EXPORT', 'PURCHASE_RETURN'].includes(b.docType)) {
      events.push({ date: dt, particulars: b.docType.replace('_', ' '), refNo: b.billNumber, dr: new Decimal(b.total), cr: new Decimal(0) });
      if (new Decimal(b.received).gt(0)) {
        events.push({ date: dt, particulars: 'Cash/Recd on Bill', refNo: b.billNumber, dr: new Decimal(0), cr: new Decimal(b.received) });
      }
    } else {
      events.push({ date: dt, particulars: b.docType.replace('_', ' '), refNo: b.billNumber, dr: new Decimal(0), cr: new Decimal(b.total) });
      if (new Decimal(b.received).gt(0)) {
        events.push({ date: dt, particulars: 'Paid on Bill', refNo: b.billNumber, dr: new Decimal(b.received), cr: new Decimal(0) });
      }
    }
  }

  const vLines = await db.voucherLine.findMany({
    where: { ledgerId, voucher: { financialYearId: fyId, status: 'ACTIVE' } },
    include: { voucher: true },
    orderBy: { voucher: { date: 'asc' } },
  });
  for (const vl of vLines) {
    events.push({
      date: vl.voucher.date.toISOString().slice(0, 10),
      particulars: vl.voucher.narration || vl.voucher.docType,
      refNo: vl.voucher.voucherNumber,
      dr: vl.type === 'DR' ? new Decimal(vl.amount) : new Decimal(0),
      cr: vl.type === 'CR' ? new Decimal(vl.amount) : new Decimal(0),
    });
  }

  events.sort((a, b) => a.date.localeCompare(b.date));

  const rows: StatementRow[] = [];
  let openingAtFrom = running;
  for (const ev of events) {
    if (opts.from && ev.date < opts.from) {
      running = running.plus(ev.dr).minus(ev.cr);
      openingAtFrom = running;
      continue;
    }
    if (opts.to && ev.date > opts.to) continue;
    running = running.plus(ev.dr).minus(ev.cr);
    rows.push({
      date: ev.date,
      particulars: ev.particulars,
      refNo: ev.refNo,
      debit: ev.dr.toFixed(2),
      credit: ev.cr.toFixed(2),
      balance: running.abs().toFixed(2),
      balanceType: running.isNegative() ? 'CR' : 'DR',
    });
  }

  return {
    opening: { amount: openingAtFrom.abs().toFixed(2), type: openingAtFrom.isNegative() ? 'CR' : 'DR' },
    rows,
    closing: { amount: running.abs().toFixed(2), type: running.isNegative() ? 'CR' : 'DR' },
  };
}
