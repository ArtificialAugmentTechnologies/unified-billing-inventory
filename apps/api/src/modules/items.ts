import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { Decimal, idParamSchema, itemInputSchema, paginationSchema } from '@ubi/shared';
import type { ItemInput } from '@ubi/shared';
import type { Prisma } from '../generated/company';
import type { CompanyDb } from '../db';
import { mount, validatedQuery } from '../api';
import { badRequest, conflict, notFound } from '../http';
import { writeAudit } from '../services/audit';
import { buildWorkbook, pick, readSheet } from '../services/excel';
import type { SheetRow } from '../services/excel';
import { currentFinancialYear } from '../services/financialYear';
import { ITEM_TYPES_LIST } from './constants';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

type ItemRow = Prisma.ItemGetPayload<{ include: { unit: true; group: true } }>;

function toDto(i: ItemRow, openingStock = '0.000') {
  return {
    id: i.id,
    code: i.code,
    name: i.name,
    printName: i.printName ?? undefined,
    itemType: i.itemType,
    unitId: i.unitId,
    unit: i.unit.code,
    groupId: i.groupId ?? undefined,
    group: i.group?.name,
    hsn: i.hsn,
    gstPercent: i.gstPercent.toFixed(2),
    purchaseRate: i.purchaseRate.toFixed(2),
    costRate: i.costRate.toFixed(2),
    saleRate: i.saleRate.toFixed(2),
    mrp: i.mrp.toFixed(2),
    minStock: i.minStock.toFixed(3),
    packing: i.packing ?? undefined,
    isActive: i.isActive,
    hasTransactions: i.hasTransactions,
    openingStock,
    updatedAt: i.updatedAt.toISOString(),
  };
}

async function openingMap(db: CompanyDb, fyId: string, ids: string[]): Promise<Map<string, string>> {
  const rows = await db.stockMovement.findMany({
    where: { financialYearId: fyId, sourceType: 'OPENING', itemId: { in: ids } },
  });
  return new Map(rows.map((m) => [m.itemId, m.qty.toFixed(3)]));
}

export async function saveItem(db: CompanyDb, input: ItemInput, opts: { id?: string; staffName?: string | undefined }) {
  const fy = await currentFinancialYear(db);
  const rate = await db.taxRate.findFirst({ where: { percent: input.gstPercent, isActive: true } });
  if (!rate) throw badRequest(`GST ${input.gstPercent}% is not an active tax rate. Add it under Tax Rates first.`);
  if (!(await db.unit.findUnique({ where: { id: input.unitId } }))) throw badRequest('Unknown unit');
  if (input.groupId && !(await db.itemGroup.findUnique({ where: { id: input.groupId } }))) throw badRequest('Unknown group');
  const dup = await db.item.findFirst({ where: { code: input.code, ...(opts.id ? { id: { not: opts.id } } : {}) } });
  if (dup) throw conflict(`Product code ${input.code} already exists`);

  const { openingStock, ...rest } = input;
  const data = { ...rest, printName: rest.printName ?? null, groupId: rest.groupId ?? null, packing: rest.packing ?? null };

  return db.$transaction(async (tx) => {
    let before: ItemRow | null = null;
    if (opts.id) {
      before = await tx.item.findUnique({ where: { id: opts.id }, include: { unit: true, group: true } });
      if (!before) throw notFound('Product not found');
    }
    const row = opts.id ? await tx.item.update({ where: { id: opts.id }, data }) : await tx.item.create({ data });

    // Opening stock is a movement like any other, so stock summary and item ledger reconcile.
    const existing = await tx.stockMovement.findFirst({
      where: { itemId: row.id, financialYearId: fy.id, sourceType: 'OPENING' },
    });
    const qty = new Decimal(openingStock);
    if (existing) {
      if (!qty.eq(existing.qty)) await tx.stockMovement.update({ where: { id: existing.id }, data: { qty: qty.toFixed(3) } });
    } else if (!qty.isZero()) {
      await tx.stockMovement.create({
        data: { itemId: row.id, date: fy.startDate, financialYearId: fy.id, qty: qty.toFixed(3),
          rate: input.costRate, sourceType: 'OPENING', sourceId: row.id, note: 'Opening stock' },
      });
    }
    const full = await tx.item.findUniqueOrThrow({ where: { id: row.id }, include: { unit: true, group: true } });
    const dto = toDto(full, qty.toFixed(3));
    await writeAudit(tx, {
      entity: 'Item', entityId: row.id, action: opts.id ? 'UPDATE' : 'CREATE', staffName: opts.staffName,
      before: before ? toDto(before) : undefined, after: dto,
    });
    return dto;
  });
}

const listQuery = paginationSchema.extend({
  q: z.string().trim().optional(),
  groupId: z.string().uuid().optional(),
  unitId: z.string().uuid().optional(),
  itemType: z.enum(ITEM_TYPES_LIST).optional(),
  gstPercent: z.string().optional(),
  minRate: z.string().optional(),
  maxRate: z.string().optional(),
  partyId: z.string().uuid().optional(),
  active: z.enum(['true', 'false', 'all']).default('true'),
});

const COLS = [
  { header: 'Product Code', key: 'code' }, { header: 'Product Name', key: 'name', width: 36 }, { header: 'Print Name', key: 'pn', width: 30 },
  { header: 'Product Type', key: 'type' }, { header: 'Unit', key: 'unit' }, { header: 'Group', key: 'group' },
  { header: 'HSN', key: 'hsn' }, { header: 'GST %', key: 'gst' }, { header: 'Purchase Rate', key: 'pr' },
  { header: 'Cost Rate', key: 'cr' }, { header: 'Sale Rate', key: 'sr' }, { header: 'MRP', key: 'mrp' },
  { header: 'Min Stock', key: 'min' }, { header: 'Packing', key: 'pack' }, { header: 'Opening Stock', key: 'os' },
];

const typeMap: Record<string, 'FINISHED' | 'RAW' | 'TRADING'> = {
  FINISHED: 'FINISHED', 'FINISHED GOODS': 'FINISHED', RAW: 'RAW', 'RAW MATERIAL': 'RAW', TRADING: 'TRADING', 'TRADING GOODS': 'TRADING',
};

async function rowToInput(db: CompanyDb, r: SheetRow): Promise<unknown> {
  const unitCode = pick(r, 'Unit', 'UOM').toUpperCase();
  let unit = unitCode ? await db.unit.findUnique({ where: { code: unitCode } }) : null;
  if (!unit && unitCode) unit = await db.unit.create({ data: { code: unitCode, name: unitCode } });
  const groupName = pick(r, 'Group').toUpperCase();
  let group = groupName ? await db.itemGroup.findUnique({ where: { name: groupName } }) : null;
  if (!group && groupName) group = await db.itemGroup.create({ data: { name: groupName } });
  const gst = pick(r, 'GST %', 'GST', 'Tax');
  return {
    code: pick(r, 'Product Code', 'Code', 'Item Code'),
    name: pick(r, 'Product Name', 'Name', 'Item Name'),
    printName: pick(r, 'Print Name'),
    itemType: typeMap[pick(r, 'Product Type', 'Type', 'Item Type').toUpperCase()] ?? 'FINISHED',
    unitId: unit?.id ?? '',
    groupId: group?.id,
    hsn: pick(r, 'HSN', 'HSN/SAC'),
    gstPercent: gst ? new Decimal(gst).toFixed(2) : '',
    purchaseRate: pick(r, 'Purchase Rate') || '0',
    costRate: pick(r, 'Cost Rate') || '0',
    saleRate: pick(r, 'Sale Rate', 'Rate') || '0',
    mrp: pick(r, 'MRP') || '0',
    minStock: pick(r, 'Min Stock') || '0',
    packing: pick(r, 'Packing'),
    openingStock: pick(r, 'Opening Stock') || '0',
  };
}

export function itemRoutes(): Router {
  const r = Router();
  const P = '/items';
  const tag = 'Items';

  mount(r, P, {
    method: 'get', path: '/', tag, summary: 'List/filter items', query: listQuery,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof listQuery>>(req);
      const db = req.db!;
      const where: Prisma.ItemWhereInput = {
        ...(q.groupId ? { groupId: q.groupId } : {}),
        ...(q.unitId ? { unitId: q.unitId } : {}),
        ...(q.itemType ? { itemType: q.itemType } : {}),
        ...(q.gstPercent ? { gstPercent: q.gstPercent } : {}),
        ...(q.minRate || q.maxRate
          ? { saleRate: { ...(q.minRate ? { gte: q.minRate } : {}), ...(q.maxRate ? { lte: q.maxRate } : {}) } }
          : {}),
        ...(q.partyId ? { billLines: { some: { bill: { partyId: q.partyId, status: 'ACTIVE' } } } } : {}),
        ...(q.active !== 'all' ? { isActive: q.active === 'true' } : {}),
        ...(q.q ? { OR: [{ name: { contains: q.q } }, { code: { contains: q.q } }] } : {}),
      };
      const fy = await currentFinancialYear(db);
      const [total, rows] = await Promise.all([
        db.item.count({ where }),
        db.item.findMany({ where, orderBy: { name: 'asc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: { unit: true, group: true } }),
      ]);
      const open = await openingMap(db, fy.id, rows.map((x) => x.id));
      res.json({ items: rows.map((i) => toDto(i, open.get(i.id))), total, page: q.page, pageSize: q.pageSize });
    },
  });

  mount(r, P, {
    method: 'get', path: '/next-code', tag, summary: 'Next auto-generated item code',
    handler: async (req, res) => {
      const db = req.db!;
      let n = (await db.item.count()) + 1;
      let code = `ITM-${String(n).padStart(4, '0')}`;
      while (await db.item.findUnique({ where: { code }, select: { id: true } })) {
        n += 1;
        code = `ITM-${String(n).padStart(4, '0')}`;
      }
      res.json({ code });
    },
  });

  const snapQuery = z.object({ since: z.string().datetime().optional() });
  mount(r, P, {
    method: 'get', path: '/snapshot', tag, summary: 'Item cache feed for the browser (~2,500 items)', query: snapQuery,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof snapQuery>>(req);
      const db = req.db!;
      const serverTime = new Date().toISOString();
      const rows = await db.item.findMany({
        where: q.since ? { updatedAt: { gt: new Date(q.since) } } : {},
        include: { unit: true, group: true }, orderBy: { name: 'asc' },
      });
      res.json({ items: rows.map((i) => toDto(i)), serverTime, full: !q.since });
    },
  });

  mount(r, P, {
    method: 'get', path: '/export', tag, summary: 'Export items to Excel',
    handler: async (req, res) => {
      const db = req.db!;
      const fy = await currentFinancialYear(db);
      const rows = await db.item.findMany({ orderBy: { code: 'asc' }, include: { unit: true, group: true } });
      const open = await openingMap(db, fy.id, rows.map((x) => x.id));
      const buf = await buildWorkbook('Products', COLS, rows.map((i) => {
        const d = toDto(i, open.get(i.id));
        return { code: d.code, name: d.name, pn: d.printName ?? '', type: d.itemType, unit: d.unit, group: d.group ?? '', hsn: d.hsn,
          gst: d.gstPercent, pr: d.purchaseRate, cr: d.costRate, sr: d.saleRate, mrp: d.mrp, min: d.minStock, pack: d.packing ?? '', os: d.openingStock };
      }));
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', 'attachment; filename="products.xlsx"');
      res.send(buf);
    },
  });

  const importQuery = z.object({ dryRun: z.enum(['true', 'false']).default('false') });
  mount(r, P, {
    method: 'post', path: '/import', tag, summary: 'Import items from Excel (existing codes are skipped)', query: importQuery,
    upload: true, pre: [upload.single('file')],
    handler: async (req, res) => {
      if (!req.file) throw badRequest('Attach an Excel file in the "file" field');
      const { dryRun } = validatedQuery<z.infer<typeof importQuery>>(req);
      const db = req.db!;
      const rows = await readSheet(req.file.buffer);
      const result = { created: 0, skipped: 0, errors: [] as { row: number; message: string }[] };
      const seen = new Set<string>();
      for (const [i, raw] of rows.entries()) {
        const parsed = itemInputSchema.safeParse(await rowToInput(db, raw));
        if (!parsed.success) {
          result.errors.push({ row: i + 2, message: parsed.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ') });
          continue;
        }
        if (seen.has(parsed.data.code) || (await db.item.findUnique({ where: { code: parsed.data.code } }))) {
          result.skipped++;
          continue;
        }
        seen.add(parsed.data.code);
        try {
          if (dryRun !== 'true') await saveItem(db, parsed.data, { staffName: req.staffName });
          result.created++;
        } catch (e) {
          result.errors.push({ row: i + 2, message: e instanceof Error ? e.message : 'Failed' });
        }
      }
      res.json({ dryRun: dryRun === 'true', ...result });
    },
  });

  mount(r, P, {
    method: 'post', path: '/', tag, summary: 'Create item', body: itemInputSchema,
    handler: async (req, res) => {
      res.status(201).json(await saveItem(req.db!, req.body as ItemInput, { staffName: req.staffName }));
    },
  });

  const bulkBody = z.object({ items: z.array(itemInputSchema).min(1).max(200) });
  mount(r, P, {
    method: 'post', path: '/bulk', tag, summary: 'Multi-create items (all-or-nothing per item, errors reported)', body: bulkBody,
    handler: async (req, res) => {
      const out: { created: unknown[]; errors: { index: number; message: string }[] } = { created: [], errors: [] };
      for (const [index, it] of (req.body as z.infer<typeof bulkBody>).items.entries()) {
        try { out.created.push(await saveItem(req.db!, it, { staffName: req.staffName })); }
        catch (e) { out.errors.push({ index, message: e instanceof Error ? e.message : 'Failed' }); }
      }
      res.status(out.errors.length ? 207 : 201).json(out);
    },
  });

  mount(r, P, {
    method: 'get', path: '/:id', tag, summary: 'Get item', params: idParamSchema,
    handler: async (req, res) => {
      const db = req.db!;
      const row = await db.item.findUnique({ where: { id: req.params.id as string }, include: { unit: true, group: true } });
      if (!row) throw notFound('Product not found');
      const fy = await currentFinancialYear(db);
      res.json(toDto(row, (await openingMap(db, fy.id, [row.id])).get(row.id)));
    },
  });

  mount(r, P, {
    method: 'put', path: '/:id', tag, summary: 'Update item', params: idParamSchema, body: itemInputSchema,
    handler: async (req, res) => {
      res.json(await saveItem(req.db!, req.body as ItemInput, { id: req.params.id as string, staffName: req.staffName }));
    },
  });

  for (const [action, active] of [['deactivate', false], ['activate', true]] as const) {
    mount(r, P, {
      method: 'post', path: `/:id/${action}`, tag, summary: `${action} item`, params: idParamSchema,
      handler: async (req, res) => {
        const db = req.db!;
        const id = req.params.id as string;
        const row = await db.item.findUnique({ where: { id } });
        if (!row) throw notFound('Product not found');
        await db.$transaction(async (tx) => {
          await tx.item.update({ where: { id }, data: { isActive: active } });
          await writeAudit(tx, { entity: 'Item', entityId: id, action: action.toUpperCase(), staffName: req.staffName,
            before: { isActive: row.isActive }, after: { isActive: active } });
        });
        res.json({ id, isActive: active });
      },
    });
  }

  mount(r, P, {
    method: 'delete', path: '/:id', tag, summary: 'Delete an unused item (used items must be deactivated)', params: idParamSchema,
    handler: async (req, res) => {
      const db = req.db!;
      const id = req.params.id as string;
      const row = await db.item.findUnique({ where: { id } });
      if (!row) throw notFound('Product not found');
      const nonOpening = await db.stockMovement.count({ where: { itemId: id, sourceType: { not: 'OPENING' } } });
      if (row.hasTransactions || nonOpening > 0) throw conflict('Product has transactions. Deactivate it instead.');
      await db.$transaction(async (tx) => {
        await tx.stockMovement.deleteMany({ where: { itemId: id, sourceType: 'OPENING' } });
        await tx.item.delete({ where: { id } });
        await writeAudit(tx, { entity: 'Item', entityId: id, action: 'DELETE', staffName: req.staffName, before: { code: row.code, name: row.name } });
      });
      res.json({ id, deleted: true });
    },
  });

  return r;
}
