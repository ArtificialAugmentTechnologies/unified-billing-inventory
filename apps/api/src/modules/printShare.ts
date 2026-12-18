import { Router } from 'express';
import { z } from 'zod';
import nodemailer from 'nodemailer';
import { mount, validatedQuery } from '../api';
import { badRequest, notFound } from '../http';
import { writeAudit } from '../services/audit';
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
