import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { Decimal, financialYearFromStart } from '@ubi/shared';
import type { DocType } from '../generated/company';
import type { DbRegistry } from '../db';
import { mount, validatedQuery } from '../api';
import { badRequest, forbidden } from '../http';
import { writeAudit } from '../services/audit';
import { currentFinancialYear } from '../services/financialYear';
import { getPartyBalance } from '../services/ledgerBalance';
import { SETTING_DEFAULTS } from './masters';

const SALES_DOCS: DocType[] = ['SALE_GST', 'SALE_HARDWARE', 'SALE_EXPORT'];

/** Public WhatsApp Cloud API webhook (verification + delivery status + STOP opt-out). */
export function whatsappWebhookRoutes(registry: DbRegistry): Router {
  const r = Router();

  mount(r, '/whatsapp', {
    method: 'get', path: '/webhook', tag: 'WhatsApp', summary: 'Meta webhook verification challenge', public: true,
    handler: async (req, res) => {
      const expected = process.env.WHATSAPP_VERIFY_TOKEN;
      if (!expected) {
        res.status(503).send('Webhook not configured');
        return;
      }
      const mode = req.query['hub.mode'];
      const token = String(req.query['hub.verify_token'] ?? '');
      const challenge = req.query['hub.challenge'];
      const a = Buffer.from(token);
      const b = Buffer.from(expected);
      if (mode === 'subscribe' && a.length === b.length && timingSafeEqual(a, b)) {
        res.status(200).send(String(challenge ?? ''));
        return;
      }
      res.status(403).send('Forbidden');
    },
  });

  mount(r, '/whatsapp', {
    method: 'post', path: '/webhook', tag: 'WhatsApp', summary: 'Meta webhook delivery status & STOP opt-out', public: true,
    handler: async (req, res) => {
      const secret = process.env.WHATSAPP_APP_SECRET;
      if (!secret) {
        throw forbidden('Webhook secret not configured');
      }
      const sig = String(req.header('x-hub-signature-256') ?? '');
      const rawBuf = (req as { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body));
      const expected = 'sha256=' + createHmac('sha256', secret).update(rawBuf).digest('hex');
      const a = Buffer.from(sig);
      const b = Buffer.from(expected);
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        throw forbidden('Invalid webhook signature');
      }

      const body = req.body as {
        entry?: {
          changes?: {
            value?: {
              statuses?: { id: string; status: string }[];
              messages?: { from: string; text?: { body?: string } }[];
            };
          }[];
        }[];
      };

      for (const co of ['ANGALAMMAN', 'BHAGAVATHI'] as const) {
        const db = registry.company(co);
        for (const entry of body.entry ?? []) {
          for (const ch of entry.changes ?? []) {
            for (const st of ch.value?.statuses ?? []) {
              await db.whatsappStatusEvent.create({ data: { metaMessageId: st.id, status: st.status, rawPayload: st } });
              const mapped =
                st.status === 'delivered' ? 'DELIVERED' : st.status === 'read' ? 'READ' : st.status === 'failed' ? 'FAILED' : 'SENT';
              await db.reminderMessage.updateMany({ where: { metaMessageId: st.id }, data: { status: mapped } });
            }
            for (const msg of ch.value?.messages ?? []) {
              if (msg.text?.body?.trim().toUpperCase() === 'STOP') {
                const phone = msg.from.startsWith('+') ? msg.from : `+${msg.from}`;
                await db.ledger.updateMany({
                  where: { OR: [{ whatsappNumber: phone }, { whatsappNumber: msg.from }] },
                  data: { doNotRemind: true },
                });
              }
            }
          }
        }
      }
      res.json({ ok: true });
    },
  });

  return r;
}

export function reminderAndAdminRoutes(): Router {
  const r = Router();

  // ---- Phase 2: Overdue list (FR-W1) ----
  mount(r, '/reminders', {
    method: 'get', path: '/overdue', tag: 'Reminders', summary: 'Eligible overdue parties for owner approval',
    handler: async (req, res) => {
      const db = req.db!;
      const company = await db.companyProfile.findFirstOrThrow();
      const defaultDaysRow = await db.setting.findUnique({ where: { key: 'defaultOverdueDays' } });
      const defaultDays = typeof defaultDaysRow?.value === 'number' ? defaultDaysRow.value : (SETTING_DEFAULTS.defaultOverdueDays as number);

      const bills = await db.bill.findMany({
        where: { docType: { in: SALES_DOCS }, status: 'ACTIVE' },
        include: { party: true, allocations: { where: { voucher: { status: 'ACTIVE' } } } },
        orderBy: { date: 'asc' },
      });

      const now = Date.now();
      const byParty = new Map<
        string,
        {
          ledgerId: string;
          partyName: string;
          whatsappNumber: string | null;
          whatsappConsent: boolean;
          doNotRemind: boolean;
          language: string;
          pendingAmount: Decimal;
          billNumbers: string[];
          oldestBillDate: string;
          maxOverdueDays: number;
        }
      >();

      for (const b of bills) {
        const alloc = b.allocations.reduce((s, a) => s.plus(a.amount), new Decimal(0));
        const pending = new Decimal(b.total).minus(b.received).minus(alloc);
        if (pending.lte(0)) continue;
        const ageDays = Math.floor((now - b.date.getTime()) / 86_400_000);
        const overdue = ageDays - defaultDays;
        if (overdue <= 0) continue;

        const dt = b.date.toISOString().slice(0, 10);
        const cur = byParty.get(b.partyId) ?? {
          ledgerId: b.partyId,
          partyName: b.party.name,
          whatsappNumber: b.party.whatsappNumber,
          whatsappConsent: b.party.whatsappConsent,
          doNotRemind: b.party.doNotRemind,
          language: 'EN',
          pendingAmount: new Decimal(0),
          billNumbers: [],
          oldestBillDate: dt,
          maxOverdueDays: overdue,
        };
        cur.pendingAmount = cur.pendingAmount.plus(pending);
        cur.billNumbers.push(b.billNumber);
        if (dt < cur.oldestBillDate) cur.oldestBillDate = dt;
        if (overdue > cur.maxOverdueDays) cur.maxOverdueDays = overdue;
        byParty.set(b.partyId, cur);
      }

      const items = [...byParty.values()].map((p) => ({
        ...p,
        pendingAmount: p.pendingAmount.toFixed(2),
        eligible: Boolean(p.whatsappNumber && p.whatsappConsent && !p.doNotRemind),
        previewText: `Dear ${p.partyName}, our records show INR ${p.pendingAmount.toFixed(2)} is pending against bill(s) ${p.billNumbers.join(', ')} dated ${p.oldestBillDate}. Kindly arrange payment at your earliest convenience. If already paid, please ignore this message. Thank you. – ${company.name}`,
      }));

      res.json({ items });
    },
  });

  // ---- Phase 2: Owner approves & sends reminders (FR-W2..W4, BR-14) ----
  const sendBody = z.object({
    items: z
      .array(
        z.object({
          ledgerId: z.string().uuid(),
          pendingAmount: z.string(),
          billNumbers: z.string(),
          oldestBillDate: z.string(),
        }),
      )
      .min(1),
  });

  mount(r, '/reminders', {
    method: 'post', path: '/send', tag: 'Reminders', summary: 'Approve and queue WhatsApp reminders', body: sendBody,
    handler: async (req, res) => {
      const db = req.db!;
      const b = req.body as z.infer<typeof sendBody>;
      const company = await db.companyProfile.findFirstOrThrow();

      const valid = [];
      for (const it of b.items) {
        const party = await db.ledger.findUnique({ where: { id: it.ledgerId } });
        if (!party || !party.whatsappNumber || !party.whatsappConsent || party.doNotRemind) continue;
        valid.push({ ...it, party });
      }
      if (!valid.length) throw badRequest('No eligible parties (consent + WhatsApp number + not opted out)');

      const batch = await db.reminderBatch.create({
        data: {
          staffName: req.staffName ?? null,
          totalCount: valid.length,
          messages: {
            create: valid.map((v) => ({
              ledgerId: v.ledgerId,
              whatsappNumber: v.party.whatsappNumber!,
              language: 'EN',
              pendingAmount: v.pendingAmount,
              billNumbers: v.billNumbers,
              oldestBillDate: new Date(`${v.oldestBillDate}T00:00:00Z`),
              status: 'QUEUED',
            })),
          },
        },
        include: { messages: true },
      });

      // Dispatch via Meta Graph API if configured
      const token = process.env.WHATSAPP_ACCESS_TOKEN;
      const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
      if (token && phoneId) {
        for (const msg of batch.messages) {
          const party = valid.find((v) => v.ledgerId === msg.ledgerId)!.party;
          try {
            const resp = await fetch(`https://graph.facebook.com/v21.0/${phoneId}/messages`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                messaging_product: 'whatsapp',
                to: msg.whatsappNumber.replace('+', ''),
                type: 'template',
                template: {
                  name: msg.language === 'TA' ? 'payment_reminder_ta' : 'payment_reminder_en',
                  language: { code: msg.language === 'TA' ? 'ta' : 'en' },
                  components: [
                    {
                      type: 'body',
                      parameters: [
                        { type: 'text', text: party.name },
                        { type: 'text', text: msg.pendingAmount.toFixed(2) },
                        { type: 'text', text: msg.billNumbers },
                        { type: 'text', text: msg.oldestBillDate.toISOString().slice(0, 10) },
                        { type: 'text', text: company.name },
                      ],
                    },
                  ],
                },
              }),
            });
            const json = (await resp.json()) as { messages?: { id: string }[]; error?: { message: string } };
            if (resp.ok && json.messages?.[0]?.id) {
              await db.reminderMessage.update({ where: { id: msg.id }, data: { status: 'SENT', metaMessageId: json.messages[0].id } });
            } else {
              await db.reminderMessage.update({ where: { id: msg.id }, data: { status: 'FAILED', error: json.error?.message ?? 'Meta API error' } });
            }
          } catch (err) {
            await db.reminderMessage.update({ where: { id: msg.id }, data: { status: 'FAILED', error: err instanceof Error ? err.message : 'Network error' } });
          }
        }
      }

      await writeAudit(db, { entity: 'ReminderBatch', entityId: batch.id, action: 'SEND', staffName: req.staffName, after: { count: valid.length } });
      res.status(202).json(await db.reminderBatch.findUnique({ where: { id: batch.id }, include: { messages: true } }));
    },
  });

  mount(r, '/reminders', {
    method: 'get', path: '/log', tag: 'Reminders', summary: 'Reminder delivery log & monthly cost estimate (FR-W9)',
    handler: async (req, res) => {
      const msgs = await req.db!.reminderMessage.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
        include: { ledger: { select: { name: true } } },
      });
      const deliveredCount = msgs.filter((m) => ['SENT', 'DELIVERED', 'READ'].includes(m.status)).length;
      const estimatedCostInr = new Decimal(deliveredCount).times('0.136').toFixed(2);
      res.json({
        items: msgs.map((m) => ({
          id: m.id,
          partyName: m.ledger.name,
          whatsappNumber: m.whatsappNumber,
          pendingAmount: m.pendingAmount.toFixed(2),
          billNumbers: m.billNumbers,
          status: m.status,
          error: m.error,
          createdAt: m.createdAt.toISOString(),
        })),
        summary: { deliveredCount, estimatedCostInr },
      });
    },
  });

  // ---- Financial Year Selector & Rollover (FR-A5) ----
  mount(r, '/financial-years', {
    method: 'get', path: '/', tag: 'Company', summary: 'List financial years',
    handler: async (req, res) => {
      res.json({ items: await req.db!.financialYear.findMany({ orderBy: { startDate: 'asc' } }) });
    },
  });

  const ensureFyBody = z.object({ startYear: z.number().int().min(2000).max(2100) });
  mount(r, '/financial-years', {
    method: 'post', path: '/ensure', tag: 'Company', summary: 'Create or open a previous/custom financial year for archive viewing',
    body: ensureFyBody,
    handler: async (req, res) => {
      const { startYear } = req.body as z.infer<typeof ensureFyBody>;
      const db = req.db!;
      const info = financialYearFromStart(startYear);
      const cur = await db.financialYear.findFirst({ where: { isCurrent: true } });
      const curStart = cur ? cur.startDate.getUTCFullYear() : new Date().getUTCFullYear();
      const existing = await db.financialYear.findUnique({ where: { label: info.label } });
      if (existing) {
        res.json({ financialYear: existing });
        return;
      }
      const fy = await db.financialYear.create({
        data: {
          label: info.label,
          startDate: new Date(`${info.start}T00:00:00Z`),
          endDate: new Date(`${info.end}T00:00:00Z`),
          isCurrent: false,
          isClosed: startYear < curStart,
        },
      });
      await writeAudit(db, { entity: 'FinancialYear', entityId: fy.id, action: 'CREATE', staffName: req.staffName, after: fy });
      res.status(201).json({ financialYear: fy });
    },
  });

  mount(r, '/financial-years', {
    method: 'post', path: '/rollover', tag: 'Company', summary: 'Carry forward closing balances and stock to next FY (FR-A5)',
    handler: async (req, res) => {
      const db = req.db!;
      const cur = await currentFinancialYear(db);
      const nextStartYear = cur.startDate.getUTCFullYear() + 1;
      const nextInfo = financialYearFromStart(nextStartYear);

      const ledgers = await db.ledger.findMany({ where: { isActive: true } });
      const items = await db.item.findMany({ where: { isActive: true } });
      const sums = await db.stockMovement.groupBy({ by: ['itemId'], where: { financialYearId: cur.id }, _sum: { qty: true } });
      const sumMap = new Map(sums.map((s) => [s.itemId, new Decimal(s._sum.qty ?? 0)]));

      const nextFy = await db.$transaction(async (tx) => {
        const target = await tx.financialYear.upsert({
          where: { label: nextInfo.label },
          update: { isCurrent: true },
          create: {
            label: nextInfo.label,
            startDate: new Date(`${nextInfo.start}T00:00:00Z`),
            endDate: new Date(`${nextInfo.end}T00:00:00Z`),
            isCurrent: true,
          },
        });
        await tx.financialYear.update({ where: { id: cur.id }, data: { isCurrent: false, isClosed: true } });

        for (const l of ledgers) {
          const bal = await getPartyBalance(tx, l.id, cur.id);
          await tx.ledgerOpeningBalance.upsert({
            where: { ledgerId_financialYearId: { ledgerId: l.id, financialYearId: target.id } },
            update: { amount: bal.amount, type: bal.type },
            create: { ledgerId: l.id, financialYearId: target.id, amount: bal.amount, type: bal.type },
          });
        }

        for (const it of items) {
          const qty = sumMap.get(it.id) ?? new Decimal(0);
          if (qty.isZero()) continue;
          const existing = await tx.stockMovement.findFirst({
            where: { itemId: it.id, financialYearId: target.id, sourceType: 'OPENING' },
          });
          if (!existing) {
            await tx.stockMovement.create({
              data: {
                itemId: it.id,
                date: target.startDate,
                financialYearId: target.id,
                qty: qty.toFixed(3),
                rate: it.costRate,
                sourceType: 'OPENING',
                note: `Carried forward from ${cur.label}`,
              },
            });
          }
        }
        await writeAudit(tx, { entity: 'FinancialYear', entityId: target.id, action: 'ROLLOVER', staffName: req.staffName, after: { from: cur.label, to: target.label } });
        return target;
      });
      res.json({ financialYear: nextFy });
    },
  });

  // ---- Backup Trigger (FR-L2) ----
  mount(r, '/backup', {
    method: 'post', path: '/run', tag: 'Admin', summary: 'Export encrypted/JSON company backup snapshot',
    query: z.object({ dir: z.string().optional() }),
    handler: async (req, res) => {
      const q = validatedQuery<{ dir?: string }>(req);
      const db = req.db!;
      const company = await db.companyProfile.findFirstOrThrow();
      const baseDir = resolve(process.env.BACKUP_DIR ?? './backups');
      const backupDir = q.dir ? resolve(baseDir, q.dir) : baseDir;
      const rel = relative(baseDir, backupDir);
      if (rel.startsWith('..') || isAbsolute(rel)) {
        throw badRequest('Invalid backup directory');
      }
      mkdirSync(backupDir, { recursive: true });
      const file = join(backupDir, `${company.code.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`);
      const snapshot = {
        exportedAt: new Date().toISOString(),
        company,
        ledgers: await db.ledger.findMany({ include: { openingBalances: true } }),
        items: await db.item.findMany(),
        bills: await db.bill.findMany({ include: { lines: true, taxSummary: true } }),
        vouchers: await db.voucher.findMany({ include: { lines: true, allocations: true } }),
      };
      writeFileSync(file, JSON.stringify(snapshot, null, 2), 'utf8');
      await writeAudit(db, { entity: 'Backup', entityId: company.code, action: 'BACKUP', staffName: req.staffName, after: { file } });
      res.json({ ok: true, file });
    },
  });

  return r;
}
