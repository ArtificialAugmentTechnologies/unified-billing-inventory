import { Router } from 'express';
import { z } from 'zod';
import { Decimal, bomInputSchema, idParamSchema, productionInputSchema, stockAdjustmentSchema } from '@ubi/shared';
import { mount, validatedQuery } from '../api';
import { badRequest, notFound } from '../http';
import { writeAudit } from '../services/audit';
import { financialYearForDate } from '../services/financialYear';
import { allocateNumber } from '../services/numbering';

export function stockProductionRoutes(): Router {
  const r = Router();

  // ---- Stock Summary & Ledger (FR-D7) ----
  mount(r, '/stock', {
    method: 'get', path: '/summary', tag: 'Stock', summary: 'Current stock summary across all active items',
    query: z.object({ q: z.string().optional(), lowOnly: z.enum(['true', 'false']).default('false') }),
    handler: async (req, res) => {
      const q = validatedQuery<{ q?: string; lowOnly: string }>(req);
      const db = req.db!;
      const items = await db.item.findMany({
        where: {
          isActive: true,
          ...(q.q ? { OR: [{ name: { contains: q.q } }, { code: { contains: q.q } }] } : {}),
        },
        include: { unit: true, group: true },
        orderBy: { name: 'asc' },
      });
      const sums = await db.stockMovement.groupBy({ by: ['itemId'], _sum: { qty: true } });
      const sumMap = new Map<string, Decimal>(sums.map((s) => [s.itemId, new Decimal(s._sum.qty ?? 0)]));

      const rows = items
        .map((it) => {
          const qty = sumMap.get(it.id) ?? new Decimal(0);
          const min = new Decimal(it.minStock);
          const value = qty.times(it.costRate.gt(0) ? it.costRate : it.purchaseRate);
          return {
            id: it.id,
            code: it.code,
            name: it.name,
            unit: it.unit.code,
            group: it.group?.name ?? null,
            itemType: it.itemType,
            qty: qty.toFixed(3),
            minStock: min.toFixed(3),
            isLow: qty.lte(min),
            value: value.toFixed(2),
          };
        })
        .filter((row) => (q.lowOnly === 'true' ? row.isLow : true));

      res.json({ items: rows });
    },
  });

  mount(r, '/stock', {
    method: 'get', path: '/items/:id/ledger', tag: 'Stock', summary: 'Item-wise stock movement ledger',
    params: idParamSchema,
    handler: async (req, res) => {
      const itemId = req.params.id as string;
      const item = await req.db!.item.findUnique({ where: { id: itemId }, include: { unit: true } });
      if (!item) throw notFound('Product not found');
      const mvs = await req.db!.stockMovement.findMany({
        where: { itemId },
        orderBy: [{ date: 'asc' }, { createdAt: 'asc' }],
      });
      let bal = new Decimal(0);
      const rows = mvs.map((m) => {
        bal = bal.plus(m.qty);
        return {
          id: m.id,
          date: m.date.toISOString().slice(0, 10),
          sourceType: m.sourceType,
          qty: m.qty.toFixed(3),
          rate: m.rate.toFixed(2),
          balance: bal.toFixed(3),
          note: m.note,
        };
      });
      res.json({ item: { id: item.id, code: item.code, name: item.name, unit: item.unit.code }, rows, currentStock: bal.toFixed(3) });
    },
  });

  mount(r, '/stock', {
    method: 'post', path: '/adjustments', tag: 'Stock', summary: 'Record a stock adjustment (signed qty)',
    body: stockAdjustmentSchema,
    handler: async (req, res) => {
      const b = req.body as z.infer<typeof stockAdjustmentSchema>;
      const fy = await financialYearForDate(req.db!, b.date);
      if (!fy) throw badRequest(`No financial year covers ${b.date}`);
      const mv = await req.db!.$transaction(async (tx) => {
        const created = await tx.stockMovement.create({
          data: {
            itemId: b.itemId,
            date: new Date(`${b.date}T00:00:00Z`),
            financialYearId: fy.id,
            qty: b.qty,
            rate: b.rate,
            sourceType: 'ADJUSTMENT',
            note: b.note,
          },
        });
        await tx.item.update({ where: { id: b.itemId }, data: { hasTransactions: true } });
        await writeAudit(tx, { entity: 'StockAdjustment', entityId: created.id, action: 'CREATE', staffName: req.staffName, after: b });
        return created;
      });
      res.status(201).json(mv);
    },
  });

  // ---- BOM (FR-G2) ----
  mount(r, '/items', {
    method: 'get', path: '/:id/bom', tag: 'Production', summary: 'Get item recipe (BOM)', params: idParamSchema,
    handler: async (req, res) => {
      const rows = await req.db!.itemBom.findMany({
        where: { finishedItemId: req.params.id as string },
        include: { rawItem: { include: { unit: true } } },
      });
      res.json({
        items: rows.map((x) => ({
          rawItemId: x.rawItemId,
          code: x.rawItem.code,
          name: x.rawItem.name,
          unit: x.rawItem.unit.code,
          qtyPerUnit: x.qtyPerUnit.toFixed(3),
        })),
      });
    },
  });

  mount(r, '/items', {
    method: 'put', path: '/:id/bom', tag: 'Production', summary: 'Save item recipe (BOM)',
    params: idParamSchema, body: bomInputSchema,
    handler: async (req, res) => {
      const finishedItemId = req.params.id as string;
      const { items } = req.body as z.infer<typeof bomInputSchema>;
      await req.db!.$transaction(async (tx) => {
        await tx.itemBom.deleteMany({ where: { finishedItemId } });
        if (items.length) {
          await tx.itemBom.createMany({ data: items.map((i) => ({ finishedItemId, rawItemId: i.rawItemId, qtyPerUnit: i.qtyPerUnit })) });
        }
      });
      res.json({ ok: true });
    },
  });

  // ---- Production (FR-G1) ----
  mount(r, '/production', {
    method: 'get', path: '/', tag: 'Production', summary: 'List production entries',
    handler: async (req, res) => {
      const rows = await req.db!.production.findMany({
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: 100,
        include: { finishedItem: { include: { unit: true } }, inputs: { include: { rawItem: { include: { unit: true } } } } },
      });

      const zeroCostRawIds = [...new Set(
        rows.flatMap((p) => p.inputs.filter((i) => Number(i.rawItem.purchaseRate) <= 0).map((i) => i.rawItemId)),
      )];
      const fallbackRateMap = new Map<string, Decimal>();
      if (zeroCostRawIds.length) {
        const latestPurLines = await req.db!.billLine.findMany({
          where: {
            itemId: { in: zeroCostRawIds },
            bill: { status: 'ACTIVE', docType: { in: ['PURCHASE', 'INWARD'] } },
          },
          orderBy: [{ bill: { date: 'desc' } }, { bill: { seriesNumber: 'desc' } }],
          select: { itemId: true, rate: true },
        });
        for (const l of latestPurLines) {
          if (!fallbackRateMap.has(l.itemId)) fallbackRateMap.set(l.itemId, new Decimal(l.rate));
        }
      }

      res.json({
        items: rows.map((p) => {
          let totalCost = new Decimal(0);
          const inputs = p.inputs.map((i) => {
            const baseRate = new Decimal(i.rawItem.purchaseRate);
            const unitCost = baseRate.gt(0)
              ? baseRate
              : fallbackRateMap.get(i.rawItemId) ?? new Decimal(0);
            const lineCost = new Decimal(i.qtyConsumed).times(unitCost);
            totalCost = totalCost.plus(lineCost);
            return {
              rawItemId: i.rawItemId,
              rawItemCode: i.rawItem.code,
              rawItemName: i.rawItem.name,
              unit: i.rawItem.unit.code,
              qtyConsumed: i.qtyConsumed.toFixed(3),
              unitCost: unitCost.toFixed(2),
              lineCost: lineCost.toFixed(2),
            };
          });
          const qtyProd = new Decimal(p.qtyProduced);
          const unitCostPrice = qtyProd.gt(0) ? totalCost.div(qtyProd) : new Decimal(0);
          return {
            id: p.id,
            prodNumber: p.prodNumber,
            date: p.date.toISOString().slice(0, 10),
            finishedItemId: p.finishedItemId,
            finishedItemCode: p.finishedItem.code,
            finishedItemName: p.finishedItem.name,
            unit: p.finishedItem.unit.code,
            qtyProduced: p.qtyProduced.toFixed(3),
            saleRate: p.finishedItem.saleRate.toFixed(2),
            totalMaterialCost: totalCost.toFixed(2),
            unitCostPrice: unitCostPrice.toFixed(2),
            note: p.note,
            inputs,
          };
        }),
      });
    },
  });

  mount(r, '/production', {
    method: 'post', path: '/', tag: 'Production', summary: 'Record production (moves finished +raw stock automatically)',
    body: productionInputSchema,
    handler: async (req, res) => {
      const b = req.body as z.infer<typeof productionInputSchema>;
      const fy = await financialYearForDate(req.db!, b.date);
      if (!fy) throw badRequest(`No financial year covers ${b.date}`);
      const d = new Date(`${b.date}T00:00:00Z`);

      const created = await req.db!.$transaction(async (tx) => {
        const num = await allocateNumber(tx, 'PRODUCTION', fy.id);
        const prod = await tx.production.create({
          data: {
            prodNumber: num.formatted,
            date: d,
            financialYearId: fy.id,
            finishedItemId: b.finishedItemId,
            qtyProduced: b.qtyProduced,
            note: b.note ?? null,
            inputs: { create: b.inputs.map((i) => ({ rawItemId: i.rawItemId, qtyConsumed: i.qtyConsumed })) },
          },
          include: { finishedItem: true, inputs: true },
        });
        await tx.stockMovement.create({
          data: {
            itemId: b.finishedItemId,
            date: d,
            financialYearId: fy.id,
            qty: b.qtyProduced,
            sourceType: 'PRODUCTION_IN',
            sourceId: prod.id,
            note: `Production ${num.formatted}`,
          },
        });
        await tx.stockMovement.createMany({
          data: b.inputs.map((i) => ({
            itemId: i.rawItemId,
            date: d,
            financialYearId: fy.id,
            qty: new Decimal(i.qtyConsumed).negated().toFixed(3),
            sourceType: 'PRODUCTION_OUT',
            sourceId: prod.id,
            note: `Consumed in ${num.formatted}`,
          })),
        });
        await tx.item.updateMany({
          where: { id: { in: [b.finishedItemId, ...b.inputs.map((i) => i.rawItemId)] } },
          data: { hasTransactions: true },
        });
        if (b.saleRate !== undefined && new Decimal(b.saleRate).gt(0)) {
          await tx.item.update({ where: { id: b.finishedItemId }, data: { saleRate: b.saleRate } });
        }
        for (const inp of b.inputs) {
          if (inp.rate !== undefined && new Decimal(inp.rate).gt(0)) {
            await tx.item.update({ where: { id: inp.rawItemId }, data: { purchaseRate: inp.rate } });
          }
        }
        await writeAudit(tx, { entity: 'Production', entityId: prod.id, action: 'CREATE', staffName: req.staffName, after: prod });
        return prod;
      });
      res.status(201).json(created);
    },
  });

  mount(r, '/production', {
    method: 'put', path: '/:id', tag: 'Production', summary: 'Edit production entry (reverses & re-posts stock atomically)',
    params: idParamSchema, body: productionInputSchema,
    handler: async (req, res) => {
      const id = req.params.id as string;
      const b = req.body as z.infer<typeof productionInputSchema>;
      const fy = await financialYearForDate(req.db!, b.date);
      if (!fy) throw badRequest(`No financial year covers ${b.date}`);
      const d = new Date(`${b.date}T00:00:00Z`);

      const updated = await req.db!.$transaction(async (tx) => {
        const before = await tx.production.findUnique({ where: { id }, include: { inputs: true } });
        if (!before) throw notFound('Production entry not found');

        await tx.stockMovement.deleteMany({ where: { sourceId: id, sourceType: { in: ['PRODUCTION_IN', 'PRODUCTION_OUT'] } } });
        await tx.productionInput.deleteMany({ where: { productionId: id } });

        const prod = await tx.production.update({
          where: { id },
          data: {
            date: d,
            financialYearId: fy.id,
            finishedItemId: b.finishedItemId,
            qtyProduced: b.qtyProduced,
            note: b.note ?? null,
            inputs: { create: b.inputs.map((i) => ({ rawItemId: i.rawItemId, qtyConsumed: i.qtyConsumed })) },
          },
          include: { finishedItem: true, inputs: true },
        });

        await tx.stockMovement.create({
          data: {
            itemId: b.finishedItemId,
            date: d,
            financialYearId: fy.id,
            qty: b.qtyProduced,
            sourceType: 'PRODUCTION_IN',
            sourceId: prod.id,
            note: `Production ${prod.prodNumber}`,
          },
        });
        await tx.stockMovement.createMany({
          data: b.inputs.map((i) => ({
            itemId: i.rawItemId,
            date: d,
            financialYearId: fy.id,
            qty: new Decimal(i.qtyConsumed).negated().toFixed(3),
            sourceType: 'PRODUCTION_OUT',
            sourceId: prod.id,
            note: `Consumed in ${prod.prodNumber}`,
          })),
        });
        await tx.item.updateMany({
          where: { id: { in: [b.finishedItemId, ...b.inputs.map((i) => i.rawItemId)] } },
          data: { hasTransactions: true },
        });
        if (b.saleRate !== undefined && new Decimal(b.saleRate).gt(0)) {
          await tx.item.update({ where: { id: b.finishedItemId }, data: { saleRate: b.saleRate } });
        }
        for (const inp of b.inputs) {
          if (inp.rate !== undefined && new Decimal(inp.rate).gt(0)) {
            await tx.item.update({ where: { id: inp.rawItemId }, data: { purchaseRate: inp.rate } });
          }
        }
        await writeAudit(tx, { entity: 'Production', entityId: prod.id, action: 'UPDATE', staffName: req.staffName, before, after: prod });
        return prod;
      });
      res.json(updated);
    },
  });

  return r;
}
