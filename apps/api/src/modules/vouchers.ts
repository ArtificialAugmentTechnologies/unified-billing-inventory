import { Router } from 'express';
import { z } from 'zod';
import { Decimal, cancelBillSchema, idParamSchema, voucherInputSchema } from '@ubi/shared';
import type { DocType } from '../generated/company';
import { mount, validatedQuery } from '../api';
import { badRequest, conflict, notFound } from '../http';
import { writeAudit } from '../services/audit';
import { financialYearForDate } from '../services/financialYear';
import { allocateNumber } from '../services/numbering';

export function voucherRoutes(): Router {
  const r = Router();

  mount(r, '/vouchers', {
    method: 'get', path: '/', tag: 'Vouchers', summary: 'List vouchers',
    query: z.object({ docType: z.string().optional(), from: z.string().optional(), to: z.string().optional() }),
    handler: async (req, res) => {
      const q = validatedQuery<{ docType?: string; from?: string; to?: string }>(req);
      const rows = await req.db!.voucher.findMany({
        where: {
          ...(q.docType ? { docType: q.docType as DocType } : {}),
          ...(q.from || q.to
            ? { date: { ...(q.from ? { gte: new Date(`${q.from}T00:00:00Z`) } : {}), ...(q.to ? { lte: new Date(`${q.to}T00:00:00Z`) } : {}) } }
            : {}),
        },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 100,
        include: { lines: { include: { ledger: { select: { id: true, name: true } } } }, allocations: true },
      });
      res.json({
        items: rows.map((v) => ({
          id: v.id,
          docType: v.docType,
          voucherNumber: v.voucherNumber,
          date: v.date.toISOString().slice(0, 10),
          narration: v.narration,
          totalAmount: v.totalAmount.toFixed(2),
          status: v.status,
          lines: v.lines.map((l) => ({
            id: l.id,
            ledgerId: l.ledgerId,
            ledgerName: l.ledger.name,
            type: l.type,
            amount: l.amount.toFixed(2),
          })),
        })),
      });
    },
  });

  mount(r, '/vouchers', {
    method: 'post', path: '/', tag: 'Vouchers', summary: 'Create voucher (Dr must equal Cr)',
    body: voucherInputSchema,
    handler: async (req, res) => {
      const b = req.body as z.infer<typeof voucherInputSchema>;
      let dr = new Decimal(0);
      let cr = new Decimal(0);
      for (const l of b.lines) {
        if (l.type === 'DR') dr = dr.plus(l.amount);
        else cr = cr.plus(l.amount);
      }
      if (!dr.eq(cr) || dr.lte(0)) throw badRequest('Total Debit must equal total Credit and be greater than zero');

      const fy = await financialYearForDate(req.db!, b.date);
      if (!fy) throw badRequest(`No financial year covers ${b.date}`);

      const created = await req.db!.$transaction(async (tx) => {
        const num = await allocateNumber(tx, b.docType as DocType, fy.id);
        const v = await tx.voucher.create({
          data: {
            docType: b.docType as DocType,
            voucherNumber: num.formatted,
            date: new Date(`${b.date}T00:00:00Z`),
            financialYearId: fy.id,
            narration: b.narration ?? null,
            totalAmount: dr.toFixed(2),
            lines: { create: b.lines.map((l) => ({ ledgerId: l.ledgerId, type: l.type, amount: l.amount })) },
            ...(b.allocations?.length
              ? { allocations: { create: b.allocations.map((a) => ({ billId: a.billId, amount: a.amount })) } }
              : {}),
          },
          include: { lines: true, allocations: true },
        });
        await tx.ledger.updateMany({ where: { id: { in: b.lines.map((l) => l.ledgerId) } }, data: { hasTransactions: true } });
        await writeAudit(tx, { entity: 'Voucher', entityId: v.id, action: 'CREATE', staffName: req.staffName, after: v });
        return v;
      });
      res.status(201).json(created);
    },
  });

  mount(r, '/vouchers', {
    method: 'post', path: '/:id/cancel', tag: 'Vouchers', summary: 'Cancel voucher',
    params: idParamSchema, body: cancelBillSchema,
    handler: async (req, res) => {
      const id = req.params.id as string;
      const { reason } = req.body as z.infer<typeof cancelBillSchema>;
      const v = await req.db!.voucher.findUnique({ where: { id } });
      if (!v) throw notFound('Voucher not found');
      if (v.status === 'CANCELLED') throw conflict('Already cancelled');
      await req.db!.$transaction(async (tx) => {
        await tx.voucherAllocation.deleteMany({ where: { voucherId: id } });
        await tx.voucher.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason } });
        await writeAudit(tx, { entity: 'Voucher', entityId: id, action: 'CANCEL', staffName: req.staffName, reason });
      });
      res.json({ id, status: 'CANCELLED' });
    },
  });

  // ---- Outstanding with Ageing (FR-H2) ----
  mount(r, '/outstanding', {
    method: 'get', path: '/', tag: 'Vouchers', summary: 'Receivables & payables outstanding with ageing buckets',
    query: z.object({ type: z.enum(['RECEIVABLE', 'PAYABLE']).default('RECEIVABLE') }),
    handler: async (req, res) => {
      const { type } = validatedQuery<{ type: 'RECEIVABLE' | 'PAYABLE' }>(req);
      const docTypes: DocType[] = type === 'RECEIVABLE' ? ['SALE_GST', 'SALE_HARDWARE', 'SALE_EXPORT'] : ['PURCHASE', 'RCM'];
      const bills = await req.db!.bill.findMany({
        where: { docType: { in: docTypes }, status: 'ACTIVE' },
        include: { party: true, allocations: { where: { voucher: { status: 'ACTIVE' } } } },
        orderBy: { date: 'asc' },
      });

      const now = Date.now();
      const rows = [];
      for (const b of bills) {
        const allocated = b.allocations.reduce((s, a) => s.plus(a.amount), new Decimal(0));
        const pending = new Decimal(b.total).minus(b.received).minus(allocated);
        if (pending.lte(0)) continue;
        const ageDays = Math.max(0, Math.floor((now - b.date.getTime()) / 86_400_000));
        rows.push({
          billId: b.id,
          billNumber: b.billNumber,
          date: b.date.toISOString().slice(0, 10),
          partyId: b.partyId,
          partyName: b.party.name,
          total: b.total.toFixed(2),
          pending: pending.toFixed(2),
          ageDays,
          overdueDays: Math.max(0, ageDays - 30),
          bucket: ageDays <= 30 ? '0-30' : ageDays <= 60 ? '31-60' : ageDays <= 90 ? '61-90' : '90+',
        });
      }
      res.json({ items: rows });
    },
  });

  return r;
}
