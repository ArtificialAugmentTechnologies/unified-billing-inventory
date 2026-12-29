import { Router } from 'express';
import { z } from 'zod';
import { idParamSchema, paginationSchema, REGIONS, TAX_MODES } from '@ubi/shared';
import type { CompanyDb } from '../db';
import { mount, validatedQuery } from '../api';
import { badRequest, conflict, notFound } from '../http';
import { writeAudit } from '../services/audit';
import { currentFinancialYear } from '../services/financialYear';
import type { Prisma } from '../generated/company';

interface MasterDef {
  path: string;
  summary: string;
  body: z.AnyZodObject;
  list: (db: CompanyDb) => Promise<unknown[]>;
  create: (db: CompanyDb, b: Record<string, string>) => Promise<{ id: string }>;
  update: (db: CompanyDb, id: string, b: Record<string, string>) => Promise<unknown>;
  remove: (db: CompanyDb, id: string) => Promise<void>;
}

const nameBody = z.object({ name: z.string().trim().min(1).max(80).transform((s) => s.toUpperCase()) });

const masters: MasterDef[] = [
  {
    path: '/units', summary: 'Units',
    body: z.object({ code: z.string().trim().min(1).max(10).transform((s) => s.toUpperCase()), name: z.string().trim().min(1).max(40) }),
    list: (db) => db.unit.findMany({ orderBy: { code: 'asc' } }),
    create: (db, b) => db.unit.create({ data: { code: b.code!, name: b.name! } }),
    update: (db, id, b) => db.unit.update({ where: { id }, data: { code: b.code!, name: b.name! } }),
    remove: async (db, id) => {
      if (await db.item.count({ where: { unitId: id } })) throw conflict('Unit is used by products');
      await db.unit.delete({ where: { id } });
    },
  },
  {
    path: '/item-groups', summary: 'Item groups', body: nameBody,
    list: (db) => db.itemGroup.findMany({ orderBy: { name: 'asc' } }),
    create: (db, b) => db.itemGroup.create({ data: { name: b.name! } }),
    update: (db, id, b) => db.itemGroup.update({ where: { id }, data: { name: b.name! } }),
    remove: async (db, id) => {
      if (await db.item.count({ where: { groupId: id } })) throw conflict('Group is used by products');
      await db.itemGroup.delete({ where: { id } });
    },
  },
  {
    path: '/areas', summary: 'Areas / routes', body: nameBody,
    list: (db) => db.area.findMany({ orderBy: { name: 'asc' } }),
    create: (db, b) => db.area.create({ data: { name: b.name! } }),
    update: (db, id, b) => db.area.update({ where: { id }, data: { name: b.name! } }),
    remove: async (db, id) => {
      if (await db.ledger.count({ where: { areaId: id } })) throw conflict('Area is used by ledgers');
      await db.area.delete({ where: { id } });
    },
  },
  {
    path: '/price-lists', summary: 'Price lists', body: nameBody,
    list: (db) => db.priceList.findMany({ orderBy: { name: 'asc' } }),
    create: (db, b) => db.priceList.create({ data: { name: b.name! } }),
    update: (db, id, b) => db.priceList.update({ where: { id }, data: { name: b.name! } }),
    remove: async (db, id) => {
      if (await db.ledger.count({ where: { priceListId: id } })) throw conflict('Price list is used by ledgers');
      await db.priceList.delete({ where: { id } });
    },
  },
];

/** Settings that vary per company. Every key is validated; nothing here is hardcoded in business logic. */
export const settingSchemas = {
  /** Q-02: copy types stamped top-right on printed bills. */
  copyTypes: z.array(z.object({ label: z.string().min(1).max(60), enabledByDefault: z.boolean() })).min(1).max(8),
  /** Q-09: whether estimates are available for this company. */
  estimateEnabled: z.boolean(),
  /** FR-W6 / Q-13: reminder schedule. */
  reminderSchedule: z.object({
    firstAfterDays: z.number().int().min(0).max(365),
    repeatEveryDays: z.number().int().min(1).max(365),
    maxPerPartyPerMonth: z.number().int().min(1).max(31),
  }),
  defaultOverdueDays: z.number().int().min(0).max(365),
  /** Bill print defaults */
  defaultPaperSize: z.enum(['A4', 'HALF_A4']),
  /** UI language preference */
  uiLanguage: z.enum(['en', 'ta']),
} as const;

export type SettingKey = keyof typeof settingSchemas;

export const SETTING_DEFAULTS: Record<SettingKey, unknown> = {
  copyTypes: [
    { label: 'Original for Recipient', enabledByDefault: true },
    { label: 'Duplicate for Transporter', enabledByDefault: true },
    { label: 'Triplicate for Supplier', enabledByDefault: true },
    { label: 'Office Copy', enabledByDefault: false },
  ],
  estimateEnabled: true,
  reminderSchedule: { firstAfterDays: 1, repeatEveryDays: 7, maxPerPartyPerMonth: 4 },
  defaultOverdueDays: 30,
  defaultPaperSize: 'A4',
  uiLanguage: 'en',
};

export function masterRoutes(): Router {
  const r = Router();

  for (const m of masters) {
    const tag = m.summary;
    mount(r, m.path, { method: 'get', path: '/', tag, summary: `List ${m.summary}`, handler: async (req, res) => { res.json({ items: await m.list(req.db!) }); } });
    mount(r, m.path, {
      method: 'post', path: '/', tag, summary: `Create (${m.summary})`, body: m.body,
      handler: async (req, res) => {
        try {
          const row = await m.create(req.db!, req.body as Record<string, string>);
          await writeAudit(req.db!, { entity: m.summary, entityId: row.id, action: 'CREATE', staffName: req.staffName, after: row });
          res.status(201).json(row);
        } catch (e) {
          if ((e as { code?: string }).code === 'P2002') throw conflict('Already exists');
          throw e;
        }
      },
    });
    mount(r, m.path, {
      method: 'put', path: '/:id', tag, summary: `Update (${m.summary})`, params: idParamSchema, body: m.body,
      handler: async (req, res) => {
        try { res.json(await m.update(req.db!, req.params.id as string, req.body as Record<string, string>)); }
        catch (e) {
          const code = (e as { code?: string }).code;
          if (code === 'P2002') throw conflict('Already exists');
          if (code === 'P2025') throw notFound();
          throw e;
        }
      },
    });
    mount(r, m.path, {
      method: 'delete', path: '/:id', tag, summary: `Delete unused (${m.summary})`, params: idParamSchema,
      handler: async (req, res) => { await m.remove(req.db!, req.params.id as string); res.json({ deleted: true }); },
    });
  }

  // ---- States (read-only) ----
  mount(r, '/states', { method: 'get', path: '/', tag: 'Tax config', summary: 'GST states and codes', handler: async (req, res) => {
    res.json({ items: await req.db!.state.findMany({ orderBy: { name: 'asc' } }) });
  } });

  // ---- Tax rates ----
  const taxRateBody = z.object({ percent: z.string().regex(/^\d{1,2}(\.\d{1,2})?$/), label: z.string().trim().min(1).max(40), isActive: z.boolean().default(true) });
  mount(r, '/tax-rates', { method: 'get', path: '/', tag: 'Tax config', summary: 'GST rates', handler: async (req, res) => {
    const rows = await req.db!.taxRate.findMany({ orderBy: { percent: 'asc' } });
    res.json({ items: rows.map((t) => ({ id: t.id, percent: t.percent.toFixed(2), label: t.label, isActive: t.isActive })) });
  } });
  mount(r, '/tax-rates', { method: 'post', path: '/', tag: 'Tax config', summary: 'Add GST rate', body: taxRateBody, handler: async (req, res) => {
    const b = req.body as z.infer<typeof taxRateBody>;
    try {
      const t = await req.db!.taxRate.create({ data: { percent: b.percent, label: b.label, isActive: b.isActive } });
      await writeAudit(req.db!, { entity: 'TaxRate', entityId: t.id, action: 'CREATE', staffName: req.staffName, after: t });
      res.status(201).json({ id: t.id, percent: t.percent.toFixed(2), label: t.label, isActive: t.isActive });
    } catch (e) { if ((e as { code?: string }).code === 'P2002') throw conflict('Rate already exists'); throw e; }
  } });
  mount(r, '/tax-rates', { method: 'put', path: '/:id', tag: 'Tax config', summary: 'Update GST rate (label/active)', params: idParamSchema,
    body: z.object({ label: z.string().trim().min(1).max(40), isActive: z.boolean() }), handler: async (req, res) => {
      const b = req.body as { label: string; isActive: boolean };
      try {
        const t = await req.db!.taxRate.update({ where: { id: req.params.id as string }, data: b });
        res.json({ id: t.id, percent: t.percent.toFixed(2), label: t.label, isActive: t.isActive });
      } catch (e) { if ((e as { code?: string }).code === 'P2025') throw notFound(); throw e; }
    } });

  // ---- Region -> tax mode (Q-07, pending CA) ----
  const regionBody = z.object({ rules: z.array(z.object({ region: z.enum(REGIONS), taxMode: z.enum(TAX_MODES), notes: z.string().max(200).optional() })).length(3) });
  mount(r, '/tax-config', { method: 'get', path: '/region-rules', tag: 'Tax config', summary: 'Region flag to tax mode mapping', handler: async (req, res) => {
    res.json({ rules: await req.db!.regionTaxRule.findMany({ orderBy: { region: 'asc' } }), status: 'PENDING_CA_CONFIRMATION' });
  } });
  mount(r, '/tax-config', { method: 'put', path: '/region-rules', tag: 'Tax config', summary: 'Update region to tax mode mapping', body: regionBody, handler: async (req, res) => {
    const { rules } = req.body as z.infer<typeof regionBody>;
    if (new Set(rules.map((x) => x.region)).size !== 3) throw badRequest('Provide each region exactly once');
    const db = req.db!;
    const before = await db.regionTaxRule.findMany();
    await db.$transaction(async (tx) => {
      for (const x of rules) {
        await tx.regionTaxRule.upsert({ where: { region: x.region }, update: { taxMode: x.taxMode, notes: x.notes ?? null }, create: { region: x.region, taxMode: x.taxMode, notes: x.notes ?? null } });
      }
      await writeAudit(tx, { entity: 'RegionTaxRule', entityId: 'all', action: 'UPDATE', staffName: req.staffName, before, after: rules });
    });
    res.json({ rules });
  } });

  // ---- Number series ----
  const fmtSchema = z.string().min(1).max(40).refine((s) => s.includes('{number}'), 'Format must contain {number}');
  const seriesQuery = z.object({ financialYearId: z.string().uuid().optional() });
  mount(r, '/number-series', { method: 'get', path: '/', tag: 'Number series', summary: 'Bill number series for a financial year (default: current)', query: seriesQuery, handler: async (req, res) => {
    const db = req.db!;
    const q = validatedQuery<z.infer<typeof seriesQuery>>(req);
    const fyId = q.financialYearId ?? (await currentFinancialYear(db)).id;
    res.json({ financialYearId: fyId, items: await db.numberSeries.findMany({ where: { financialYearId: fyId }, orderBy: { docType: 'asc' } }) });
  } });
  const seriesBody = z.object({ prefix: z.string().max(10), format: fmtSchema, padding: z.number().int().min(0).max(8), nextNumber: z.number().int().min(1).optional() });
  mount(r, '/number-series', { method: 'put', path: '/:id', tag: 'Number series', summary: 'Edit prefix/format/padding; next number may only move forward', params: idParamSchema, body: seriesBody, handler: async (req, res) => {
    const db = req.db!;
    const b = req.body as z.infer<typeof seriesBody>;
    const out = await db.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ nextNumber: number }[]>`SELECT nextNumber FROM NumberSeries WHERE id = ${req.params.id as string} FOR UPDATE`;
      const cur = rows[0];
      if (!cur) throw notFound('Series not found');
      if (b.nextNumber !== undefined && b.nextNumber < cur.nextNumber) throw conflict(`Next number can only move forward (currently ${cur.nextNumber}) to avoid duplicates`);
      const updated = await tx.numberSeries.update({ where: { id: req.params.id as string }, data: { prefix: b.prefix, format: b.format, padding: b.padding, ...(b.nextNumber !== undefined ? { nextNumber: b.nextNumber } : {}) } });
      await writeAudit(tx, { entity: 'NumberSeries', entityId: updated.id, action: 'UPDATE', staffName: req.staffName, before: cur, after: updated });
      return updated;
    });
    res.json(out);
  } });

  // ---- Settings ----
  mount(r, '/settings', { method: 'get', path: '/', tag: 'Settings', summary: 'All per-company settings (defaults filled in)', handler: async (req, res) => {
    const rows = await req.db!.setting.findMany();
    const out: Record<string, unknown> = { ...SETTING_DEFAULTS };
    for (const row of rows) if (row.key in settingSchemas) out[row.key] = row.value;
    res.json(out);
  } });
  mount(r, '/settings', { method: 'put', path: '/:key', tag: 'Settings', summary: 'Update one setting', params: z.object({ key: z.enum(Object.keys(settingSchemas) as [SettingKey, ...SettingKey[]]) }),
    body: z.object({ value: z.unknown() }), handler: async (req, res) => {
      const key = req.params.key as SettingKey;
      const parsed = settingSchemas[key].safeParse((req.body as { value: unknown }).value);
      if (!parsed.success) throw badRequest('Invalid value', parsed.error.issues);
      const db = req.db!;
      const before = await db.setting.findUnique({ where: { key } });
      await db.$transaction(async (tx) => {
        const v = parsed.data as Prisma.InputJsonValue;
        await tx.setting.upsert({ where: { key }, update: { value: v }, create: { key, value: v } });
        await writeAudit(tx, { entity: 'Setting', entityId: key, action: 'UPDATE', staffName: req.staffName, before: before?.value, after: parsed.data });
      });
      res.json({ key, value: parsed.data });
    } });

  // ---- Audit log (FR-L4) ----
  const auditQuery = paginationSchema.extend({ entity: z.string().optional(), entityId: z.string().optional(), from: z.string().datetime().optional(), to: z.string().datetime().optional() });
  mount(r, '/audit-log', { method: 'get', path: '/', tag: 'Admin', summary: 'Audit log', query: auditQuery, handler: async (req, res) => {
    const q = validatedQuery<z.infer<typeof auditQuery>>(req);
    const where: Prisma.AuditLogWhereInput = {
      ...(q.entity ? { entity: q.entity } : {}), ...(q.entityId ? { entityId: q.entityId } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(q.to) } : {}) } } : {}),
    };
    const [total, items] = await Promise.all([
      req.db!.auditLog.count({ where }),
      req.db!.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    ]);
    res.json({ items, total, page: q.page, pageSize: q.pageSize });
  } });

  return r;
}
