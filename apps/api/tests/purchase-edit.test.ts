import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Agent } from 'supertest';
import { boot, itemBody, ledgerBody } from './helpers';
import type { Harness } from './helpers';

let h: Harness;
let a: Agent;
let sellerId: string;
let cashId: string;
let itemId: string;
let unitId: string;

beforeAll(async () => {
  h = await boot();
  a = await h.login('ANGALAMMAN');
  unitId = (await a.get('/api/v1/units')).body.items.find((u: { code: string }) => u.code === 'NOS').id;

  sellerId = (
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'PURCHASE EDIT SELLER', category: 'SELLER', stateCode: '33' })).expect(201)
  ).body.ledger.id;
  cashId = (
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'CASH IN HAND', category: 'BUYER', stateCode: '33' })).expect(201)
  ).body.ledger.id;
  itemId = (
    await a
      .post('/api/v1/items')
      .send(itemBody(unitId, { code: 'PE-ITEM-1', name: 'Purchase Edit Item', itemType: 'RAW', saleRate: '200.00', openingStock: '10' }))
      .expect(201)
  ).body.id;
});

afterAll(async () => {
  await h.close();
});

describe('purchases edit, numbering & cancel (Section 5)', () => {
  it('allocates gap-free P-{n}/{fy} number, edits atomically with AuditLog, blocks edit when settled, and cancels cleanly', async () => {
    // 1. Create Purchase 1
    const p1 = (
      await a
        .post('/api/v1/purchases')
        .send({
          docType: 'PURCHASE',
          date: '2026-06-01',
          partyId: sellerId,
          supplierBillNo: 'SUP-101',
          supplierBillDate: '2026-05-30',
          freight: '50.00',
          lines: [{ itemId, description: 'Purchase Edit Item', hsn: '87141090', gstPercent: '18.00', qty: '20', unitId, rate: '100.00', discountPct: '0' }],
        })
        .expect(201)
    ).body;

    expect(p1.billNumber).toMatch(/^P-\d+\/\d{4}-\d{2}$/);
    expect(p1.version).toBe(1);

    // Stock should be 10 + 20 = 30
    const stock1 = (await a.get('/api/v1/stock/summary')).body.items.find((x: { id: string }) => x.id === itemId);
    expect(Number(stock1.qty)).toBe(30);

    // 2. Edit Purchase 1: change qty 20 -> 15, rate 100 -> 120
    const updated = (
      await a
        .put(`/api/v1/purchases/${p1.id}`)
        .send({
          docType: 'PURCHASE',
          date: '2026-06-01',
          partyId: sellerId,
          supplierBillNo: 'SUP-101-REV',
          supplierBillDate: '2026-05-30',
          freight: '50.00',
          lines: [{ itemId, description: 'Purchase Edit Item', hsn: '87141090', gstPercent: '18.00', qty: '15', unitId, rate: '120.00', discountPct: '0' }],
        })
        .expect(200)
    ).body;

    expect(updated.billNumber).toBe(p1.billNumber);
    expect(updated.version).toBe(2);

    // Stock should now be 10 + 15 = 25
    const stock2 = (await a.get('/api/v1/stock/summary')).body.items.find((x: { id: string }) => x.id === itemId);
    expect(Number(stock2.qty)).toBe(25);

    // AuditLog should have CREATE and UPDATE
    const audits = (await a.get('/api/v1/audit-log').query({ entity: 'Bill', entityId: p1.id }).expect(200)).body.items;
    expect(audits.some((x: { action: string }) => x.action === 'UPDATE')).toBe(true);

    // 3. Settle fully via Payment voucher -> editing must be blocked (409)
    await a
      .post('/api/v1/vouchers')
      .send({
        docType: 'PAYMENT',
        date: '2026-06-02',
        lines: [
          { ledgerId: sellerId, type: 'DR', amount: updated.total },
          { ledgerId: cashId, type: 'CR', amount: updated.total },
        ],
        allocations: [{ billId: p1.id, amount: updated.total }],
      })
      .expect(201);

    await a
      .put(`/api/v1/purchases/${p1.id}`)
      .send({
        docType: 'PURCHASE',
        date: '2026-06-01',
        partyId: sellerId,
        lines: [{ itemId, description: 'Purchase Edit Item', hsn: '87141090', gstPercent: '18.00', qty: '10', unitId, rate: '120.00', discountPct: '0' }],
      })
      .expect(409);

    // 4. Create Purchase 2 and cancel with reason -> keeps number, reverses stock
    const p2 = (
      await a
        .post('/api/v1/purchases')
        .send({
          docType: 'PURCHASE',
          date: '2026-06-03',
          partyId: sellerId,
          lines: [{ itemId, description: 'Purchase Edit Item', hsn: '87141090', gstPercent: '18.00', qty: '5', unitId, rate: '100.00', discountPct: '0' }],
        })
        .expect(201)
    ).body;
    expect(p2.seriesNumber).toBe(p1.seriesNumber + 1);

    await a.post(`/api/v1/purchases/${p2.id}/cancel`).send({ reason: 'Wrong supplier bill' }).expect(200);
    const stock3 = (await a.get('/api/v1/stock/summary')).body.items.find((x: { id: string }) => x.id === itemId);
    expect(Number(stock3.qty)).toBe(25);
  });
});
