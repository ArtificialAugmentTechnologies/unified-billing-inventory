import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { boot, itemBody, ledgerBody } from './helpers';
import type { Harness } from './helpers';

describe('Unique serialized barcodes lifecycle', () => {
  let h: Harness;
  let a: Awaited<ReturnType<Harness['login']>>;
  let itemId = '';
  let itemCode = '';
  let unitId = '';
  let partyId = '';

  beforeAll(async () => {
    h = await boot();
    a = await h.login('ANGALAMMAN');

    const unitRes = await a.get('/api/v1/units');
    unitId = unitRes.body.items[0].id as string;

    const suffix = Date.now().toString().slice(-4);
    itemCode = `UB${suffix}`;
    const itemRes = await a.post('/api/v1/items').send(
      itemBody(unitId, {
        code: itemCode,
        name: `Barcode Test Product ${suffix}`,
        openingStock: '50',
      }),
    );
    expect(itemRes.status).toBe(201);
    itemId = itemRes.body.id as string;

    const ledRes = await a.post('/api/v1/ledgers').send(ledgerBody({ name: `BC Party ${suffix}` }));
    expect(ledRes.status).toBe(201);
    partyId = (ledRes.body.ledger?.id ?? ledRes.body.id) as string;
  });

  afterAll(async () => {
    await h.close();
  });

  it('generates N unique sequential barcodes with 6-digit padding and never duplicates under concurrency', async () => {
    const b1 = await a.post('/api/v1/barcodes/generate').send({ itemId, quantity: 3 });
    expect(b1.status).toBe(201);
    expect(b1.body.items.map((x: { barcode: string }) => x.barcode)).toEqual([
      `${itemCode}-000001`,
      `${itemCode}-000002`,
      `${itemCode}-000003`,
    ]);

    const [c1, c2] = await Promise.all([
      a.post('/api/v1/barcodes/generate').send({ itemId, quantity: 5 }),
      a.post('/api/v1/barcodes/generate').send({ itemId, quantity: 5 }),
    ]);
    expect(c1.status).toBe(201);
    expect(c2.status).toBe(201);
    const allCodes = [
      ...c1.body.items.map((x: { barcode: string }) => x.barcode),
      ...c2.body.items.map((x: { barcode: string }) => x.barcode),
    ];
    expect(new Set(allCodes).size).toBe(10);

    const list = await a.get(`/api/v1/barcodes?itemId=${itemId}&pageSize=50`);
    expect(list.status).toBe(200);
    expect(list.body.lastBarcodeSerial).toBe(13);
    expect(list.body.items.map((x: { serialNumber: number }) => x.serialNumber)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13,
    ]);
  });

  it('supports legacy lookup, blocks double-selling, resets on edit/partial-return/cancel, and records history', async () => {
    const legacy = await a.get(`/api/v1/barcodes/lookup?code=${itemCode}`);
    expect(legacy.status).toBe(200);
    expect(legacy.body.kind).toBe('LEGACY');
    expect(legacy.body.item.id).toBe(itemId);

    const code1 = `${itemCode}-000001`;
    const code2 = `${itemCode}-000002`;

    const today = new Date().toISOString().slice(0, 10);
    const saleRes = await a.post('/api/v1/sales').send({
      docType: 'SALE_GST',
      date: today,
      partyId,
      counter: 'Scan POS',
      saleType: 'RETAIL',
      creditCash: 'CASH',
      freight: '0',
      otherCharges: '0',
      received: '236.00',
      lines: [
        {
          itemId,
          description: 'Barcode Test Product',
          hsn: '87141090',
          gstPercent: '18.00',
          qty: '2',
          unitId,
          rate: '100.00',
          discountPct: '0',
          barcodes: [code1, code2],
        },
      ],
    });
    expect(saleRes.status, JSON.stringify(saleRes.body)).toBe(201);
    const saleId = saleRes.body.id as string;

    const lu1 = await a.get(`/api/v1/barcodes/lookup?code=${code1}`);
    expect(lu1.body.kind).toBe('UNIQUE');
    expect(lu1.body.barcode.status).toBe('SOLD');
    const barcode1Id = lu1.body.barcode.id as string;

    // Double-sell MUST be rejected with 409
    const dupRes = await a.post('/api/v1/sales').send({
      docType: 'SALE_GST',
      date: today,
      partyId,
      counter: 'Scan POS',
      saleType: 'RETAIL',
      creditCash: 'CASH',
      freight: '0',
      otherCharges: '0',
      received: '118.00',
      lines: [
        {
          itemId,
          description: 'Barcode Test Product',
          hsn: '87141090',
          gstPercent: '18.00',
          qty: '1',
          unitId,
          rate: '100.00',
          discountPct: '0',
          barcodes: [code1],
        },
      ],
    });
    expect(dupRes.status).toBe(409);

    // Partial return: ONLY code1 resets to AVAILABLE; code2 stays SOLD
    const retRes = await a.post('/api/v1/sales').send({
      docType: 'SALE_RETURN',
      date: today,
      partyId,
      counter: 'Scan POS',
      saleType: 'RETAIL',
      creditCash: 'CASH',
      freight: '0',
      otherCharges: '0',
      received: '0',
      lines: [
        {
          itemId,
          description: 'Barcode Test Product',
          hsn: '87141090',
          gstPercent: '18.00',
          qty: '1',
          unitId,
          rate: '100.00',
          discountPct: '0',
          barcodes: [code1],
        },
      ],
    });
    expect(retRes.status).toBe(201);

    const lu1AfterRet = await a.get(`/api/v1/barcodes/lookup?code=${code1}`);
    const lu2AfterRet = await a.get(`/api/v1/barcodes/lookup?code=${code2}`);
    expect(lu1AfterRet.body.barcode.status).toBe('AVAILABLE');
    expect(lu2AfterRet.body.barcode.status).toBe('SOLD');

    // Cancel sale bill -> code2 resets to AVAILABLE
    const cancelRes = await a.post(`/api/v1/sales/${saleId}/cancel`).send({ reason: 'Test cancellation' });
    expect(cancelRes.status).toBe(200);

    const lu2AfterCancel = await a.get(`/api/v1/barcodes/lookup?code=${code2}`);
    expect(lu2AfterCancel.body.barcode.status).toBe('AVAILABLE');

    // History trail contains AVAILABLE and SOLD transitions
    const histRes = await a.get(`/api/v1/barcodes/${barcode1Id}/history`);
    expect(histRes.status).toBe(200);
    const statuses = histRes.body.history.map((h: { toStatus: string }) => h.toStatus);
    expect(statuses).toContain('AVAILABLE');
    expect(statuses).toContain('SOLD');
  });
});
