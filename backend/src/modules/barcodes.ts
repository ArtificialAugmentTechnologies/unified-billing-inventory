import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { generateBarcodesSchema } from '@ubi/shared';
import { mount, validatedQuery } from '../api';
import { notFound } from '../http';
import type { BarcodeStatus } from '../generated/company';

const tag = 'Barcodes';

const listQuerySchema = z.object({
  itemId: z.string().uuid().optional(),
  status: z.enum(['ALL', 'AVAILABLE', 'SOLD', 'VOID']).default('ALL'),
  fromSerial: z.coerce.number().int().min(1).optional(),
  toSerial: z.coerce.number().int().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(5000).default(100),
});

const lookupQuerySchema = z.object({
  code: z.string().trim().min(1).max(100),
});

/** Formats `<ProductCode>-<6+ digit serial>`, expanding naturally past 999999. */
export function formatSerialBarcode(productCode: string, serialNumber: number): string {
  const padded = String(serialNumber).padStart(6, '0');
  return `${productCode.trim().toUpperCase()}-${padded}`;
}

export function barcodeRoutes(): Router {
  const r = Router();

  // Generate N unique sequential barcodes for a product (serialized with row lock — zero duplicates under concurrency)
  mount(r, '', {
    method: 'post',
    path: '/barcodes/generate',
    tag,
    summary: 'Generate N unique serialized barcodes for a product',
    body: generateBarcodesSchema,
    handler: async (req, res) => {
      const input = req.body as z.infer<typeof generateBarcodesSchema>;
      const db = req.db!;
      const chunkSize = 500;

      const result = await db.$transaction(async (tx) => {
        // Lock the Item row so concurrent requests serialize cleanly and never reuse serials
        const lockedRows = await tx.$queryRaw<{ id: string; code: string; name: string; lastBarcodeSerial: number }[]>`
          SELECT id, code, name, lastBarcodeSerial
          FROM Item
          WHERE id = ${input.itemId}
          FOR UPDATE`;
        const item = lockedRows[0];
        if (!item) throw notFound('Product not found');

        const startSerial = item.lastBarcodeSerial + 1;
        const endSerial = item.lastBarcodeSerial + input.quantity;
        const createdAt = new Date();

        const rows = Array.from({ length: input.quantity }, (_, i) => {
          const serialNumber = startSerial + i;
          return {
            id: randomUUID(),
            itemId: item.id,
            serialNumber,
            barcode: formatSerialBarcode(item.code, serialNumber),
            status: 'AVAILABLE' as BarcodeStatus,
            createdAt,
          };
        });

        for (let i = 0; i < rows.length; i += chunkSize) {
          const slice = rows.slice(i, i + chunkSize);
          await tx.productBarcode.createMany({ data: slice });
          await tx.productBarcodeHistory.createMany({
            data: slice.map((b) => ({
              barcodeId: b.id,
              fromStatus: null,
              toStatus: 'AVAILABLE' as BarcodeStatus,
              reason: 'GENERATED',
              createdAt,
            })),
          });
        }

        await tx.item.update({
          where: { id: item.id },
          data: { lastBarcodeSerial: endSerial },
        });

        return {
          itemId: item.id,
          itemCode: item.code,
          itemName: item.name,
          startSerial,
          endSerial,
          lastBarcodeSerial: endSerial,
          count: rows.length,
          items: rows.map((b) => ({
            id: b.id,
            itemId: b.itemId,
            serialNumber: b.serialNumber,
            barcode: b.barcode,
            status: b.status,
            billId: null,
            billNumber: null,
            soldAt: null,
            createdAt: b.createdAt.toISOString(),
          })),
        };
      }, { timeout: 30_000 });

      res.status(201).json(result);
    },
  });

  // List saved barcodes numerically by serialNumber ASC (read-only — never creates new numbers!)
  mount(r, '', {
    method: 'get',
    path: '/barcodes',
    tag,
    summary: 'List existing serialized barcodes (numeric serial order)',
    query: listQuerySchema,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof listQuerySchema>>(req);
      const db = req.db!;
      const where = {
        ...(q.itemId ? { itemId: q.itemId } : {}),
        ...(q.status !== 'ALL' ? { status: q.status as BarcodeStatus } : {}),
        ...(q.fromSerial !== undefined || q.toSerial !== undefined
          ? {
              serialNumber: {
                ...(q.fromSerial !== undefined ? { gte: q.fromSerial } : {}),
                ...(q.toSerial !== undefined ? { lte: q.toSerial } : {}),
              },
            }
          : {}),
      };

      const [total, rows, itemRow] = await Promise.all([
        db.productBarcode.count({ where }),
        db.productBarcode.findMany({
          where,
          orderBy: [{ serialNumber: 'asc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
          include: {
            item: { select: { id: true, code: true, name: true, saleRate: true, mrp: true } },
            bill: { select: { id: true, billNumber: true } },
          },
        }),
        q.itemId
          ? db.item.findUnique({ where: { id: q.itemId }, select: { lastBarcodeSerial: true, code: true, name: true } })
          : Promise.resolve(null),
      ]);

      res.json({
        total,
        page: q.page,
        pageSize: q.pageSize,
        lastBarcodeSerial: itemRow?.lastBarcodeSerial ?? null,
        items: rows.map((b) => ({
          id: b.id,
          itemId: b.itemId,
          itemCode: b.item.code,
          itemName: b.item.name,
          saleRate: b.item.saleRate.toFixed(2),
          mrp: b.item.mrp.toFixed(2),
          serialNumber: b.serialNumber,
          barcode: b.barcode,
          status: b.status,
          billId: b.billId,
          billNumber: b.bill?.billNumber ?? null,
          soldAt: b.soldAt ? b.soldAt.toISOString() : null,
          createdAt: b.createdAt.toISOString(),
        })),
      });
    },
  });

  // Lookup a scanned barcode: checks unique ProductBarcode first, then falls back to legacy plain Item.code
  mount(r, '', {
    method: 'get',
    path: '/barcodes/lookup',
    tag,
    summary: 'Resolve scanned barcode (unique serial or legacy product code)',
    query: lookupQuerySchema,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof lookupQuerySchema>>(req);
      const db = req.db!;
      const codeUpper = q.code.trim().toUpperCase();

      const unique = await db.productBarcode.findUnique({
        where: { barcode: codeUpper },
        include: {
          item: { include: { unit: true } },
          bill: { select: { id: true, billNumber: true } },
        },
      });

      if (unique) {
        res.json({
          kind: 'UNIQUE',
          barcode: {
            id: unique.id,
            barcode: unique.barcode,
            serialNumber: unique.serialNumber,
            status: unique.status,
            billId: unique.billId,
            billNumber: unique.bill?.billNumber ?? null,
            soldAt: unique.soldAt ? unique.soldAt.toISOString() : null,
          },
          item: {
            id: unique.item.id,
            code: unique.item.code,
            name: unique.item.name,
            itemType: unique.item.itemType,
            unitId: unique.item.unitId,
            unit: unique.item.unit.code,
            hsn: unique.item.hsn,
            gstPercent: unique.item.gstPercent.toFixed(2),
            saleRate: unique.item.saleRate.toFixed(2),
            mrp: unique.item.mrp.toFixed(2),
            isActive: unique.item.isActive,
          },
        });
        return;
      }

      // Backward compatibility for old printed labels that only contain plain product code (e.g. ITM-0014)
      const legacyItem = await db.item.findFirst({
        where: { code: codeUpper, isActive: true },
        include: { unit: true },
      });

      if (legacyItem) {
        res.json({
          kind: 'LEGACY',
          barcode: null,
          item: {
            id: legacyItem.id,
            code: legacyItem.code,
            name: legacyItem.name,
            itemType: legacyItem.itemType,
            unitId: legacyItem.unitId,
            unit: legacyItem.unit.code,
            hsn: legacyItem.hsn,
            gstPercent: legacyItem.gstPercent.toFixed(2),
            saleRate: legacyItem.saleRate.toFixed(2),
            mrp: legacyItem.mrp.toFixed(2),
            isActive: legacyItem.isActive,
          },
        });
        return;
      }

      res.status(404).json({ kind: 'NOT_FOUND', error: `No barcode or product found for "${q.code}"` });
    },
  });

  // Audit trail of status changes for a specific barcode
  mount(r, '', {
    method: 'get',
    path: '/barcodes/:id/history',
    tag,
    summary: 'Get status-change history for a serialized barcode',
    handler: async (req, res) => {
      const id = String(req.params.id);
      const db = req.db!;
      const exists = await db.productBarcode.findUnique({ where: { id }, select: { id: true, barcode: true } });
      if (!exists) throw notFound('Barcode not found');
      const rows = await db.productBarcodeHistory.findMany({
        where: { barcodeId: id },
        orderBy: [{ createdAt: 'desc' }],
      });
      res.json({
        barcode: exists.barcode,
        history: rows.map((h) => ({
          id: h.id,
          fromStatus: h.fromStatus,
          toStatus: h.toStatus,
          billId: h.billId,
          reason: h.reason,
          createdAt: h.createdAt.toISOString(),
        })),
      });
    },
  });

  return r;
}
