import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { Decimal, deriveRegion, ledgerInputSchema, idParamSchema, paginationSchema } from '@ubi/shared';
import type { LedgerInput } from '@ubi/shared';
import type { Prisma } from '../generated/company';
import type { CompanyDb } from '../db';
import { mount, validatedQuery } from '../api';
import { conflict, notFound, badRequest } from '../http';
import { writeAudit } from '../services/audit';
import { buildWorkbook, pick, readSheet } from '../services/excel';
import type { SheetRow } from '../services/excel';
import { currentFinancialYear } from '../services/financialYear';
import { PARTY_CATEGORIES_LIST } from './constants';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

type LedgerRow = Prisma.LedgerGetPayload<{ include: { openingBalances: true } }>;

function toDto(l: LedgerRow, fyId?: string) {
  const ob = l.openingBalances.find((o) => o.financialYearId === fyId);
  return {
    id: l.id,
    name: l.name,
    category: l.category,
    region: l.region,
    addressLine1: l.addressLine1,
    addressLine2: l.addressLine2 ?? undefined,
    addressLine3: l.addressLine3 ?? undefined,
    addressLine4: l.addressLine4 ?? undefined,
    city: l.city ?? undefined,
    pin: l.pin ?? undefined,
    stateCode: l.stateCode ?? undefined,
    country: l.country,
    gstin: l.gstin ?? undefined,
    mobile: l.mobile,
    whatsappNumber: l.whatsappNumber ?? undefined,
    whatsappConsent: l.whatsappConsent,
    doNotRemind: l.doNotRemind,
    preferredLanguage: l.preferredLanguage,
    email: l.email ?? undefined,
    creditDays: l.creditDays ?? undefined,
    creditLimit: l.creditLimit?.toFixed(2),
    areaId: l.areaId ?? undefined,
    priceListId: l.priceListId ?? undefined,
    isActive: l.isActive,
    hasTransactions: l.hasTransactions,
    openingBalance: { amount: ob?.amount.toFixed(2) ?? '0.00', type: ob?.type ?? 'DR' },
    updatedAt: l.updatedAt.toISOString(),
  };
}

async function resolveRegion(db: CompanyDb, input: LedgerInput): Promise<{ region: ReturnType<typeof deriveRegion>; stateCode: string | null }> {
  const isIndia = input.country.trim().toUpperCase() === 'INDIA';
  if (!isIndia) return { region: 'THIRD', stateCode: null };
  if (!input.stateCode) throw badRequest('State is required for Indian parties');
  const st = await db.state.findUnique({ where: { code: input.stateCode } });
  if (!st || !st.isIndia) throw badRequest(`Unknown Indian state code ${input.stateCode}`);
  const home = (await db.companyProfile.findFirst())?.stateCode;
  return { region: deriveRegion('India', input.stateCode, home), stateCode: input.stateCode };
}

function dataFromInput(input: LedgerInput, region: string, stateCode: string | null) {
  return {
    name: input.name,
    category: input.category,
    region: region as 'PRIMARY' | 'SECONDARY' | 'THIRD',
    addressLine1: input.addressLine1,
    addressLine2: input.addressLine2 ?? null,
    addressLine3: input.addressLine3 ?? null,
    addressLine4: input.addressLine4 ?? null,
    city: input.city ?? null,
    pin: input.pin ?? null,
    stateCode,
    country: input.country,
    gstin: input.gstin ? input.gstin : null,
    mobile: input.mobile,
    whatsappNumber: input.whatsappNumber ?? null,
    whatsappConsent: input.whatsappConsent,
    doNotRemind: input.doNotRemind,
    preferredLanguage: input.preferredLanguage,
    email: input.email ?? null,
    creditDays: input.creditDays ?? null,
    creditLimit: input.creditLimit !== undefined ? new Decimal(input.creditLimit).toFixed(2) : null,
    areaId: input.areaId ?? null,
    priceListId: input.priceListId ?? null,
  };
}

async function warningsFor(db: CompanyDb, input: LedgerInput, selfId?: string): Promise<string[]> {
  const w: string[] = [];
  if (input.gstin && input.gstin !== 'URD') {
    const dup = await db.ledger.findFirst({
      where: { gstin: input.gstin, ...(selfId ? { id: { not: selfId } } : {}) },
      select: { name: true },
    });
    if (dup) w.push(`DUPLICATE_GSTIN: already used by ${dup.name}`);
  }
  return w;
}

export async function saveLedger(
  db: CompanyDb,
  input: LedgerInput,
  opts: { id?: string; staffName?: string | undefined },
) {
  const { region, stateCode } = await resolveRegion(db, input);
  const fy = await currentFinancialYear(db);
  const warnings = await warningsFor(db, input, opts.id);
  const data = dataFromInput(input, region, stateCode);

  const dupName = await db.ledger.findFirst({
    where: { name: input.name, ...(opts.id ? { id: { not: opts.id } } : {}) },
  });
  if (dupName) throw conflict(`A ledger named ${input.name} already exists`);

  const saved = await db.$transaction(async (tx) => {
    let before: LedgerRow | null = null;
    if (opts.id) {
      before = await tx.ledger.findUnique({ where: { id: opts.id }, include: { openingBalances: true } });
      if (!before) throw notFound('Ledger not found');
    }
    const row = opts.id
      ? await tx.ledger.update({ where: { id: opts.id }, data })
      : await tx.ledger.create({ data });
    await tx.ledgerOpeningBalance.upsert({
      where: { ledgerId_financialYearId: { ledgerId: row.id, financialYearId: fy.id } },
      update: { amount: input.openingBalance.amount, type: input.openingBalance.type },
      create: {
        ledgerId: row.id,
        financialYearId: fy.id,
        amount: input.openingBalance.amount,
        type: input.openingBalance.type,
      },
    });
    const full = await tx.ledger.findUniqueOrThrow({ where: { id: row.id }, include: { openingBalances: true } });
    await writeAudit(tx, {
      entity: 'Ledger',
      entityId: row.id,
      action: opts.id ? 'UPDATE' : 'CREATE',
      staffName: opts.staffName,
      before: before ? toDto(before, fy.id) : undefined,
      after: toDto(full, fy.id),
    });
    return full;
  });
  return { ledger: toDto(saved, fy.id), warnings };
}

const listQuery = paginationSchema.extend({
  q: z.string().trim().optional(),
  category: z.enum(PARTY_CATEGORIES_LIST).optional(),
  active: z.enum(['true', 'false', 'all']).default('true'),
});

const importQuery = z.object({ dryRun: z.enum(['true', 'false']).default('false') });

const COLS = [
  { header: 'Name', key: 'name', width: 34 },
  { header: 'Category', key: 'category' },
  { header: 'Address 1', key: 'a1', width: 28 },
  { header: 'Address 2', key: 'a2', width: 28 },
  { header: 'Address 3', key: 'a3', width: 20 },
  { header: 'Address 4', key: 'a4', width: 20 },
  { header: 'City', key: 'city' },
  { header: 'PIN', key: 'pin' },
  { header: 'State Code', key: 'state' },
  { header: 'Country', key: 'country' },
  { header: 'GSTIN', key: 'gstin', width: 20 },
  { header: 'Mobile', key: 'mobile' },
  { header: 'WhatsApp', key: 'wa' },
  { header: 'Email', key: 'email', width: 26 },
  { header: 'Credit Days', key: 'cd' },
  { header: 'Credit Limit', key: 'cl' },
  { header: 'Opening Balance', key: 'ob' },
  { header: 'Opening Type', key: 'obt' },
];

function rowToInput(r: SheetRow): unknown {
  const cat = pick(r, 'Category', 'Type').toUpperCase();
  return {
    name: pick(r, 'Name', 'Ledger Name'),
    category: cat === 'SELLER' || cat === 'SUPPLIER' ? 'SELLER' : 'BUYER',
    addressLine1: pick(r, 'Address 1', 'Address1', 'Address'),
    addressLine2: pick(r, 'Address 2', 'Address2'),
    addressLine3: pick(r, 'Address 3', 'Address3'),
    addressLine4: pick(r, 'Address 4', 'Address4'),
    city: pick(r, 'City', 'District'),
    pin: pick(r, 'PIN', 'Pincode'),
    stateCode: pick(r, 'State Code', 'State'),
    country: pick(r, 'Country') || 'India',
    gstin: pick(r, 'GSTIN'),
    mobile: pick(r, 'Mobile', 'Phone'),
    whatsappNumber: pick(r, 'WhatsApp', 'WhatsApp Number'),
    email: pick(r, 'Email'),
    creditDays: pick(r, 'Credit Days') ? Number(pick(r, 'Credit Days')) : undefined,
    creditLimit: pick(r, 'Credit Limit') || undefined,
    openingBalance: {
      amount: pick(r, 'Opening Balance') || '0',
      type: pick(r, 'Opening Type', 'Dr/Cr').toUpperCase() === 'CR' ? 'CR' : 'DR',
    },
  };
}

export function ledgerRoutes(): Router {
  const r = Router();
  const P = '/ledgers';
  const tag = 'Ledgers';

  mount(r, P, {
    method: 'get', path: '/', tag, summary: 'List/search ledgers',
    query: listQuery,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof listQuery>>(req);
      const db = req.db!;
      const where: Prisma.LedgerWhereInput = {
        ...(q.category ? { category: q.category } : {}),
        ...(q.active !== 'all' ? { isActive: q.active === 'true' } : {}),
        ...(q.q
          ? {
              OR: [
                { name: { contains: q.q, mode: 'insensitive' } },
                { city: { contains: q.q, mode: 'insensitive' } },
                { mobile: { contains: q.q } },
                { gstin: { contains: q.q, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
      const fy = await currentFinancialYear(db);
      const [total, rows] = await Promise.all([
        db.ledger.count({ where }),
        db.ledger.findMany({
          where, orderBy: { name: 'asc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize,
          include: { openingBalances: true },
        }),
      ]);
      res.json({ items: rows.map((l) => toDto(l, fy.id)), total, page: q.page, pageSize: q.pageSize });
    },
  });

  // Browser cache feed (FR-D5 / BR-12): everything changed since a timestamp, including deactivations.
  const snapQuery = z.object({ since: z.string().datetime().optional() });
  mount(r, P, {
    method: 'get', path: '/snapshot', tag, summary: 'Ledger cache feed for the browser',
    query: snapQuery,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof snapQuery>>(req);
      const db = req.db!;
      const serverTime = new Date().toISOString();
      const fy = await currentFinancialYear(db);
      const rows = await db.ledger.findMany({
        where: q.since ? { updatedAt: { gt: new Date(q.since) } } : {},
        include: { openingBalances: true },
        orderBy: { name: 'asc' },
      });
      res.json({ items: rows.map((l) => toDto(l, fy.id)), serverTime, full: !q.since });
    },
  });

  mount(r, P, {
    method: 'get', path: '/export', tag, summary: 'Export ledgers to Excel',
    handler: async (req, res) => {
      const rows = await req.db!.ledger.findMany({ orderBy: { name: 'asc' }, include: { openingBalances: true } });
      const fy = await currentFinancialYear(req.db!);
      const buf = await buildWorkbook('Ledgers', COLS, rows.map((l) => {
        const d = toDto(l, fy.id);
        return {
          name: d.name, category: d.category, a1: d.addressLine1, a2: d.addressLine2 ?? '', a3: d.addressLine3 ?? '',
          a4: d.addressLine4 ?? '', city: d.city ?? '', pin: d.pin ?? '', state: d.stateCode ?? '', country: d.country,
          gstin: d.gstin ?? '', mobile: d.mobile, wa: d.whatsappNumber ?? '', email: d.email ?? '',
          cd: d.creditDays ?? '', cl: d.creditLimit ?? '', ob: d.openingBalance.amount, obt: d.openingBalance.type,
        };
      }));
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="ledgers.xlsx"');
      res.send(buf);
    },
  });

  mount(r, P, {
    method: 'post', path: '/import', tag, summary: 'Import ledgers from Excel (names are upper-cased, duplicates skipped)',
    query: importQuery, upload: true, pre: [upload.single('file')],
    handler: async (req, res) => {
      if (!req.file) throw badRequest('Attach an Excel file in the "file" field');
      const { dryRun } = validatedQuery<z.infer<typeof importQuery>>(req);
      const rows = await readSheet(req.file.buffer);
      const result = { created: 0, skipped: 0, errors: [] as { row: number; message: string }[], warnings: [] as string[] };
      const seen = new Set<string>();
      for (const [i, raw] of rows.entries()) {
        const parsed = ledgerInputSchema.safeParse(rowToInput(raw));
        if (!parsed.success) {
          result.errors.push({ row: i + 2, message: parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') });
          continue;
        }
        if (seen.has(parsed.data.name) || (await req.db!.ledger.findUnique({ where: { name: parsed.data.name } }))) {
          result.skipped++;
          continue;
        }
        seen.add(parsed.data.name);
        try {
          if (dryRun === 'true') {
            await resolveRegion(req.db!, parsed.data);
          } else {
            const saved = await saveLedger(req.db!, parsed.data, { staffName: req.staffName });
            result.warnings.push(...saved.warnings.map((w) => `Row ${i + 2}: ${w}`));
          }
          result.created++;
        } catch (e) {
          result.errors.push({ row: i + 2, message: e instanceof Error ? e.message : 'Failed' });
        }
      }
      res.json({ dryRun: dryRun === 'true', ...result });
    },
  });

  mount(r, P, {
    method: 'post', path: '/', tag, summary: 'Create ledger', body: ledgerInputSchema,
    handler: async (req, res) => {
      const out = await saveLedger(req.db!, req.body as LedgerInput, { staffName: req.staffName });
      res.status(201).json(out);
    },
  });

  mount(r, P, {
    method: 'get', path: '/:id', tag, summary: 'Get ledger', params: idParamSchema,
    handler: async (req, res) => {
      const row = await req.db!.ledger.findUnique({ where: { id: req.params.id as string }, include: { openingBalances: true } });
      if (!row) throw notFound('Ledger not found');
      res.json(toDto(row, (await currentFinancialYear(req.db!)).id));
    },
  });

  mount(r, P, {
    method: 'put', path: '/:id', tag, summary: 'Update ledger', params: idParamSchema, body: ledgerInputSchema,
    handler: async (req, res) => {
      res.json(await saveLedger(req.db!, req.body as LedgerInput, { id: req.params.id as string, staffName: req.staffName }));
    },
  });

  for (const [action, active] of [['deactivate', false], ['activate', true]] as const) {
    mount(r, P, {
      method: 'post', path: `/:id/${action}`, tag, summary: `${action} ledger`, params: idParamSchema,
      handler: async (req, res) => {
        const db = req.db!;
        const id = req.params.id as string;
        const row = await db.ledger.findUnique({ where: { id } });
        if (!row) throw notFound('Ledger not found');
        await db.$transaction(async (tx) => {
          await tx.ledger.update({ where: { id }, data: { isActive: active } });
          await writeAudit(tx, { entity: 'Ledger', entityId: id, action: action.toUpperCase(), staffName: req.staffName,
            before: { isActive: row.isActive }, after: { isActive: active } });
        });
        res.json({ id, isActive: active });
      },
    });
  }

  // Unused ledgers may be removed; used ones can only be deactivated.
  mount(r, P, {
    method: 'delete', path: '/:id', tag, summary: 'Delete an unused ledger (used ledgers must be deactivated)', params: idParamSchema,
    handler: async (req, res) => {
      const db = req.db!;
      const id = req.params.id as string;
      const row = await db.ledger.findUnique({ where: { id } });
      if (!row) throw notFound('Ledger not found');
      if (row.hasTransactions) throw conflict('Ledger has transactions. Deactivate it instead.');
      await db.$transaction(async (tx) => {
        await tx.ledgerOpeningBalance.deleteMany({ where: { ledgerId: id } });
        await tx.ledger.delete({ where: { id } });
        await writeAudit(tx, { entity: 'Ledger', entityId: id, action: 'DELETE', staffName: req.staffName, before: { name: row.name } });
      });
      res.json({ id, deleted: true });
    },
  });

  return r;
}
