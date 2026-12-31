import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Agent } from 'supertest';
import { boot, itemBody, ledgerBody } from './helpers';
import type { Harness } from './helpers';

let h: Harness;
let a: Agent;
let buyerId: string;
let otherBuyerId: string;
let itemId: string;
let unitId: string;

beforeAll(async () => {
  h = await boot();
  a = await h.login('ANGALAMMAN');
  unitId = (await a.get('/api/v1/units')).body.items.find((u: { code: string }) => u.code === 'NOS').id;

  buyerId = (
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'RECENT RATE BUYER', stateCode: '33' })).expect(201)
  ).body.ledger.id;
  otherBuyerId = (
    await a.post('/api/v1/ledgers').send(ledgerBody({ name: 'OTHER RECENT BUYER', stateCode: '33' })).expect(201)
  ).body.ledger.id;
  itemId = (
    await a
      .post('/api/v1/items')
      .send(itemBody(unitId, { code: 'RR-ITEM-1', name: 'Recent Rate Item', itemType: 'FINISHED', saleRate: '100.00', openingStock: '100' }))
      .expect(201)
  ).body.id;
});

afterAll(async () => {
  await h.close();
});

describe('sales recent-rates (Section 4.4)', () => {
  it('returns 5 sales in strict descending order (date DESC, seriesNumber DESC), including same-date tie-break', async () => {
    // Current FY is 2026-27 (Apr 2026 - Mar 2027)
    const entries = [
      { date: '2026-05-01', rate: '110.00', party: buyerId },
      { date: '2026-05-10', rate: '120.00', party: buyerId },
      { date: '2026-05-10', rate: '125.00', party: buyerId }, // same date, higher seriesNumber
      { date: '2026-05-20', rate: '130.00', party: buyerId },
      { date: '2026-06-05', rate: '140.00', party: buyerId },
      { date: '2026-06-10', rate: '150.00', party: otherBuyerId }, // different party
    ];

    const created: { billNumber: string; seriesNumber: number; date: string; rate: string; party: string }[] = [];
    for (const e of entries) {
      const res = await a
        .post('/api/v1/sales')
        .send({
          docType: 'SALE_GST',
          date: e.date,
          partyId: e.party,
          lines: [{ itemId, description: 'Recent Rate Item', hsn: '87141090', gstPercent: '18.00', qty: '2', unitId, rate: e.rate, discountPct: '5' }],
        })
        .expect(201);
      created.push({
        billNumber: res.body.billNumber,
        seriesNumber: res.body.seriesNumber,
        date: e.date,
        rate: e.rate,
        party: e.party,
      });
    }

    // Party-specific: should have 5 rows, newest first (2026-06-05 -> 140), oldest last (2026-05-01 -> 110)
    const r1 = await a
      .get('/api/v1/sales/recent-rates')
      .query({ partyId: buyerId, itemId, limit: 20, allParties: 'false' })
      .expect(200);

    expect(r1.body.items).toHaveLength(5);
    expect(r1.body.items.map((x: { date: string; rate: string }) => [x.date, x.rate])).toEqual([
      ['2026-06-05', '140.00'],
      ['2026-05-20', '130.00'],
      ['2026-05-10', '125.00'], // higher seriesNumber first on same date
      ['2026-05-10', '120.00'],
      ['2026-05-01', '110.00'],
    ]);
    // Tax rate (rate incl. 18% GST) for 140.00 = 165.20
    expect(r1.body.items[0].taxRate).toBe('165.20');

    // All parties: should include otherBuyerId's 2026-06-10 sale at index 0
    const r2 = await a
      .get('/api/v1/sales/recent-rates')
      .query({ partyId: buyerId, itemId, limit: 20, allParties: 'true' })
      .expect(200);

    expect(r2.body.items).toHaveLength(6);
    expect(r2.body.items[0].date).toBe('2026-06-10');
    expect(r2.body.items[0].rate).toBe('150.00');
  });
});
