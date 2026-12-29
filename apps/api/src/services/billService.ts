import { Decimal, calculateBill, isQuotationDocType } from '@ubi/shared';
import type { BillInput } from '@ubi/shared';
import type { DocType, Prisma, StockSource } from '../generated/company';
import type { CompanyDb } from '../db';
import { badRequest, conflict, notFound } from '../http';
import { writeAudit } from './audit';
import { financialYearForDate } from './financialYear';
import { getPartyBalance } from './ledgerBalance';
import { allocateNumber } from './numbering';

function stockDirection(docType: DocType): { sourceType: StockSource; sign: 1 | -1 } | null {
  switch (docType) {
    case 'SALE_GST':
    case 'SALE_HARDWARE':
    case 'SALE_EXPORT':
    case 'DELIVERY_CHALLAN':
      return { sourceType: 'SALE', sign: -1 };
    case 'SALE_RETURN':
      return { sourceType: 'SALE_RETURN', sign: 1 };
    case 'PURCHASE':
    case 'INWARD':
    case 'RCM':
      return { sourceType: 'PURCHASE', sign: 1 };
    case 'PURCHASE_RETURN':
      return { sourceType: 'PURCHASE_RETURN', sign: -1 };
    default:
      return null; // ESTIMATE, QUOTATION, SALES_ORDER, PURCHASE_ORDER do not move stock
  }
}

export async function saveBill(
  db: CompanyDb,
  input: BillInput,
  opts: { id?: string; staffName?: string | undefined; convertedFromId?: string },
) {
  const fy = await financialYearForDate(db, input.date);
  if (!fy) throw badRequest(`No financial year covers ${input.date}`);
  if (fy.isClosed) throw conflict(`Financial year ${fy.label} is closed`);

  const party = await db.ledger.findUnique({ where: { id: input.partyId } });
  if (!party) throw badRequest('Party not found. Please re-select the party.');
  const uniqueItemIds = [...new Set(input.lines.map((l) => l.itemId))];
  const existingItems = await db.item.findMany({ where: { id: { in: uniqueItemIds } }, select: { id: true } });
  if (existingItems.length !== uniqueItemIds.length) {
    throw badRequest('One or more selected products were not found. Please re-select the products or clear the draft.');
  }
  if (input.shipToId) {
    const shipTo = await db.ledger.findUnique({ where: { id: input.shipToId } });
    if (!shipTo) throw badRequest('Ship-To party not found');
  }

  const rule = await db.regionTaxRule.findUnique({ where: { region: party.region } });
  const taxMode = rule?.taxMode ?? 'CGST_SGST';
  const isEstimate = input.docType === 'ESTIMATE';
  const isQuote = isQuotationDocType(input.docType);
  const effectiveConvertedFromId = opts.convertedFromId ?? input.convertedFromId ?? undefined;

  if (isEstimate) {
    const estSetting = await db.setting.findUnique({ where: { key: 'estimateEnabled' } });
    if (estSetting && estSetting.value === false) {
      throw conflict('Estimate bills are disabled for this company');
    }
  }

  const calc = calculateBill({
    lines: input.lines,
    taxMode,
    isEstimate,
    freight: input.freight,
    otherCharges: input.otherCharges,
  });

  const billDate = new Date(`${input.date}T00:00:00Z`);

  return db.$transaction(async (tx) => {
    let billNumber: string;
    let seriesNumber: number;
    let version = 1;
    let before: unknown = undefined;
    let existingQuoteStatus: 'PENDING' | 'CONVERTED' | 'LOST' | null = null;
    let existingValidUntil: Date | null = null;

    if (opts.id) {
      const existing = await tx.bill.findUnique({
        where: { id: opts.id },
        include: { lines: true, taxSummary: true, allocations: true },
      });
      if (!existing) throw notFound('Bill not found');
      if (existing.status === 'CANCELLED') throw conflict('Cancelled bills cannot be edited');
      if (existing.quotationStatus === 'CONVERTED' || existing.quotationStatus === 'LOST') {
        throw conflict(`A ${existing.quotationStatus.toLowerCase()} quotation/estimation cannot be edited`);
      }
      existingQuoteStatus = existing.quotationStatus;
      existingValidUntil = existing.validUntil;
      const allocSum = existing.allocations.reduce((s, a) => s.plus(a.amount), new Decimal(0));
      if (allocSum.gt(0) && allocSum.plus(existing.received).gte(existing.total)) {
        throw conflict('Bills fully settled by vouchers cannot be edited');
      }
      billNumber = existing.billNumber;
      seriesNumber = existing.seriesNumber;
      version = existing.version + 1;
      before = existing;

      // Reverse prior lines, tax summary, and stock movements
      await tx.billLine.deleteMany({ where: { billId: opts.id } });
      await tx.billTaxSummary.deleteMany({ where: { billId: opts.id } });
      await tx.stockMovement.deleteMany({ where: { sourceId: opts.id } });
    } else {
      if (effectiveConvertedFromId) {
        const src = await tx.bill.findUnique({ where: { id: effectiveConvertedFromId } });
        if (!src) throw notFound('Source document not found');
        if (src.status === 'CANCELLED') throw conflict('Cancelled document cannot be converted');
        if (src.convertedBillId) {
          throw conflict(`This ${src.docType.replaceAll('_', ' ').toLowerCase()} is already converted and cannot be converted again`);
        }
        if (isQuotationDocType(src.docType) && src.quotationStatus && src.quotationStatus !== 'PENDING') {
          throw conflict(`This ${src.docType.toLowerCase()} is already ${src.quotationStatus.toLowerCase()} and cannot be converted again`);
        }
      }
      const alloc = await allocateNumber(tx, input.docType as DocType, fy.id);
      billNumber = alloc.formatted;
      seriesNumber = alloc.number;
    }

    const oldBal = isEstimate ? new Decimal((await getPartyBalance(tx, party.id, fy.id)).signed) : new Decimal(0);
    // Quotations & Estimations always ignore received amount
    const effectiveReceived = isQuote
      ? '0.00'
      : input.creditCash === 'CASH' && new Decimal(input.received).isZero()
        ? calc.total
        : input.received;

    const data: Prisma.BillUncheckedCreateInput = {
      docType: input.docType as DocType,
      billNumber,
      seriesNumber,
      date: billDate,
      financialYearId: fy.id,
      partyId: party.id,
      shipToId: input.shipToId ?? null,
      region: party.region,
      taxMode: isEstimate ? 'EXEMPT' : taxMode,
      counter: input.counter,
      saleType: input.saleType,
      creditCash: input.creditCash,
      supplierBillNo: input.supplierBillNo ?? null,
      supplierBillDate: input.supplierBillDate ? new Date(`${input.supplierBillDate}T00:00:00Z`) : null,
      freight: input.freight,
      otherCharges: input.otherCharges,
      taxable: calc.taxable,
      cgst: calc.cgst,
      sgst: calc.sgst,
      igst: calc.igst,
      roundOff: calc.roundOff,
      total: calc.total,
      received: effectiveReceived,
      oldBalance: oldBal.toFixed(2),
      quotationStatus: isQuote ? (existingQuoteStatus ?? 'PENDING') : null,
      validUntil: isQuote ? (input.validUntil ? new Date(`${input.validUntil}T00:00:00Z`) : existingValidUntil) : null,
      transport: (input.transport ?? undefined) as Prisma.InputJsonValue | undefined,
      convertedFromId: effectiveConvertedFromId ?? null,
      version,
    };

    const bill = opts.id
      ? await tx.bill.update({ where: { id: opts.id }, data })
      : await tx.bill.create({ data });

    if (!opts.id && effectiveConvertedFromId && !isQuote) {
      await tx.bill.updateMany({
        where: { id: effectiveConvertedFromId, docType: { in: ['QUOTATION', 'ESTIMATE', 'SALES_ORDER', 'DELIVERY_CHALLAN'] } },
        data: { quotationStatus: 'CONVERTED', convertedBillId: bill.id },
      });
    }

    await tx.billLine.createMany({
      data: calc.lines.map((l) => ({ ...l, billId: bill.id })),
    });
    await tx.billTaxSummary.createMany({
      data: calc.taxSummary.map((s) => ({ ...s, billId: bill.id })),
    });

    const dir = stockDirection(input.docType as DocType);
    if (dir) {
      await tx.stockMovement.createMany({
        data: calc.lines.map((l) => ({
          itemId: l.itemId,
          date: billDate,
          financialYearId: fy.id,
          qty: new Decimal(l.qty).times(dir.sign).toFixed(3),
          rate: l.rate,
          sourceType: dir.sourceType,
          sourceId: bill.id,
          note: `${input.docType} ${billNumber}`,
        })),
      });
    }

    await tx.ledger.update({ where: { id: party.id }, data: { hasTransactions: true } });
    await tx.item.updateMany({
      where: { id: { in: calc.lines.map((l) => l.itemId) } },
      data: { hasTransactions: true },
    });

    const full = await tx.bill.findUniqueOrThrow({
      where: { id: bill.id },
      include: { party: true, shipTo: true, lines: { include: { unit: true }, orderBy: { sno: 'asc' } }, taxSummary: true },
    });

    await writeAudit(tx, {
      entity: 'Bill',
      entityId: bill.id,
      action: opts.id ? 'UPDATE' : 'CREATE',
      staffName: opts.staffName,
      before,
      after: full,
    });

    return full;
  });
}

export async function cancelBill(
  db: CompanyDb,
  id: string,
  reason: string,
  staffName?: string,
) {
  return db.$transaction(async (tx) => {
    const existing = await tx.bill.findUnique({ where: { id } });
    if (!existing) throw notFound('Bill not found');
    if (existing.status === 'CANCELLED') throw conflict('Bill is already cancelled');

    await tx.stockMovement.deleteMany({ where: { sourceId: id } });
    const updated = await tx.bill.update({
      where: { id },
      data: { status: 'CANCELLED', cancelReason: reason, version: existing.version + 1 },
    });

    await writeAudit(tx, {
      entity: 'Bill',
      entityId: id,
      action: 'CANCEL',
      staffName,
      reason,
      before: { status: existing.status },
      after: { status: 'CANCELLED', cancelReason: reason },
    });
    return updated;
  });
}
