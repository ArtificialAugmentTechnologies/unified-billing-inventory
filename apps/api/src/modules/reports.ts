import { Router, type Response } from 'express';
import { z } from 'zod';
import { Decimal, formatINR, isQuotationDocType, PURCHASE_DOC_TYPES, SALES_DOC_TYPES } from '@ubi/shared';
import type { DocType, PrismaClient } from '../generated/company';
import { mount, validatedQuery } from '../api';
import { buildWorkbook } from '../services/excel';
import { renderGenericReportHtml, renderReportPdfBuffer, type GenericReportColumn } from '../services/pdf';

const rangeQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  partyId: z.string().uuid().optional(),
  format: z.enum(['json', 'xlsx', 'pdf']).default('json'),
});

async function sendReportPdf(opts: {
  db: PrismaClient;
  res: Response;
  filename: string;
  title: string;
  from?: string;
  to?: string;
  columns: GenericReportColumn[];
  rows: Record<string, string | number | null | undefined>[];
  landscape?: boolean;
}) {
  const company = await opts.db.companyProfile.findFirstOrThrow();
  const subtitle = opts.from || opts.to ? `Period: ${opts.from || 'Start'} to ${opts.to || 'Today'}` : 'Period: All Dates';

  let totalNet = new Decimal(0);
  let totalTaxable = new Decimal(0);
  let totalGst = new Decimal(0);
  let paidNet = new Decimal(0);
  let pendingNet = new Decimal(0);
  let hasStatus = false;

  for (const r of opts.rows) {
    const rowTotal =
      r.total !== undefined ? new Decimal(r.total ?? 0) : r.amount !== undefined ? new Decimal(r.amount ?? 0) : new Decimal(0);
    totalNet = totalNet.plus(rowTotal);
    const rowTaxable =
      r.taxable !== undefined
        ? new Decimal(r.taxable ?? 0)
        : new Decimal(r.gst18Taxable ?? 0)
            .plus(r.gst5Taxable ?? 0)
            .plus(r.exemptTaxable ?? 0)
            .plus(r.otherTaxable ?? 0);
    totalTaxable = totalTaxable.plus(rowTaxable);
    totalGst = totalGst.plus(r.cgst ?? 0).plus(r.sgst ?? 0).plus(r.igst ?? 0);
    if (r.paymentStatus !== undefined) {
      hasStatus = true;
      if (r.paymentStatus === 'Paid') paidNet = paidNet.plus(rowTotal);
      else pendingNet = pendingNet.plus(rowTotal);
    }
  }

  const summaryItems = hasStatus
    ? [
        { label: `Total Net (${opts.rows.length} rows)`, value: `₹ ${formatINR(totalNet.toFixed(2))}` },
        { label: 'Total Taxable', value: `₹ ${formatINR(totalTaxable.toFixed(2))}` },
        { label: 'Total GST', value: `₹ ${formatINR(totalGst.toFixed(2))}` },
        { label: 'Pending', value: `₹ ${formatINR(pendingNet.toFixed(2))}` },
        { label: 'Paid', value: `₹ ${formatINR(paidNet.toFixed(2))}` },
      ]
    : [
        { label: 'Total Rows', value: String(opts.rows.length) },
        { label: 'Total Taxable', value: `₹ ${formatINR(totalTaxable.toFixed(2))}` },
        { label: 'Total GST', value: `₹ ${formatINR(totalGst.toFixed(2))}` },
        { label: 'Total Net', value: `₹ ${formatINR(totalNet.toFixed(2))}` },
      ];

  const html = renderGenericReportHtml({
    company,
    title: opts.title,
    subtitle,
    columns: opts.columns,
    rows: opts.rows,
    summaryItems,
    landscape: opts.landscape ?? opts.columns.length >= 8,
  });
  const buf = await renderReportPdfBuffer(html, opts.landscape ?? opts.columns.length >= 8);
  opts.res.setHeader('Content-Type', 'application/pdf');
  opts.res.setHeader('Content-Disposition', `attachment; filename="${opts.filename}.pdf"`);
  opts.res.send(buf);
}

const SALES_TAX_DOCS: DocType[] = ['SALE_GST', 'SALE_HARDWARE', 'SALE_EXPORT'];
const PURCHASE_DOCS: DocType[] = ['PURCHASE', 'RCM'];
const DASHBOARD_SALES_DOCS: DocType[] = SALES_DOC_TYPES.filter((d) => !isQuotationDocType(d)) as DocType[];
const DASHBOARD_PURCHASE_DOCS: DocType[] = [...PURCHASE_DOC_TYPES] as DocType[];

function dateFilter(from?: string, to?: string) {
  if (!from && !to) return {};
  return {
    date: {
      ...(from ? { gte: new Date(`${from}T00:00:00Z`) } : {}),
      ...(to ? { lte: new Date(`${to}T00:00:00Z`) } : {}),
    },
  };
}

export function reportRoutes(): Router {
  const r = Router();

  // ---- Dashboard Tiles & Analytics (FR-B1..B4) ----
  mount(r, '/dashboard', {
    method: 'get', path: '/tiles', tag: 'Dashboard', summary: 'Live dashboard KPIs, charts, stock overview, top customers',
    query: z.object({
      period: z.enum(['7d', 'week', 'month', 'year']).default('7d'),
      from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    }),
    handler: async (req, res) => {
      const db = req.db!;
      const q = validatedQuery<{ period: '7d' | 'week' | 'month' | 'year'; from?: string; to?: string }>(req);
      const [salesBills, purchBills, recentRawBills, vouchers, items, sums] = await Promise.all([
        db.bill.findMany({
          where: { docType: { in: DASHBOARD_SALES_DOCS }, status: 'ACTIVE', convertedBillId: null },
          include: { party: { select: { id: true, name: true } }, allocations: { where: { voucher: { status: 'ACTIVE' } } } },
          orderBy: { date: 'desc' },
        }),
        db.bill.findMany({
          where: { docType: { in: DASHBOARD_PURCHASE_DOCS }, status: 'ACTIVE', convertedBillId: null },
          include: { party: { select: { id: true, name: true } }, allocations: { where: { voucher: { status: 'ACTIVE' } } } },
          orderBy: { date: 'desc' },
        }),
        db.bill.findMany({
          where: { status: 'ACTIVE' },
          include: { party: { select: { id: true, name: true } }, allocations: { where: { voucher: { status: 'ACTIVE' } } } },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          take: 8,
        }),
        db.voucher.findMany({ where: { status: 'ACTIVE' } }),
        db.item.findMany({
          where: { isActive: true },
          select: { id: true, code: true, name: true, minStock: true, costRate: true, purchaseRate: true, unit: { select: { code: true } } },
        }),
        db.stockMovement.groupBy({ by: ['itemId'], _sum: { qty: true } }),
      ]);

      const totalSales = salesBills.reduce((s, b) => s.plus(b.total), new Decimal(0));
      const totalPurchases = purchBills.reduce((s, b) => s.plus(b.total), new Decimal(0));
      const receipts = vouchers.filter((v) => v.docType === 'RECEIPT').reduce((s, v) => s.plus(v.totalAmount), new Decimal(0));
      const expenses = vouchers.filter((v) => v.docType === 'PAYMENT').reduce((s, v) => s.plus(v.totalAmount), new Decimal(0));

      const receivables = salesBills.reduce((s, b) => {
        const alloc = b.allocations.reduce((a, x) => a.plus(x.amount), new Decimal(0));
        const p = new Decimal(b.total).minus(b.received).minus(alloc);
        return p.gt(0) ? s.plus(p) : s;
      }, new Decimal(0));

      const payables = purchBills.reduce((s, b) => {
        const alloc = b.allocations.reduce((a, x) => a.plus(x.amount), new Decimal(0));
        const p = new Decimal(b.total).minus(b.received).minus(alloc);
        return p.gt(0) ? s.plus(p) : s;
      }, new Decimal(0));

      const sumMap = new Map(sums.map((x) => [x.itemId, new Decimal(x._sum.qty ?? 0)]));
      let inventoryValue = new Decimal(0);
      let inStock = 0;
      let lowStock = 0;
      let outOfStock = 0;
      const stockItems: {
        inStock: { id: string; code: string; name: string; unit: string; qty: string; minStock: string }[];
        lowStock: { id: string; code: string; name: string; unit: string; qty: string; minStock: string }[];
        outOfStock: { id: string; code: string; name: string; unit: string; qty: string; minStock: string }[];
      } = { inStock: [], lowStock: [], outOfStock: [] };

      for (const it of items) {
        const qQty = sumMap.get(it.id) ?? new Decimal(0);
        const rate = it.costRate.gt(0) ? it.costRate : it.purchaseRate;
        if (qQty.gt(0)) inventoryValue = inventoryValue.plus(qQty.times(rate));
        const rowItem = {
          id: it.id,
          code: it.code,
          name: it.name,
          unit: it.unit.code,
          qty: String(Math.round(Number(qQty))),
          minStock: String(Math.round(Number(it.minStock))),
        };
        if (qQty.lte(0)) {
          outOfStock++;
          stockItems.outOfStock.push(rowItem);
        } else if (qQty.lte(it.minStock)) {
          lowStock++;
          stockItems.lowStock.push(rowItem);
        } else {
          inStock++;
          stockItems.inStock.push(rowItem);
        }
      }

      const now = new Date();
      const todayStr = now.toISOString().slice(0, 10);
      const todayCount =
        salesBills.filter((b) => b.date.toISOString().slice(0, 10) === todayStr).length +
        purchBills.filter((b) => b.date.toISOString().slice(0, 10) === todayStr).length;

      let startStr = q.from;
      let endStr = q.to;
      if (!startStr || !endStr) {
        endStr = todayStr;
        if (q.period === '7d') {
          startStr = new Date(Date.now() - 6 * 86_400_000).toISOString().slice(0, 10);
        } else if (q.period === 'week') {
          const day = now.getUTCDay();
          const diffToMon = day === 0 ? 6 : day - 1;
          startStr = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - diffToMon)).toISOString().slice(0, 10);
        } else if (q.period === 'month') {
          startStr = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
        } else {
          const y = now.getUTCFullYear();
          startStr = `${y}-01-01`;
          endStr = `${y}-12-31`;
        }
      }

      const inRange = (d: Date) => {
        const s = d.toISOString().slice(0, 10);
        return s >= startStr! && s <= endStr!;
      };
      const periodSalesBills = salesBills.filter((b) => inRange(b.date));
      const periodPurchBills = purchBills.filter((b) => inRange(b.date));
      const periodSales = periodSalesBills.reduce((s, b) => s.plus(b.total), new Decimal(0));
      const periodPurchases = periodPurchBills.reduce((s, b) => s.plus(b.total), new Decimal(0));
      const periodCashSales = periodSalesBills.filter((b) => b.creditCash === 'CASH').reduce((s, b) => s.plus(b.total), new Decimal(0));
      const periodCreditSales = periodSalesBills.filter((b) => b.creditCash !== 'CASH').reduce((s, b) => s.plus(b.total), new Decimal(0));

      // Top 5 customers
      const custMap = new Map<string, { name: string; total: Decimal }>();
      for (const b of periodSalesBills) {
        const cur = custMap.get(b.partyId) ?? { name: b.party.name, total: new Decimal(0) };
        cur.total = cur.total.plus(b.total);
        custMap.set(b.partyId, cur);
      }
      const topCustomers = [...custMap.values()]
        .sort((a, b) => b.total.comparedTo(a.total))
        .slice(0, 5)
        .map((c) => ({ name: c.name, total: c.total.toFixed(2) }));

      // Recent transactions across Invoices, Orders, Quotations, Challans & Purchases
      const txTypeLabel = (dt: DocType) => {
        if (dt === 'SALES_ORDER') return 'Sales Order';
        if (dt === 'PURCHASE_ORDER') return 'Purchase Order';
        if (dt === 'DELIVERY_CHALLAN') return 'Challan';
        if (dt === 'QUOTATION') return 'Quotation';
        if (dt === 'ESTIMATE') return 'Estimate';
        if ((PURCHASE_DOC_TYPES as readonly string[]).includes(dt)) return 'Purchase';
        return 'Sale';
      };
      const recent = recentRawBills
        .slice(0, 8)
        .map((b) => {
          const alloc = b.allocations.reduce((a, x) => a.plus(x.amount), new Decimal(0));
          const paid = new Decimal(b.received).plus(alloc).gte(b.total);
          return {
            id: b.id,
            docType: b.docType,
            type: txTypeLabel(b.docType),
            billNumber: b.billNumber,
            partyName: b.party.name,
            amount: b.total.toFixed(2),
            date: b.date.toISOString().slice(0, 10),
            status: paid ? 'Paid' : 'Pending',
          };
        });

      const series: { label: string; sales: number; purchases: number }[] = [];
      if (q.period === 'year' && !q.from && !q.to) {
        const y = now.getUTCFullYear();
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        for (let m = 0; m < 12; m++) {
          const ym = `${y}-${String(m + 1).padStart(2, '0')}`;
          const sSum = periodSalesBills.filter((b) => b.date.toISOString().slice(0, 7) === ym).reduce((a, b) => a.plus(b.total), new Decimal(0));
          const pSum = periodPurchBills.filter((b) => b.date.toISOString().slice(0, 7) === ym).reduce((a, b) => a.plus(b.total), new Decimal(0));
          series.push({ label: months[m]!, sales: Number(sSum.toFixed(2)), purchases: Number(pSum.toFixed(2)) });
        }
      } else if (q.period === 'month' && !q.from && !q.to) {
        const ym = now.toISOString().slice(0, 7);
        const buckets = [
          { label: 'Wk 1', min: 1, max: 7 },
          { label: 'Wk 2', min: 8, max: 14 },
          { label: 'Wk 3', min: 15, max: 21 },
          { label: 'Wk 4', min: 22, max: 28 },
          { label: 'Wk 5', min: 29, max: 31 },
        ];
        for (const wk of buckets) {
          const inWk = (d: Date) => {
            const iso = d.toISOString().slice(0, 10);
            const day = Number(iso.slice(8, 10));
            return iso.startsWith(ym) && day >= wk.min && day <= wk.max;
          };
          const sSum = periodSalesBills.filter((b) => inWk(b.date)).reduce((a, b) => a.plus(b.total), new Decimal(0));
          const pSum = periodPurchBills.filter((b) => inWk(b.date)).reduce((a, b) => a.plus(b.total), new Decimal(0));
          series.push({ label: wk.label, sales: Number(sSum.toFixed(2)), purchases: Number(pSum.toFixed(2)) });
        }
      } else {
        const startDt = new Date(`${startStr}T00:00:00Z`);
        const endDt = new Date(`${endStr}T00:00:00Z`);
        const daysCount = Math.min(31, Math.max(1, Math.round((endDt.getTime() - startDt.getTime()) / 86_400_000) + 1));
        for (let i = 0; i < daysCount; i++) {
          const dt = new Date(startDt.getTime() + i * 86_400_000);
          const key = dt.toISOString().slice(0, 10);
          const sSum = periodSalesBills.filter((b) => b.date.toISOString().slice(0, 10) === key).reduce((a, b) => a.plus(b.total), new Decimal(0));
          const pSum = periodPurchBills.filter((b) => b.date.toISOString().slice(0, 10) === key).reduce((a, b) => a.plus(b.total), new Decimal(0));
          series.push({ label: String(Number(key.slice(8, 10))), sales: Number(sSum.toFixed(2)), purchases: Number(pSum.toFixed(2)) });
        }
      }

      res.json({
        totalSales: totalSales.toFixed(2),
        totalPurchases: totalPurchases.toFixed(2),
        periodSales: periodSales.toFixed(2),
        periodPurchases: periodPurchases.toFixed(2),
        periodCashSales: periodCashSales.toFixed(2),
        periodCreditSales: periodCreditSales.toFixed(2),
        periodTxCount: periodSalesBills.length + periodPurchBills.length,
        receipts: receipts.toFixed(2),
        expenses: expenses.toFixed(2),
        receivables: receivables.toFixed(2),
        payables: payables.toFixed(2),
        inventoryValue: inventoryValue.toFixed(2),
        todayTransactions: todayCount,
        stockOverview: { inStock, lowStock, outOfStock, total: items.length },
        stockItems,
        topCustomers,
        recentTransactions: recent,
        chart: series,
      });
    },
  });

  // ---- Sales & Purchase Registers (FR-I1) ----
  for (const [path, docs, title] of [
    ['/sales-register', SALES_TAX_DOCS, 'Sales Register'],
    ['/purchase-register', PURCHASE_DOCS, 'Purchase Register'],
  ] as const) {
    mount(r, '/reports', {
      method: 'get', path, tag: 'Reports', summary: title, query: rangeQuery,
      handler: async (req, res) => {
        const q = validatedQuery<z.infer<typeof rangeQuery>>(req);
        const bills = await req.db!.bill.findMany({
          where: { docType: { in: [...docs] }, status: 'ACTIVE', ...(q.partyId ? { partyId: q.partyId } : {}), ...dateFilter(q.from, q.to) },
          include: { party: { select: { name: true, gstin: true } } },
          orderBy: [{ date: 'asc' }, { seriesNumber: 'asc' }],
        });
        const rows = bills.map((b) => ({
          id: b.id,
          date: b.date.toISOString().slice(0, 10),
          billNumber: b.billNumber,
          docType: b.docType,
          partyName: b.party.name,
          gstin: b.party.gstin ?? '',
          taxable: b.taxable.toFixed(2),
          cgst: b.cgst.toFixed(2),
          sgst: b.sgst.toFixed(2),
          igst: b.igst.toFixed(2),
          roundOff: b.roundOff.toFixed(2),
          total: b.total.toFixed(2),
        }));
        if (q.format === 'xlsx') {
          const buf = await buildWorkbook(title, [
            { header: 'Date', key: 'date' }, { header: 'Bill No', key: 'billNumber' }, { header: 'Party', key: 'partyName', width: 32 },
            { header: 'GSTIN', key: 'gstin', width: 18 }, { header: 'Taxable', key: 'taxable' }, { header: 'CGST', key: 'cgst' },
            { header: 'SGST', key: 'sgst' }, { header: 'IGST', key: 'igst' }, { header: 'Round Off', key: 'roundOff' }, { header: 'Total', key: 'total' },
          ], rows);
          res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
          res.setHeader('Content-Disposition', `attachment; filename="${path.slice(1)}.xlsx"`);
          res.send(buf);
          return;
        }
        if (q.format === 'pdf') {
          await sendReportPdf({
            db: req.db!,
            res,
            filename: path.slice(1),
            title,
            from: q.from,
            to: q.to,
            columns: [
              { key: 'date', header: 'Date', align: 'center' },
              { key: 'billNumber', header: 'Bill No' },
              { key: 'partyName', header: 'Party' },
              { key: 'gstin', header: 'GSTIN' },
              { key: 'taxable', header: 'Taxable', align: 'right' },
              { key: 'cgst', header: 'CGST', align: 'right' },
              { key: 'sgst', header: 'SGST', align: 'right' },
              { key: 'igst', header: 'IGST', align: 'right' },
              { key: 'roundOff', header: 'R.Off', align: 'right' },
              { key: 'total', header: 'Total', align: 'right' },
            ],
            rows,
            landscape: true,
          });
          return;
        }
        res.json({ items: rows });
      },
    });
  }

  // ---- TaxWise Sales Report (FR-I2, matches Partum photo 120059_1) ----
  mount(r, '/reports', {
    method: 'get', path: '/taxwise-sales', tag: 'Reports', summary: 'TaxWise Sales Report (18%, 5%, Exempt, CGST/SGST/IGST, RoundOff)',
    query: rangeQuery,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof rangeQuery>>(req);
      const bills = await req.db!.bill.findMany({
        where: { docType: { in: SALES_TAX_DOCS }, status: 'ACTIVE', ...(q.partyId ? { partyId: q.partyId } : {}), ...dateFilter(q.from, q.to) },
        include: { party: true, lines: true },
        orderBy: [{ date: 'asc' }, { seriesNumber: 'asc' }],
      });
      const states = new Map((await req.db!.state.findMany()).map((s) => [s.code, s.name]));

      const rows = bills.map((b, idx) => {
        let g18 = new Decimal(0);
        let g5 = new Decimal(0);
        let exempt = new Decimal(0);
        let other = new Decimal(0);
        for (const l of b.lines) {
          const pct = Number(l.gstPercent);
          if (b.taxMode === 'EXEMPT' || pct === 0) exempt = exempt.plus(l.taxable);
          else if (pct === 18) g18 = g18.plus(l.taxable);
          else if (pct === 5) g5 = g5.plus(l.taxable);
          else other = other.plus(l.taxable);
        }
        return {
          id: b.id,
          sno: idx + 1,
          date: b.date.toISOString().slice(0, 10),
          billNumber: b.billNumber,
          partyName: b.party.name,
          state: b.party.stateCode ? (states.get(b.party.stateCode) ?? b.party.stateCode) : b.party.country,
          gst18Taxable: g18.toFixed(2),
          gst5Taxable: g5.toFixed(2),
          exemptTaxable: exempt.toFixed(2),
          otherTaxable: other.toFixed(2),
          roundOff: b.roundOff.toFixed(2),
          cgst: b.cgst.toFixed(2),
          sgst: b.sgst.toFixed(2),
          igst: b.igst.toFixed(2),
          total: b.total.toFixed(2),
        };
      });

      if (q.format === 'xlsx') {
        const buf = await buildWorkbook('TaxWise Sales', [
          { header: 'SNo', key: 'sno' }, { header: 'Date', key: 'date' }, { header: 'Bill No', key: 'billNumber' },
          { header: 'Party', key: 'partyName', width: 28 }, { header: 'State', key: 'state' },
          { header: '18% GST Sales A/c', key: 'gst18Taxable' }, { header: '5% GST Sales A/c', key: 'gst5Taxable' },
          { header: 'Exempted Sales A/c', key: 'exemptTaxable' }, { header: 'RoundOff', key: 'roundOff' },
          { header: 'CGST', key: 'cgst' }, { header: 'SGST', key: 'sgst' }, { header: 'IGST', key: 'igst' }, { header: 'Total', key: 'total' },
        ], rows);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="taxwise-sales.xlsx"');
        res.send(buf);
        return;
      }
      if (q.format === 'pdf') {
        await sendReportPdf({
          db: req.db!,
          res,
          filename: 'taxwise-sales',
          title: 'TaxWise Sales Report',
          from: q.from,
          to: q.to,
          columns: [
            { key: 'sno', header: 'SNo', align: 'center' },
            { key: 'date', header: 'Date', align: 'center' },
            { key: 'billNumber', header: 'Bill No' },
            { key: 'partyName', header: 'Party' },
            { key: 'state', header: 'State' },
            { key: 'gst18Taxable', header: '18% Tax', align: 'right' },
            { key: 'gst5Taxable', header: '5% Tax', align: 'right' },
            { key: 'exemptTaxable', header: 'Exempt', align: 'right' },
            { key: 'roundOff', header: 'R.Off', align: 'right' },
            { key: 'cgst', header: 'CGST', align: 'right' },
            { key: 'sgst', header: 'SGST', align: 'right' },
            { key: 'igst', header: 'IGST', align: 'right' },
            { key: 'total', header: 'Total', align: 'right' },
          ],
          rows,
          landscape: true,
        });
        return;
      }
      res.json({ items: rows });
    },
  });

  // ---- HSN Summary Report (FR-I3) ----
  mount(r, '/reports', {
    method: 'get', path: '/hsn-summary', tag: 'Reports', summary: 'HSN-wise GST summary', query: rangeQuery,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof rangeQuery>>(req);
      const sums = await req.db!.billTaxSummary.findMany({
        where: { bill: { docType: { in: SALES_TAX_DOCS }, status: 'ACTIVE', ...(q.partyId ? { partyId: q.partyId } : {}), ...dateFilter(q.from, q.to) } },
      });
      const map = new Map<string, { hsn: string; gstPercent: string; taxable: Decimal; cgst: Decimal; sgst: Decimal; igst: Decimal; totalTax: Decimal }>();
      for (const s of sums) {
        const k = `${s.hsn}__${s.gstPercent.toFixed(2)}`;
        const cur = map.get(k) ?? { hsn: s.hsn, gstPercent: s.gstPercent.toFixed(2), taxable: new Decimal(0), cgst: new Decimal(0), sgst: new Decimal(0), igst: new Decimal(0), totalTax: new Decimal(0) };
        cur.taxable = cur.taxable.plus(s.taxable);
        cur.cgst = cur.cgst.plus(s.cgst);
        cur.sgst = cur.sgst.plus(s.sgst);
        cur.igst = cur.igst.plus(s.igst);
        cur.totalTax = cur.totalTax.plus(s.totalTax);
        map.set(k, cur);
      }
      const rows = [...map.values()].map((x) => ({
        hsn: x.hsn,
        gstPercent: x.gstPercent,
        taxable: x.taxable.toFixed(2),
        cgst: x.cgst.toFixed(2),
        sgst: x.sgst.toFixed(2),
        igst: x.igst.toFixed(2),
        totalTax: x.totalTax.toFixed(2),
      }));
      if (q.format === 'xlsx') {
        const buf = await buildWorkbook('HSN Summary', [
          { header: 'HSN/SAC', key: 'hsn' }, { header: 'GST %', key: 'gstPercent' }, { header: 'Taxable', key: 'taxable' },
          { header: 'CGST', key: 'cgst' }, { header: 'SGST', key: 'sgst' }, { header: 'IGST', key: 'igst' }, { header: 'Total Tax', key: 'totalTax' },
        ], rows);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="hsn-summary.xlsx"');
        res.send(buf);
        return;
      }
      if (q.format === 'pdf') {
        await sendReportPdf({
          db: req.db!,
          res,
          filename: 'hsn-summary',
          title: 'HSN Summary Report',
          from: q.from,
          to: q.to,
          columns: [
            { key: 'hsn', header: 'HSN/SAC' },
            { key: 'gstPercent', header: 'GST %', align: 'right' },
            { key: 'taxable', header: 'Taxable', align: 'right' },
            { key: 'cgst', header: 'CGST', align: 'right' },
            { key: 'sgst', header: 'SGST', align: 'right' },
            { key: 'igst', header: 'IGST', align: 'right' },
            { key: 'totalTax', header: 'Total Tax', align: 'right' },
          ],
          rows,
          landscape: false,
        });
        return;
      }
      res.json({ items: rows });
    },
  });

  // ---- All Series Combined Report ----
  mount(r, '/reports', {
    method: 'get', path: '/all-series', tag: 'Reports', summary: 'Unified chronological series of all sales, purchases, and vouchers',
    query: rangeQuery,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof rangeQuery>>(req);
      const bills = await req.db!.bill.findMany({
        where: { status: 'ACTIVE', docType: { notIn: ['QUOTATION', 'ESTIMATE'] }, ...(q.partyId ? { partyId: q.partyId } : {}), ...dateFilter(q.from, q.to) },
        include: {
          party: { select: { name: true, gstin: true } },
          allocations: { where: { voucher: { status: 'ACTIVE' } } },
        },
        orderBy: [{ date: 'asc' }, { seriesNumber: 'asc' }],
      });

      const rows = bills.map((b, idx) => {
        const alloc = b.allocations.reduce((s, a) => s.plus(a.amount), new Decimal(0));
        const pending = new Decimal(b.total).minus(b.received).minus(alloc);
        return {
          id: b.id,
          sno: idx + 1,
          date: b.date.toISOString().slice(0, 10),
          billNumber: b.billNumber,
          docType: b.docType,
          partyName: b.party.name,
          gstin: b.party.gstin ?? '',
          taxable: b.taxable.toFixed(2),
          cgst: b.cgst.toFixed(2),
          sgst: b.sgst.toFixed(2),
          igst: b.igst.toFixed(2),
          roundOff: b.roundOff.toFixed(2),
          total: b.total.toFixed(2),
          paymentStatus: pending.gt(0) ? 'Pending' : 'Paid',
        };
      });

      if (q.format === 'xlsx') {
        const buf = await buildWorkbook('All Transactions', [
          { header: 'SNo', key: 'sno' },
          { header: 'Date', key: 'date' },
          { header: 'Bill No', key: 'billNumber' },
          { header: 'Type', key: 'docType' },
          { header: 'Party', key: 'partyName', width: 32 },
          { header: 'GSTIN', key: 'gstin', width: 18 },
          { header: 'Taxable', key: 'taxable' },
          { header: 'CGST', key: 'cgst' },
          { header: 'SGST', key: 'sgst' },
          { header: 'IGST', key: 'igst' },
          { header: 'Round Off', key: 'roundOff' },
          { header: 'Total', key: 'total' },
          { header: 'Status', key: 'paymentStatus' },
        ], rows);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="all-reports-series.xlsx"');
        res.send(buf);
        return;
      }

      if (q.format === 'pdf') {
        await sendReportPdf({
          db: req.db!,
          res,
          filename: 'all-reports-series',
          title: 'All Reports (Overall Series)',
          from: q.from,
          to: q.to,
          columns: [
            { key: 'sno', header: 'SNo', align: 'center' },
            { key: 'date', header: 'Date', align: 'center' },
            { key: 'billNumber', header: 'Bill No' },
            { key: 'docType', header: 'Type' },
            { key: 'partyName', header: 'Party' },
            { key: 'gstin', header: 'GSTIN' },
            { key: 'taxable', header: 'Taxable', align: 'right' },
            { key: 'cgst', header: 'CGST', align: 'right' },
            { key: 'sgst', header: 'SGST', align: 'right' },
            { key: 'igst', header: 'IGST', align: 'right' },
            { key: 'roundOff', header: 'R.Off', align: 'right' },
            { key: 'total', header: 'Total', align: 'right' },
            { key: 'paymentStatus', header: 'Status', align: 'center' },
          ],
          rows,
          landscape: true,
        });
        return;
      }

      res.json({ items: rows });
    },
  });

  // ---- Day Book (FR-H3) ----
  mount(r, '/reports', {
    method: 'get', path: '/day-book', tag: 'Reports', summary: 'Day Book (all bills and vouchers)', query: rangeQuery,
    handler: async (req, res) => {
      const q = validatedQuery<z.infer<typeof rangeQuery>>(req);
      const [bills, vouchers] = await Promise.all([
        req.db!.bill.findMany({ where: { status: 'ACTIVE', docType: { notIn: ['QUOTATION', 'ESTIMATE'] }, ...(q.partyId ? { partyId: q.partyId } : {}), ...dateFilter(q.from, q.to) }, include: { party: { select: { name: true } } }, orderBy: { date: 'asc' } }),
        req.db!.voucher.findMany({ where: { status: 'ACTIVE', ...(q.partyId ? { lines: { some: { ledgerId: q.partyId } } } : {}), ...dateFilter(q.from, q.to) }, include: { lines: { include: { ledger: { select: { name: true } } } } }, orderBy: { date: 'asc' } }),
      ]);
      const items = [
        ...bills.map((b) => ({ id: b.id, date: b.date.toISOString().slice(0, 10), type: b.docType, refNo: b.billNumber, party: b.party.name, amount: b.total.toFixed(2) })),
        ...vouchers.map((v) => ({ id: v.id, date: v.date.toISOString().slice(0, 10), type: v.docType, refNo: v.voucherNumber, party: v.lines[0]?.ledger.name ?? v.narration ?? '', amount: v.totalAmount.toFixed(2) })),
      ].sort((a, b) => a.date.localeCompare(b.date));
      if (q.format === 'xlsx') {
        const buf = await buildWorkbook('Day Book', [
          { header: 'Date', key: 'date', width: 12 },
          { header: 'Type', key: 'type', width: 18 },
          { header: 'Ref No', key: 'refNo', width: 16 },
          { header: 'Party', key: 'party', width: 32 },
          { header: 'Amount', key: 'amount', width: 14 },
        ], items);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', 'attachment; filename="day-book.xlsx"');
        res.send(buf);
        return;
      }
      if (q.format === 'pdf') {
        await sendReportPdf({
          db: req.db!,
          res,
          filename: 'day-book',
          title: 'Day Book',
          from: q.from,
          to: q.to,
          columns: [
            { key: 'date', header: 'Date', align: 'center' },
            { key: 'type', header: 'Type' },
            { key: 'refNo', header: 'Ref No' },
            { key: 'party', header: 'Party' },
            { key: 'amount', header: 'Amount', align: 'right' },
          ],
          rows: items,
          landscape: false,
        });
        return;
      }
      res.json({ items });
    },
  });

  return r;
}
