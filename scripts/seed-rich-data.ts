import 'dotenv/config';
import { DbRegistry } from '../apps/api/src/db';
import type { CompanyDb } from '../apps/api/src/db';
import { loadEnv } from '../apps/api/src/config';
import { billInputSchema, itemInputSchema, ledgerInputSchema } from '@ubi/shared';
import type { CompanyCode } from '@ubi/shared';
import { saveLedger } from '../apps/api/src/modules/ledgers';
import { saveItem } from '../apps/api/src/modules/items';
import { saveBill } from '../apps/api/src/services/billService';

interface RichLedgerSpec {
  name: string;
  category: 'BUYER' | 'SELLER';
  addressLine1: string;
  city: string;
  pin: string;
  stateCode?: string;
  country: string;
  gstin?: string;
  mobile: string;
  whatsappNumber: string;
  email: string;
  openingBalance: { amount: string; type: 'DR' | 'CR' };
}

const ANGALAMMAN_LEDGERS: RichLedgerSpec[] = [
  {
    name: 'M/S THE TRIUMMPH ENTERPRISE',
    category: 'BUYER',
    addressLine1: '4/22 SRI MI COMPLEX, OMALUR MAIN ROAD',
    city: 'SALEM',
    pin: '636004',
    stateCode: '33',
    country: 'India',
    gstin: '33AAIHP0463Q1ZS',
    mobile: '0427414165',
    whatsappNumber: '9842741416',
    email: 'triummph.salem@gmail.com',
    openingBalance: { amount: '12500.00', type: 'DR' },
  },
  {
    name: 'KAVERI AUTO AGENCIES',
    category: 'BUYER',
    addressLine1: '88 FIVE ROADS JUNCTION',
    city: 'SALEM',
    pin: '636004',
    stateCode: '33',
    country: 'India',
    gstin: '33AABFK4521M1Z8',
    mobile: '9443218890',
    whatsappNumber: '9443218890',
    email: 'kaveri.auto@gmail.com',
    openingBalance: { amount: '8400.00', type: 'DR' },
  },
  {
    name: 'COIMBATORE TWO WHEELER SPARES',
    category: 'BUYER',
    addressLine1: '142 AVINASHI ROAD, PEELAMEDU',
    city: 'COIMBATORE',
    pin: '641004',
    stateCode: '33',
    country: 'India',
    gstin: '33AAACW9012K1Z3',
    mobile: '9894055123',
    whatsappNumber: '9894055123',
    email: 'cbe.twspares@gmail.com',
    openingBalance: { amount: '0.00', type: 'DR' },
  },
  {
    name: 'MADURAI MEENAKSHI MOTORS',
    category: 'BUYER',
    addressLine1: '27 WEST MASI STREET',
    city: 'MADURAI',
    pin: '625001',
    stateCode: '33',
    country: 'India',
    gstin: '33AADFM7834P1Z1',
    mobile: '9789011234',
    whatsappNumber: '9789011234',
    email: 'meenakshi.motors@gmail.com',
    openingBalance: { amount: '5200.00', type: 'DR' },
  },
  {
    name: 'HOSUR HIGHWAY AUTO MART',
    category: 'BUYER',
    addressLine1: '19 SIPCOT INDUSTRIAL COMPLEX',
    city: 'HOSUR',
    pin: '635126',
    stateCode: '33',
    country: 'India',
    gstin: '33AAEFH6721R1Z9',
    mobile: '9944123456',
    whatsappNumber: '9944123456',
    email: 'hosur.automart@gmail.com',
    openingBalance: { amount: '0.00', type: 'DR' },
  },
  {
    name: 'SALEM STEEL & TUBES PVT LTD',
    category: 'SELLER',
    addressLine1: 'PLOT 14, SIDCO INDUSTRIAL ESTATE',
    city: 'SALEM',
    pin: '636008',
    stateCode: '33',
    country: 'India',
    gstin: '33AABCS8912D1Z4',
    mobile: '9443112233',
    whatsappNumber: '9443112233',
    email: 'sales.salemsteel@gmail.com',
    openingBalance: { amount: '15000.00', type: 'CR' },
  },
  {
    name: 'BHARAT ELECTROPLATING WORKS',
    category: 'SELLER',
    addressLine1: '52 SURAMANGALAM MAIN ROAD',
    city: 'SALEM',
    pin: '636005',
    stateCode: '33',
    country: 'India',
    gstin: '33AAEFB3344L1Z7',
    mobile: '9842299001',
    whatsappNumber: '9842299001',
    email: 'bharat.plating@gmail.com',
    openingBalance: { amount: '6500.00', type: 'CR' },
  },
  {
    name: 'CHENNAI FASTENERS & CO',
    category: 'SELLER',
    addressLine1: '108 AMBATTUR INDUSTRIAL ESTATE',
    city: 'CHENNAI',
    pin: '600058',
    stateCode: '33',
    country: 'India',
    gstin: '33AAFCC1122N1Z5',
    mobile: '9840077889',
    whatsappNumber: '9840077889',
    email: 'chennaifasteners@gmail.com',
    openingBalance: { amount: '0.00', type: 'CR' },
  },
];

const BHAGAVATHI_LEDGERS: RichLedgerSpec[] = [
  {
    name: 'TRICHY BUILDERS HARDWARE',
    category: 'BUYER',
    addressLine1: '34 THILLAI NAGAR 2ND CROSS',
    city: 'TIRUCHIRAPPALLI',
    pin: '620018',
    stateCode: '33',
    country: 'India',
    gstin: '33AABFT5511Q1Z2',
    mobile: '9443366778',
    whatsappNumber: '9443366778',
    email: 'trichy.builders@gmail.com',
    openingBalance: { amount: '9500.00', type: 'DR' },
  },
  {
    name: 'NAMAKKAL METAL & FITTINGS',
    category: 'BUYER',
    addressLine1: '71 PARAMATHI ROAD',
    city: 'NAMAKKAL',
    pin: '637001',
    stateCode: '33',
    country: 'India',
    gstin: '33AADFN4499H1Z6',
    mobile: '9842765432',
    whatsappNumber: '9842765432',
    email: 'namakkal.metals@gmail.com',
    openingBalance: { amount: '0.00', type: 'DR' },
  },
  {
    name: 'ERODE HARDWARE EMPORIUM',
    category: 'BUYER',
    addressLine1: '115 BROUGH ROAD',
    city: 'ERODE',
    pin: '638001',
    stateCode: '33',
    country: 'India',
    gstin: '33AAEFE2200J1Z4',
    mobile: '9788044556',
    whatsappNumber: '9788044556',
    email: 'erode.emporium@gmail.com',
    openingBalance: { amount: '4200.00', type: 'DR' },
  },
  {
    name: 'COCHIN MARINE HARDWARE',
    category: 'BUYER',
    addressLine1: '22 BROADWAY MARKET ROAD',
    city: 'KOCHI',
    pin: '682031',
    stateCode: '32',
    country: 'India',
    gstin: '32AAFCC7788K1Z1',
    mobile: '9847011223',
    whatsappNumber: '9847011223',
    email: 'cochin.marine@gmail.com',
    openingBalance: { amount: '0.00', type: 'DR' },
  },
  {
    name: 'METTUR BRASS & ALLOYS',
    category: 'SELLER',
    addressLine1: '9 THERMAL NAGAR ROAD',
    city: 'METTUR',
    pin: '636401',
    stateCode: '33',
    country: 'India',
    gstin: '33AABFM6633E1Z8',
    mobile: '9442188990',
    whatsappNumber: '9442188990',
    email: 'mettur.brass@gmail.com',
    openingBalance: { amount: '11000.00', type: 'CR' },
  },
  {
    name: 'RAJKOT PRECISION CASTINGS',
    category: 'SELLER',
    addressLine1: 'GIDC METODA GATE NO 2',
    city: 'RAJKOT',
    pin: '360021',
    stateCode: '24',
    country: 'India',
    gstin: '24AABCR8844G1Z3',
    mobile: '9825044332',
    whatsappNumber: '9825044332',
    email: 'rajkot.castings@gmail.com',
    openingBalance: { amount: '7800.00', type: 'CR' },
  },
];

async function enrichExistingLedgers(db: CompanyDb) {
  const existing = await db.ledger.findMany();
  for (const l of existing) {
    const needsUpdate = !l.pin || !l.email || !l.whatsappNumber;
    if (needsUpdate) {
      await db.ledger.update({
        where: { id: l.id },
        data: {
          pin: l.pin || (l.country === 'India' ? '636001' : null),
          email: l.email || `${l.name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '')}@gmail.com`,
          whatsappNumber: l.whatsappNumber || (l.mobile.startsWith('+') ? l.mobile : `+91${l.mobile}`),
        },
      });
    }
  }
}

async function ensureExtraItems(db: CompanyDb, code: CompanyCode) {
  const unitCode = code === 'BHAGAVATHI' ? 'KG' : 'NOS';
  const unit = await db.unit.findUniqueOrThrow({ where: { code: unitCode } });
  const grp = await db.itemGroup.findFirstOrThrow();
  const extras = code === 'ANGALAMMAN'
    ? [
        ['HO-SHINE-BLK', 'HO SHINE COMMON MAT FITTING BLACK', '87141090', '18.00', '50.00'],
        ['HO-ACTIVA-SS', 'HO ACTIVA 6G BACK BUMPER CLAMP SS', '87141090', '18.00', '115.00'],
        ['HO-DIO-LH', 'HO DIO BS6 LADY HANDLE NICKEL', '87141090', '18.00', '49.00'],
        ['HO-UNI-BLK', 'HO UNICORN 160 BS6 LADY HANDLE BLACK', '87141090', '18.00', '70.00'],
      ]
    : [
        ['BH-TOWER-6', 'SS TOWER BOLT 6 INCH HEAVY', '83024110', '18.00', '68.00'],
        ['BH-ALDROP-10', 'BRASS ALDROP 10 INCH ANTIQUE', '83024110', '18.00', '290.00'],
        ['BH-STOP-MAG', 'MAGNETIC DOOR STOPPER SS', '83024190', '18.00', '55.00'],
      ];

  for (const [itemCode, name, hsnSac, gstPercent, saleRate] of extras) {
    const found = await db.item.findUnique({ where: { code: itemCode } });
    if (!found) {
      await saveItem(db, itemInputSchema.parse({
        code: itemCode,
        name,
        itemType: 'FINISHED',
        groupId: grp.id,
        unitId: unit.id,
        hsn: hsnSac,
        gstPercent,
        saleRate,
        purchaseRate: (Number(saleRate) * 0.72).toFixed(2),
        minStock: '25',
        openingQty: '200',
        openingRate: (Number(saleRate) * 0.72).toFixed(2),
      }), {});
    }
  }
}

async function seedCompanyRichData(dbRegistry: DbRegistry, code: CompanyCode) {
  const db = dbRegistry.company(code);
  await enrichExistingLedgers(db);
  await ensureExtraItems(db, code);

  const specs = code === 'ANGALAMMAN' ? ANGALAMMAN_LEDGERS : BHAGAVATHI_LEDGERS;
  for (const s of specs) {
    const found = await db.ledger.findUnique({ where: { name: s.name } });
    if (!found) {
      await saveLedger(db, ledgerInputSchema.parse({
        name: s.name,
        category: s.category,
        addressLine1: s.addressLine1,
        city: s.city,
        pin: s.pin,
        stateCode: s.stateCode,
        country: s.country,
        gstin: s.gstin,
        mobile: s.mobile,
        whatsappNumber: s.whatsappNumber.startsWith('+') ? s.whatsappNumber : `+91${s.whatsappNumber}`,
        whatsappConsent: true,
        doNotRemind: false,
        email: s.email,
        openingBalance: s.openingBalance,
      }), {});
    }
  }

  const buyers = await db.ledger.findMany({ where: { category: 'BUYER', isActive: true }, orderBy: { name: 'asc' } });
  const sellers = await db.ledger.findMany({ where: { category: 'SELLER', isActive: true }, orderBy: { name: 'asc' } });
  const items = await db.item.findMany({ where: { isActive: true }, orderBy: { code: 'asc' } });

  if (buyers.length === 0 || sellers.length === 0 || items.length === 0) {
    throw new Error(`Missing buyers/sellers/items for ${code}`);
  }

  // Create 10 Purchases (8 Paid = 80%, 2 Pending = 20%)
  for (let i = 1; i <= 10; i++) {
    const supplierBillNo = `SUP-${code.slice(0, 3)}-${100 + i}`;
    const exists = await db.bill.findFirst({ where: { supplierBillNo } });
    if (exists) continue;

    const party = sellers[(i - 1) % sellers.length]!;
    const itemA = items[(i - 1) % items.length]!;
    const itemB = items[i % items.length]!;
    const day = String(Math.min(17, i + 1)).padStart(2, '0');
    const isPaid = i % 5 !== 0; // 8 out of 10 = 80% Paid, i=5 and i=10 Pending (20%)

    const rateA = Math.max(25, Math.round(Number(itemA.saleRate) * 0.72));
    const rateB = Math.max(20, Math.round(Number(itemB.saleRate) * 0.70));

    await saveBill(db, billInputSchema.parse({
      docType: 'PURCHASE',
      date: `2026-12-${day}`,
      partyId: party.id,
      creditCash: isPaid ? 'CASH' : 'CREDIT',
      received: '0',
      supplierBillNo,
      supplierBillDate: `2026-12-${day}`,
      freight: i % 2 === 0 ? '150.00' : '0.00',
      otherCharges: '0.00',
      lines: [
        { itemId: itemA.id, description: itemA.name, hsn: itemA.hsn, unitId: itemA.unitId, qty: String(20 + i * 2), rate: rateA.toFixed(2), discountPct: '0.00', gstPercent: itemA.gstPercent.toString() },
        { itemId: itemB.id, description: itemB.name, hsn: itemB.hsn, unitId: itemB.unitId, qty: String(15 + i), rate: rateB.toFixed(2), discountPct: '0.00', gstPercent: itemB.gstPercent.toString() },
      ],
    }), {});
  }

  // Create 15 Sales (12 Paid = 80%, 3 Pending = 20%) if new buyers have no bills yet
  const newBuyerHasBills = await db.bill.count({
    where: { partyId: { in: buyers.slice(0, 3).map((b) => b.id) }, status: 'ACTIVE' },
  });
  if (newBuyerHasBills < 5) {
    for (let i = 1; i <= 15; i++) {
      const party = buyers[(i - 1) % buyers.length]!;
      const itemA = items[(i - 1) % items.length]!;
      const itemB = items[(i + 1) % items.length]!;
      const day = String(Math.min(17, i + 2)).padStart(2, '0');
      const isPaid = i % 5 !== 0; // 12 out of 15 = 80% Paid, i=5, 10, 15 Pending (20%)

      const docType = code === 'BHAGAVATHI' && party.region === 'THIRD'
        ? 'SALE_EXPORT'
        : code === 'BHAGAVATHI' && i % 4 === 0
          ? 'SALE_HARDWARE'
          : 'SALE_GST';

      await saveBill(db, billInputSchema.parse({
        docType,
        date: `2026-12-${day}`,
        partyId: party.id,
        creditCash: isPaid ? 'CASH' : 'CREDIT',
        saleType: i % 3 === 0 ? 'RETAIL' : 'WHOLESALE',
        received: '0',
        freight: '0.00',
        otherCharges: '0.00',
        lines: [
          { itemId: itemA.id, description: itemA.name, hsn: itemA.hsn, unitId: itemA.unitId, qty: String(5 + (i % 6) * 2), rate: itemA.saleRate.toString(), discountPct: i % 3 === 0 ? '2.00' : '0.00', gstPercent: itemA.gstPercent.toString() },
          { itemId: itemB.id, description: itemB.name, hsn: itemB.hsn, unitId: itemB.unitId, qty: String(4 + (i % 5)), rate: itemB.saleRate.toString(), discountPct: '0.00', gstPercent: itemB.gstPercent.toString() },
        ],
      }), {});
    }
  }

  // Ensure ~80% Paid and ~20% Pending across all active bills
  const activeBillsOrdered = await db.bill.findMany({
    where: { status: 'ACTIVE' },
    orderBy: [{ date: 'asc' }, { seriesNumber: 'asc' }],
    select: { id: true, total: true, received: true, creditCash: true },
  });
  const targetPaid = Math.round(activeBillsOrdered.length * 0.8);
  const currentPaidIds = new Set(
    activeBillsOrdered
      .filter((b) => b.creditCash === 'CASH' || Number(b.total) - Number(b.received) <= 0.01)
      .map((b) => b.id),
  );
  if (currentPaidIds.size < targetPaid) {
    let need = targetPaid - currentPaidIds.size;
    for (const b of activeBillsOrdered) {
      if (need <= 0) break;
      if (!currentPaidIds.has(b.id)) {
        await db.bill.update({ where: { id: b.id }, data: { received: b.total } });
        need--;
      }
    }
  }

  const allBills = await db.bill.findMany({ where: { status: 'ACTIVE' }, select: { total: true, received: true, creditCash: true } });
  let paid = 0;
  let pending = 0;
  for (const b of allBills) {
    const rem = Number(b.total) - Number(b.received);
    if (b.creditCash === 'CASH' || rem <= 0.01) paid++;
    else pending++;
  }
  console.log(`${code}: ledgers=${await db.ledger.count()}, items=${await db.item.count()}, activeBills=${allBills.length}, paid=${paid} (${Math.round((paid / allBills.length) * 100)}%), pending=${pending} (${Math.round((pending / allBills.length) * 100)}%)`);
}

async function main() {
  const dbRegistry = new DbRegistry(loadEnv());
  try {
    await seedCompanyRichData(dbRegistry, 'ANGALAMMAN');
    await seedCompanyRichData(dbRegistry, 'BHAGAVATHI');
    console.log('RICH DATA SEED COMPLETE');
  } finally {
    await dbRegistry.disconnectAll();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
