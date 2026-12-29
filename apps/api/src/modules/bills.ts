import { Router } from 'express';
import { z } from 'zod';
import {
  ALL_BILL_DOC_TYPES,
  Decimal,
  PURCHASE_DOC_TYPES,
  SALES_DOC_TYPES,
  billInputSchema,
  cancelBillSchema,
  financialYearFromStart,
  idParamSchema,
  isQuotationDocType,
  markQuotationLostSchema,
  paginationSchema,
} from '@ubi/shared';
import type { BillInput } from '@ubi/shared';
import type { DocType, Prisma } from '../generated/company';
import { mount, validatedQuery } from '../api';
import { badRequest, conflict, notFound } from '../http';
import { writeAudit } from '../services/audit';
import { cancelBill, saveBill } from '../services/billService';
import { buildWorkbook } from '../services/excel';
import { getLedgerStatement, getPartyBalance } from '../services/ledgerBalance';
import { renderBillsPdf, renderPastBillsReportHtml } from '../services/pdf';

const billListQuery = paginationSchema.extend({
  docType: z.enum(ALL_BILL_DOC_TYPES).optional(),
  docGroup: z.enum(['ALL', 'QUOTES', 'ORDERS']).optional(),
  partyId: z.string().uuid().optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  q: z.string().trim().optional(),
  status: z.enum(['ACTIVE', 'CANCELLED', 'ALL']).default('ACTIVE'),
  paymentStatus: z.enum(['OUTSTANDING', 'PAID', 'ALL']).default('ALL'),
  creditCash: z.enum(['CREDIT', 'CASH']).optional(),
});

type BillRowPayload = Prisma.BillGetPayload<{
  include: { party: true; shipTo: true; lines: { include: { unit: true } }; taxSummary: true };
}> & { allocations?: { amount: Prisma.Decimal }[] };

function formatBillDto(b: BillRowPayload) {
  const isQuote = isQuotationDocType(b.docType);
  const allocSum = (b.allocations ?? []).reduce((s, a) => s.plus(a.amount), new Decimal(0));
  const rawPending = isQuote ? new Decimal(0) : new Decimal(b.total).minus(b.received).minus(allocSum);
  const pending = rawPending.gt(0) ? rawPending : new Decimal(0);
  const paymentStatus: 'OUTSTANDING' | 'PAID' = pending.gt(0) ? 'OUTSTANDING' : 'PAID';
  return {
    id: b.id,
    docType: b.docType,
    billNumber: b.billNumber,
    seriesNumber: b.seriesNumber,
    date: b.date.toISOString().slice(0, 10),
    financialYearId: b.financialYearId,
    partyId: b.partyId,
    partyName: b.party.name,
    party: b.party,
    shipToId: b.shipToId,
    shipTo: b.shipTo,
    region: b.region,
    taxMode: b.taxMode,
    counter: b.counter,
    saleType: b.saleType,
    creditCash: b.creditCash,
    supplierBillNo: b.supplierBillNo,
    supplierBillDate: b.supplierBillDate?.toISOString().slice(0, 10) ?? null,
    freight: b.freight.toFixed(2),
    otherCharges: b.otherCharges.toFixed(2),
    taxable: b.taxable.toFixed(2),
    cgst: b.cgst.toFixed(2),
    sgst: b.sgst.toFixed(2),
    igst: b.igst.toFixed(2),
    roundOff: b.roundOff.toFixed(2),
    total: b.total.toFixed(2),
    received: b.received.toFixed(2),
    pendingAmount: pending.toFixed(2),
    paymentStatus,
    oldBalance: b.oldBalance.toFixed(2),
    status: b.status,
    cancelReason: b.cancelReason,
    quotationStatus: b.quotationStatus,
    validUntil: b.validUntil?.toISOString().slice(0, 10) ?? null,
    lostReason: b.lostReason,
    convertedBillId: b.convertedBillId,
    convertedFromId: b.convertedFromId,
    transport: b.transport,
    version: b.version,
    lines: b.lines.map((l) => ({
      id: l.id,
      sno: l.sno,
      itemId: l.itemId,
      description: l.description,
      hsn: l.hsn,
      gstPercent: l.gstPercent.toFixed(2),
      qty: l.qty.toFixed(3),
      unitId: l.unitId,
      unit: l.unit.code,
      rate: l.rate.toFixed(2),
      discountPct: l.discountPct.toFixed(2),
      discountAmt: l.discountAmt.toFixed(2),
      taxable: l.taxable.toFixed(2),
      cgst: l.cgst.toFixed(2),
      sgst: l.sgst.toFixed(2),
      igst: l.igst.toFixed(2),
      amount: l.amount.toFixed(2),
    })),
    taxSummary: b.taxSummary.map((s) => ({
      hsn: s.hsn,
      gstPercent: s.gstPercent.toFixed(2),
      taxable: s.taxable.toFixed(2),
      cgst: s.cgst.toFixed(2),
      sgst: s.sgst.toFixed(2),
      igst: s.igst.toFixed(2),
      totalTax: s.totalTax.toFixed(2),
    })),
  };
}

export function billRoutes(): Router {
  const r = Router();

  // ---- Party Balance, Statement & Last Rates (FR-E1, FR-E3, FR-C5) ----
  mount(r, '/ledgers', {
    method: 'get', path: '/:id/balance', tag: 'Ledgers', summary: 'Current party balance', params: idParamSchema,
    handler: async (req, res) => {
      res.json(await getPartyBalance(req.db!, req.params.id as string));
    },
  });

  const stmtQuery = z.object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  });
  mount(r, '/ledgers', {
    method: 'get', path: '/:id/statement', tag: 'Ledgers', summary: 'Ledger statement (date-wise Dr/Cr/Balance)',
    params: idParamSchema, query: stmtQuery,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof stmtQuery>>(req);
      res.json(await getLedgerStatement(req.db!, req.params.id as string, q));
    },
  });

  const lastRatesQuery = z.object({ itemIds: z.string().optional() });
  mount(r, '/ledgers', {
    method: 'get', path: '/:id/last-rates', tag: 'Sales', summary: 'Party last billed rate per item (FR-E3)',
    params: idParamSchema, query: lastRatesQuery,
    handler: async (req, res) => {
      const partyId = req.params.id as string;
      const q = validatedQuery<z.infer<typeof lastRatesQuery>>(req);
      const ids = q.itemIds ? q.itemIds.split(',').filter(Boolean) : [];
      const lines = await req.db!.billLine.findMany({
        where: {
          ...(ids.length ? { itemId: { in: ids } } : {}),
          bill: { partyId, status: 'ACTIVE', docType: { in: ['SALE_GST', 'SALE_HARDWARE', 'SALE_EXPORT', 'ESTIMATE'] } },
        },
        orderBy: { bill: { date: 'desc' } },
        take: 200,
        select: { itemId: true, rate: true, bill: { select: { date: true, billNumber: true } } },
      });
      const rates: Record<string, { rate: string; date: string; billNumber: string }> = {};
      for (const l of lines) {
        if (!rates[l.itemId]) {
          rates[l.itemId] = { rate: l.rate.toFixed(2), date: l.bill.date.toISOString().slice(0, 10), billNumber: l.bill.billNumber };
        }
      }
      res.json({ rates });
    },
  });

  mount(r, '/items', {
    method: 'get', path: '/:id/recent-rates', tag: 'Sales', summary: 'Recent sales rates for an item (FR-E3)',
    params: idParamSchema, query: z.object({ partyId: z.string().uuid().optional() }),
    handler: async (req, res) => {
      const q = validatedQuery<{ partyId?: string }>(req);
      const lines = await req.db!.billLine.findMany({
        where: {
          itemId: req.params.id as string,
          bill: {
            status: 'ACTIVE',
            docType: { in: ['SALE_GST', 'SALE_HARDWARE', 'SALE_EXPORT', 'ESTIMATE'] },
            ...(q.partyId ? { partyId: q.partyId } : {}),
          },
        },
        orderBy: { bill: { date: 'desc' } },
        take: 10,
        include: { bill: { include: { party: { select: { name: true } } } } },
      });
      res.json({
        rates: lines.map((l) => ({
          rate: l.rate.toFixed(2),
          qty: l.qty.toFixed(3),
          date: l.bill.date.toISOString().slice(0, 10),
          billNumber: l.bill.billNumber,
          partyName: l.bill.party.name,
        })),
      });
    },
  });

  const salesRecentRatesQuery = z.object({
    partyId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    allParties: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  });
  mount(r, '/sales', {
    method: 'get', path: '/recent-rates', tag: 'Sales',
    summary: 'Recent sales of an item ordered strict DESC (date DESC, seriesNumber DESC)',
    query: salesRecentRatesQuery,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof salesRecentRatesQuery>>(req);
      if (!q.itemId) {
        res.json({ items: [], lastPurchaseCost: null });
        return;
      }

      const db = req.db!;
      const [item, lastPurchaseLine] = await Promise.all([
        db.item.findUnique({ where: { id: q.itemId }, select: { purchaseRate: true } }),
        db.billLine.findFirst({
          where: {
            itemId: q.itemId,
            bill: { status: 'ACTIVE', docType: { in: ['PURCHASE', 'INWARD'] } },
          },
          orderBy: [{ bill: { date: 'desc' } }, { bill: { seriesNumber: 'desc' } }],
          select: { rate: true },
        }),
      ]);
      const lastPurchaseCost = lastPurchaseLine?.rate.toFixed(2) ?? (item ? item.purchaseRate.toFixed(2) : null);

      if (!q.allParties && !q.partyId) {
        res.json({ items: [], lastPurchaseCost });
        return;
      }

      const lines = await db.billLine.findMany({
        where: {
          itemId: q.itemId,
          bill: {
            status: 'ACTIVE',
            docType: { in: ['SALE_GST', 'SALE_HARDWARE', 'SALE_EXPORT', 'ESTIMATE', 'DELIVERY_CHALLAN'] },
            ...(!q.allParties && q.partyId ? { partyId: q.partyId } : {}),
          },
        },
        orderBy: [{ bill: { date: 'desc' } }, { bill: { seriesNumber: 'desc' } }, { sno: 'asc' }],
        take: q.limit,
        include: {
          bill: {
            select: {
              id: true,
              billNumber: true,
              seriesNumber: true,
              date: true,
              docType: true,
              partyId: true,
              party: { select: { name: true } },
            },
          },
        },
      });

      res.json({
        items: lines.map((l) => {
          const rate = new Decimal(l.rate);
          const qty = new Decimal(l.qty);
          const gstMultiplier = new Decimal(1).plus(new Decimal(l.gstPercent).div(100));
          const taxRate = rate.times(gstMultiplier).toDecimalPlaces(2);
          return {
            billId: l.bill.id,
            billNumber: l.bill.billNumber,
            seriesNumber: l.bill.seriesNumber,
            date: l.bill.date.toISOString().slice(0, 10),
            docType: l.bill.docType,
            partyId: l.bill.partyId,
            partyName: l.bill.party.name,
            qty: l.qty.toFixed(3),
            rate: rate.toFixed(2),
            totalCost: rate.times(qty).toDecimalPlaces(2).toFixed(2),
            taxRate: taxRate.toFixed(2),
            gstPercent: l.gstPercent.toFixed(2),
            discountPct: l.discountPct.toFixed(2),
            discountAmt: l.discountAmt.toFixed(2),
          };
        }),
        lastPurchaseCost,
      });
    },
  });

  mount(r, '/purchases', {
    method: 'get', path: '/recent-rates', tag: 'Purchases',
    summary: 'Recent purchases of an item ordered strict DESC (date DESC, seriesNumber DESC)',
    query: salesRecentRatesQuery,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof salesRecentRatesQuery>>(req);
      if (!q.itemId) {
        res.json({ items: [] });
        return;
      }
      const db = req.db!;
      const lines = await db.billLine.findMany({
        where: {
          itemId: q.itemId,
          bill: {
            status: 'ACTIVE',
            docType: { in: ['PURCHASE', 'INWARD', 'RCM'] },
            ...(!q.allParties && q.partyId ? { partyId: q.partyId } : {}),
          },
        },
        orderBy: [{ bill: { date: 'desc' } }, { bill: { seriesNumber: 'desc' } }, { sno: 'asc' }],
        take: q.limit,
        include: {
          bill: {
            select: {
              id: true,
              billNumber: true,
              seriesNumber: true,
              date: true,
              docType: true,
              partyId: true,
              party: { select: { name: true } },
            },
          },
        },
      });
      res.json({
        items: lines.map((l) => {
          const rate = new Decimal(l.rate);
          const qty = new Decimal(l.qty);
          const gstMultiplier = new Decimal(1).plus(new Decimal(l.gstPercent).div(100));
          const taxRate = rate.times(gstMultiplier).toDecimalPlaces(2);
          return {
            billId: l.bill.id,
            billNumber: l.bill.billNumber,
            seriesNumber: l.bill.seriesNumber,
            date: l.bill.date.toISOString().slice(0, 10),
            docType: l.bill.docType,
            partyId: l.bill.partyId,
            partyName: l.bill.party.name,
            qty: l.qty.toFixed(3),
            rate: rate.toFixed(2),
            totalCost: rate.times(qty).toDecimalPlaces(2).toFixed(2),
            taxRate: taxRate.toFixed(2),
            taxTotal: taxRate.times(qty).toDecimalPlaces(2).toFixed(2),
            gstPercent: l.gstPercent.toFixed(2),
          };
        }),
      });
    },
  });

  // ---- Shared mount helper for /sales and /purchases ----
  for (const [prefix, tag, defaultTypes] of [
    ['/sales', 'Sales', SALES_DOC_TYPES as readonly DocType[]],
    ['/purchases', 'Purchases', PURCHASE_DOC_TYPES as readonly DocType[]],
  ] as const) {
    mount(r, prefix, {
      method: 'get', path: '/', tag, summary: `List ${tag.toLowerCase()} documents`, query: billListQuery,
      handler: async (req, res) => {
        const q = validatedQuery<z.infer<typeof billListQuery>>(req);
        const where: Prisma.BillWhereInput = {
          docType: q.docType
            ? (q.docType as DocType)
            : prefix === '/sales' && q.docGroup === 'QUOTES'
              ? { in: ['QUOTATION', 'ESTIMATE'] as DocType[] }
              : q.docGroup === 'ORDERS'
                ? {
                    in: (prefix === '/sales'
                      ? ['SALES_ORDER', 'DELIVERY_CHALLAN']
                      : ['PURCHASE_ORDER']) as DocType[],
                  }
                : { in: [...defaultTypes] },
          ...(q.partyId ? { partyId: q.partyId } : {}),
          ...(q.creditCash ? { creditCash: q.creditCash } : {}),
          ...(q.status !== 'ALL' ? { status: q.status } : {}),
          ...(prefix === '/sales' && !q.docType && q.docGroup !== 'QUOTES' && q.docGroup !== 'ORDERS'
            ? {
                NOT: {
                  docType: { in: ['SALES_ORDER', 'DELIVERY_CHALLAN'] as DocType[] },
                  convertedBillId: { not: null },
                },
              }
            : {}),
          ...(q.from || q.to ? { date: { ...(q.from ? { gte: new Date(`${q.from}T00:00:00Z`) } : {}), ...(q.to ? { lte: new Date(`${q.to}T23:59:59Z`) } : {}) } } : {}),
          ...(q.q ? { OR: [{ billNumber: { contains: q.q } }, { party: { name: { contains: q.q } } }] } : {}),
        };
        const allSummaryRows = await req.db!.bill.findMany({
          where,
          select: {
            docType: true,
            quotationStatus: true,
            convertedBillId: true,
            total: true,
            received: true,
            creditCash: true,
            allocations: { where: { voucher: { status: 'ACTIVE' } }, select: { amount: true } },
          },
        });

        let totalNet = new Decimal(0);
        let totalOutstanding = new Decimal(0);
        let totalCredit = new Decimal(0);
        let totalCash = new Decimal(0);
        let qCount = 0;
        let qPending = 0;
        let qConverted = 0;
        let qLost = 0;
        let qTotalValue = new Decimal(0);

        for (const r of allSummaryRows) {
          if (isQuotationDocType(r.docType)) {
            qCount += 1;
            qTotalValue = qTotalValue.plus(r.total);
            if (r.quotationStatus === 'CONVERTED') qConverted += 1;
            else if (r.quotationStatus === 'LOST') qLost += 1;
            else qPending += 1;
            continue;
          }
          // Skip Orders/Challans already converted to an invoice to avoid double-counting
          if (r.convertedBillId) continue;
          const allocSum = r.allocations.reduce((s, a) => s.plus(a.amount), new Decimal(0));
          const rawPending = new Decimal(r.total).minus(r.received).minus(allocSum);
          const pending = rawPending.gt(0) ? rawPending : new Decimal(0);
          const rowStatus = pending.gt(0) ? 'OUTSTANDING' : 'PAID';
          if (q.paymentStatus !== 'ALL' && rowStatus !== q.paymentStatus) continue;
          totalNet = totalNet.plus(r.total);
          totalOutstanding = totalOutstanding.plus(pending);
          if (r.creditCash === 'CASH') totalCash = totalCash.plus(r.total);
          else totalCredit = totalCredit.plus(r.total);
        }

        const summary = {
          totalNet: totalNet.toFixed(2),
          totalOutstanding: totalOutstanding.toFixed(2),
          totalCredit: totalCredit.toFixed(2),
          totalCash: totalCash.toFixed(2),
        };
        const quoteSummary = {
          count: qCount,
          pendingCount: qPending,
          convertedCount: qConverted,
          lostCount: qLost,
          totalValue: qTotalValue.toFixed(2),
        };

        if (q.paymentStatus === 'ALL') {
          const [total, rows] = await Promise.all([
            req.db!.bill.count({ where }),
            req.db!.bill.findMany({
              where,
              orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
              skip: (q.page - 1) * q.pageSize,
              take: q.pageSize,
              include: {
                party: true,
                shipTo: true,
                lines: { include: { unit: true }, orderBy: { sno: 'asc' } },
                taxSummary: true,
                allocations: { where: { voucher: { status: 'ACTIVE' } } },
              },
            }),
          ]);
          res.json({ items: rows.map(formatBillDto), total, page: q.page, pageSize: q.pageSize, summary, quoteSummary });
        } else {
          const rows = await req.db!.bill.findMany({
            where,
            orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
            include: {
              party: true,
              shipTo: true,
              lines: { include: { unit: true }, orderBy: { sno: 'asc' } },
              taxSummary: true,
              allocations: { where: { voucher: { status: 'ACTIVE' } } },
            },
          });
          const filtered = rows.map(formatBillDto).filter((x) => x.paymentStatus === q.paymentStatus);
          const start = (q.page - 1) * q.pageSize;
          res.json({ items: filtered.slice(start, start + q.pageSize), total: filtered.length, page: q.page, pageSize: q.pageSize, summary, quoteSummary });
        }
      },
    });

    mount(r, prefix, {
      method: 'post', path: '/', tag, summary: `Create ${tag.toLowerCase()} bill`, body: billInputSchema,
      handler: async (req, res) => {
        const b = req.body as BillInput;
        if (!(defaultTypes as readonly string[]).includes(b.docType)) {
          throw badRequest(`Use the matching module for ${b.docType}`);
        }
        const saved = await saveBill(req.db!, b, { staffName: req.staffName });
        res.status(201).json(formatBillDto(saved));
      },
    });

    mount(r, prefix, {
      method: 'get', path: '/:id', tag, summary: `Get ${tag.toLowerCase()} bill`, params: idParamSchema,
      handler: async (req, res) => {
        const row = await req.db!.bill.findUnique({
          where: { id: req.params.id as string },
          include: { party: true, shipTo: true, lines: { include: { unit: true }, orderBy: { sno: 'asc' } }, taxSummary: true },
        });
        if (!row) throw notFound('Bill not found');
        res.json(formatBillDto(row));
      },
    });

    mount(r, prefix, {
      method: 'put', path: '/:id', tag, summary: `Update ${tag.toLowerCase()} bill`, params: idParamSchema, body: billInputSchema,
      handler: async (req, res) => {
        const saved = await saveBill(req.db!, req.body as BillInput, { id: req.params.id as string, staffName: req.staffName });
        res.json(formatBillDto(saved));
      },
    });

    mount(r, prefix, {
      method: 'post', path: '/:id/cancel', tag, summary: `Cancel ${tag.toLowerCase()} bill (audit logged)`,
      params: idParamSchema, body: cancelBillSchema,
      handler: async (req, res) => {
        const { reason } = req.body as z.infer<typeof cancelBillSchema>;
        const updated = await cancelBill(req.db!, req.params.id as string, reason, req.staffName);
        res.json({ id: updated.id, status: updated.status, cancelReason: updated.cancelReason });
      },
    });
  }

  // ---- Sales-specific helpers: Convert, Mark Lost, Copy Previous, Audit, E-Way Export ----
  const convertBody = z.object({ targetDocType: z.enum(['SALE_GST', 'SALE_HARDWARE', 'SALE_EXPORT', 'DELIVERY_CHALLAN']) });
  mount(r, '/sales', {
    method: 'post', path: '/:id/convert', tag: 'Sales', summary: 'Convert Quotation/Order/DC to Invoice (FR-E8)',
    params: idParamSchema, body: convertBody,
    handler: async (req, res) => {
      const src = await req.db!.bill.findUnique({ where: { id: req.params.id as string }, include: { lines: true } });
      if (!src) throw notFound('Source document not found');
      if (src.convertedBillId) {
        throw conflict(`This ${src.docType.replaceAll('_', ' ').toLowerCase()} is already converted and cannot be converted again`);
      }
      if (isQuotationDocType(src.docType) && src.quotationStatus && src.quotationStatus !== 'PENDING') {
        throw conflict(`This ${src.docType.toLowerCase()} is already ${src.quotationStatus.toLowerCase()} and cannot be converted again`);
      }
      const { targetDocType } = req.body as z.infer<typeof convertBody>;
      const saved = await saveBill(
        req.db!,
        {
          docType: targetDocType,
          date: new Date().toISOString().slice(0, 10),
          partyId: src.partyId,
          shipToId: src.shipToId,
          counter: src.counter,
          saleType: src.saleType,
          creditCash: src.creditCash,
          freight: src.freight.toFixed(2),
          otherCharges: src.otherCharges.toFixed(2),
          received: '0',
          transport: (src.transport ?? undefined) as BillInput['transport'],
          lines: src.lines.map((l) => ({
            itemId: l.itemId,
            description: l.description,
            hsn: l.hsn,
            gstPercent: l.gstPercent.toFixed(2),
            qty: l.qty.toFixed(3),
            unitId: l.unitId,
            rate: l.rate.toFixed(2),
            discountPct: l.discountPct.toFixed(2),
          })),
        },
        { staffName: req.staffName, convertedFromId: src.id },
      );
      res.status(201).json(formatBillDto(saved));
    },
  });

  mount(r, '/sales', {
    method: 'post', path: '/:id/mark-lost', tag: 'Sales', summary: 'Mark pending Quotation/Estimation as Lost',
    params: idParamSchema, body: markQuotationLostSchema,
    handler: async (req, res) => {
      const db = req.db!;
      const id = req.params.id as string;
      const { reason } = req.body as z.infer<typeof markQuotationLostSchema>;
      const existing = await db.bill.findUnique({ where: { id } });
      if (!existing) throw notFound('Quotation/Estimation not found');
      if (!isQuotationDocType(existing.docType)) throw badRequest('Only Quotations and Estimations can be marked as Lost');
      if (existing.status === 'CANCELLED') throw conflict('Cancelled document cannot be marked as Lost');
      if (existing.quotationStatus && existing.quotationStatus !== 'PENDING') {
        throw conflict(`This document is already ${existing.quotationStatus.toLowerCase()}`);
      }
      const updated = await db.$transaction(async (tx) => {
        const u = await tx.bill.update({
          where: { id },
          data: { quotationStatus: 'LOST', lostReason: reason ?? null, version: existing.version + 1 },
        });
        await writeAudit(tx, {
          entity: 'Bill',
          entityId: id,
          action: 'MARK_LOST',
          staffName: req.staffName,
          reason,
          before: { quotationStatus: existing.quotationStatus },
          after: { quotationStatus: 'LOST', lostReason: reason ?? null },
        });
        return u;
      });
      res.json({ id: updated.id, quotationStatus: updated.quotationStatus, lostReason: updated.lostReason });
    },
  });

  mount(r, '/sales', {
    method: 'get', path: '/party/:id/previous', tag: 'Sales', summary: 'Copy previous bill for repeat customer (FR-E3)',
    params: idParamSchema,
    handler: async (req, res) => {
      const prev = await req.db!.bill.findFirst({
        where: { partyId: req.params.id as string, status: 'ACTIVE', docType: { in: ['SALE_GST', 'SALE_HARDWARE', 'SALE_EXPORT', 'ESTIMATE'] } },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        include: { party: true, shipTo: true, lines: { include: { unit: true }, orderBy: { sno: 'asc' } }, taxSummary: true },
      });
      if (!prev) throw notFound('No previous bill for this party');
      res.json(formatBillDto(prev));
    },
  });

  mount(r, '/sales', {
    method: 'get', path: '/:id/eway-export', tag: 'Sales', summary: 'E-way bill JSON export for GST portal (FR-E7)',
    params: idParamSchema,
    handler: async (req, res) => {
      const b = await req.db!.bill.findUnique({
        where: { id: req.params.id as string },
        include: { party: true, lines: { include: { unit: true } } },
      });
      if (!b) throw notFound('Bill not found');
      const co = await req.db!.companyProfile.findFirst();
      const t = (b.transport ?? {}) as Record<string, string>;
      res.json({
        version: '1.0.0423',
        billLists: [
          {
            supplyType: 'O',
            subSupplyType: 1,
            docType: 'INV',
            docNo: b.billNumber,
            docDate: b.date.toISOString().slice(0, 10).split('-').reverse().join('/'),
            fromGstin: co?.gstin ?? '',
            fromTrdName: co?.name ?? '',
            fromStateCode: Number(co?.stateCode ?? 33),
            toGstin: b.party.gstin ?? 'URP',
            toTrdName: b.party.name,
            toAddr1: b.party.addressLine1,
            toPlace: b.party.city ?? '',
            toPincode: Number(b.party.pin ?? 636001),
            toStateCode: Number(b.party.stateCode ?? 33),
            totalValue: Number(b.taxable),
            cgstValue: Number(b.cgst),
            sgstValue: Number(b.sgst),
            igstValue: Number(b.igst),
            totInvValue: Number(b.total),
            transporterName: t.dispatchedThrough ?? '',
            transDocNo: t.lrNo ?? '',
            vehicleNo: t.vehicleNo ?? '',
            itemList: b.lines.map((l) => ({
              productName: l.description,
              hsnCode: Number(l.hsn),
              quantity: Number(l.qty),
              qtyUnit: l.unit.code,
              taxableAmount: Number(l.taxable),
              cgstRate: b.taxMode === 'CGST_SGST' ? Number(l.gstPercent) / 2 : 0,
              sgstRate: b.taxMode === 'CGST_SGST' ? Number(l.gstPercent) / 2 : 0,
              igstRate: b.taxMode === 'IGST' ? Number(l.gstPercent) : 0,
            })),
          },
        ],
      });
    },
  });

  const pastBillsFilterSchema = z.object({
    financialYearId: z.union([z.literal('ALL'), z.string().uuid()]).optional(),
    year: z.coerce.number().int().min(2000).max(2100).optional(),
    category: z.enum(['ALL', 'SALES', 'PURCHASES']).default('ALL'),
    partyId: z.string().uuid().optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    q: z.string().trim().optional(),
  });
  const pastBillsQuery = paginationSchema.merge(pastBillsFilterSchema);

  async function buildPastBillsWhere(db: NonNullable<Express.Request['db']>, q: z.infer<typeof pastBillsFilterSchema>) {
    const fys = await db.financialYear.findMany({ orderBy: { startDate: 'desc' } });
    const selectedFyId =
      q.year !== undefined || q.financialYearId === 'ALL'
        ? null
        : (q.financialYearId ?? fys.find((f) => f.isCurrent)?.id ?? fys[0]?.id ?? null);

    const docTypes = q.category === 'SALES'
      ? [...SALES_DOC_TYPES]
      : q.category === 'PURCHASES'
        ? [...PURCHASE_DOC_TYPES]
        : [...ALL_BILL_DOC_TYPES];

    const fyRange = q.year !== undefined ? financialYearFromStart(q.year) : null;
    const fromDate = q.from ?? fyRange?.start;
    const toDate = q.to ?? fyRange?.end;
    const dateFilter = fromDate || toDate
      ? {
          ...(fromDate ? { gte: new Date(`${fromDate}T00:00:00Z`) } : {}),
          ...(toDate ? { lte: new Date(`${toDate}T23:59:59Z`) } : {}),
        }
      : undefined;

    const where: Prisma.BillWhereInput = {
      status: 'ACTIVE',
      ...(selectedFyId ? { financialYearId: selectedFyId } : {}),
      docType: { in: (docTypes as string[]).filter((d) => !isQuotationDocType(d)) as DocType[] },
      NOT: {
        docType: { in: ['SALES_ORDER', 'DELIVERY_CHALLAN'] as DocType[] },
        convertedBillId: { not: null },
      },
      ...(q.partyId ? { partyId: q.partyId } : {}),
      ...(dateFilter ? { date: dateFilter } : {}),
      ...(q.q ? { OR: [{ billNumber: { contains: q.q } }, { party: { name: { contains: q.q } } }] } : {}),
    };

    const selectedFy = selectedFyId ? fys.find((f) => f.id === selectedFyId) : null;
    const yearLabel = q.year !== undefined
      ? `FY ${financialYearFromStart(q.year).label}`
      : q.financialYearId === 'ALL'
        ? 'All Financial Years'
        : selectedFy
          ? `FY ${selectedFy.label}`
          : 'All Financial Years';

    return { fys, selectedFyId, where, yearLabel };
  }

  mount(r, '/past-bills', {
    method: 'get', path: '/', tag: 'Reports', summary: 'Financial year archive: year totals and past bills',
    query: pastBillsQuery,
    handler: async (req, res) => {
      const db = req.db!;
      const q = validatedQuery<z.infer<typeof pastBillsQuery>>(req);
      const { fys, selectedFyId, where } = await buildPastBillsWhere(db, q);

      const allFyBills = await db.bill.findMany({
        where: { status: 'ACTIVE', docType: { notIn: ['QUOTATION', 'ESTIMATE'] } },
        select: {
          financialYearId: true,
          docType: true,
          total: true,
          received: true,
          allocations: { where: { voucher: { status: 'ACTIVE' } }, select: { amount: true } },
        },
      });
      const ledgerCount = await db.ledger.count({ where: { isActive: true } });

      const fyStats = new Map<string, { sales: Decimal; purchases: Decimal; outstanding: Decimal; billCount: number }>();
      for (const b of allFyBills) {
        const s = fyStats.get(b.financialYearId) ?? {
          sales: new Decimal(0),
          purchases: new Decimal(0),
          outstanding: new Decimal(0),
          billCount: 0,
        };
        const alloc = b.allocations.reduce((acc, a) => acc.plus(a.amount), new Decimal(0));
        const pending = new Decimal(b.total).minus(b.received).minus(alloc);
        if ((PURCHASE_DOC_TYPES as readonly string[]).includes(b.docType)) {
          s.purchases = s.purchases.plus(b.total);
        } else {
          s.sales = s.sales.plus(b.total);
        }
        if (pending.gt(0)) s.outstanding = s.outstanding.plus(pending);
        s.billCount += 1;
        fyStats.set(b.financialYearId, s);
      }

      const curFy = fys.find((f) => f.isCurrent);
      const curStartYear = curFy ? curFy.startDate.getUTCFullYear() : new Date().getUTCFullYear();
      const years = fys
        .filter((fy) => {
          const st = fyStats.get(fy.id);
          const sy = fy.startDate.getUTCFullYear();
          return fy.isCurrent || (st?.billCount ?? 0) > 0 || (sy >= curStartYear - 1 && sy <= curStartYear + 1);
        })
        .map((fy) => {
          const st = fyStats.get(fy.id);
          return {
            id: fy.id,
            label: fy.label,
            startDate: fy.startDate.toISOString().slice(0, 10),
            endDate: fy.endDate.toISOString().slice(0, 10),
            isCurrent: fy.isCurrent,
            isClosed: fy.isClosed,
            totalSales: (st?.sales ?? new Decimal(0)).toFixed(2),
            totalPurchases: (st?.purchases ?? new Decimal(0)).toFixed(2),
            totalOutstanding: (st?.outstanding ?? new Decimal(0)).toFixed(2),
            billCount: st?.billCount ?? 0,
            ledgerCount,
          };
        });

      const [total, rows, summaryRows] = await Promise.all([
        db.bill.count({ where }),
        db.bill.findMany({
          where,
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          include: {
            party: true,
            shipTo: true,
            lines: { include: { unit: true }, orderBy: { sno: 'asc' } },
            taxSummary: true,
            allocations: { where: { voucher: { status: 'ACTIVE' } } },
          },
        }),
        db.bill.findMany({
          where,
          select: {
            total: true,
            received: true,
            creditCash: true,
            allocations: { where: { voucher: { status: 'ACTIVE' } }, select: { amount: true } },
          },
        }),
      ]);

      let totalNet = new Decimal(0);
      let totalOutstanding = new Decimal(0);
      let totalCredit = new Decimal(0);
      let totalCash = new Decimal(0);
      for (const rRow of summaryRows) {
        const alloc = rRow.allocations.reduce((s, a) => s.plus(a.amount), new Decimal(0));
        const rawPending = new Decimal(rRow.total).minus(rRow.received).minus(alloc);
        const pending = rawPending.gt(0) ? rawPending : new Decimal(0);
        totalNet = totalNet.plus(rRow.total);
        totalOutstanding = totalOutstanding.plus(pending);
        if (rRow.creditCash === 'CASH') totalCash = totalCash.plus(rRow.total);
        else totalCredit = totalCredit.plus(rRow.total);
      }

      res.json({
        years,
        selectedYearId: selectedFyId ?? null,
        items: rows.map(formatBillDto),
        total,
        page: q.page,
        pageSize: q.pageSize,
        summary: {
          totalNet: totalNet.toFixed(2),
          totalOutstanding: totalOutstanding.toFixed(2),
          totalCredit: totalCredit.toFixed(2),
          totalCash: totalCash.toFixed(2),
        },
      });
    },
  });

  mount(r, '/past-bills', {
    method: 'post', path: '/pdf', tag: 'Reports', summary: 'Print all records of the selected financial year & filters as PDF',
    body: pastBillsFilterSchema,
    handler: async (req, res) => {
      const db = req.db!;
      const q = req.body as z.infer<typeof pastBillsFilterSchema>;
      const { where, yearLabel } = await buildPastBillsWhere(db, q);
      const [company, rows] = await Promise.all([
        db.companyProfile.findFirstOrThrow(),
        db.bill.findMany({
          where,
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          include: {
            party: true,
            allocations: { where: { voucher: { status: 'ACTIVE' } } },
          },
        }),
      ]);

      let totalNet = new Decimal(0);
      let totalOutstanding = new Decimal(0);
      let totalCredit = new Decimal(0);
      let totalCash = new Decimal(0);
      const reportRows = rows.map((row) => {
        const alloc = row.allocations.reduce((s, a) => s.plus(a.amount), new Decimal(0));
        const rawPending = new Decimal(row.total).minus(row.received).minus(alloc);
        const pending = rawPending.gt(0) ? rawPending : new Decimal(0);
        totalNet = totalNet.plus(row.total);
        totalOutstanding = totalOutstanding.plus(pending);
        if (row.creditCash === 'CASH') totalCash = totalCash.plus(row.total);
        else totalCredit = totalCredit.plus(row.total);
        return {
          billNumber: row.billNumber,
          date: row.date.toISOString().slice(0, 10),
          docType: row.docType,
          creditCash: row.creditCash,
          partyName: row.party.name,
          total: row.total.toFixed(2),
          pendingAmount: pending.toFixed(2),
          paymentStatus: pending.gt(0) ? 'PENDING' : 'PAID',
        };
      });

      const categoryLabel = q.category === 'SALES' ? 'Sales Only' : q.category === 'PURCHASES' ? 'Purchases Only' : 'All (Sales & Purchases)';
      const html = renderPastBillsReportHtml({
        company,
        yearLabel,
        categoryLabel,
        bills: reportRows,
        summary: {
          totalNet: totalNet.toFixed(2),
          totalOutstanding: totalOutstanding.toFixed(2),
          totalCredit: totalCredit.toFixed(2),
          totalCash: totalCash.toFixed(2),
        },
      });
      const pdf = await renderBillsPdf([html], 'A4');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="archive-${yearLabel.replaceAll(/\s+/g, '-')}.pdf"`);
      res.send(pdf);
    },
  });

  mount(r, '/past-bills', {
    method: 'post', path: '/excel', tag: 'Reports', summary: 'Export all records of the selected financial year & filters as Excel (.xlsx)',
    body: pastBillsFilterSchema,
    handler: async (req, res) => {
      const db = req.db!;
      const q = req.body as z.infer<typeof pastBillsFilterSchema>;
      const { where, yearLabel } = await buildPastBillsWhere(db, q);
      const rows = await db.bill.findMany({
        where,
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        include: {
          party: true,
          allocations: { where: { voucher: { status: 'ACTIVE' } } },
        },
      });

      const excelRows = rows.map((row, idx) => {
        const alloc = row.allocations.reduce((s, a) => s.plus(a.amount), new Decimal(0));
        const rawPending = new Decimal(row.total).minus(row.received).minus(alloc);
        const pending = rawPending.gt(0) ? rawPending : new Decimal(0);
        return {
          sno: idx + 1,
          billNumber: row.billNumber,
          date: row.date.toISOString().slice(0, 10),
          docType: row.docType.replaceAll('_', ' '),
          creditCash: row.creditCash,
          partyName: row.party.name,
          total: row.total.toFixed(2),
          received: row.received.toFixed(2),
          pending: pending.toFixed(2),
          status: pending.gt(0) ? 'PENDING' : 'PAID',
        };
      });

      const buf = await buildWorkbook(
        yearLabel.slice(0, 31),
        [
          { header: 'SNo', key: 'sno', width: 8 },
          { header: 'Bill No', key: 'billNumber', width: 16 },
          { header: 'Date', key: 'date', width: 12 },
          { header: 'Type', key: 'docType', width: 16 },
          { header: 'Mode', key: 'creditCash', width: 10 },
          { header: 'Party', key: 'partyName', width: 32 },
          { header: 'Total', key: 'total', width: 14 },
          { header: 'Received', key: 'received', width: 14 },
          { header: 'Pending', key: 'pending', width: 14 },
          { header: 'Status', key: 'status', width: 12 },
        ],
        excelRows,
      );

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="past-bills-${yearLabel.replaceAll(/\s+/g, '-')}.xlsx"`);
      res.send(buf);
    },
  });

  return r;
}
