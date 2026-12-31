import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import type { Browser } from 'puppeteer-core';
import { amountInWords, formatDate, formatINR, Decimal } from '@ubi/shared';
import type { Prisma } from '../generated/company';

type BillWithDetails = Prisma.BillGetPayload<{
  include: { party: true; shipTo: true; lines: { include: { unit: true } }; taxSummary: true };
}>;
type CompanyProfile = Prisma.CompanyProfileGetPayload<Record<string, never>>;

let browserPromise: Promise<Browser> | undefined;

function findBrowserExecutable(): string {
  const envPath = process.env.PUPPETEER_EXECUTABLE_PATH;
  if (envPath && existsSync(envPath)) return envPath;
  const candidates = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  throw new Error('No Chrome/Edge executable found. Set PUPPETEER_EXECUTABLE_PATH.');
}

async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = puppeteer.launch({
      executablePath: findBrowserExecutable(),
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });
  }
  const b = await browserPromise;
  if (!b.connected) {
    browserPromise = undefined;
    return getBrowser();
  }
  return b;
}

const esc = (s: string | null | undefined): string =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

let cachedDefaultLogoDataUrl: string | undefined;
function defaultLogoDataUrl(): string | null {
  if (cachedDefaultLogoDataUrl !== undefined) return cachedDefaultLogoDataUrl || null;
  const candidates = [
    { path: resolve(process.cwd(), '../frontend/public/sbf-logo-print.png'), mime: 'image/png' },
    { path: resolve(process.cwd(), 'frontend/public/sbf-logo-print.png'), mime: 'image/png' },
    { path: resolve(process.cwd(), '../frontend/public/sbf-logo.jpg'), mime: 'image/jpeg' },
    { path: resolve(process.cwd(), 'frontend/public/sbf-logo.jpg'), mime: 'image/jpeg' },
  ];
  for (const c of candidates) {
    if (existsSync(c.path)) {
      cachedDefaultLogoDataUrl = `data:${c.mime};base64,${readFileSync(c.path).toString('base64')}`;
      return cachedDefaultLogoDataUrl;
    }
  }
  cachedDefaultLogoDataUrl = '';
  return null;
}

const sbfLogoSvg = `<svg viewBox="0 0 64 64" width="44" height="44" xmlns="http://www.w3.org/2000/svg">
  <polygon points="32,3 57,17 57,47 32,61 7,47 7,17" fill="#1E1B3A"/>
  <text x="32" y="38" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="18">SBF</text>
</svg>`;

const safLogoSvg = `<svg viewBox="0 0 64 64" width="44" height="44" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="28" fill="#1E1B3A"/>
  <text x="32" y="38" text-anchor="middle" fill="#FFFFFF" font-family="Inter,Arial,sans-serif" font-weight="800" font-size="18">SAF</text>
</svg>`;

export interface RenderBillOptions {
  company: CompanyProfile;
  bill: BillWithDetails;
  copyLabel: string;
  paperSize: 'A4' | 'HALF_A4';
}

/**
 * Generates HTML matching BRD Section 9 for:
 * 1. Domestic GST Tax Invoice (Angalamman)
 * 2. Domestic Hardware Invoice (Bhagavathi)
 * 3. Export Invoice (Bhagavathi, per kg, 33+ lines, repeating header, page x of y)
 * 4. Estimate ("ESTIMATE - H", Old balance + Bill amount = Total balance)
 */
export function renderBillHtml({ company, bill, copyLabel, paperSize }: RenderBillOptions): string {
  const isEstimate = bill.docType === 'ESTIMATE';
  const isHardwareOrExport = bill.docType === 'SALE_HARDWARE' || bill.docType === 'SALE_EXPORT';
  const t = (bill.transport ?? {}) as Record<string, string>;
  const effectiveLogo = defaultLogoDataUrl() || company.logoDataUrl;
  const logoHtml = effectiveLogo
    ? `<img src="${effectiveLogo}" style="height:58px;width:auto;display:block;object-fit:contain;" />`
    : company.code === 'BHAGAVATHI'
      ? sbfLogoSvg
      : safLogoSvg;

  if (isEstimate) {
    const oldBal = new Decimal(bill.oldBalance);
    const billAmt = new Decimal(bill.total);
    const totalBal = oldBal.plus(billAmt);
    const rows = bill.lines
      .map(
        (l) => `<tr>
          <td class="c">${l.sno}</td>
          <td>${esc(l.description)}</td>
          <td class="r">${new Decimal(l.qty).toFixed(2)}</td>
          <td class="c">${esc(l.unit.code)}</td>
          <td class="r">${formatINR(l.rate)}</td>
          <td class="r">${formatINR(l.taxable)}</td>
        </tr>`,
      )
      .join('');

    return `<!doctype html><html><head><meta charset="utf-8"><style>
      @page { size: ${paperSize === 'HALF_A4' ? 'A5 landscape' : 'A4 portrait'}; margin: 8mm; }
      body { font-family: 'Inter', 'Noto Sans Tamil', Arial, sans-serif; font-size: 11px; color: #111; margin: 0; }
      .box { border: 1px solid #222; }
      .hdr { display: flex; justify-content: space-between; align-items: center; padding: 6px 10px; border-bottom: 1px solid #222; }
      .title { font-size: 14px; font-weight: 700; letter-spacing: .5px; }
      .meta { display: flex; justify-content: space-between; padding: 6px 10px; border-bottom: 1px solid #222; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border-right: 1px solid #222; padding: 3px 6px; }
      th:last-child, td:last-child { border-right: none; }
      thead th { border-bottom: 1px solid #222; background: #f3f4f6; text-align: left; }
      .r { text-align: right; font-variant-numeric: tabular-nums; }
      .c { text-align: center; }
      .tot { border-top: 1px solid #222; padding: 6px 10px; display: flex; justify-content: space-between; align-items: flex-end; }
      .pending { font-size: 9px; color: #666; text-align: right; margin-top: 4px; }
    </style></head><body>
      <div class="box">
        <div class="hdr">
          <div style="display:flex;align-items:center;gap:8px;">
            ${logoHtml}
            <div>
              <div class="title">ESTIMATE - H</div>
              <div style="font-size:10px;font-weight:700;">${esc(company.name.toUpperCase())}</div>
            </div>
          </div>
          <div>E.No.: <b>${esc(bill.billNumber)}</b> &nbsp;|&nbsp; Date: <b>${formatDate(bill.date)}</b></div>
        </div>
        <div class="meta">
          <div><b>To: M/S ${esc(bill.party.name)}</b><br/>${esc(bill.party.city ?? bill.party.addressLine1)}</div>
          <div>${esc(copyLabel)}</div>
        </div>
        <table>
          <thead><tr><th class="c" style="width:36px">SNO</th><th>Particulars</th><th class="r" style="width:70px">Qty</th><th class="c" style="width:55px">Unit</th><th class="r" style="width:85px">Rate</th><th class="r" style="width:95px">Amount</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="tot">
          <div><b>In Words:</b> ${esc(amountInWords(bill.total))}</div>
          <table style="width:240px;border:1px solid #222">
            <tr><td>Old Balance</td><td class="r">${formatINR(oldBal)}</td></tr>
            <tr><td>Bill Amount</td><td class="r">${formatINR(billAmt)}</td></tr>
            <tr><td><b>Total Balance</b></td><td class="r"><b>${formatINR(totalBal)}</b></td></tr>
          </table>
        </div>
      </div>
      <div class="pending">Template status: PENDING SIGN-OFF (BRD Section 9)</div>
    </body></html>`;
  }

  const isPurchase = ['PURCHASE', 'PURCHASE_RETURN', 'PURCHASE_ORDER', 'INWARD', 'RCM'].includes(bill.docType);
  const docTitleMap: Record<string, string> = {
    SALE_GST: 'TAX INVOICE',
    SALE_EXPORT: 'EXPORT INVOICE',
    SALE_HARDWARE: 'HARDWARE INVOICE',
    QUOTATION: 'QUOTATION',
    SALES_ORDER: 'SALES ORDER',
    DELIVERY_CHALLAN: 'DELIVERY CHALLAN',
    SALE_RETURN: 'CREDIT NOTE / SALE RETURN',
    PURCHASE: 'PURCHASE BILL',
    PURCHASE_RETURN: 'PURCHASE RETURN',
    PURCHASE_ORDER: 'PURCHASE ORDER',
    INWARD: 'INWARD CHALLAN',
    RCM: 'RCM PURCHASE BILL',
  };
  const docTitle = docTitleMap[bill.docType] ?? 'TAX INVOICE';

  const linesHtml = bill.lines
    .map(
      (l) => `<tr>
        <td class="c">${l.sno}</td>
        <td>${esc(l.description)}</td>
        <td class="c">${esc(l.hsn)}</td>
        ${!isHardwareOrExport ? `<td class="c">${new Decimal(l.gstPercent).toFixed(0)} %</td>` : ''}
        <td class="r">${new Decimal(l.qty).toFixed(bill.docType === 'SALE_EXPORT' ? 2 : 0)}</td>
        <td class="c">${esc(l.unit.code)}</td>
        <td class="r">${formatINR(l.rate)}</td>
        <td class="r">${formatINR(l.taxable)}</td>
      </tr>`,
    )
    .join('');

  const taxRows = bill.taxSummary
    .map((s) => {
      const isIgst = bill.taxMode === 'IGST';
      const isEx = bill.taxMode === 'EXEMPT';
      return `<tr>
        <td>${esc(s.hsn)}</td>
        <td class="c">${new Decimal(s.gstPercent).toFixed(0)} %</td>
        <td class="r">${formatINR(s.taxable)}</td>
        <td class="r">${!isEx && isIgst ? formatINR(s.igst) : ''}</td>
        <td class="r">${!isEx && !isIgst ? formatINR(s.cgst) : ''}</td>
        <td class="r">${!isEx && !isIgst ? formatINR(s.sgst) : ''}</td>
      </tr>`;
    })
    .join('');

  const totalQty = bill.lines.reduce((s, l) => s.plus(l.qty), new Decimal(0));
  const companyPhones = Array.isArray(company.phones) ? company.phones.map(String) : [];
  const companyAddr = Array.isArray(company.addressLines) ? company.addressLines.map(String) : [];
  const termsLines = (company.terms ?? 'Subject to Salem jurisdiction. This is a computer generated invoice.')
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  const colSpanBeforeTotals = isHardwareOrExport ? 5 : 6;

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${paperSize === 'HALF_A4' ? 'A5 landscape' : 'A4 portrait'}; margin: 8mm; }
    body { font-family: 'Inter', 'Noto Sans Tamil', Arial, sans-serif; font-size: 10px; color: #111; margin: 0; }
    .wrap { border: 1px solid #222; }
    .top-bar { display: grid; grid-template-columns: 1fr auto 1fr; align-items: start; padding: 4px 8px; border-bottom: 1px solid #222; font-size: 9.5px; }
    .co-band { display: flex; align-items: center; justify-content: center; gap: 12px; padding: 6px 8px; border-bottom: 1px solid #222; text-align: center; }
    .party-meta { display: grid; grid-template-columns: 1.25fr 1fr; border-bottom: 1px solid #222; }
    .party-box { padding: 5px 8px; border-right: 1px solid #222; display: flex; flex-direction: column; justify-content: space-between; }
    .meta-box { padding: 5px 8px; font-size: 9.5px; line-height: 1.45; }
    .meta-row { display: grid; grid-template-columns: 95px 8px 1fr; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border-right: 1px solid #222; padding: 3px 5px; }
    th:last-child, td:last-child { border-right: none; }
    thead { display: table-header-group; }
    thead th { border-bottom: 1px solid #222; background: #f3f4f6; font-weight: 700; font-size: 9.5px; }
    .r { text-align: right; font-variant-numeric: tabular-nums; }
    .c { text-align: center; }
    .summary-strip { display: grid; grid-template-columns: 1fr 1fr 1fr; border-top: 1px solid #222; border-bottom: 1px solid #222; padding: 4px 8px; font-weight: 700; font-size: 10px; }
    .words-bar { padding: 4px 8px; border-bottom: 1px solid #222; font-size: 10px; font-weight: 600; }
    .bottom-split { display: grid; grid-template-columns: 1.25fr 1fr; border-bottom: 1px solid #222; }
    .tax-box { border-right: 1px solid #222; padding: 4px 6px; }
    .tax-tbl th, .tax-tbl td { border-bottom: 1px solid #ccc; border-right: none; font-size: 9px; padding: 2px 4px; }
    .bank-box { padding: 5px 8px; font-size: 9.5px; line-height: 1.45; }
    .ftr { display: grid; grid-template-columns: 1.25fr 1fr; }
    .ftr-l { padding: 6px 8px; border-right: 1px solid #222; font-size: 8.5px; line-height: 1.4; }
    .ftr-r { padding: 6px 8px; display: flex; flex-direction: column; justify-content: space-between; text-align: right; font-size: 9.5px; }
    .pending { font-size: 8px; color: #666; text-align: right; margin-top: 3px; }
  </style></head><body>
    <div class="wrap">
      <div class="top-bar">
        <div>
          <div><b>GSTIN :</b> ${esc(company.gstin ?? '—')}</div>
          <div><b>State Code :</b> ${esc(company.stateCode)}${company.stateCode === '33' ? '- TamilNadu' : ''}</div>
        </div>
        <div style="font-size:11px;font-weight:700;text-align:center">${esc(docTitle)}</div>
        <div style="text-align:right">
          <div style="font-weight:700">${esc(copyLabel.toUpperCase())}</div>
          <div>${esc(companyPhones.join(', '))}</div>
        </div>
      </div>

      <div class="co-band">
        <div>${logoHtml}</div>
        <div>
          <div style="font-size:15px;font-weight:800;letter-spacing:0.3px">${esc(company.name.toUpperCase())}</div>
          <div>${companyAddr.map(esc).join(', ')}</div>
          ${company.email ? `<div>EMail : ${esc(company.email)}</div>` : ''}
        </div>
      </div>

      <div class="party-meta">
        <div class="party-box">
          <div>
            <div style="font-size:9px;color:#555">${isPurchase ? 'From (Supplier)' : 'To'}</div>
            <div style="padding-left:10px">
              <b>${esc(bill.party.name)}</b><br/>
              ${esc(bill.party.addressLine1)}<br/>
              ${esc(bill.party.city ?? '')}${bill.party.pin ? ` - ${esc(bill.party.pin)}` : ''}<br/>
              Phone : ${esc(bill.party.mobile)}
            </div>
          </div>
          <div style="margin-top:6px;display:flex;justify-content:space-between;font-size:9.5px">
            <span><b>GSTIN :</b> ${esc(bill.party.gstin ?? 'URD')}</span>
            <span><b>State Code :</b> ${esc(bill.party.stateCode ?? '—')}${bill.party.stateCode === '33' ? '- TamilNadu' : ''}</span>
          </div>
        </div>
        <div class="meta-box">
          <div class="meta-row"><b>${isPurchase ? 'Purchase No' : 'Invoice No'}</b><span>:</span><b>${esc(bill.billNumber)}</b></div>
          <div class="meta-row"><b>${isPurchase ? 'Purchase Date' : 'Invoice Date'}</b><span>:</span><b>${formatDate(bill.date)}</b></div>
          ${isPurchase && bill.supplierBillNo ? `<div class="meta-row"><b>Supplier Bill</b><span>:</span><span>${esc(bill.supplierBillNo)}</span></div>` : ''}
          <div class="meta-row"><b>Order No</b><span>:</span><span>${esc(t.orderNo)}</span></div>
          <div class="meta-row"><b>Order Date</b><span>:</span><span>${esc(t.orderDate)}</span></div>
          <div class="meta-row"><b>LR No</b><span>:</span><span>${esc(t.lrNo)}</span></div>
          <div class="meta-row"><b>LR Date</b><span>:</span><span>${esc(t.lrDate)}</span></div>
          <div class="meta-row"><b>Despatched</b><span>:</span><span>${esc(t.dispatchedThrough)}</span></div>
          ${t.vehicleNo ? `<div class="meta-row"><b>Vehicle No</b><span>:</span><span>${esc(t.vehicleNo)}</span></div>` : ''}
          ${t.deliveryNote ? `<div class="meta-row"><b>Delivery Note</b><span>:</span><span>${esc(t.deliveryNote)}</span></div>` : ''}
          ${t.termsOfPayment ? `<div class="meta-row"><b>Terms</b><span>:</span><span>${esc(t.termsOfPayment)}</span></div>` : ''}
          ${t.destination ? `<div class="meta-row"><b>Destination</b><span>:</span><span>${esc(t.destination)}</span></div>` : ''}
          ${t.placeOfSupply ? `<div class="meta-row"><b>Place of Supply</b><span>:</span><span>${esc(t.placeOfSupply)}</span></div>` : ''}
          ${t.ewayBillNo ? `<div class="meta-row"><b>E-Way Bill No</b><span>:</span><span>${esc(t.ewayBillNo)}</span></div>` : ''}
          ${t.referenceNo ? `<div class="meta-row"><b>Reference No</b><span>:</span><span>${esc(t.referenceNo)}</span></div>` : ''}
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th class="c" style="width:28px">SNo</th>
            <th>Description Of Goods</th>
            <th class="c" style="width:65px">HSN/SAC</th>
            ${!isHardwareOrExport ? '<th class="c" style="width:42px">GST</th>' : ''}
            <th class="r" style="width:52px">Qty</th>
            <th class="c" style="width:38px">UOM</th>
            <th class="r" style="width:62px">Rate</th>
            <th class="r" style="width:76px">Taxable Amount</th>
          </tr>
        </thead>
        <tbody>
          ${linesHtml}
          <tr style="border-top:1px solid #222">
            <td colspan="${colSpanBeforeTotals}" style="border-right:1px solid #222"></td>
            <td class="r" style="font-weight:700">Total</td>
            <td class="r" style="font-weight:700">${formatINR(bill.taxable)}</td>
          </tr>
          ${new Decimal(bill.cgst).gt(0) ? `<tr><td colspan="${colSpanBeforeTotals}"></td><td class="r">CGST</td><td class="r">${formatINR(bill.cgst)}</td></tr>` : ''}
          ${new Decimal(bill.sgst).gt(0) ? `<tr><td colspan="${colSpanBeforeTotals}"></td><td class="r">SGST</td><td class="r">${formatINR(bill.sgst)}</td></tr>` : ''}
          ${new Decimal(bill.igst).gt(0) ? `<tr><td colspan="${colSpanBeforeTotals}"></td><td class="r">IGST</td><td class="r">${formatINR(bill.igst)}</td></tr>` : ''}
          <tr>
            <td colspan="${colSpanBeforeTotals}"></td>
            <td class="r">R.Off</td>
            <td class="r">${formatINR(bill.roundOff)}</td>
          </tr>
        </tbody>
      </table>

      <div class="summary-strip">
        <div>Total Products : ${bill.lines.length}</div>
        <div class="c">Total QTY : ${totalQty.toFixed(3)}</div>
        <div class="r">Net Amount : ${formatINR(bill.total)}</div>
      </div>

      <div class="words-bar">${esc(amountInWords(bill.total))}</div>

      <div class="bottom-split">
        <div class="tax-box">
          <table class="tax-tbl">
            <thead>
              <tr>
                <th>HSN</th>
                <th class="c">GST%</th>
                <th class="r">Taxable</th>
                <th class="r">IGST</th>
                <th class="r">CGST</th>
                <th class="r">SGST</th>
              </tr>
            </thead>
            <tbody>${taxRows}</tbody>
          </table>
        </div>
        <div class="bank-box">
          <div class="meta-row"><span>A/c Name</span><span>:</span><b>${esc(company.name.toUpperCase())}</b></div>
          <div class="meta-row"><span>Bank</span><span>:</span><span>${esc(company.bankName)}</span></div>
          <div class="meta-row"><span>Branch</span><span>:</span><span>${esc(company.bankBranch)}</span></div>
          <div class="meta-row"><span>A/c No</span><span>:</span><span>${esc(company.bankAccount)}</span></div>
          <div class="meta-row"><span>IFSC Code</span><span>:</span><span>${esc(company.bankIfsc)}</span></div>
        </div>
      </div>

      <div class="ftr">
        <div class="ftr-l">
          <b><u>Terms &amp; Conditions.</u></b><br/>
          ${termsLines.map((line, i) => `${i + 1}.${esc(line)}`).join('<br/>')}<br/>
          <b>E.&amp;O.E</b>
        </div>
        <div class="ftr-r">
          <div><b>For ${esc(company.name.toUpperCase())}</b></div>
          <div style="margin-top:26px">Authorised Signatory</div>
        </div>
      </div>
    </div>
    <div class="pending">Template status: PENDING SIGN-OFF (BRD Section 9)</div>
  </body></html>`;
}

export interface PartyStatementOptions {
  company: CompanyProfile;
  ledger: {
    name: string;
    category: string;
    addressLine1: string;
    city?: string | null;
    pin?: string | null;
    gstin?: string | null;
    mobile: string;
    openingBalance: { amount: string; type: string };
  };
  from?: string;
  to?: string;
  itemsSummary: {
    code: string;
    name: string;
    unit: string;
    direction: string;
    totalQty: string;
    lastRate: string;
    totalAmount: string;
    billCount: number;
  }[];
  bills: {
    billNumber: string;
    date: string;
    docType: string;
    itemSummary: string;
    total: string;
    pendingAmount: string;
    paymentStatus: string;
  }[];
}

export function renderPartyStatementHtml({
  company,
  ledger,
  from,
  to,
  itemsSummary,
  bills,
}: PartyStatementOptions): string {
  const effectiveLogo = defaultLogoDataUrl() || company.logoDataUrl;
  const logoHtml = effectiveLogo
    ? `<img src="${effectiveLogo}" style="height:58px;width:auto;display:block;object-fit:contain;" />`
    : company.code === 'BHAGAVATHI'
      ? sbfLogoSvg
      : safLogoSvg;
  const addrLines = Array.isArray(company.addressLines) ? (company.addressLines as string[]) : [];
  const phones = Array.isArray(company.phones) ? (company.phones as string[]) : [];
  const rangeText = from || to ? `${from ? formatDate(from) : 'Start'} to ${to ? formatDate(to) : 'Today'}` : 'All Dates';

  const totalBilled = bills.reduce((s, b) => s.plus(b.total), new Decimal(0));
  const totalPending = bills.reduce((s, b) => s.plus(b.pendingAmount), new Decimal(0));

  const itemRows = itemsSummary
    .map(
      (it, idx) => `<tr>
        <td class="c">${idx + 1}</td>
        <td>${esc(it.code)}</td>
        <td>${esc(it.name)}</td>
        <td class="c">${it.direction === 'SALE' ? 'Bought (Sale)' : 'Sold (Purchase)'}</td>
        <td class="r">${esc(it.totalQty)} ${esc(it.unit)}</td>
        <td class="r">${formatINR(it.lastRate)}</td>
        <td class="r">${formatINR(it.totalAmount)}</td>
      </tr>`,
    )
    .join('');

  const billRows = bills
    .map(
      (b, idx) => `<tr>
        <td class="c">${idx + 1}</td>
        <td><b>${esc(b.billNumber)}</b></td>
        <td class="c">${formatDate(b.date)}</td>
        <td>${esc(b.docType.replaceAll('_', ' '))}</td>
        <td>${esc(b.itemSummary)}</td>
        <td class="r">${formatINR(b.total)}</td>
        <td class="r">${formatINR(b.pendingAmount)}</td>
        <td class="c">${b.paymentStatus === 'PAID' ? 'Paid' : 'Pending'}</td>
      </tr>`,
    )
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: A4 portrait; margin: 10mm; }
    body { font-family: 'Inter', 'Noto Sans Tamil', Arial, sans-serif; font-size: 10px; color: #111; margin: 0; }
    .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #1E1B3A; padding-bottom: 8px; margin-bottom: 8px; }
    .co { display: flex; align-items: center; gap: 10px; }
    .co-name { font-size: 16px; font-weight: 800; color: #1E1B3A; }
    .co-sub { font-size: 9.5px; color: #374151; line-height: 1.35; }
    .party-box { border: 1px solid #222; padding: 6px 10px; margin-bottom: 10px; display: flex; justify-content: space-between; gap: 12px; background: #f9fafb; }
    h3 { font-size: 11px; margin: 10px 0 4px 0; color: #1E1B3A; text-transform: uppercase; letter-spacing: 0.4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    th, td { border: 1px solid #cbd5e1; padding: 4px 6px; }
    thead th { background: #f1f5f9; font-weight: 700; text-align: left; }
    .r { text-align: right; font-variant-numeric: tabular-nums; }
    .c { text-align: center; }
    .sum { display: flex; justify-content: flex-end; gap: 18px; border-top: 2px solid #1E1B3A; padding-top: 6px; font-size: 11px; font-weight: 700; }
    .bank { font-size: 9px; color: #374151; margin-top: 10px; border-top: 1px dashed #cbd5e1; padding-top: 6px; display: flex; justify-content: space-between; }
  </style></head><body>
    <div class="hdr">
      <div class="co">
        ${logoHtml}
        <div>
          <div class="co-name">${esc(company.name.toUpperCase())}</div>
          <div class="co-sub">
            ${addrLines.map(esc).join(', ')}<br/>
            ${company.gstin ? `GSTIN: <b>${esc(company.gstin)}</b> · ` : ''}${phones.length ? `Ph: ${esc(phones.join(', '))}` : ''}${company.email ? ` · ${esc(company.email)}` : ''}
          </div>
        </div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:13px;font-weight:800;color:#1E1B3A;">PARTY STATEMENT</div>
        <div style="font-size:9.5px;color:#475569;">Period: <b>${esc(rangeText)}</b></div>
      </div>
    </div>

    <div class="party-box">
      <div>
        <div style="font-size:12px;font-weight:700;">${esc(ledger.name)} (${ledger.category === 'BUYER' ? 'Customer' : 'Seller'})</div>
        <div>${esc(ledger.addressLine1)}${ledger.city ? `, ${esc(ledger.city)}` : ''}${ledger.pin ? ` - ${esc(ledger.pin)}` : ''}</div>
        <div>Mob: ${esc(ledger.mobile)}${ledger.gstin ? ` · GSTIN: <b>${esc(ledger.gstin)}</b>` : ''}</div>
      </div>
      <div style="text-align:right;">
        <div>Opening Balance: <b>₹ ${formatINR(ledger.openingBalance.amount)} ${esc(ledger.openingBalance.type)}</b></div>
        <div>Total Bills: <b>${bills.length}</b></div>
      </div>
    </div>

    <h3>Products Purchased / Sold Summary</h3>
    <table>
      <thead><tr><th class="c">#</th><th>Code</th><th>Product Name</th><th class="c">Activity</th><th class="r">Total Qty</th><th class="r">Last Rate</th><th class="r">Total Amt</th></tr></thead>
      <tbody>${itemRows || '<tr><td colspan="7" class="c">No products in this period.</td></tr>'}</tbody>
    </table>

    <h3>Bills &amp; Transactions</h3>
    <table>
      <thead><tr><th class="c">#</th><th>Bill No</th><th class="c">Date</th><th>Type</th><th>Products</th><th class="r">Total</th><th class="r">Pending</th><th class="c">Status</th></tr></thead>
      <tbody>${billRows || '<tr><td colspan="8" class="c">No bills in this period.</td></tr>'}</tbody>
    </table>

    <div class="sum">
      <span>Total Billed: ₹ ${formatINR(totalBilled.toFixed(2))}</span>
      <span>Total Pending: ₹ ${formatINR(totalPending.toFixed(2))}</span>
    </div>

    <div class="bank">
      <div>${company.bankName ? `Bank: <b>${esc(company.bankName)}</b> · A/c: <b>${esc(company.bankAccount)}</b> · IFSC: <b>${esc(company.bankIfsc)}</b>` : ''}</div>
      <div>For <b>${esc(company.name.toUpperCase())}</b></div>
    </div>
  </body></html>`;
}

export interface PastBillsReportRow {
  billNumber: string;
  date: string;
  docType: string;
  creditCash: string;
  partyName: string;
  total: string;
  pendingAmount: string;
  paymentStatus: string;
}

export function renderPastBillsReportHtml(opts: {
  company: CompanyProfile;
  yearLabel: string;
  categoryLabel: string;
  bills: PastBillsReportRow[];
  summary: { totalNet: string; totalOutstanding: string; totalCredit: string; totalCash: string };
}): string {
  const { company, yearLabel, categoryLabel, bills, summary } = opts;
  const effectiveLogo = defaultLogoDataUrl() || company.logoDataUrl;
  const logoHtml = effectiveLogo
    ? `<img src="${effectiveLogo}" style="height:54px;width:auto;display:block;object-fit:contain;" />`
    : company.code === 'BHAGAVATHI'
      ? sbfLogoSvg
      : safLogoSvg;
  const companyAddr = Array.isArray(company.addressLines) ? company.addressLines.map(String) : [];

  const rowsHtml = bills
    .map(
      (b, i) => `<tr>
        <td class="c">${i + 1}</td>
        <td class="mono">${esc(b.billNumber)}</td>
        <td class="c">${formatDate(b.date)}</td>
        <td>${esc(b.docType.replaceAll('_', ' '))}</td>
        <td class="c">${esc(b.creditCash)}</td>
        <td>${esc(b.partyName)}</td>
        <td class="r">${formatINR(b.total)}</td>
        <td class="r">${Number(b.pendingAmount) > 0 ? formatINR(b.pendingAmount) : '0.00'}</td>
        <td class="c">${esc(b.paymentStatus)}</td>
      </tr>`,
    )
    .join('');

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: A4 portrait; margin: 10mm; }
    body { font-family: 'Inter', 'Noto Sans Tamil', Arial, sans-serif; font-size: 9.5px; color: #000; margin: 0; background: #fff; }
    .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 10px; }
    .hdr-left { display: flex; align-items: center; gap: 10px; }
    .co-name { font-size: 14px; font-weight: 800; color: #000; }
    .meta { display: flex; justify-content: space-between; background: #fff; border: 1px solid #333; padding: 6px 10px; border-radius: 4px; margin-bottom: 10px; font-size: 9.5px; color: #000; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #444; padding: 4px 6px; }
    thead { display: table-header-group; }
    thead th { background: #1e293b; color: #fff; font-weight: 700; text-align: left; border-color: #1e293b; }
    tbody tr, tbody td { background: #fff; color: #000; }
    .r { text-align: right; font-variant-numeric: tabular-nums; }
    .c { text-align: center; }
    .mono { font-family: monospace; font-weight: 600; }
    .summary { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin-top: 12px; border: 1px solid #333; background: #fff; padding: 8px 10px; border-radius: 4px; color: #000; }
    .sum-lbl { font-size: 8px; text-transform: uppercase; color: #111; font-weight: 700; }
    .sum-val { font-size: 11px; font-weight: 800; color: #000; margin-top: 2px; font-variant-numeric: tabular-nums; }
  </style></head><body>
    <div class="hdr">
      <div class="hdr-left">
        ${logoHtml}
        <div>
          <div class="co-name">${esc(company.name.toUpperCase())}</div>
          <div>${esc(companyAddr.join(', '))}${company.gstin ? ` · GSTIN: ${esc(company.gstin)}` : ''}</div>
        </div>
      </div>
      <div style="text-align:right">
        <div style="font-size:12px;font-weight:800;">FINANCIAL YEAR ARCHIVE</div>
        <div>${esc(yearLabel)}</div>
      </div>
    </div>
    <div class="meta">
      <div><b>Scope:</b> ${esc(yearLabel)} · ${esc(categoryLabel)}</div>
      <div><b>Total Bills:</b> ${bills.length} · <b>Printed:</b> ${formatDate(new Date())}</div>
    </div>
    <table>
      <thead>
        <tr>
          <th class="c" style="width:28px">#</th>
          <th>Bill No</th>
          <th class="c">Date</th>
          <th>Type</th>
          <th class="c">Mode</th>
          <th>Party</th>
          <th class="r">Total (₹)</th>
          <th class="r">Pending (₹)</th>
          <th class="c">Status</th>
        </tr>
      </thead>
      <tbody>${rowsHtml || '<tr><td colspan="9" class="c">No bills found for the selected financial year and filters.</td></tr>'}</tbody>
    </table>
    <div class="summary">
      <div><div class="sum-lbl">Total Records</div><div class="sum-val">${bills.length}</div></div>
      <div><div class="sum-lbl">Total Net</div><div class="sum-val">₹ ${formatINR(summary.totalNet)}</div></div>
      <div><div class="sum-lbl">Total Outstanding</div><div class="sum-val">₹ ${formatINR(summary.totalOutstanding)}</div></div>
      <div><div class="sum-lbl">Total Credit</div><div class="sum-val">₹ ${formatINR(summary.totalCredit)}</div></div>
      <div><div class="sum-lbl">Total Cash</div><div class="sum-val">₹ ${formatINR(summary.totalCash)}</div></div>
    </div>
  </body></html>`;
}

export interface GenericReportColumn {
  key: string;
  header: string;
  align?: 'left' | 'center' | 'right';
}

export function renderGenericReportHtml(opts: {
  company: CompanyProfile;
  title: string;
  subtitle?: string;
  columns: GenericReportColumn[];
  rows: Record<string, string | number | null | undefined>[];
  summaryItems?: { label: string; value: string; color?: string }[];
  landscape?: boolean;
}): string {
  const { company, title, subtitle, columns, rows, summaryItems, landscape } = opts;
  const effectiveLogo = defaultLogoDataUrl() || company.logoDataUrl;
  const logoHtml = effectiveLogo
    ? `<img src="${effectiveLogo}" style="height:52px;width:auto;display:block;object-fit:contain;" />`
    : company.code === 'BHAGAVATHI'
      ? sbfLogoSvg
      : safLogoSvg;
  const companyAddr = Array.isArray(company.addressLines) ? company.addressLines.map(String) : [];
  const companyPhones = Array.isArray(company.phones) ? company.phones.map(String) : [];

  const ths = columns
    .map((c) => {
      const cls = c.align === 'right' ? 'r' : c.align === 'center' ? 'c' : '';
      return `<th class="${cls}">${esc(c.header)}</th>`;
    })
    .join('');

  const bodyRows = rows
    .map((r) => {
      const tds = columns
        .map((c) => {
          const raw = r[c.key];
          const val = raw === null || raw === undefined ? '' : String(raw);
          const isStatus = c.key === 'paymentStatus';
          const cls = c.align === 'right' ? 'r' : c.align === 'center' ? 'c' : '';
          if (isStatus) {
            return `<td class="${cls}" style="font-weight:700;color:#000">${esc(val)}</td>`;
          }
          const isDate = c.key === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(val);
          const isMoney =
            !isDate &&
            c.align === 'right' &&
            c.key !== 'gstPercent' &&
            c.key !== 'sno' &&
            /^-?\d+\.\d{2}$/.test(val);
          const display = isDate ? formatDate(val) : isMoney ? formatINR(val) : val;
          return `<td class="${cls}">${esc(display)}</td>`;
        })
        .join('');
      return `<tr>${tds}</tr>`;
    })
    .join('');

  const sumHtml = summaryItems?.length
    ? `<div class="summary">${summaryItems
        .map(
          (s) =>
            `<div><div class="sum-lbl">${esc(s.label)}</div><div class="sum-val"${s.color ? ` style="color:${esc(s.color)}"` : ''}>${esc(s.value)}</div></div>`,
        )
        .join('')}</div>`
    : '';

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    @page { size: ${landscape ? 'A4 landscape' : 'A4 portrait'}; margin: 8mm; }
    body { font-family: 'Inter', 'Noto Sans Tamil', Arial, sans-serif; font-size: ${landscape ? '8.5px' : '9.5px'}; color: #000; margin: 0; background: #fff; }
    .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #000; padding-bottom: 7px; margin-bottom: 8px; }
    .hdr-left { display: flex; align-items: center; gap: 10px; }
    .co-name { font-size: 14px; font-weight: 800; letter-spacing: 0.2px; color: #000; }
    .co-sub { font-size: 8.5px; color: #111; line-height: 1.35; }
    .meta { display: flex; justify-content: space-between; background: #fff; border: 1px solid #333; padding: 5px 10px; border-radius: 4px; margin-bottom: 8px; font-size: 8.5px; color: #000; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #444; padding: 3.5px 5px; }
    thead { display: table-header-group; }
    thead th { background: #1e293b; color: #fff; font-weight: 700; text-align: left; font-size: 8px; text-transform: uppercase; letter-spacing: 0.25px; border-color: #1e293b; }
    tbody tr, tbody td { background: #fff; color: #000; }
    .r { text-align: right; font-variant-numeric: tabular-nums; }
    .c { text-align: center; }
    .summary { display: grid; grid-template-columns: repeat(${Math.max(1, summaryItems?.length ?? 1)}, 1fr); gap: 8px; margin-top: 10px; border: 1px solid #333; background: #fff; padding: 7px 10px; border-radius: 4px; color: #000; }
    .sum-lbl { font-size: 7.5px; text-transform: uppercase; color: #111; font-weight: 700; }
    .sum-val { font-size: 10.5px; font-weight: 800; color: #000; margin-top: 2px; font-variant-numeric: tabular-nums; }
  </style></head><body>
    <div class="hdr">
      <div class="hdr-left">
        ${logoHtml}
        <div>
          <div class="co-name">${esc(company.name.toUpperCase())}</div>
          <div class="co-sub">
            ${esc(companyAddr.join(', '))}${company.gstin ? ` · GSTIN: <b>${esc(company.gstin)}</b>` : ''}${companyPhones.length ? ` · Ph: ${esc(companyPhones.join(', '))}` : ''}
          </div>
        </div>
      </div>
      <div style="text-align:right">
        <div style="font-size:12px;font-weight:800;text-transform:uppercase;">${esc(title)}</div>
        ${subtitle ? `<div style="font-size:8.5px;color:#475569;">${esc(subtitle)}</div>` : ''}
      </div>
    </div>
    <div class="meta">
      <div><b>Report:</b> ${esc(title)} · <b>Rows:</b> ${rows.length}</div>
      <div><b>Printed:</b> ${formatDate(new Date())}</div>
    </div>
    <table>
      <thead><tr>${ths}</tr></thead>
      <tbody>${bodyRows || `<tr><td colspan="${columns.length}" class="c">No records in this period.</td></tr>`}</tbody>
    </table>
    ${sumHtml}
  </body></html>`;
}

export async function renderReportPdfBuffer(html: string, landscape = false): Promise<Buffer> {
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: 'load' });
    const pdf = await page.pdf({
      format: 'A4',
      landscape,
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: '<div style="font-size:8px;width:100%;text-align:right;padding-right:10mm;color:#555;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
      margin: { top: '8mm', right: '8mm', bottom: '12mm', left: '8mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await page.close();
  }
}

export async function renderBillsPdf(pagesHtml: string[], paperSize: 'A4' | 'HALF_A4'): Promise<Buffer> {
  const combined = pagesHtml.join('<div style="page-break-after:always;"></div>');
  const browser = await getBrowser();
  const page = await browser.newPage();
  try {
    await page.setContent(combined, { waitUntil: 'load' });
    const pdf = await page.pdf({
      format: paperSize === 'HALF_A4' ? 'A5' : 'A4',
      landscape: paperSize === 'HALF_A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: '<div style="font-size:8px;width:100%;text-align:right;padding-right:10mm;color:#555;">Page <span class="pageNumber"></span> of <span class="totalPages"></span></div>',
      margin: { top: '8mm', right: '8mm', bottom: '12mm', left: '8mm' },
    });
    return Buffer.from(pdf);
  } finally {
    await page.close();
  }
}
