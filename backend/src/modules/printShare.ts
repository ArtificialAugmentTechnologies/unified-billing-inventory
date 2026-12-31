import { Router } from 'express';
import { z } from 'zod';
import nodemailer from 'nodemailer';
import { idParamSchema } from '@ubi/shared';
import { mount, validatedQuery } from '../api';
import { badRequest, notFound } from '../http';
import { writeAudit } from '../services/audit';
import { buildWorkbook } from '../services/excel';
import { renderBillHtml, renderBillsPdf } from '../services/pdf';
import type { CompanyDb } from '../db';

const printReqSchema = z.object({
  billIds: z.array(z.string().uuid()).min(1).max(100),
  paperSize: z.enum(['A4', 'HALF_A4']).default('A4'),
  copies: z.array(z.string().min(1).max(60)).min(1).default(['Original for Recipient']),
});

async function buildPages(db: CompanyDb, billIds: string[], paperSize: 'A4' | 'HALF_A4', copies: string[], staffName?: string) {
  const company = await db.companyProfile.findFirstOrThrow();
  const bills = await db.bill.findMany({
    where: { id: { in: billIds } },
    include: { party: true, shipTo: true, lines: { include: { unit: true }, orderBy: { sno: 'asc' } }, taxSummary: true },
    orderBy: [{ date: 'asc' }, { seriesNumber: 'asc' }],
  });
  if (!bills.length) throw notFound('No matching bills found');

  const htmls: string[] = [];
  for (const b of bills) {
    for (const copyLabel of copies) {
      htmls.push(renderBillHtml({ company, bill: b, copyLabel, paperSize }));
    }
    await writeAudit(db, { entity: 'Bill', entityId: b.id, action: 'PRINT', staffName, after: { paperSize, copies } });
  }
  return { bills, htmls };
}

export function printShareRoutes(): Router {
  const r = Router();

  mount(r, '/print', {
    method: 'post', path: '/preview', tag: 'Print & Share', summary: 'HTML preview of bills with copies and paper size',
    body: printReqSchema,
    handler: async (req, res) => {
      const b = req.body as z.infer<typeof printReqSchema>;
      const { htmls } = await buildPages(req.db!, b.billIds, b.paperSize, b.copies, req.staffName);
      res.json({ pages: htmls });
    },
  });

  mount(r, '/print', {
    method: 'post', path: '/pdf', tag: 'Print & Share', summary: 'Render bills to PDF (Puppeteer)',
    body: printReqSchema,
    handler: async (req, res) => {
      const b = req.body as z.infer<typeof printReqSchema>;
      const { bills, htmls } = await buildPages(req.db!, b.billIds, b.paperSize, b.copies, req.staffName);
      const pdf = await renderBillsPdf(htmls, b.paperSize);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="bill-${bills[0]!.billNumber.replaceAll('/', '-')}.pdf"`);
      res.send(pdf);
    },
  });

  mount(r, '/print', {
    method: 'get', path: '/:id/excel', tag: 'Print & Share', summary: 'Download a single bill/invoice as Excel (.xlsx)',
    params: idParamSchema,
    handler: async (req, res) => {
      const db = req.db!;
      const [company, bill] = await Promise.all([
        db.companyProfile.findFirstOrThrow(),
        db.bill.findUnique({
          where: { id: req.params.id as string },
          include: { party: true, lines: { include: { unit: true }, orderBy: { sno: 'asc' } } },
        }),
      ]);
      if (!bill) throw notFound('Bill not found');

      const columns = [
        { header: 'SNo', key: 'sno', width: 14 },
        { header: 'Description', key: 'description', width: 32 },
        { header: 'HSN', key: 'hsn', width: 12 },
        { header: 'Qty', key: 'qty', width: 10 },
        { header: 'Unit', key: 'unit', width: 8 },
        { header: 'Rate', key: 'rate', width: 12 },
        { header: 'Dis %', key: 'discountPct', width: 9 },
        { header: 'Dis Amt', key: 'discountAmt', width: 11 },
        { header: 'Taxable', key: 'taxable', width: 13 },
        { header: 'GST %', key: 'gstPercent', width: 9 },
        { header: 'CGST', key: 'cgst', width: 11 },
        { header: 'SGST', key: 'sgst', width: 11 },
        { header: 'IGST', key: 'igst', width: 11 },
        { header: 'Amount', key: 'amount', width: 14 },
      ];

      const rows: Record<string, string | number | boolean | null>[] = [
        { sno: 'Company', description: company.name, hsn: 'GSTIN', qty: company.gstin ?? '' },
        { sno: 'Bill No', description: bill.billNumber, hsn: 'Date', qty: bill.date.toISOString().slice(0, 10), unit: 'Type', rate: bill.docType.replaceAll('_', ' ') },
        { sno: 'Party', description: bill.party.name, hsn: 'GSTIN', qty: bill.party.gstin ?? '' },
        { sno: '' },
        ...bill.lines.map((l) => ({
          sno: l.sno,
          description: l.description,
          hsn: l.hsn,
          qty: Number(l.qty),
          unit: l.unit.code,
          rate: l.rate.toFixed(2),
          discountPct: l.discountPct.toFixed(2),
          discountAmt: l.discountAmt.toFixed(2),
          taxable: l.taxable.toFixed(2),
          gstPercent: l.gstPercent.toFixed(2),
          cgst: l.cgst.toFixed(2),
          sgst: l.sgst.toFixed(2),
          igst: l.igst.toFixed(2),
          amount: l.amount.toFixed(2),
        })),
        { sno: '' },
        {
          sno: 'Totals',
          description: `Round Off: ${bill.roundOff.toFixed(2)}`,
          taxable: bill.taxable.toFixed(2),
          cgst: bill.cgst.toFixed(2),
          sgst: bill.sgst.toFixed(2),
          igst: bill.igst.toFixed(2),
          amount: bill.total.toFixed(2),
        },
      ];

      const buf = await buildWorkbook('Invoice', columns, rows);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="bill-${bill.billNumber.replaceAll('/', '-')}.xlsx"`);
      res.send(buf);
    },
  });

  // ---- Bill Range Query for Reprint (FR-K1) ----
  mount(r, '/print', {
    method: 'get', path: '/range', tag: 'Print & Share', summary: 'Find bill IDs by docType and series range',
    query: z.object({ docType: z.string(), fromNo: z.coerce.number().int(), toNo: z.coerce.number().int() }),
    handler: async (req, res) => {
      const q = validatedQuery<{ docType: string; fromNo: number; toNo: number }>(req);
      const bills = await req.db!.bill.findMany({
        where: { docType: q.docType as never, seriesNumber: { gte: q.fromNo, lte: q.toNo }, status: 'ACTIVE' },
        select: { id: true, billNumber: true },
        orderBy: { seriesNumber: 'asc' },
      });
      res.json({ bills });
    },
  });

  // ---- Share via Gmail (queued in OutboxMessage) ----
  const gmailBody = z.object({ billId: z.string().uuid(), to: z.string().email().optional(), subject: z.string().max(160).optional() });
  mount(r, '/share', {
    method: 'post', path: '/gmail', tag: 'Print & Share', summary: 'Queue & send bill PDF via Gmail',
    body: gmailBody,
    handler: async (req, res) => {
      const b = req.body as z.infer<typeof gmailBody>;
      const bill = await req.db!.bill.findUnique({ where: { id: b.billId }, include: { party: true } });
      if (!bill) throw notFound('Bill not found');
      const to = b.to ?? bill.party.email;
      if (!to) throw badRequest('Party has no email address');

      const outbox = await req.db!.outboxMessage.create({
        data: {
          channel: 'GMAIL',
          recipient: to,
          subject: b.subject ?? `Invoice ${bill.billNumber}`,
          payload: { billId: bill.id, billNumber: bill.billNumber },
          status: 'QUEUED',
        },
      });

      // Attempt immediate dispatch if SMTP is configured; otherwise stays QUEUED for retry.
      if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
        try {
          const { htmls } = await buildPages(req.db!, [bill.id], 'A4', ['Original for Recipient'], req.staffName);
          const pdf = await renderBillsPdf(htmls, 'A4');
          const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT ?? 587),
            secure: false,
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
          });
          await transporter.sendMail({
            from: process.env.SMTP_USER,
            to,
            subject: outbox.subject ?? `Invoice ${bill.billNumber}`,
            text: `Please find attached invoice ${bill.billNumber}.`,
            attachments: [{ filename: `${bill.billNumber.replaceAll('/', '-')}.pdf`, content: pdf }],
          });
          await req.db!.outboxMessage.update({ where: { id: outbox.id }, data: { status: 'SENT', attempts: 1 } });
        } catch (err) {
          await req.db!.outboxMessage.update({
            where: { id: outbox.id },
            data: { status: 'FAILED', attempts: 1, lastError: err instanceof Error ? err.message : 'SMTP error' },
          });
        }
      }
      res.status(202).json(await req.db!.outboxMessage.findUnique({ where: { id: outbox.id } }));
    },
  });

  // ---- Share via WhatsApp (queued in OutboxMessage) ----
  const waBody = z.object({ billId: z.string().uuid(), to: z.string().regex(/^\+\d{8,15}$/).optional() });
  mount(r, '/share', {
    method: 'post', path: '/whatsapp', tag: 'Print & Share', summary: 'Queue & send bill via WhatsApp Cloud API',
    body: waBody,
    handler: async (req, res) => {
      const b = req.body as z.infer<typeof waBody>;
      const bill = await req.db!.bill.findUnique({ where: { id: b.billId }, include: { party: true } });
      if (!bill) throw notFound('Bill not found');
      const to = b.to ?? bill.party.whatsappNumber;
      if (!to) throw badRequest('Party has no WhatsApp number');

      const outbox = await req.db!.outboxMessage.create({
        data: {
          channel: 'WHATSAPP',
          recipient: to,
          payload: { billId: bill.id, billNumber: bill.billNumber, total: bill.total.toFixed(2) },
          status: 'QUEUED',
        },
      });
      res.status(202).json(outbox);
    },
  });

  mount(r, '/outbox', {
    method: 'get', path: '/', tag: 'Print & Share', summary: 'Queued/sent Gmail & WhatsApp messages',
    handler: async (req, res) => {
      res.json({ items: await req.db!.outboxMessage.findMany({ orderBy: { createdAt: 'desc' }, take: 50 }) });
    },
  });

  return r;
}
