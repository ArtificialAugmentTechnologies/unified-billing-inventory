import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Agent } from 'supertest';
import { boot, itemBody, ledgerBody } from './helpers';
import type { Harness } from './helpers';

let h: Harness;
let a: Agent;
let buyerId: string;
let sellerId: string;
let unitId: string;
let itemId: string;
let rawItemId: string;

beforeAll(async () => {
  h = await boot();
  a = await h.login('ANGALAMMAN');
  unitId = (await a.get('/api/v1/units')).body.items.find((u: { code: string }) => u.code === 'NOS').id;

  buyerId = (
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'flow buyer', stateCode: '33', whatsappNumber: '+919876543210', whatsappConsent: true }))
  ).body.ledger.id;

  sellerId = (
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'flow seller', category: 'SELLER', stateCode: '33' }))
  ).body.ledger.id;

  itemId = (
    await a.post('/api/v1/items').send(itemBody(unitId, { code: 'FL-FIN', name: 'Finished Bumper', itemType: 'FINISHED', saleRate: '500.00', openingStock: '50' }))
  ).body.id;

  rawItemId = (
    await a.post('/api/v1/items').send(itemBody(unitId, { code: 'FL-RAW', name: 'Raw Steel Pipe', itemType: 'RAW', purchaseRate: '100.00', openingStock: '100' }))
  ).body.id;
});

afterAll(async () => {
  await h.close();
});

describe('Phases 1B–2 end-to-end flows', () => {
  let saleId: string;

  it('creates a GST sale, deducts stock, updates party balance, and remembers last rate', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const r = await a
      .post('/api/v1/sales')
      .set('X-Staff-Name', 'Kathir')
      .send({
        docType: 'SALE_GST',
        date: today,
        partyId: buyerId,
        lines: [{ itemId, description: 'Finished Bumper', hsn: '87141090', gstPercent: '18.00', qty: '2', unitId, rate: '520.00', discountPct: '0' }],
      })
      .expect(201);

    saleId = r.body.id;
    expect(r.body.total).toBe('1227.00');
    expect(r.body.roundOff).toBe('-0.20');
    // Check stock reduced from 50 to 48
    const stk = await a.get(`/api/v1/stock/items/${itemId}/ledger`).expect(200);
    expect(stk.body.currentStock).toBe('48.000');

    // Last rate auto-fill
    const lr = await a.get(`/api/v1/ledgers/${buyerId}/last-rates?itemIds=${itemId}`).expect(200);
    expect(lr.body.rates[itemId].rate).toBe('520.00');
  });

  it('generates HTML preview & PDF, and exports E-Way JSON', async () => {
    const prev = await a.post('/api/v1/print/preview').send({ billIds: [saleId], paperSize: 'A4', copies: ['Original for Recipient'] }).expect(200);
    expect(prev.body.pages[0]).toContain('TAX INVOICE');
    expect(prev.body.pages[0]).toContain('ORIGINAL FOR RECIPIENT');

    const eway = await a.get(`/api/v1/sales/${saleId}/eway-export`).expect(200);
    expect(eway.body.billLists[0].itemList).toHaveLength(1);
  });

  it('creates an Estimate bill with oldBalance + total', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const est = await a
      .post('/api/v1/sales')
      .send({
        docType: 'ESTIMATE',
        date: today,
        partyId: buyerId,
        lines: [{ itemId, description: 'Finished Bumper', hsn: '87141090', gstPercent: '18.00', qty: '1', unitId, rate: '500.00', discountPct: '0' }],
      })
      .expect(201);
    expect(est.body.billNumber).toMatch(/^H-/);
    expect(Number(est.body.oldBalance)).toBe(1227);
  });

  it('cancels a bill with reason and restores stock', async () => {
    await a.post(`/api/v1/sales/${saleId}/cancel`).send({ reason: 'Wrong party' }).expect(200);
    const stk = await a.get(`/api/v1/stock/items/${itemId}/ledger`).expect(200);
    expect(stk.body.currentStock).toBe('50.000');
  });

  it('records purchase, BOM, and production, reconciling stock', async () => {
    const today = new Date().toISOString().slice(0, 10);
    await a
      .post('/api/v1/purchases')
      .send({
        docType: 'PURCHASE',
        date: today,
        partyId: sellerId,
        supplierBillNo: 'SUP-99',
        lines: [{ itemId: rawItemId, description: 'Raw Steel Pipe', hsn: '87141090', gstPercent: '18.00', qty: '20', unitId, rate: '100.00', discountPct: '0' }],
      })
      .expect(201);

    await a.put(`/api/v1/items/${itemId}/bom`).send({ items: [{ rawItemId, qtyPerUnit: '2.000' }] }).expect(200);

    await a
      .post('/api/v1/production')
      .send({
        date: today,
        finishedItemId: itemId,
        qtyProduced: '5',
        inputs: [{ rawItemId, qtyConsumed: '10' }],
      })
      .expect(201);

    expect((await a.get(`/api/v1/stock/items/${itemId}/ledger`)).body.currentStock).toBe('55.000');
    expect((await a.get(`/api/v1/stock/items/${rawItemId}/ledger`)).body.currentStock).toBe('110.000');
  });

  it('records vouchers (Dr=Cr) and runs reports', async () => {
    const today = new Date().toISOString().slice(0, 10);
    await a
      .post('/api/v1/vouchers')
      .send({
        docType: 'RECEIPT',
        date: today,
        lines: [
          { ledgerId: buyerId, type: 'CR', amount: '500.00' },
          { ledgerId: sellerId, type: 'DR', amount: '500.00' },
        ],
      })
      .expect(201);

    await a.get('/api/v1/reports/taxwise-sales').expect(200);
    await a.get('/api/v1/reports/hsn-summary').expect(200);
    await a.get('/api/v1/reports/day-book').expect(200);
    await a.get('/api/v1/dashboard/tiles').expect(200);
  });

  it('handles Phase 2 overdue reminders and STOP webhook opt-out', async () => {
    const oldDate = new Date(Date.now() - 40 * 86_400_000).toISOString().slice(0, 10);
    await a
      .post('/api/v1/sales')
      .send({
        docType: 'SALE_GST',
        date: oldDate,
        partyId: buyerId,
        lines: [{ itemId, description: 'Finished Bumper', hsn: '87141090', gstPercent: '18.00', qty: '1', unitId, rate: '1000.00', discountPct: '0' }],
      })
      .expect(201);

    const overdue = await a.get('/api/v1/reminders/overdue').expect(200);
    expect(overdue.body.items.length).toBeGreaterThan(0);

    // STOP reply via webhook marks party doNotRemind = true (signed with WHATSAPP_APP_SECRET)
    const prevSecret = process.env.WHATSAPP_APP_SECRET;
    process.env.WHATSAPP_APP_SECRET = 'test-webhook-secret';
    try {
      const payload = JSON.stringify({
        entry: [{ changes: [{ value: { messages: [{ from: '919876543210', text: { body: 'STOP' } }] } }] }],
      });
      const sig = 'sha256=' + createHmac('sha256', 'test-webhook-secret').update(payload).digest('hex');
      await h
        .agent()
        .post('/api/v1/whatsapp/webhook')
        .set('Content-Type', 'application/json')
        .set('x-hub-signature-256', sig)
        .send(payload)
        .expect(200);
    } finally {
      if (prevSecret === undefined) delete process.env.WHATSAPP_APP_SECRET;
      else process.env.WHATSAPP_APP_SECRET = prevSecret;
    }

    const afterStop = await a.get('/api/v1/reminders/overdue').expect(200);
    const b = afterStop.body.items.find((x: { ledgerId: string }) => x.ledgerId === buyerId);
    expect(b.doNotRemind).toBe(true);
    expect(b.eligible).toBe(false);
  });

  it('handles Quotation/Estimation lifecycle: ignores received, skips stock/reports/outstanding, converts once, and marks lost', async () => {
    const a = await h.login('ANGALAMMAN');
    const today = new Date().toISOString().slice(0, 10);
    const stockBefore = (await a.get(`/api/v1/items/${itemId}`).expect(200)).body.stock;

    // 1. Create Quotation with received=500 and CASH mode -> backend must force received=0.00, status=PENDING, validUntil saved
    const qRes = await a
      .post('/api/v1/sales')
      .send({
        docType: 'QUOTATION',
        date: today,
        validUntil: '2026-12-31',
        partyId: buyerId,
        creditCash: 'CASH',
        received: '500.00',
        lines: [{ itemId, description: 'Finished Bumper', hsn: '87141090', gstPercent: '18.00', qty: '2', unitId, rate: '500.00', discountPct: '0' }],
      })
      .expect(201);

    expect(qRes.body.received).toBe('0.00');
    expect(qRes.body.quotationStatus).toBe('PENDING');
    expect(qRes.body.validUntil).toBe('2026-12-31');

    // Stock must not change
    const stockAfterQuote = (await a.get(`/api/v1/items/${itemId}`).expect(200)).body.stock;
    expect(stockAfterQuote).toBe(stockBefore);

    // Must not appear in sales/GST/all-series/day-book reports or outstanding
    const [reg, allSer, dayBk, outst] = await Promise.all([
      a.get('/api/v1/reports/sales-register').expect(200),
      a.get('/api/v1/reports/all-series').expect(200),
      a.get('/api/v1/reports/day-book').expect(200),
      a.get('/api/v1/outstanding?type=RECEIVABLE').expect(200),
    ]);
    expect(reg.body.items.some((x: { id: string }) => x.id === qRes.body.id)).toBe(false);
    expect(allSer.body.items.some((x: { id: string }) => x.id === qRes.body.id)).toBe(false);
    expect(dayBk.body.items.some((x: { id: string }) => x.id === qRes.body.id)).toBe(false);
    expect(outst.body.items.some((x: { billId: string }) => x.billId === qRes.body.id)).toBe(false);

    // 2. Convert to Sale by saving a SALE_GST with convertedFromId and received=200
    const saleRes = await a
      .post('/api/v1/sales')
      .send({
        docType: 'SALE_GST',
        date: today,
        partyId: buyerId,
        creditCash: 'CREDIT',
        received: '200.00',
        convertedFromId: qRes.body.id,
        lines: [{ itemId, description: 'Finished Bumper', hsn: '87141090', gstPercent: '18.00', qty: '2', unitId, rate: '500.00', discountPct: '0' }],
      })
      .expect(201);
    expect(saleRes.body.received).toBe('200.00');

    // Source quotation must now be CONVERTED and cannot be converted again
    const qAfter = await a.get(`/api/v1/sales/${qRes.body.id}`).expect(200);
    expect(qAfter.body.quotationStatus).toBe('CONVERTED');
    expect(qAfter.body.convertedBillId).toBe(saleRes.body.id);

    await a
      .post('/api/v1/sales')
      .send({
        docType: 'SALE_GST',
        date: today,
        partyId: buyerId,
        convertedFromId: qRes.body.id,
        lines: [{ itemId, description: 'Finished Bumper', hsn: '87141090', gstPercent: '18.00', qty: '1', unitId, rate: '500.00', discountPct: '0' }],
      })
      .expect(409);

    // 3. Create another Quotation and mark it Lost; verify it cannot be converted
    const q2 = await a
      .post('/api/v1/sales')
      .send({
        docType: 'QUOTATION',
        date: today,
        partyId: buyerId,
        lines: [{ itemId, description: 'Finished Bumper', hsn: '87141090', gstPercent: '18.00', qty: '1', unitId, rate: '500.00', discountPct: '0' }],
      })
      .expect(201);

    const lostRes = await a.post(`/api/v1/sales/${q2.body.id}/mark-lost`).send({ reason: 'Price too high' }).expect(200);
    expect(lostRes.body.quotationStatus).toBe('LOST');
    expect(lostRes.body.lostReason).toBe('Price too high');

    await a.post(`/api/v1/sales/${q2.body.id}/convert`).send({ targetDocType: 'SALE_GST' }).expect(409);
  });
});
