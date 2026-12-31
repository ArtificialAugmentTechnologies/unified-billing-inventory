import { DEFAULT_REGION_TAX_MODE, REGIONS, financialYearFromStart, financialYearOf } from '@ubi/shared';
import type { CompanyCode } from '@ubi/shared';
import type { DocType } from '../generated/company';
import type { CompanyDb } from '../db';
import { COMPANY_DEFAULTS } from '../config';
import { saveItem } from '../modules/items';
import { saveLedger } from '../modules/ledgers';
import { GST_STATES } from './states';

const todayIso = (): string => new Date().toISOString().slice(0, 10);

interface SeriesSeed { docType: DocType; prefix: string; format: string }

const SERIES: Record<CompanyCode, SeriesSeed[]> = {
  ANGALAMMAN: [
    { docType: 'SALE_GST', prefix: '', format: '{number}/{fy}' }, // 386/2026-27
    { docType: 'ESTIMATE', prefix: 'H-', format: '{prefix}{number}' }, // H-1843
  ],
  BHAGAVATHI: [
    { docType: 'SALE_EXPORT', prefix: '', format: '{number}/{fy}' }, // 241/2026-27
    { docType: 'SALE_HARDWARE', prefix: '', format: '{number}/{fyStart}' }, // 264/2026
    { docType: 'ESTIMATE', prefix: 'H-', format: '{prefix}{number}' },
  ],
};

const OTHER_DOCS: DocType[] = [
  'QUOTATION', 'SALES_ORDER', 'DELIVERY_CHALLAN', 'SALE_RETURN', 'PURCHASE_RETURN', 'PURCHASE_ORDER',
  'INWARD', 'RCM', 'RECEIPT', 'PAYMENT', 'JOURNAL', 'CONTRA', 'DEBIT_NOTE', 'CREDIT_NOTE', 'PRODUCTION',
];

const GROUPS: Record<CompanyCode, string[]> = {
  ANGALAMMAN: ['HERO', 'HONDA', 'TVS', 'YAMAHA', 'SUZUKI'],
  BHAGAVATHI: ['NAILS', 'WIRE', 'WELDING RODS', 'CUT-OFF WHEELS', 'PAINTS'],
};

/** Idempotent. Safe to run on every deploy. */
export async function seedCompany(db: CompanyDb, code: CompanyCode, opts: { sampleData?: boolean } = {}): Promise<void> {
  const def = COMPANY_DEFAULTS[code];
  const angalammanProfile = {
    gstin: '33ANYPS2065A1ZW',
    addressLines: [
      'SF 301, Kumaragiripettai, Anbu Illam Back Side',
      'Sanyasigundu, Salem - 636015',
    ],
    phones: ['9952430023', '9443226480', '9952430018', '8870344552', '9443062983'],
    email: 'sssjayahari@gmail.com',
    bankName: 'HDFC BANK',
    bankBranch: 'CAR STREET, SALEM',
    bankAccount: '15902020001914',
    bankIfsc: 'HDFC0001590',
    terms:
      'Our Responsibility Ceases Once Goods Leave Ourfactory\nGoods Once Sold Cannot Be Taken Back Or Exchange\nBill Not Paid On The Date Will Be Subject To 24% Interest Per Annum\nAll Disputes Subject To Salem Jurisdiction',
  };
  await db.companyProfile.upsert({
    where: { id: 1 },
    update: code === 'ANGALAMMAN' ? angalammanProfile : {},
    create: {
      id: 1,
      code,
      name: def.name,
      chipColor: def.chipColor,
      stateCode: '33',
      ...(code === 'ANGALAMMAN'
        ? angalammanProfile
        : {
            addressLines: ['Salem', 'Tamil Nadu'],
            phones: [],
            terms: 'Subject to Salem jurisdiction. This is a computer generated invoice.',
          }),
    },
  });

  for (const [c, n] of GST_STATES) {
    await db.state.upsert({ where: { code: c }, update: { name: n }, create: { code: c, name: n, isIndia: true } });
  }
  for (const region of REGIONS) {
    await db.regionTaxRule.upsert({
      where: { region }, update: {},
      create: { region, taxMode: DEFAULT_REGION_TAX_MODE[region], notes: 'Pending CA confirmation (Q-07)' },
    });
  }
  for (const [percent, label] of [['0.00', 'Exempt / Nil'], ['5.00', 'GST 5%'], ['12.00', 'GST 12%'], ['18.00', 'GST 18%'], ['28.00', 'GST 28%']] as const) {
    await db.taxRate.upsert({ where: { percent }, update: {}, create: { percent, label } });
  }
  for (const [c, n] of [['NOS', 'Numbers'], ['PCS', 'Pieces'], ['SET', 'Set'], ['KG', 'Kilogram'], ['MTR', 'Metre'], ['BOX', 'Box'], ['LTR', 'Litre']] as const) {
    await db.unit.upsert({ where: { code: c }, update: {}, create: { code: c, name: n } });
  }
  for (const name of GROUPS[code]) await db.itemGroup.upsert({ where: { name }, update: {}, create: { name } });

  // Financial years: previous, current, next (FR-A5). Opening balances carry forward in phase 1D.
  const cur = financialYearOf(todayIso());
  for (const start of [cur.startYear - 1, cur.startYear, cur.startYear + 1]) {
    const fy = financialYearFromStart(start);
    await db.financialYear.upsert({
      where: { label: fy.label }, update: {},
      create: { label: fy.label, startDate: new Date(`${fy.start}T00:00:00Z`), endDate: new Date(`${fy.end}T00:00:00Z`), isCurrent: start === cur.startYear },
    });
  }
  const years = await db.financialYear.findMany();
  for (const fy of years) {
    for (const s of [
      ...SERIES[code],
      { docType: 'PURCHASE' as DocType, prefix: 'P-', format: '{prefix}{number}/{fy}' },
      ...OTHER_DOCS.map((docType) => ({ docType, prefix: '', format: '{number}/{fy}' })),
    ]) {
      await db.numberSeries.upsert({
        where: { docType_financialYearId: { docType: s.docType, financialYearId: fy.id } }, update: {},
        create: { docType: s.docType, financialYearId: fy.id, prefix: s.prefix, format: s.format },
      });
    }
  }

  if (opts.sampleData) await seedSample(db, code);
}

async function seedSample(db: CompanyDb, code: CompanyCode): Promise<void> {
  if ((await db.ledger.count()) > 0) return;
  const nos = await db.unit.findUniqueOrThrow({ where: { code: code === 'BHAGAVATHI' ? 'KG' : 'NOS' } });
  const grp = async (n: string) => (await db.itemGroup.findUniqueOrThrow({ where: { name: n } })).id;

  const ledgers = code === 'ANGALAMMAN'
    ? [
        { name: 'SRI MURUGAN MOTORS', city: 'SALEM', stateCode: '33', gstin: '33ABCDE1234F1Z5' },
        { name: 'KARTHIK HERO DEALERS', city: 'ERODE', stateCode: '33', gstin: '' },
        { name: 'BANGALORE AUTO SPARES', city: 'BANGALORE', stateCode: '29', gstin: '29ABCDE1234F1Z5' },
      ]
    : [
        { name: 'SALEM HARDWARES', city: 'SALEM', stateCode: '33', gstin: '33PQRSX5678L1Z2' },
        { name: 'KERALA TRADERS', city: 'KOCHI', stateCode: '32', gstin: '' },
      ];
  for (const l of ledgers) {
    await saveLedger(db, {
      name: l.name, category: 'BUYER', addressLine1: '12 MAIN ROAD', city: l.city, stateCode: l.stateCode, country: 'India',
      gstin: l.gstin || undefined, mobile: '9876543210', whatsappConsent: false, doNotRemind: false,
      openingBalance: { amount: '0', type: 'DR' },
    }, {});
  }
  if (code === 'BHAGAVATHI') {
    await saveLedger(db, {
      name: 'DUBAI TRADING LLC', category: 'BUYER', addressLine1: 'DEIRA', city: 'DUBAI', country: 'United Arab Emirates',
      mobile: '+97150000000', whatsappConsent: false, doNotRemind: false, openingBalance: { amount: '0', type: 'DR' },
    }, {});
  }

  const items = code === 'ANGALAMMAN'
    ? [
        ['BS-HERO-001', 'BUMPER SET HERO SPLENDOR', 'FINISHED', 'SET', 'HERO', '87141090', '18.00', '850.00'],
        ['LH-HONDA-001', 'LADY HANDLE HONDA ACTIVA', 'FINISHED', 'NOS', 'HONDA', '87141090', '18.00', '320.00'],
        ['EG-TVS-001', 'ENGINE GUARD TVS APACHE', 'FINISHED', 'NOS', 'TVS', '8714', '18.00', '1150.00'],
        ['CG-HERO-002', 'CRASH GUARD HERO HF DELUXE', 'FINISHED', 'SET', 'HERO', '87141090', '18.00', '780.00'],
        ['FG-HONDA-002', 'FRONT GUARD HONDA SHINE', 'FINISHED', 'SET', 'HONDA', '87141090', '18.00', '920.00'],
        ['SR-TVS-002', 'SAREE GUARD TVS JUPITER', 'FINISHED', 'NOS', 'TVS', '87141090', '18.00', '410.00'],
        ['FR-YAM-001', 'FOOT REST YAMAHA FZ', 'FINISHED', 'SET', 'YAMAHA', '87141090', '18.00', '540.00'],
        ['BG-SUZ-001', 'BACK REST SUZUKI ACCESS', 'FINISHED', 'NOS', 'SUZUKI', '87141090', '18.00', '630.00'],
      ]
    : [
        ['NL-2', 'NAILS 2 INCH', 'TRADING', 'KG', 'NAILS', '7317', '18.00', '78.00'],
        ['NL-3', 'NAILS 3 INCH', 'TRADING', 'KG', 'NAILS', '7317', '18.00', '80.00'],
        ['WR-6013', 'WELDING ROD 6013 3.15MM', 'FINISHED', 'KG', 'WELDING RODS', '8311', '5.00', '112.00'],
        ['WR-7018', 'WELDING ROD 7018 4.00MM', 'FINISHED', 'KG', 'WELDING RODS', '8311', '5.00', '135.00'],
        ['CW-4', 'CUT-OFF WHEEL 4 INCH', 'TRADING', 'NOS', 'CUT-OFF WHEELS', '6805', '18.00', '24.50'],
        ['CW-14', 'CUT-OFF WHEEL 14 INCH', 'TRADING', 'NOS', 'CUT-OFF WHEELS', '6805', '18.00', '145.00'],
        ['BW-18G', 'BINDING WIRE 18 GAUGE', 'TRADING', 'KG', 'WIRE', '7217', '18.00', '84.00'],
        ['PR-RO', 'RED OXIDE PRIMER 1 LTR', 'TRADING', 'LTR', 'PAINTS', '3208', '18.00', '210.00'],
      ];
  for (const [icode, name, type, unit, group, hsn, gst, rate] of items) {
    const u = await db.unit.findUniqueOrThrow({ where: { code: unit! } });
    await saveItem(db, {
      code: icode!, name: name!, itemType: type as 'FINISHED' | 'RAW' | 'TRADING', unitId: u.id ?? nos.id, groupId: await grp(group!),
      hsn: hsn!, gstPercent: gst!, purchaseRate: '0', costRate: '0', saleRate: rate!, mrp: '0', minStock: '0', isActive: true, openingStock: '100',
    }, {});
  }
}
