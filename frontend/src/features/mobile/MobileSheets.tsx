// # Native In-Mobile Bottom/Full Sheets for /mobile (all contained inside phone bezel via absolute inset-0)
// # Zero redirects to desktop routes — Sales, Purchases, Bill Detail, Stock Ledger, Party Activity, Reports, Spotlight.
import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  calculateBill,
  Decimal,
  deriveRegion,
  financialYearFromStart,
  formatDate,
  formatINR,
  formatSeriesNumber,
  isQuotationDocType,
  itemInputSchema,
  ledgerInputSchema,
  PURCHASE_DOC_TYPES,
  SALES_DOC_TYPES,
  VOUCHER_DOC_TYPES,
  voucherInputSchema,
} from '@ubi/shared';
import type { CompanyCode, TaxMode } from '@ubi/shared';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  History,
  MessageSquare,
  Minus,
  Pencil,
  Percent,
  Phone,
  Plus,
  Printer,
  Search,
  Share2,
  SlidersHorizontal,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { apiDownload, apiFetch } from '../../lib/api';
import { syncItemsCache, syncLedgersCache } from '../../lib/cache';
import type { CompanyProfileDto, ItemDto, LedgerDto, MeDto, SimpleMasterDto, TaxRateDto } from '../../lib/types';

export interface MobileSheetTheme {
  isDark: boolean;
  sheetBg: string;
  sheetBorder: string;
  sheetText: string;
  accentText: string;
}

export interface MobileStockRow {
  id: string;
  code: string;
  name: string;
  unit: string;
  qty: string;
  minStock: string;
  isLow?: boolean;
  value?: string;
}

export interface MobileBillSummary {
  id: string;
  billNumber: string;
  date: string;
  docType: string;
  partyName: string;
  total: string;
  received?: string;
  pendingAmount?: string;
  paymentStatus?: 'OUTSTANDING' | 'PAID';
  quotationStatus?: 'PENDING' | 'CONVERTED' | 'LOST' | null;
}

interface BillDetailDto {
  id: string;
  docType: string;
  billNumber: string;
  date: string;
  partyId: string;
  partyName: string;
  party?: { mobile?: string; city?: string | null; gstin?: string | null };
  shipToId: string | null;
  counter: string;
  saleType: 'RETAIL' | 'WHOLESALE' | 'EXPORT';
  creditCash: 'CREDIT' | 'CASH';
  supplierBillNo?: string | null;
  supplierBillDate?: string | null;
  freight: string;
  otherCharges: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  roundOff: string;
  total: string;
  received: string;
  pendingAmount: string;
  paymentStatus: 'OUTSTANDING' | 'PAID';
  status?: 'ACTIVE' | 'CANCELLED';
  quotationStatus?: 'PENDING' | 'CONVERTED' | 'LOST' | null;
  validUntil?: string | null;
  lostReason?: string | null;
  convertedBillId?: string | null;
  convertedFromId?: string | null;
  transport?: Record<string, string>;
  lines: {
    itemId: string;
    description: string;
    hsn: string;
    gstPercent: string;
    qty: string;
    unitId: string;
    unit: string;
    rate: string;
    discountPct: string;
    discountAmt: string;
    amount: string;
  }[];
}

function SheetShell({
  title,
  subtitle,
  onClose,
  theme,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  theme: MobileSheetTheme;
  children: React.ReactNode;
}) {
  return (
    <div
      className="absolute inset-0 z-40 flex flex-col justify-end bg-black/50 backdrop-blur-[4px]"
      onClick={onClose}
    >
      <div
        className={`flex max-h-[92%] flex-col overflow-hidden rounded-t-[28px] border-t shadow-[0_-20px_60px_rgba(0,0,0,0.48)] animate-fade-up ${theme.sheetText}`}
        style={{
          background: theme.sheetBg,
          borderColor: theme.sheetBorder,
          backdropFilter: 'blur(30px) saturate(190%)',
          WebkitBackdropFilter: 'blur(30px) saturate(190%)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-current opacity-25" />
        <div className="flex shrink-0 items-start justify-between gap-2 px-4 pb-2.5 pt-2">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-extrabold leading-tight">{title}</h3>
            {subtitle && <p className="truncate font-mono text-[10px] opacity-70">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full cursor-pointer ${
              theme.isDark ? 'bg-white/12 text-white hover:bg-white/20' : 'bg-black/8 text-[#23112B] hover:bg-black/15'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto mobile-scroll px-4 pb-6">{children}</div>
      </div>
    </div>
  );
}

const inputCls = (isDark: boolean) =>
  `w-full rounded-xl border px-3 py-2 text-xs outline-none transition ${
    isDark
      ? 'border-white/20 bg-white/10 text-white placeholder:text-white/45 focus:border-[#E1C07B] [color-scheme:dark] [&>option]:bg-[#1B1230] [&>option]:text-white'
      : 'border-[#D8CBE5] bg-white/90 text-[#23112B] placeholder:text-[#523F5C]/55 focus:border-[#86198F] [color-scheme:light] [&>option]:bg-white [&>option]:text-[#23112B]'
  }`;

const cardSurfaceCls = (isDark: boolean) =>
  isDark ? 'border-white/15 bg-white/8' : 'border-[#D8CBE5] bg-white/85';

function waNumber(mobile?: string | null) {
  const digits = String(mobile ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return digits.length === 10 ? `91${digits}` : digits;
}

async function fetchBillPdfBlob(billId: string): Promise<Blob> {
  const res = await fetch('/api/v1/print/pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ billIds: [billId], paperSize: 'A4', copies: ['Original for Recipient'] }),
  });
  if (!res.ok) throw new Error('Failed to generate PDF');
  return res.blob();
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function openBillPdfInTab(billId: string) {
  const blob = await fetchBillPdfBlob(billId);
  window.open(URL.createObjectURL(blob), '_blank');
}

async function sharePdfBlobOrFallback(opts: {
  blob: Blob;
  filename: string;
  title: string;
  text: string;
}): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const { blob, filename, title, text } = opts;
  const pdfFile = new File([blob], filename, { type: 'application/pdf' });
  const nav = navigator as Navigator & {
    share?: (data: ShareData) => Promise<void>;
    canShare?: (data: ShareData) => boolean;
  };
  if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [pdfFile] }))) {
    try {
      await nav.share({ files: [pdfFile], title, text });
      return 'shared';
    } catch (ex) {
      if (ex instanceof DOMException && ex.name === 'AbortError') return 'cancelled';
    }
  }
  triggerBlobDownload(blob, filename);
  return 'downloaded';
}

/* =========================================================
   1. FULL WINDOWS-PARITY SALES ENTRY / EDIT SHEET
   ========================================================= */
interface QuickLine {
  itemId: string;
  code: string;
  name: string;
  hsn: string;
  gstPercent: string;
  unitId: string;
  unit: string;
  qty: string;
  rate: string;
  discountPct: string;
  discountAmt: string;
  discountMode: 'pct' | 'amt';
}

interface MobileRecentRateRow {
  billId: string;
  billNumber: string;
  date: string;
  partyName: string;
  qty: string;
  rate: string;
  totalCost?: string;
  taxRate: string;
  discountPct: string;
  discountAmt: string;
}

interface MobileSeriesDto {
  docType: string;
  prefix: string;
  format: string;
  padding: number;
  nextNumber: number;
}

const DOC_TYPE_LABELS: Record<string, string> = {
  SALE_GST: 'TAX INVOICE',
  SALE_HARDWARE: 'HARDWARE',
  SALE_EXPORT: 'EXPORT',
  ESTIMATE: 'ESTIMATE',
  QUOTATION: 'QUOTATION',
  SALES_ORDER: 'SALES ORDER',
  DELIVERY_CHALLAN: 'DELIVERY CHALLAN',
  SALE_RETURN: 'SALE RETURN',
};

export function MobileQuickSaleSheet({
  company,
  companyName,
  editingBillId,
  theme,
  onClose,
  onSaved,
}: {
  company: string;
  companyName: string;
  editingBillId?: string | null;
  theme: MobileSheetTheme;
  onClose: () => void;
  onSaved: (billId: string) => void;
}) {
  const qc = useQueryClient();
  const defaultGstDoc = company === 'BHAGAVATHI' ? 'SALE_HARDWARE' : 'SALE_GST';
  const [docType, setDocType] = React.useState<string>(defaultGstDoc);
  const [date, setDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [editingBillNumber, setEditingBillNumber] = React.useState('');
  const [creditCash, setCreditCash] = React.useState<'CREDIT' | 'CASH'>('CREDIT');
  const [saleType, setSaleType] = React.useState<'RETAIL' | 'WHOLESALE' | 'EXPORT'>('WHOLESALE');
  const [partySearch, setPartySearch] = React.useState('');
  const [partyId, setPartyId] = React.useState('');
  const [itemSearch, setItemSearch] = React.useState('');
  const [lines, setLines] = React.useState<QuickLine[]>([]);
  const [focusedIdx, setFocusedIdx] = React.useState(0);
  const [freight, setFreight] = React.useState('0');
  const [otherCharges, setOtherCharges] = React.useState('0');
  const [transport, setTransport] = React.useState<Record<string, string>>({});
  const [received, setReceived] = React.useState('0');
  const [validUntil, setValidUntil] = React.useState(() =>
    new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10),
  );
  const [estimateEnabled, setEstimateEnabled] = React.useState(true);
  const [showRecent, setShowRecent] = React.useState(false);
  const [allPartiesRecent, setAllPartiesRecent] = React.useState(false);
  const [showAddons, setShowAddons] = React.useState(false);
  const [showDiscount, setShowDiscount] = React.useState(false);
  const [billDiscMode, setBillDiscMode] = React.useState<'PCT' | 'AMT'>('PCT');
  const [billDiscVal, setBillDiscVal] = React.useState('0');
  const [showCancelBox, setShowCancelBox] = React.useState(false);
  const [cancelReason, setCancelReason] = React.useState('');
  const [partyBal, setPartyBal] = React.useState<{ amount: string; type: string } | null>(null);
  const [lastRates, setLastRates] = React.useState<Record<string, { rate: string }>>({});
  const [saving, setSaving] = React.useState(false);
  const [pdfBusy, setPdfBusy] = React.useState(false);
  const [pdfMsg, setPdfMsg] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [quickProductOpen, setQuickProductOpen] = React.useState(false);
  const [quickPartyOpen, setQuickPartyOpen] = React.useState(false);
  const [savedBill, setSavedBill] = React.useState<{ id: string; billNumber: string; total: string; partyMobile?: string } | null>(null);

  const ledgersQ = useQuery({
    queryKey: ['ledgers', 'mobile-all', company],
    queryFn: () => apiFetch<{ items: LedgerDto[] }>('/ledgers?pageSize=500'),
  });
  const itemsQ = useQuery({
    queryKey: ['items', 'mobile-all', company],
    queryFn: () => apiFetch<{ items: ItemDto[] }>('/items?pageSize=500'),
  });
  const rulesQ = useQuery({
    queryKey: ['region-rules', company],
    queryFn: () => apiFetch<{ rules: { region: string; taxMode: TaxMode }[] }>('/tax-config/region-rules'),
  });
  const seriesQ = useQuery({
    queryKey: ['number-series', company],
    queryFn: () => apiFetch<{ items: MobileSeriesDto[] }>('/number-series'),
  });

  React.useEffect(() => {
    void apiFetch<{ estimateEnabled: boolean }>('/settings')
      .then((s) => setEstimateEnabled(s.estimateEnabled))
      .catch(() => null);
  }, []);

  React.useEffect(() => {
    if (!editingBillId) return;
    void apiFetch<BillDetailDto>(`/sales/${editingBillId}`).then((b) => {
      setDocType(b.docType);
      setEditingBillNumber(b.billNumber);
      setDate(b.date);
      if (b.validUntil) setValidUntil(b.validUntil);
      setPartyId(b.partyId);
      setCreditCash(b.creditCash);
      setSaleType(b.saleType);
      setFreight(b.freight ?? '0');
      setOtherCharges(b.otherCharges ?? '0');
      setReceived(b.received ?? '0');
      setTransport(b.transport ?? {});
      setLines(
        b.lines.map((l) => ({
          itemId: l.itemId,
          code: '',
          name: l.description,
          hsn: l.hsn,
          gstPercent: l.gstPercent,
          unitId: l.unitId,
          unit: l.unit,
          qty: String(Math.round(Number(l.qty))),
          rate: l.rate,
          discountPct: l.discountPct,
          discountAmt: l.discountAmt,
          discountMode: Number(l.discountAmt) > 0 ? 'amt' : 'pct',
        })),
      );
    }).catch((e) => setErr(e instanceof Error ? e.message : 'Failed to load bill'));
  }, [editingBillId]);

  React.useEffect(() => {
    if (!partyId) {
      setPartyBal(null);
      setLastRates({});
      return;
    }
    void apiFetch<{ amount: string; type: string }>(`/ledgers/${partyId}/balance`).then(setPartyBal).catch(() => null);
    void apiFetch<{ rates: Record<string, { rate: string }> }>(`/ledgers/${partyId}/last-rates`)
      .then((r) => setLastRates(r.rates))
      .catch(() => null);
  }, [partyId]);

  const focusedItemId = lines[focusedIdx]?.itemId ?? '';
  const recentQ = useQuery({
    queryKey: ['mobile-recent-rates', focusedItemId, partyId, allPartiesRecent],
    queryFn: () => {
      const qs = new URLSearchParams({
        itemId: focusedItemId,
        limit: '10',
        allParties: String(allPartiesRecent),
        ...(partyId ? { partyId } : {}),
      });
      return apiFetch<{ items: MobileRecentRateRow[] }>(`/sales/recent-rates?${qs}`);
    },
    enabled: !!focusedItemId && showRecent,
  });

  const ledgers = (ledgersQ.data?.items ?? []).filter((l) => l.isActive);
  const items = (itemsQ.data?.items ?? []).filter((i) => i.isActive);
  const selectedParty = ledgers.find((l) => l.id === partyId);
  const rulesMap = Object.fromEntries((rulesQ.data?.rules ?? []).map((r) => [r.region, r.taxMode]));
  const taxMode: TaxMode = selectedParty ? (rulesMap[selectedParty.region] ?? 'CGST_SGST') : 'CGST_SGST';
  const isQuote = isQuotationDocType(docType);

  const previewBillNo = React.useMemo(() => {
    if (editingBillId && editingBillNumber) return editingBillNumber;
    const s = (seriesQ.data?.items ?? []).find((x) => x.docType === docType);
    if (!s) return 'AUTO';
    const d = new Date(`${date}T00:00:00Z`);
    const startYear = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
    return formatSeriesNumber(s.format, {
      prefix: s.prefix,
      number: s.nextNumber,
      fy: financialYearFromStart(startYear),
      padding: s.padding,
    });
  }, [editingBillId, editingBillNumber, seriesQ.data, docType, date]);

  const matchedParties = React.useMemo(() => {
    const allowed = ledgers.filter((l) => l.category === 'BUYER' || l.category === 'BOTH' || l.id === partyId);
    const q = partySearch.trim().toLowerCase();
    if (!q) return allowed.slice(0, 8);
    return allowed.filter((l) => l.name.toLowerCase().includes(q) || (l.city ?? '').toLowerCase().includes(q)).slice(0, 8);
  }, [ledgers, partyId, partySearch]);

  const matchedItems = React.useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return [];
    return items.filter((i) => i.name.toLowerCase().includes(q) || i.code.toLowerCase().includes(q)).slice(0, 6);
  }, [items, itemSearch]);

  function addItem(it: ItemDto) {
    const autoRate = lastRates[it.id]?.rate || it.saleRate;
    setLines((prev) => {
      const nextIdx = prev.length;
      setFocusedIdx(nextIdx);
      return [
        ...prev,
        {
          itemId: it.id,
          code: it.code,
          name: it.printName || it.name,
          hsn: it.hsn,
          gstPercent: it.gstPercent,
          unitId: it.unitId,
          unit: it.unit,
          qty: '1',
          rate: autoRate,
          discountPct: '0',
          discountAmt: '0.00',
          discountMode: 'pct',
        },
      ];
    });
    setItemSearch('');
  }

  function updateLine(idx: number, patch: Partial<QuickLine>) {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const m = { ...row, ...patch };
        if (('qty' in patch || 'rate' in patch) && !('discountPct' in patch) && !('discountAmt' in patch)) {
          const gross = new Decimal(m.qty || 0).times(m.rate || 0);
          if (m.discountMode === 'amt') {
            const safeAmt = Math.max(0, Math.min(gross.toNumber(), Number(m.discountAmt) || 0));
            m.discountAmt = safeAmt.toFixed(2);
            m.discountPct = gross.gt(0) ? Number(((safeAmt / gross.toNumber()) * 100).toFixed(2)).toString() : '0';
          } else {
            m.discountAmt = gross.times(m.discountPct || 0).div(100).toFixed(2);
          }
        }
        return m;
      }),
    );
  }

  function applyBillDiscount() {
    const val = new Decimal(billDiscVal || 0);
    if (val.lt(0)) return;
    if (billDiscMode === 'PCT') {
      const pct = val.gt(100) ? new Decimal(100) : val;
      const pctStr = pct.toFixed(2);
      setLines((prev) =>
        prev.map((l) => ({
          ...l,
          discountMode: 'pct',
          discountPct: pctStr,
          discountAmt: new Decimal(l.qty || 0).times(l.rate || 0).times(pct).div(100).toFixed(2),
        })),
      );
    } else {
      const activeIdx = lines.map((l, i) => (Number(l.qty) > 0 ? i : -1)).filter((i) => i >= 0);
      const grossTotal = activeIdx.reduce((s, i) => s.plus(new Decimal(lines[i]!.qty || 0).times(lines[i]!.rate || 0)), new Decimal(0));
      if (grossTotal.gt(0)) {
        const capped = val.gt(grossTotal) ? grossTotal : val;
        let allocated = new Decimal(0);
        setLines((prev) =>
          prev.map((l, i) => {
            const pos = activeIdx.indexOf(i);
            if (pos === -1) return l;
            const gross = new Decimal(l.qty || 0).times(l.rate || 0);
            const share = pos === activeIdx.length - 1 ? capped.minus(allocated) : new Decimal(gross.div(grossTotal).times(capped).toFixed(2));
            allocated = allocated.plus(share);
            const safeShare = Decimal.max(0, Decimal.min(gross, share));
            return {
              ...l,
              discountMode: 'amt',
              discountAmt: safeShare.toFixed(2),
              discountPct: gross.gt(0) ? Number(safeShare.div(gross).times(100).toFixed(2)).toString() : '0',
            };
          }),
        );
      }
    }
    setShowDiscount(false);
    setNotice('Bill discount applied.');
  }

  async function copyPrevBill() {
    setErr(null);
    if (!partyId) {
      setErr('Select a customer first.');
      return;
    }
    try {
      const prev = await apiFetch<BillDetailDto>(`/sales/party/${partyId}/previous`);
      setLines(
        prev.lines.map((l) => ({
          itemId: l.itemId,
          code: items.find((x) => x.id === l.itemId)?.code ?? '',
          name: l.description,
          hsn: l.hsn,
          gstPercent: l.gstPercent,
          unitId: l.unitId,
          unit: l.unit,
          qty: String(Math.round(Number(l.qty))),
          rate: l.rate,
          discountPct: l.discountPct,
          discountAmt: l.discountAmt,
          discountMode: 'pct',
        })),
      );
      setNotice(`Copied ${prev.lines.length} product(s) from ${prev.billNumber}`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No previous bill found');
    }
  }

  const calc = calculateBill({
    lines: lines
      .filter((l) => Number(l.qty) > 0)
      .map((l) => ({
        itemId: l.itemId,
        description: l.name,
        hsn: l.hsn,
        gstPercent: l.gstPercent,
        qty: l.qty || '0',
        unitId: l.unitId,
        rate: l.rate || '0',
        discountPct: new Decimal(Math.max(0, Math.min(100, Number(l.discountPct) || 0))).toFixed(2),
        ...(l.discountMode === 'amt' ? { discountAmt: new Decimal(Math.max(0, Number(l.discountAmt) || 0)).toFixed(2) } : {}),
      })),
    taxMode,
    freight: freight || '0',
    otherCharges: otherCharges || '0',
    isEstimate: docType === 'ESTIMATE',
  });

  async function save(overrideDocType?: string) {
    setErr(null);
    setNotice(null);
    if (!partyId) {
      setErr('Please select a customer.');
      return;
    }
    if (!lines.some((l) => Number(l.qty) > 0)) {
      setErr('Add at least one product.');
      return;
    }
    const effDocType = overrideDocType ?? docType;
    const effIsQuote = isQuotationDocType(effDocType);
    setSaving(true);
    try {
      const saved = await apiFetch<{ id: string; billNumber: string; total: string }>(
        editingBillId ? `/sales/${editingBillId}` : '/sales',
        {
          method: editingBillId ? 'PUT' : 'POST',
          body: JSON.stringify({
            docType: effDocType,
            date,
            partyId,
            counter: 'Mobile',
            saleType,
            creditCash,
            freight: freight || '0',
            otherCharges: otherCharges || '0',
            received: effIsQuote ? '0.00' : received || '0',
            ...(effIsQuote ? { validUntil } : {}),
            transport,
            lines: lines
              .filter((l) => Number(l.qty) > 0)
              .map((l) => ({
                itemId: l.itemId,
                description: l.name,
                hsn: l.hsn,
                gstPercent: l.gstPercent,
                qty: l.qty,
                unitId: l.unitId,
                rate: l.rate,
                discountPct: new Decimal(Math.max(0, Math.min(100, Number(l.discountPct) || 0))).toFixed(2),
                ...(l.discountMode === 'amt' ? { discountAmt: new Decimal(Math.max(0, Number(l.discountAmt) || 0)).toFixed(2) } : {}),
              })),
          }),
        },
      );
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['sales'] }),
        qc.invalidateQueries({ queryKey: ['dashboard-tiles'] }),
        qc.invalidateQueries({ queryKey: ['stock-summary'] }),
        qc.invalidateQueries({ queryKey: ['past-bills'] }),
        qc.invalidateQueries({ queryKey: ['ledger-activity'] }),
      ]);
      setSavedBill({ ...saved, partyMobile: selectedParty?.mobile });
      onSaved(saved.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save bill');
    } finally {
      setSaving(false);
    }
  }

  async function doCancelOrder() {
    if (!editingBillId || cancelReason.trim().length < 2) return;
    setSaving(true);
    try {
      await apiFetch(`/sales/${editingBillId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      await qc.invalidateQueries();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Cancel failed');
      setSaving(false);
    }
  }

  return (
    <>
    <SheetShell
      title={editingBillId ? `Edit ${editingBillNumber || 'Bill'}` : 'New Sales Bill'}
      subtitle={companyName}
      onClose={onClose}
      theme={theme}
    >
      {savedBill ? (
        <div className="space-y-3 py-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div className="text-base font-extrabold">Saved {savedBill.billNumber}</div>
          <div className="text-xl font-extrabold tabular-nums">₹ {formatINR(savedBill.total)}</div>
          {pdfMsg && (
            <div className={`rounded-xl px-3 py-1.5 text-[11px] font-medium ${theme.isDark ? 'bg-emerald-500/15 text-emerald-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'}`}>
              {pdfMsg}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={pdfBusy}
              onClick={async () => {
                setPdfBusy(true);
                setPdfMsg(null);
                try {
                  const blob = await fetchBillPdfBlob(savedBill.id);
                  triggerBlobDownload(blob, `bill-${savedBill.billNumber.replaceAll('/', '-')}.pdf`);
                  setPdfMsg('PDF downloaded cleanly!');
                } catch (ex) {
                  setPdfMsg(ex instanceof Error ? ex.message : 'PDF download failed');
                } finally {
                  setPdfBusy(false);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-xs font-bold text-white shadow-sm disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-4 w-4" /> {pdfBusy ? 'Please wait…' : 'Download PDF'}
            </button>
            <button
              type="button"
              disabled={pdfBusy}
              onClick={async () => {
                setPdfBusy(true);
                setPdfMsg(null);
                try {
                  const blob = await fetchBillPdfBlob(savedBill.id);
                  const outcome = await sharePdfBlobOrFallback({
                    blob,
                    filename: `bill-${savedBill.billNumber.replaceAll('/', '-')}.pdf`,
                    title: `${companyName} — Bill ${savedBill.billNumber}`,
                    text: `${companyName} — Bill ${savedBill.billNumber} for ₹ ${formatINR(savedBill.total)}`,
                  });
                  if (outcome === 'shared') setPdfMsg('PDF shared!');
                  else if (outcome === 'downloaded') {
                    setPdfMsg('PDF downloaded — attach it in WhatsApp or email!');
                  }
                } catch (ex) {
                  setPdfMsg(ex instanceof Error ? ex.message : 'Share failed');
                } finally {
                  setPdfBusy(false);
                }
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold disabled:opacity-60 cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
            >
              <Share2 className="h-4 w-4" /> Share PDF
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => openBillPdfInTab(savedBill.id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-[11px] font-bold cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
            >
              <Printer className="h-3.5 w-3.5" /> Open PDF
            </button>
            <a
              href={`https://wa.me/${waNumber(savedBill.partyMobile)}?text=${encodeURIComponent(
                `${companyName} — Bill ${savedBill.billNumber} for ₹ ${formatINR(savedBill.total)}. Thank you!`,
              )}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-[11px] font-bold text-white"
            >
              <MessageSquare className="h-3.5 w-3.5" /> WhatsApp
            </a>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-2.5 text-xs font-bold text-[#28104F] cursor-pointer"
          >
            Done
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {err && <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-[11px] font-medium text-rose-300">{err}</div>}
          {notice && <div className="rounded-xl bg-emerald-500/15 px-3 py-1.5 text-[11px] font-semibold text-emerald-300">{notice}</div>}

          {/* With GST / Without GST + Document Type */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => { if (docType === 'ESTIMATE') setDocType(defaultGstDoc); }}
              className={`rounded-xl border py-1.5 text-[11px] font-bold cursor-pointer ${
                docType !== 'ESTIMATE' ? 'border-[#E1C07B] bg-[#E1C07B] text-[#28104F]' : cardSurfaceCls(theme.isDark)
              }`}
            >
              With GST
            </button>
            <button
              type="button"
              onClick={() => setDocType('ESTIMATE')}
              className={`rounded-xl border py-1.5 text-[11px] font-bold cursor-pointer ${
                docType === 'ESTIMATE' ? 'border-[#E1C07B] bg-[#E1C07B] text-[#28104F]' : cardSurfaceCls(theme.isDark)
              }`}
            >
              Without GST
            </button>
          </div>

          <div className="space-y-1.5">
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className={`${inputCls(theme.isDark)} py-1.5 font-bold`}
            >
              {SALES_DOC_TYPES.filter((dt) => (dt === 'ESTIMATE' ? estimateEnabled : true)).map((dt) => (
                <option key={dt} value={dt} className="text-[#23112B]">
                  {DOC_TYPE_LABELS[dt] ?? dt.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={creditCash}
                onChange={(e) => setCreditCash(e.target.value as 'CREDIT' | 'CASH')}
                className={`${inputCls(theme.isDark)} py-1.5`}
              >
                <option value="CREDIT" className="text-[#23112B]">Credit</option>
                <option value="CASH" className="text-[#23112B]">Cash</option>
              </select>
              <select
                value={saleType}
                onChange={(e) => setSaleType(e.target.value as 'RETAIL' | 'WHOLESALE' | 'EXPORT')}
                className={`${inputCls(theme.isDark)} py-1.5`}
              >
                <option value="WHOLESALE" className="text-[#23112B]">Wholesale</option>
                <option value="RETAIL" className="text-[#23112B]">Retail</option>
                <option value="EXPORT" className="text-[#23112B]">Export</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                readOnly
                value={previewBillNo}
                className={`${inputCls(theme.isDark)} py-1.5 font-mono font-bold opacity-85`}
              />
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={`${inputCls(theme.isDark)} py-1.5`}
              />
            </div>
          </div>

          {/* Searchable Customer + Info Strip */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <label className="font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-75">Party Name</label>
                <button
                  type="button"
                  onClick={() => setQuickPartyOpen(true)}
                  className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#E1C07B] cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> New
                </button>
              </div>
              {partyBal && (
                <span className={`text-[10px] font-bold tabular-nums ${theme.accentText}`}>
                  Bal: ₹{formatINR(partyBal.amount)} {partyBal.type}
                </span>
              )}
            </div>
            <input
              value={selectedParty ? selectedParty.name : partySearch}
              onChange={(e) => {
                setPartyId('');
                setPartySearch(e.target.value);
              }}
              placeholder="Search customer..."
              className={inputCls(theme.isDark)}
            />
            {selectedParty && (
              <div className={`rounded-xl border px-2.5 py-1.5 text-[10px] ${cardSurfaceCls(theme.isDark)}`}>
                <div className="truncate opacity-80">{selectedParty.addressLine1}{selectedParty.city ? `, ${selectedParty.city}` : ''}</div>
                <div className="mt-0.5 flex justify-between font-mono opacity-75">
                  <span>GST: {selectedParty.gstin || 'URD'}</span>
                  <span>{taxMode}</span>
                </div>
              </div>
            )}
            {!selectedParty && matchedParties.length > 0 && (
              <div className={`max-h-28 overflow-y-auto mobile-scroll rounded-xl border ${cardSurfaceCls(theme.isDark)}`}>
                {matchedParties.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      setPartyId(l.id);
                      setPartySearch('');
                    }}
                    className="flex w-full items-center justify-between border-b border-current/10 px-3 py-1.5 text-left text-[11px] last:border-0 hover:bg-current/10 cursor-pointer"
                  >
                    <span className="truncate font-semibold">{l.name}</span>
                    <span className="ml-2 shrink-0 text-[9.5px] opacity-65">{l.city ?? l.region}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Add Item Search + Recent Rates Toggle */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <label className="font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-75">Add Product</label>
                <button
                  type="button"
                  onClick={() => setQuickProductOpen(true)}
                  className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#E1C07B] cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> New
                </button>
              </div>
              <button
                type="button"
                onClick={() => setShowRecent((r) => !r)}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-[#E1C07B] cursor-pointer"
              >
                <History className="h-3 w-3" /> {showRecent ? 'Hide Recent' : 'Recent Rates'}
              </button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-55" />
              <input
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder="Type product code or name..."
                className={`${inputCls(theme.isDark)} pl-8`}
              />
            </div>
            {(matchedItems.length > 0 || itemSearch.trim().length > 0) && (
              <div className={`max-h-36 overflow-y-auto mobile-scroll rounded-xl border ${cardSurfaceCls(theme.isDark)}`}>
                {matchedItems.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => addItem(it)}
                    className="flex w-full items-center justify-between border-b border-current/10 px-3 py-1.5 text-left text-[11px] last:border-0 hover:bg-current/10 cursor-pointer"
                  >
                    <span className="truncate">
                      <b className="mr-1.5 font-mono">{it.code}</b>
                      {it.name}
                    </span>
                    <span className="ml-2 shrink-0 font-bold tabular-nums">₹{it.saleRate}</span>
                  </button>
                ))}
                {itemSearch.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuickProductOpen(true)}
                    className="flex w-full items-center justify-center gap-1 border-t border-current/10 px-3 py-1.5 text-[11px] font-bold text-[#E1C07B] hover:bg-current/10 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" /> Create Product &quot;{itemSearch.trim()}&quot;
                  </button>
                )}
              </div>
            )}

            {showRecent && (
              <div className={`rounded-xl border p-2 ${cardSurfaceCls(theme.isDark)}`}>
                <div className="mb-1.5 flex items-center justify-between text-[10px]">
                  <span className="font-bold opacity-80">Recent Sales</span>
                  <label className="inline-flex items-center gap-1 opacity-75">
                    <input type="checkbox" checked={allPartiesRecent} onChange={(e) => setAllPartiesRecent(e.target.checked)} />
                    All parties
                  </label>
                </div>
                {!focusedItemId ? (
                  <div className="py-2 text-center text-[10px] opacity-60">Add/tap a product to see recent rates.</div>
                ) : !(recentQ.data?.items.length) ? (
                  <div className="py-2 text-center text-[10px] opacity-60">No previous sales for this product.</div>
                ) : (
                  <div className="max-h-28 space-y-1 overflow-y-auto mobile-scroll">
                    {recentQ.data.items.map((r, idx) => (
                      <button
                        key={`${r.billId}-${idx}`}
                        type="button"
                        onClick={() => {
                          if (!lines[focusedIdx]) return;
                          const gross = new Decimal(lines[focusedIdx]!.qty || 0).times(r.rate || 0);
                          updateLine(focusedIdx, {
                            rate: r.rate,
                            discountPct: r.discountPct,
                            discountAmt: gross.times(r.discountPct || 0).div(100).toFixed(2),
                            discountMode: 'pct',
                          });
                          setNotice(`Applied rate ₹${r.rate} from ${r.billNumber}`);
                        }}
                        className="flex w-full items-center justify-between rounded-lg bg-current/5 px-2 py-1 text-[10px] hover:bg-current/15 cursor-pointer"
                      >
                        <span className="truncate font-mono">{r.billNumber} · {formatDate(r.date)}</span>
                        <span className="shrink-0 font-bold tabular-nums">₹{r.rate} ({Number(r.discountPct)}%)</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Crisp 2x2 Item Line Cards (Zero clipping + no spinners!) */}
          {lines.length > 0 && (
            <div className="space-y-2">
              {lines.map((l, idx) => {
                const gross = (Number(l.qty) || 0) * (Number(l.rate) || 0);
                const discVal =
                  l.discountMode === 'amt'
                    ? Math.min(gross, Math.max(0, Number(l.discountAmt) || 0))
                    : (gross * (Number(l.discountPct) || 0)) / 100;
                const taxMult = docType === 'ESTIMATE' ? 1 : 1 + (Number(l.gstPercent) || 0) / 100;
                const lineAmt = (gross - discVal) * taxMult;
                return (
                  <div
                    key={`${l.itemId}-${idx}`}
                    onClick={() => setFocusedIdx(idx)}
                    className={`rounded-xl border p-2.5 transition ${cardSurfaceCls(theme.isDark)} ${
                      focusedIdx === idx ? 'ring-1 ring-[#E1C07B]/70' : ''
                    }`}
                  >
                    <div className="mb-2 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-[11px] font-bold">{l.name}</div>
                        <div className="font-mono text-[9px] opacity-65">
                          {l.code ? `${l.code} · ` : ''}{docType === 'ESTIMATE' ? 'NIL' : `GST ${Number(l.gstPercent)}%`} · ₹{formatINR(lineAmt.toFixed(2))}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLines((p) => p.filter((_, i) => i !== idx));
                        }}
                        className="shrink-0 text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                      <div>
                        <div className="mb-0.5 opacity-65">Qty</div>
                        <input
                          type="number"
                          inputMode="numeric"
                          min="1"
                          value={l.qty}
                          onChange={(e) => updateLine(idx, { qty: e.target.value.replace(/\D/g, '') })}
                          className={`${inputCls(theme.isDark)} no-spinners px-2 py-1.5 text-left tabular-nums`}
                        />
                      </div>
                      <div>
                        <div className="mb-0.5 opacity-65">Rate ₹</div>
                        <input
                          type="number"
                          step="0.01"
                          value={l.rate}
                          onChange={(e) => updateLine(idx, { rate: e.target.value })}
                          className={`${inputCls(theme.isDark)} no-spinners px-2 py-1.5 text-left tabular-nums`}
                        />
                      </div>
                      <div>
                        <div className="mb-0.5 opacity-65">Dis %</div>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          value={l.discountPct}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              updateLine(idx, { discountMode: 'pct', discountPct: '', discountAmt: '0.00' });
                              return;
                            }
                            const v = Math.max(0, Math.min(100, Number(raw) || 0));
                            updateLine(idx, {
                              discountMode: 'pct',
                              discountPct: Number(raw) > 100 ? '100' : raw,
                              discountAmt: gross > 0 ? ((gross * v) / 100).toFixed(2) : '0.00',
                            });
                          }}
                          className={`${inputCls(theme.isDark)} no-spinners px-2 py-1.5 text-left tabular-nums`}
                        />
                      </div>
                      <div>
                        <div className="mb-0.5 opacity-65">Dis ₹</div>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={l.discountAmt}
                          onChange={(e) => {
                            const raw = e.target.value;
                            if (raw === '') {
                              updateLine(idx, { discountMode: 'amt', discountAmt: '', discountPct: '0' });
                              return;
                            }
                            const num = Number(raw);
                            if (!Number.isFinite(num)) return;
                            const clamped = gross > 0 ? Math.max(0, Math.min(gross, num)) : Math.max(0, num);
                            updateLine(idx, {
                              discountMode: 'amt',
                              discountAmt: gross > 0 && num > gross ? gross.toFixed(2) : raw,
                              discountPct: gross > 0 ? Number(((clamped / gross) * 100).toFixed(2)).toString() : '0',
                            });
                          }}
                          className={`${inputCls(theme.isDark)} no-spinners px-2 py-1.5 text-left tabular-nums`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Windows Utility Strip: Addons / Discount / Copy Prev */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setShowAddons((a) => !a)}
              className={`inline-flex items-center justify-center gap-1 rounded-xl border py-1.5 text-[10px] font-bold cursor-pointer ${
                showAddons ? 'border-[#E1C07B] bg-[#E1C07B]/20' : cardSurfaceCls(theme.isDark)
              }`}
            >
              <Truck className="h-3 w-3" /> Addons
            </button>
            <button
              type="button"
              onClick={() => setShowDiscount((d) => !d)}
              className={`inline-flex items-center justify-center gap-1 rounded-xl border py-1.5 text-[10px] font-bold cursor-pointer ${
                showDiscount ? 'border-[#E1C07B] bg-[#E1C07B]/20' : cardSurfaceCls(theme.isDark)
              }`}
            >
              <Percent className="h-3 w-3" /> Discount
            </button>
            <button
              type="button"
              onClick={copyPrevBill}
              className={`inline-flex items-center justify-center gap-1 rounded-xl border py-1.5 text-[10px] font-bold cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
            >
              <Copy className="h-3 w-3" /> Copy Prev
            </button>
          </div>

          {showAddons && (
            <div className={`space-y-1.5 rounded-xl border p-2.5 text-[10px] ${cardSurfaceCls(theme.isDark)}`}>
              <div className="grid grid-cols-2 gap-1.5">
                <input type="number" step="0.01" value={freight} onChange={(e) => setFreight(e.target.value)} placeholder="Freight ₹" className={`${inputCls(theme.isDark)} no-spinners py-1.5`} />
                <input type="number" step="0.01" value={otherCharges} onChange={(e) => setOtherCharges(e.target.value)} placeholder="Other ₹" className={`${inputCls(theme.isDark)} no-spinners py-1.5`} />
                <input value={transport.orderNo ?? ''} onChange={(e) => setTransport((t) => ({ ...t, orderNo: e.target.value }))} placeholder="Order No" className={`${inputCls(theme.isDark)} py-1.5`} />
                <input value={transport.lrNo ?? ''} onChange={(e) => setTransport((t) => ({ ...t, lrNo: e.target.value }))} placeholder="LR No" className={`${inputCls(theme.isDark)} py-1.5`} />
                <input value={transport.vehicleNo ?? ''} onChange={(e) => setTransport((t) => ({ ...t, vehicleNo: e.target.value }))} placeholder="Vehicle No" className={`${inputCls(theme.isDark)} py-1.5`} />
                <input value={transport.dispatchedThrough ?? ''} onChange={(e) => setTransport((t) => ({ ...t, dispatchedThrough: e.target.value }))} placeholder="Dispatched via" className={`${inputCls(theme.isDark)} py-1.5`} />
                <input value={transport.destination ?? ''} onChange={(e) => setTransport((t) => ({ ...t, destination: e.target.value }))} placeholder="Destination" className={`${inputCls(theme.isDark)} py-1.5`} />
                <input value={transport.ewayBillNo ?? ''} onChange={(e) => setTransport((t) => ({ ...t, ewayBillNo: e.target.value }))} placeholder="E-Way Bill No" className={`${inputCls(theme.isDark)} py-1.5`} />
              </div>
            </div>
          )}

          {showDiscount && (
            <div className={`space-y-2 rounded-xl border p-2.5 text-[10px] ${cardSurfaceCls(theme.isDark)}`}>
              <div className="grid grid-cols-2 gap-1.5">
                <select value={billDiscMode} onChange={(e) => setBillDiscMode(e.target.value as 'PCT' | 'AMT')} className={`${inputCls(theme.isDark)} py-1.5`}>
                  <option value="PCT" className="text-[#23112B]">Percentage (%)</option>
                  <option value="AMT" className="text-[#23112B]">Amount (₹)</option>
                </select>
                <input type="number" step="0.01" min="0" value={billDiscVal} onChange={(e) => setBillDiscVal(e.target.value)} className={`${inputCls(theme.isDark)} no-spinners py-1.5`} />
              </div>
              <div className="flex gap-1.5">
                <button type="button" onClick={applyBillDiscount} className="flex-1 rounded-lg bg-primary py-1.5 text-[10.5px] font-bold text-white cursor-pointer">Apply</button>
                <button
                  type="button"
                  onClick={() => {
                    setBillDiscVal('0');
                    setLines((prev) => prev.map((l) => ({ ...l, discountMode: 'pct', discountPct: '0', discountAmt: '0.00' })));
                    setShowDiscount(false);
                  }}
                  className="rounded-lg bg-current/10 px-3 py-1.5 text-[10.5px] font-bold cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Totals Card */}
          <div className={`rounded-2xl border p-3 ${cardSurfaceCls(theme.isDark)}`}>
            <div className="flex items-center justify-between text-[10.5px] opacity-80">
              <span>Taxable: ₹ {formatINR(calc.taxable)}</span>
              <span>GST: ₹ {formatINR(new Decimal(calc.cgst).plus(calc.sgst).plus(calc.igst).toFixed(2))}</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xs font-bold uppercase opacity-80">Net Total</span>
              <span className={`text-xl font-extrabold tabular-nums ${theme.accentText}`}>₹ {formatINR(calc.total)}</span>
            </div>
            {isQuote ? (
              <div className="mt-2 flex items-end justify-between gap-2">
                <div className="flex-1">
                  <label className="mb-0.5 block font-mono text-[9.5px] uppercase opacity-70">Valid Until</label>
                  <input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className={`${inputCls(theme.isDark)} py-1.5`} />
                </div>
                <span className="pb-1.5 text-[11px] font-bold text-rose-400">Status: Pending</span>
              </div>
            ) : (
              <div className="mt-2 grid grid-cols-2 items-end gap-2">
                <div>
                  <label className="mb-0.5 block font-mono text-[9.5px] uppercase opacity-70">Received ₹</label>
                  <input
                    type="number"
                    step="0.01"
                    value={received}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setReceived(e.target.value)}
                    className={`${inputCls(theme.isDark)} no-spinners text-left font-bold tabular-nums`}
                  />
                </div>
                <div className="text-right">
                  <div className="font-mono text-[9.5px] uppercase opacity-70">Balance</div>
                  <div className="text-sm font-extrabold tabular-nums text-rose-400">
                    ₹ {formatINR(Decimal.max(0, new Decimal(calc.total).minus(received || 0)).toFixed(2))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Quick Save As Buttons: DC / Quotation / Order */}
          {!editingBillId && (
            <div className="grid grid-cols-3 gap-1.5">
              <button type="button" disabled={saving} onClick={() => void save('DELIVERY_CHALLAN')} className={`rounded-xl border py-1.5 text-[10px] font-bold cursor-pointer ${cardSurfaceCls(theme.isDark)}`}>Save DC</button>
              <button type="button" disabled={saving} onClick={() => void save('QUOTATION')} className={`rounded-xl border py-1.5 text-[10px] font-bold cursor-pointer ${cardSurfaceCls(theme.isDark)}`}>Quotation</button>
              <button type="button" disabled={saving} onClick={() => void save('SALES_ORDER')} className={`rounded-xl border py-1.5 text-[10px] font-bold cursor-pointer ${cardSurfaceCls(theme.isDark)}`}>Order</button>
            </div>
          )}

          {/* Cancel Order when editing */}
          {editingBillId && (
            showCancelBox ? (
              <div className="flex gap-1.5">
                <input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Cancellation reason..." className={`${inputCls(theme.isDark)} flex-1`} />
                <button type="button" disabled={saving || cancelReason.trim().length < 2} onClick={doCancelOrder} className="rounded-xl bg-rose-600 px-3 text-[11px] font-bold text-white cursor-pointer">Confirm</button>
              </div>
            ) : (
              <button type="button" onClick={() => setShowCancelBox(true)} className="w-full rounded-xl border border-rose-400/40 bg-rose-500/15 py-2 text-xs font-bold text-rose-300 cursor-pointer">
                Cancel Order
              </button>
            )
          )}

          <button
            type="button"
            disabled={saving}
            onClick={() => void save()}
            className="w-full rounded-2xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-3 text-sm font-extrabold text-[#28104F] shadow-md transition active:scale-[0.98] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving…' : editingBillId ? 'Save Changes' : isQuote ? 'Save Quotation' : 'Save Sales Bill'}
          </button>
        </div>
      )}
    </SheetShell>
    {quickProductOpen && (
      <MobileProductSheet
        company={company}
        initialName={itemSearch.trim()}
        theme={theme}
        onClose={() => setQuickProductOpen(false)}
        onSaved={(item) => {
          addItem(item);
          setQuickProductOpen(false);
        }}
      />
    )}
    {quickPartyOpen && (
      <MobilePartyFormSheet
        company={company}
        defaultCategory="BUYER"
        theme={theme}
        onClose={() => setQuickPartyOpen(false)}
        onSaved={(ledger) => {
          setPartyId(ledger.id);
          setPartySearch('');
          setQuickPartyOpen(false);
        }}
      />
    )}
    </>
  );
}

/* =========================================================
   2. QUICK PURCHASE & PURCHASE ORDER SHEET (Create + Edit + Cancel + PDF)
   ========================================================= */
export function MobileQuickPurchaseSheet({
  companyName,
  editingBillId,
  theme,
  onClose,
  onSaved,
}: {
  companyName: string;
  editingBillId?: string | null;
  theme: MobileSheetTheme;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const qc = useQueryClient();
  const company = qc.getQueryData<MeDto>(['me'])?.selectedCompany ?? 'ANGALAMMAN';
  const [docType, setDocType] = React.useState<'PURCHASE' | 'PURCHASE_ORDER' | 'PURCHASE_RETURN'>('PURCHASE');
  const [date, setDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [editingBillNumber, setEditingBillNumber] = React.useState('');
  const [creditCash, setCreditCash] = React.useState<'CREDIT' | 'CASH'>('CREDIT');
  const [partySearch, setPartySearch] = React.useState('');
  const [partyId, setPartyId] = React.useState('');
  const [supBillNo, setSupBillNo] = React.useState('');
  const [itemSearch, setItemSearch] = React.useState('');
  const [lines, setLines] = React.useState<
    { itemId: string; name: string; hsn: string; gstPercent: string; unitId: string; qty: string; rate: string; discountPct: string }[]
  >([]);
  const [freight, setFreight] = React.useState('0');
  const [otherCharges, setOtherCharges] = React.useState('0');
  const [showAddons, setShowAddons] = React.useState(false);
  const [paid, setPaid] = React.useState('0');
  const [showCancelBox, setShowCancelBox] = React.useState(false);
  const [cancelReason, setCancelReason] = React.useState('');
  const [quickProductOpen, setQuickProductOpen] = React.useState(false);
  const [quickPartyOpen, setQuickPartyOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [pdfBusy, setPdfBusy] = React.useState(false);
  const [pdfMsg, setPdfMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [savedBill, setSavedBill] = React.useState<{ id: string; billNumber: string; total: string; partyMobile?: string } | null>(null);

  const ledgersQ = useQuery({
    queryKey: ['ledgers', 'mobile-all', company],
    queryFn: () => apiFetch<{ items: LedgerDto[] }>('/ledgers?pageSize=500'),
  });
  const itemsQ = useQuery({
    queryKey: ['items', 'mobile-all', company],
    queryFn: () => apiFetch<{ items: ItemDto[] }>('/items?pageSize=500'),
  });

  React.useEffect(() => {
    if (!editingBillId) return;
    let alive = true;
    void apiFetch<BillDetailDto>(`/purchases/${editingBillId}`)
      .then((b) => {
        if (!alive) return;
        const dt =
          b.docType === 'PURCHASE_ORDER' || b.docType === 'PURCHASE_RETURN' ? b.docType : 'PURCHASE';
        setDocType(dt);
        setDate(b.date);
        setEditingBillNumber(b.billNumber);
        setPartyId(b.partyId);
        setCreditCash(b.creditCash);
        setSupBillNo(b.supplierBillNo ?? '');
        setFreight(b.freight || '0');
        setOtherCharges(b.otherCharges || '0');
        setPaid(b.received || '0');
        setLines(
          b.lines.map((l) => ({
            itemId: l.itemId,
            name: l.description,
            hsn: l.hsn,
            gstPercent: l.gstPercent,
            unitId: l.unitId,
            qty: String(Math.max(1, Math.round(Number(l.qty || 1)))),
            rate: l.rate,
            discountPct: l.discountPct || '0',
          })),
        );
      })
      .catch((e) => {
        if (alive) setErr(e instanceof Error ? e.message : 'Failed to load purchase');
      });
    return () => {
      alive = false;
    };
  }, [editingBillId]);

  const sortedLedgers = React.useMemo(
    () =>
      (ledgersQ.data?.items ?? [])
        .filter((l) => l.isActive && (l.category === 'SELLER' || l.category === 'BOTH' || l.id === partyId))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [ledgersQ.data, partyId],
  );
  const selectedParty = sortedLedgers.find((l) => l.id === partyId);
  const matchedParties = sortedLedgers
    .filter((l) => !partySearch.trim() || l.name.toLowerCase().includes(partySearch.trim().toLowerCase()))
    .slice(0, 8);
  const matchedItems = itemSearch.trim()
    ? (itemsQ.data?.items ?? [])
        .filter(
          (i) =>
            i.isActive &&
            (i.name.toLowerCase().includes(itemSearch.trim().toLowerCase()) ||
              i.code.toLowerCase().includes(itemSearch.trim().toLowerCase())),
        )
        .slice(0, 6)
    : [];

  function addPurchaseItem(it: ItemDto) {
    setLines((p) => [
      ...p,
      {
        itemId: it.id,
        name: it.name,
        hsn: it.hsn,
        gstPercent: it.gstPercent,
        unitId: it.unitId,
        qty: '1',
        rate: it.purchaseRate,
        discountPct: '0',
      },
    ]);
    setItemSearch('');
  }

  const calc = React.useMemo(() => {
    let taxable = new Decimal(0);
    let gst = new Decimal(0);
    for (const l of lines) {
      const gross = new Decimal(l.qty || 0).times(l.rate || 0);
      const net = gross.minus(gross.times(l.discountPct || 0).div(100));
      taxable = taxable.plus(net);
      gst = gst.plus(net.times(l.gstPercent || 0).div(100));
    }
    const extra = new Decimal(freight || 0).plus(otherCharges || 0);
    const total = taxable.plus(gst).plus(extra);
    return {
      taxable: taxable.toFixed(2),
      gst: gst.toFixed(2),
      total: total.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(2),
    };
  }, [lines, freight, otherCharges]);

  async function save() {
    setErr(null);
    if (!partyId) {
      setErr('Select a supplier.');
      return;
    }
    if (!lines.some((l) => Number(l.qty) > 0)) {
      setErr('Add at least one product.');
      return;
    }
    setSaving(true);
    try {
      const saved = await apiFetch<{ id: string; billNumber: string; total: string }>(
        editingBillId ? `/purchases/${editingBillId}` : '/purchases',
        {
          method: editingBillId ? 'PUT' : 'POST',
          body: JSON.stringify({
            docType,
            date,
            partyId,
            supplierBillNo: supBillNo.trim() || undefined,
            creditCash,
            freight: freight || '0',
            otherCharges: otherCharges || '0',
            received: docType === 'PURCHASE_ORDER' ? '0' : paid || '0',
            lines: lines
              .filter((l) => Number(l.qty) > 0)
              .map((l) => ({
                itemId: l.itemId,
                description: l.name,
                hsn: l.hsn,
                gstPercent: l.gstPercent,
                qty: l.qty,
                unitId: l.unitId,
                rate: l.rate,
                discountPct: Number(l.discountPct || 0).toFixed(2),
              })),
          }),
        },
      );
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['purchases'] }),
        qc.invalidateQueries({ queryKey: ['mobile-bill-detail'] }),
        qc.invalidateQueries({ queryKey: ['stock-summary'] }),
        qc.invalidateQueries({ queryKey: ['dashboard-tiles'] }),
        qc.invalidateQueries({ queryKey: ['ledgers'] }),
        qc.invalidateQueries({ queryKey: ['ledger-activity'] }),
        qc.invalidateQueries({ queryKey: ['past-bills'] }),
      ]);
      setSavedBill({ ...saved, partyMobile: selectedParty?.mobile });
      onSaved?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save purchase');
    } finally {
      setSaving(false);
    }
  }

  async function doCancelPurchase() {
    if (!editingBillId || cancelReason.trim().length < 2) return;
    setSaving(true);
    setErr(null);
    try {
      await apiFetch(`/purchases/${editingBillId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason.trim() }),
      });
      await qc.invalidateQueries();
      onSaved?.();
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Cancel failed');
      setSaving(false);
    }
  }

  return (
    <>
    <SheetShell
      title={editingBillId ? `Edit ${editingBillNumber || 'Purchase'}` : docType === 'PURCHASE_ORDER' ? 'New Purchase Order' : 'New Purchase Bill'}
      subtitle={companyName}
      onClose={onClose}
      theme={theme}
    >
      {savedBill ? (
        <div className="space-y-3 py-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <div className="text-base font-extrabold">Saved {savedBill.billNumber}</div>
          <div className="text-xl font-extrabold tabular-nums">₹ {formatINR(savedBill.total)}</div>
          {pdfMsg && (
            <div className={`rounded-xl px-3 py-1.5 text-[11px] font-medium ${theme.isDark ? 'bg-emerald-500/15 text-emerald-200' : 'bg-emerald-50 text-emerald-800 border border-emerald-200'}`}>
              {pdfMsg}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={pdfBusy}
              onClick={async () => {
                setPdfBusy(true);
                setPdfMsg(null);
                try {
                  const blob = await fetchBillPdfBlob(savedBill.id);
                  triggerBlobDownload(blob, `purchase-${savedBill.billNumber.replaceAll('/', '-')}.pdf`);
                  setPdfMsg('PDF downloaded cleanly!');
                } catch (ex) {
                  setPdfMsg(ex instanceof Error ? ex.message : 'PDF download failed');
                } finally {
                  setPdfBusy(false);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-xs font-bold text-white shadow-sm disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-4 w-4" /> {pdfBusy ? 'Please wait…' : 'Download PDF'}
            </button>
            <button
              type="button"
              disabled={pdfBusy}
              onClick={async () => {
                setPdfBusy(true);
                setPdfMsg(null);
                try {
                  const blob = await fetchBillPdfBlob(savedBill.id);
                  const outcome = await sharePdfBlobOrFallback({
                    blob,
                    filename: `purchase-${savedBill.billNumber.replaceAll('/', '-')}.pdf`,
                    title: `${companyName} — ${savedBill.billNumber}`,
                    text: `${companyName} — Purchase ${savedBill.billNumber} for ₹ ${formatINR(savedBill.total)}`,
                  });
                  if (outcome === 'shared') setPdfMsg('PDF shared!');
                  else if (outcome === 'downloaded') setPdfMsg('PDF downloaded — attach in WhatsApp or email!');
                } catch (ex) {
                  setPdfMsg(ex instanceof Error ? ex.message : 'Share failed');
                } finally {
                  setPdfBusy(false);
                }
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold disabled:opacity-60 cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
            >
              <Share2 className="h-4 w-4" /> Share PDF
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => openBillPdfInTab(savedBill.id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-[11px] font-bold cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
            >
              <Printer className="h-3.5 w-3.5" /> Open PDF
            </button>
            <a
              href={`https://wa.me/${waNumber(savedBill.partyMobile)}?text=${encodeURIComponent(
                `${companyName} — ${savedBill.billNumber} recorded for ₹ ${formatINR(savedBill.total)}.`,
              )}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-[11px] font-bold text-white"
            >
              <MessageSquare className="h-3.5 w-3.5" /> WhatsApp
            </a>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-2.5 text-xs font-bold text-[#28104F] cursor-pointer"
          >
            Done
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {err && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-[11px] font-medium text-rose-300">
              {err}
            </div>
          )}

          {/* DocType + Date */}
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'PURCHASE', label: 'Purchase' },
                { id: 'PURCHASE_ORDER', label: 'Pur. Order' },
                { id: 'PURCHASE_RETURN', label: 'Return' },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setDocType(d.id)}
                className={`rounded-xl py-1.5 text-[10.5px] font-bold cursor-pointer ${
                  docType === d.id
                    ? 'bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] text-[#28104F] shadow-sm'
                    : 'bg-current/10 opacity-75'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={`${inputCls(theme.isDark)} py-1.5`}
            />
            <input
              value={supBillNo}
              onChange={(e) => setSupBillNo(e.target.value)}
              placeholder="Sup. Bill No"
              className={`${inputCls(theme.isDark)} py-1.5`}
            />
            <div className="grid grid-cols-2 gap-1">
              {(['CREDIT', 'CASH'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCreditCash(m)}
                  className={`rounded-xl text-[10px] font-bold cursor-pointer ${
                    creditCash === m ? (m === 'CASH' ? 'bg-emerald-500 text-white' : 'bg-primary text-white') : 'bg-current/10 opacity-75'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Searchable Supplier + New */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-75">Supplier</label>
              <button
                type="button"
                onClick={() => setQuickPartyOpen(true)}
                className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#E1C07B] cursor-pointer"
              >
                <Plus className="h-3 w-3" /> New Supplier
              </button>
            </div>
            <input
              value={selectedParty ? selectedParty.name : partySearch}
              onChange={(e) => {
                setPartyId('');
                setPartySearch(e.target.value);
              }}
              placeholder="Search supplier..."
              className={inputCls(theme.isDark)}
            />
            {!selectedParty && matchedParties.length > 0 && (
              <div className={`max-h-28 overflow-y-auto mobile-scroll rounded-xl border ${cardSurfaceCls(theme.isDark)}`}>
                {matchedParties.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      setPartyId(l.id);
                      setPartySearch('');
                    }}
                    className="flex w-full items-center justify-between border-b border-current/10 px-3 py-1.5 text-left text-[11px] last:border-0 hover:bg-current/10 cursor-pointer"
                  >
                    <span className="truncate font-semibold">{l.name}</span>
                    <span className="ml-2 shrink-0 text-[9px] uppercase opacity-65">
                      {l.category === 'BOTH' ? 'Both' : l.city ?? 'Supplier'}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Search + Inline Create */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-75">Add Raw Material / Product</label>
              <button
                type="button"
                onClick={() => setQuickProductOpen(true)}
                className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#E1C07B] cursor-pointer"
              >
                <Plus className="h-3 w-3" /> New Product
              </button>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-55" />
              <input
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder="Type product code or name..."
                className={`${inputCls(theme.isDark)} pl-8`}
              />
            </div>
            {(matchedItems.length > 0 || itemSearch.trim().length > 0) && (
              <div className={`max-h-32 overflow-y-auto mobile-scroll rounded-xl border ${cardSurfaceCls(theme.isDark)}`}>
                {matchedItems.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => addPurchaseItem(it)}
                    className="flex w-full items-center justify-between border-b border-current/10 px-3 py-1.5 text-left text-[11px] last:border-0 hover:bg-current/10 cursor-pointer"
                  >
                    <span className="truncate font-semibold">
                      <b className="mr-1 font-mono">{it.code}</b>
                      {it.name}
                    </span>
                    <span className="ml-2 shrink-0 font-bold tabular-nums">₹{it.purchaseRate}</span>
                  </button>
                ))}
                {itemSearch.trim().length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuickProductOpen(true)}
                    className="flex w-full items-center justify-center gap-1 border-t border-current/10 px-3 py-1.5 text-[11px] font-bold text-[#E1C07B] hover:bg-current/10 cursor-pointer"
                  >
                    <Plus className="h-3 w-3" /> Create Product &quot;{itemSearch.trim()}&quot;
                  </button>
                )}
              </div>
            )}
          </div>

          {lines.map((l, idx) => (
            <div key={`${l.itemId}-${idx}`} className={`rounded-xl border p-2.5 ${cardSurfaceCls(theme.isDark)}`}>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-bold">{l.name}</div>
                  <div className="font-mono text-[9px] opacity-65">HSN {l.hsn} · GST {l.gstPercent}%</div>
                </div>
                <button type="button" onClick={() => setLines((p) => p.filter((_, i) => i !== idx))} className="text-rose-400 cursor-pointer">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <div>
                  <span className="mb-0.5 block font-mono text-[8.5px] uppercase opacity-65">Qty</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={l.qty}
                    onChange={(e) => setLines((p) => p.map((r, i) => (i === idx ? { ...r, qty: e.target.value.replace(/\D/g, '') } : r)))}
                    className={`${inputCls(theme.isDark)} no-spinners text-right tabular-nums`}
                  />
                </div>
                <div>
                  <span className="mb-0.5 block font-mono text-[8.5px] uppercase opacity-65">Rate ₹</span>
                  <input
                    type="number"
                    step="0.01"
                    value={l.rate}
                    onChange={(e) => setLines((p) => p.map((r, i) => (i === idx ? { ...r, rate: e.target.value } : r)))}
                    className={`${inputCls(theme.isDark)} no-spinners text-right tabular-nums`}
                  />
                </div>
                <div>
                  <span className="mb-0.5 block font-mono text-[8.5px] uppercase opacity-65">Dis %</span>
                  <input
                    type="number"
                    step="0.01"
                    value={l.discountPct}
                    onChange={(e) => setLines((p) => p.map((r, i) => (i === idx ? { ...r, discountPct: e.target.value } : r)))}
                    className={`${inputCls(theme.isDark)} no-spinners text-right tabular-nums`}
                  />
                </div>
              </div>
            </div>
          ))}

          {/* Freight / Other Charges toggle */}
          <button
            type="button"
            onClick={() => setShowAddons((s) => !s)}
            className={`inline-flex w-full items-center justify-center gap-1 rounded-xl border py-1.5 text-[10.5px] font-bold cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
          >
            <Truck className="h-3 w-3" /> {showAddons ? 'Hide Freight & Charges' : 'Freight / Other Charges'}
          </button>
          {showAddons && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-0.5 block font-mono text-[9px] opacity-70">Freight ₹</label>
                <input type="number" step="0.01" value={freight} onChange={(e) => setFreight(e.target.value)} className={inputCls(theme.isDark)} />
              </div>
              <div>
                <label className="mb-0.5 block font-mono text-[9px] opacity-70">Other Charges ₹</label>
                <input type="number" step="0.01" value={otherCharges} onChange={(e) => setOtherCharges(e.target.value)} className={inputCls(theme.isDark)} />
              </div>
            </div>
          )}

          <div className={`rounded-2xl border p-3 ${cardSurfaceCls(theme.isDark)}`}>
            <div className="flex items-center justify-between text-[10.5px] opacity-80">
              <span>Taxable: ₹ {formatINR(calc.taxable)}</span>
              <span>GST: ₹ {formatINR(calc.gst)}</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="text-xs font-bold uppercase opacity-80">Net Total</span>
              <span className={`text-lg font-extrabold tabular-nums ${theme.accentText}`}>
                ₹ {formatINR(calc.total)}
              </span>
            </div>
            {docType !== 'PURCHASE_ORDER' && (
              <div className="mt-2 grid grid-cols-2 items-end gap-2">
                <div>
                  <label className="mb-0.5 block font-mono text-[9.5px] uppercase opacity-70">Amount Paid ₹</label>
                  <input
                    type="number"
                    step="0.01"
                    value={paid}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setPaid(e.target.value)}
                    className={`${inputCls(theme.isDark)} no-spinners text-right font-bold tabular-nums`}
                  />
                </div>
                <div className="text-right">
                  <div className="font-mono text-[9.5px] uppercase opacity-70">Balance</div>
                  <div className="text-sm font-extrabold tabular-nums text-rose-400">
                    ₹ {formatINR(Decimal.max(0, new Decimal(calc.total).minus(paid || 0)).toFixed(2))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {editingBillId && (
            showCancelBox ? (
              <div className="flex gap-1.5">
                <input
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Cancellation reason..."
                  className={`${inputCls(theme.isDark)} flex-1`}
                />
                <button
                  type="button"
                  disabled={saving || cancelReason.trim().length < 2}
                  onClick={doCancelPurchase}
                  className="rounded-xl bg-rose-600 px-3 text-[11px] font-bold text-white cursor-pointer"
                >
                  Confirm
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowCancelBox(true)}
                className="w-full rounded-xl border border-rose-400/40 bg-rose-500/15 py-2 text-xs font-bold text-rose-300 cursor-pointer"
              >
                Cancel Purchase
              </button>
            )
          )}

          <button
            type="button"
            disabled={saving}
            onClick={save}
            className="w-full rounded-2xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-3 text-sm font-extrabold text-[#28104F] shadow-md disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving…' : editingBillId ? 'Save Changes' : docType === 'PURCHASE_ORDER' ? 'Save Purchase Order' : 'Save Purchase'}
          </button>
        </div>
      )}
    </SheetShell>
    {quickProductOpen && (
      <MobileProductSheet
        company={company}
        initialName={itemSearch.trim()}
        theme={theme}
        onClose={() => setQuickProductOpen(false)}
        onSaved={(item) => {
          addPurchaseItem(item);
          setQuickProductOpen(false);
        }}
      />
    )}
    {quickPartyOpen && (
      <MobilePartyFormSheet
        company={company}
        defaultCategory="SELLER"
        theme={theme}
        onClose={() => setQuickPartyOpen(false)}
        onSaved={(ledger) => {
          setPartyId(ledger.id);
          setPartySearch('');
          setQuickPartyOpen(false);
        }}
      />
    )}
    </>
  );
}

/* =========================================================
   3. BILL DETAIL SHEET (Collect Payment / Convert Quote / PDF / WhatsApp)
   ========================================================= */
export function MobileBillDetailSheet({
  billId,
  docType,
  companyName,
  theme,
  onClose,
  onEdit,
}: {
  billId: string;
  docType: string;
  companyName: string;
  theme: MobileSheetTheme;
  onClose: () => void;
  onEdit?: (billId: string, docType: string) => void;
}) {
  const qc = useQueryClient();
  const company = qc.getQueryData<MeDto>(['me'])?.selectedCompany ?? 'ANGALAMMAN';
  const defaultSaleDocType = company === 'BHAGAVATHI' ? 'SALE_HARDWARE' : 'SALE_GST';
  const isPurchase = (PURCHASE_DOC_TYPES as readonly string[]).includes(docType);
  const endpoint = isPurchase ? `/purchases/${billId}` : `/sales/${billId}`;
  const q = useQuery({
    queryKey: ['mobile-bill-detail', billId, isPurchase],
    queryFn: () => apiFetch<BillDetailDto>(endpoint),
  });

  const [collectVal, setCollectVal] = React.useState('');
  const [lostReason, setLostReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [pdfBusy, setPdfBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  const b = q.data;
  const isQuote = b ? isQuotationDocType(b.docType) : false;
  const isPendingQuote = isQuote && b?.status !== 'CANCELLED' && (b?.quotationStatus ?? 'PENDING') === 'PENDING';
  const isConvertibleOrder =
    !!b &&
    !isPurchase &&
    (b.docType === 'SALES_ORDER' || b.docType === 'DELIVERY_CHALLAN') &&
    b.status !== 'CANCELLED' &&
    !b.convertedBillId;
  const pendingNum = b ? Number(b.pendingAmount) : 0;

  React.useEffect(() => {
    if (b && !collectVal) setCollectVal(isPendingQuote ? b.total : b.pendingAmount);
  }, [b, isPendingQuote, collectVal]);

  async function collectPayment(markFull: boolean) {
    if (!b) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const add = markFull ? new Decimal(b.pendingAmount) : new Decimal(collectVal || 0);
      const nextReceived = Decimal.min(new Decimal(b.total), new Decimal(b.received).plus(add)).toFixed(2);
      await apiFetch(endpoint, {
        method: 'PUT',
        body: JSON.stringify({
          docType: b.docType,
          date: b.date,
          partyId: b.partyId,
          shipToId: b.shipToId,
          counter: b.counter,
          saleType: b.saleType,
          creditCash: b.creditCash,
          freight: b.freight,
          otherCharges: b.otherCharges,
          received: nextReceived,
          transport: b.transport,
          lines: b.lines.map((l) => ({
            itemId: l.itemId,
            description: l.description,
            hsn: l.hsn,
            gstPercent: l.gstPercent,
            qty: l.qty,
            unitId: l.unitId,
            rate: l.rate,
            discountPct: l.discountPct,
            discountAmt: l.discountAmt,
          })),
        }),
      });
      setMsg(markFull ? 'Marked as fully Paid!' : 'Payment recorded!');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['mobile-bill-detail', billId] }),
        qc.invalidateQueries({ queryKey: ['sales'] }),
        qc.invalidateQueries({ queryKey: ['purchases'] }),
        qc.invalidateQueries({ queryKey: ['dashboard-tiles'] }),
        qc.invalidateQueries({ queryKey: ['stock-summary'] }),
        qc.invalidateQueries({ queryKey: ['ledgers'] }),
        qc.invalidateQueries({ queryKey: ['ledger-activity'] }),
        qc.invalidateQueries({ queryKey: ['past-bills'] }),
      ]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Update failed');
    } finally {
      setBusy(false);
    }
  }

  async function convertToSale() {
    if (!b) return;
    setBusy(true);
    setErr(null);
    try {
      await apiFetch('/sales', {
        method: 'POST',
        body: JSON.stringify({
          docType: defaultSaleDocType,
          date: new Date().toISOString().slice(0, 10),
          partyId: b.partyId,
          shipToId: b.shipToId,
          counter: 'Mobile',
          saleType: b.saleType,
          creditCash: b.creditCash,
          freight: b.freight,
          otherCharges: b.otherCharges,
          received: collectVal || '0',
          convertedFromId: b.id,
          lines: b.lines.map((l) => ({
            itemId: l.itemId,
            description: l.description,
            hsn: l.hsn,
            gstPercent: l.gstPercent,
            qty: l.qty,
            unitId: l.unitId,
            rate: l.rate,
            discountPct: l.discountPct,
            discountAmt: l.discountAmt,
          })),
        }),
      });
      setMsg('Converted to Sales Invoice!');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['mobile-bill-detail', billId] }),
        qc.invalidateQueries({ queryKey: ['sales'] }),
        qc.invalidateQueries({ queryKey: ['purchases'] }),
        qc.invalidateQueries({ queryKey: ['dashboard-tiles'] }),
        qc.invalidateQueries({ queryKey: ['stock-summary'] }),
        qc.invalidateQueries({ queryKey: ['ledgers'] }),
        qc.invalidateQueries({ queryKey: ['ledger-activity'] }),
        qc.invalidateQueries({ queryKey: ['past-bills'] }),
      ]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Conversion failed');
    } finally {
      setBusy(false);
    }
  }

  async function markLost() {
    if (!b) return;
    setBusy(true);
    setErr(null);
    try {
      await apiFetch(`/sales/${b.id}/mark-lost`, {
        method: 'POST',
        body: JSON.stringify({ reason: lostReason.trim() || undefined }),
      });
      setMsg('Marked as Lost.');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['mobile-bill-detail', billId] }),
        qc.invalidateQueries({ queryKey: ['sales'] }),
        qc.invalidateQueries({ queryKey: ['purchases'] }),
        qc.invalidateQueries({ queryKey: ['dashboard-tiles'] }),
        qc.invalidateQueries({ queryKey: ['stock-summary'] }),
        qc.invalidateQueries({ queryKey: ['ledgers'] }),
        qc.invalidateQueries({ queryKey: ['ledger-activity'] }),
        qc.invalidateQueries({ queryKey: ['past-bills'] }),
      ]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetShell
      title={b ? `${b.billNumber}` : 'Bill Details'}
      subtitle={b ? `${b.docType.replaceAll('_', ' ')} · ${formatDate(b.date)}` : undefined}
      onClose={onClose}
      theme={theme}
    >
      {q.isLoading && <div className="py-8 text-center text-xs opacity-75">Loading bill…</div>}
      {b && (
        <div className="space-y-3">
          {msg && <div className="rounded-xl bg-emerald-500/20 px-3 py-2 text-[11px] font-bold text-emerald-300">{msg}</div>}
          {err && <div className="rounded-xl bg-rose-500/20 px-3 py-2 text-[11px] font-bold text-rose-300">{err}</div>}

          <div className={`rounded-2xl border p-3 ${cardSurfaceCls(theme.isDark)}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-extrabold">{b.partyName}</div>
                <div className="text-[10.5px] opacity-70">{b.creditCash} · {b.party?.city ?? 'Salem'}</div>
              </div>
              <span
                className={`shrink-0 text-[11px] font-extrabold ${
                  isQuote
                    ? b.quotationStatus === 'CONVERTED'
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                    : pendingNum > 0
                      ? 'text-rose-400'
                      : 'text-emerald-400'
                }`}
              >
                {isQuote ? b.quotationStatus ?? 'PENDING' : pendingNum > 0 ? 'Pending' : 'Paid'}
              </span>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 border-t border-current/10 pt-2 text-center">
              <div>
                <div className="text-[9px] uppercase opacity-65">Total</div>
                <div className="text-xs font-extrabold tabular-nums">₹ {formatINR(b.total)}</div>
              </div>
              <div>
                <div className="text-[9px] uppercase opacity-65">{isPurchase ? 'Paid' : 'Received'}</div>
                <div className="text-xs font-extrabold tabular-nums text-emerald-400">
                  {isQuote ? '—' : `₹ ${formatINR(b.received)}`}
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase opacity-65">Pending</div>
                <div className="text-xs font-extrabold tabular-nums text-rose-400">
                  {isQuote ? '—' : `₹ ${formatINR(b.pendingAmount)}`}
                </div>
              </div>
            </div>
          </div>

          {/* Line items */}
          <div className={`divide-y divide-current/10 rounded-2xl border ${cardSurfaceCls(theme.isDark)}`}>
            {b.lines.map((l, idx) => (
              <div key={`${l.itemId}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]">
                <div className="min-w-0">
                  <div className="truncate font-semibold">{l.description}</div>
                  <div className="opacity-65 tabular-nums">
                    {Math.round(Number(l.qty))} {l.unit} × ₹{l.rate}
                    {Number(l.discountAmt) > 0 ? ` · Dis ₹${l.discountAmt}` : ''}
                  </div>
                </div>
                <div className="shrink-0 font-bold tabular-nums">₹ {formatINR(l.amount)}</div>
              </div>
            ))}
          </div>

          {/* Collect payment for pending sales or purchases */}
          {!isQuote && pendingNum > 0 && (
            <div className={`space-y-2 rounded-2xl border p-3 ${cardSurfaceCls(theme.isDark)}`}>
              <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-75">
                {isPurchase ? 'Record Supplier Payment' : 'Collect Payment'}
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  step="0.01"
                  value={collectVal}
                  onChange={(e) => setCollectVal(e.target.value)}
                  className={`${inputCls(theme.isDark)} flex-1 text-right font-bold tabular-nums`}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => collectPayment(false)}
                  className="rounded-xl bg-primary px-3 py-2 text-[11px] font-bold text-white cursor-pointer"
                >
                  Save
                </button>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => collectPayment(true)}
                className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Mark Full ₹ {formatINR(b.pendingAmount)} Paid
              </button>
            </div>
          )}

          {/* Already Converted Banner */}
          {b.convertedBillId && (
            <div className="rounded-xl bg-emerald-500/20 px-3 py-2 text-[11px] font-bold text-emerald-300">
              Converted to Sales Invoice
            </div>
          )}

          {/* Convert / Lost for pending quotation or Sales Order / Challan */}
          {(isPendingQuote || isConvertibleOrder) && (
            <div className={`space-y-2 rounded-2xl border p-3 ${cardSurfaceCls(theme.isDark)}`}>
              <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-75">
                {isPendingQuote ? 'Quotation Actions' : `${b.docType.replaceAll('_', ' ')} Actions`}
              </div>
              <input
                type="number"
                step="0.01"
                value={collectVal}
                onChange={(e) => setCollectVal(e.target.value)}
                placeholder="Received amount (for new sale)"
                className={`${inputCls(theme.isDark)} text-right tabular-nums`}
              />
              <button
                type="button"
                disabled={busy}
                onClick={convertToSale}
                className="w-full rounded-xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-2 text-xs font-extrabold text-[#28104F] cursor-pointer"
              >
                Convert to Sales Invoice
              </button>
              {isPendingQuote && (
                <div className="flex gap-2 pt-1">
                  <input
                    value={lostReason}
                    onChange={(e) => setLostReason(e.target.value)}
                    placeholder="Optional lost reason"
                    className={`${inputCls(theme.isDark)} flex-1`}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={markLost}
                    className="rounded-xl bg-rose-600 px-3 py-2 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Lost
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Share, PDF & Edit actions */}
          {b.status !== 'CANCELLED' && (!isQuote || isPendingQuote) && !b.convertedBillId && onEdit && (
            <button
              type="button"
              onClick={() => onEdit(b.id, b.docType)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5" />{' '}
              {b.docType.includes('ORDER') || b.docType === 'DELIVERY_CHALLAN'
                ? 'Edit Order / Challan'
                : isPurchase
                  ? 'Edit Purchase'
                  : 'Edit Bill'}
            </button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={pdfBusy}
              onClick={async () => {
                setPdfBusy(true);
                setMsg(null);
                setErr(null);
                try {
                  const blob = await fetchBillPdfBlob(b.id);
                  triggerBlobDownload(blob, `bill-${b.billNumber.replaceAll('/', '-')}.pdf`);
                  setMsg('PDF downloaded cleanly!');
                } catch (ex) {
                  setErr(ex instanceof Error ? ex.message : 'PDF download failed');
                } finally {
                  setPdfBusy(false);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-2.5 text-xs font-extrabold text-[#28104F] shadow-sm disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-4 w-4" /> {pdfBusy ? 'Preparing…' : 'Download PDF'}
            </button>
            <button
              type="button"
              disabled={pdfBusy}
              onClick={async () => {
                setPdfBusy(true);
                setMsg(null);
                setErr(null);
                try {
                  const blob = await fetchBillPdfBlob(b.id);
                  const outcome = await sharePdfBlobOrFallback({
                    blob,
                    filename: `bill-${b.billNumber.replaceAll('/', '-')}.pdf`,
                    title: `${companyName} — Bill ${b.billNumber}`,
                    text: `${companyName} — Bill ${b.billNumber} (${formatDate(b.date)}) for ₹ ${formatINR(b.total)}`,
                  });
                  if (outcome === 'shared') setMsg('PDF shared!');
                  else if (outcome === 'downloaded') setMsg('PDF downloaded — attach it in WhatsApp or Gmail!');
                } catch (ex) {
                  setErr(ex instanceof Error ? ex.message : 'Share failed');
                } finally {
                  setPdfBusy(false);
                }
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2.5 text-xs font-bold disabled:opacity-60 cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
            >
              <Share2 className="h-4 w-4" /> Share PDF
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => openBillPdfInTab(b.id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border py-2 text-[11px] font-bold cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
            >
              <Printer className="h-3.5 w-3.5" /> Open PDF
            </button>
            <a
              href={`https://wa.me/${waNumber(b.party?.mobile)}?text=${encodeURIComponent(
                `${companyName}\nBill: ${b.billNumber} (${formatDate(b.date)})\nTotal: ₹ ${formatINR(b.total)}${
                  pendingNum > 0 ? `\nPending Due: ₹ ${formatINR(b.pendingAmount)}` : '\nStatus: Paid'
                }`,
              )}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-[11px] font-bold text-white"
            >
              <MessageSquare className="h-3.5 w-3.5" /> WhatsApp
            </a>
          </div>
        </div>
      )}
    </SheetShell>
  );
}

/* =========================================================
   4. STOCK LEDGER & QUICK ADJUST SHEET
   ========================================================= */
export function MobileStockLedgerSheet({
  item,
  theme,
  onClose,
  onEditProduct,
}: {
  item: MobileStockRow;
  theme: MobileSheetTheme;
  onClose: () => void;
  onEditProduct?: (itemId: string) => void;
}) {
  const qc = useQueryClient();
  const [adjMode, setAdjMode] = React.useState<'ADD' | 'DEDUCT'>('ADD');
  const [adjQty, setAdjQty] = React.useState('');
  const [adjNote, setAdjNote] = React.useState('Mobile stock update');
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState<string | null>(null);

  const ledgerQ = useQuery({
    queryKey: ['item-stock-ledger', item.id],
    queryFn: () =>
      apiFetch<{
        item: { code: string; name: string; unit: string };
        rows: { id: string; date: string; sourceType: string; qty: string; rate: string; balance: string; note: string | null }[];
        currentStock: string;
      }>(`/stock/items/${item.id}/ledger`),
  });

  async function saveAdj(e: React.FormEvent) {
    e.preventDefault();
    const n = Math.abs(Math.round(Number(adjQty || 0)));
    if (!n) return;
    setBusy(true);
    setMsg(null);
    try {
      await apiFetch('/stock/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          itemId: item.id,
          date: new Date().toISOString().slice(0, 10),
          qty: adjMode === 'DEDUCT' ? `-${n}` : `${n}`,
          note: adjNote.trim() || 'Mobile stock adjustment',
        }),
      });
      setAdjQty('');
      setMsg(`${adjMode === 'ADD' ? 'Added' : 'Deducted'} ${n} ${item.unit}!`);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['item-stock-ledger', item.id] }),
        qc.invalidateQueries({ queryKey: ['stock-summary'] }),
        qc.invalidateQueries({ queryKey: ['dashboard-tiles'] }),
      ]);
    } finally {
      setBusy(false);
    }
  }

  const liveQty = Math.round(Number(ledgerQ.data?.currentStock ?? item.qty));
  return (
    <SheetShell
      title={item.name}
      subtitle={item.code}
      onClose={onClose}
      theme={theme}
    >
      <div className="space-y-3">
        {/* Prominent Remaining Stock Banner */}
        <div
          className={`flex items-center justify-between rounded-2xl border px-3.5 py-2.5 ${
            liveQty <= 0
              ? 'border-rose-400/50 bg-rose-500/20 text-rose-100'
              : theme.isDark
                ? 'border-[#E1C07B]/50 bg-[#E1C07B]/15 text-[#F6E082]'
                : 'border-emerald-300 bg-emerald-50 text-emerald-800'
          }`}
        >
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider opacity-90">
            Remaining Stock
          </span>
          <span className="text-lg font-extrabold tabular-nums">
            {liveQty} <span className="text-xs font-bold">{item.unit}</span>
          </span>
        </div>

        {onEditProduct && (
          <button
            type="button"
            onClick={() => onEditProduct(item.id)}
            className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
          >
            <Pencil className="h-3.5 w-3.5" /> Edit Product Details &amp; Rates
          </button>
        )}
        {msg && <div className="rounded-xl bg-emerald-500/20 px-3 py-2 text-[11px] font-bold text-emerald-300">{msg}</div>}

        <form onSubmit={saveAdj} className={`space-y-2 rounded-2xl border p-3 ${cardSurfaceCls(theme.isDark)}`}>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setAdjMode('ADD')}
              className={`inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold cursor-pointer ${
                adjMode === 'ADD' ? 'bg-emerald-600 text-white' : 'bg-current/10 opacity-75'
              }`}
            >
              <Plus className="h-3.5 w-3.5" /> Add Stock
            </button>
            <button
              type="button"
              onClick={() => setAdjMode('DEDUCT')}
              className={`inline-flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold cursor-pointer ${
                adjMode === 'DEDUCT' ? 'bg-rose-600 text-white' : 'bg-current/10 opacity-75'
              }`}
            >
              <Minus className="h-3.5 w-3.5" /> Deduct
            </button>
          </div>
          <div className="grid grid-cols-[96px_1fr] gap-2">
            <input
              type="number"
              inputMode="numeric"
              min="1"
              value={adjQty}
              onChange={(e) => setAdjQty(e.target.value.replace(/\D/g, ''))}
              placeholder={`Qty (${item.unit})`}
              className={`${inputCls(theme.isDark)} min-w-0 text-right font-bold tabular-nums`}
            />
            <input
              value={adjNote}
              onChange={(e) => setAdjNote(e.target.value)}
              placeholder="Reason"
              className={`${inputCls(theme.isDark)} min-w-0`}
            />
          </div>
          <button
            type="submit"
            disabled={busy || !adjQty}
            className="w-full rounded-xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-2 text-xs font-extrabold text-[#28104F] disabled:opacity-50 cursor-pointer"
          >
            {busy ? 'Updating…' : 'Save Stock Adjustment'}
          </button>
        </form>

        <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-70">
          Stock Movements
        </div>
        <div className={`divide-y divide-current/10 rounded-2xl border ${cardSurfaceCls(theme.isDark)}`}>
          {(ledgerQ.data?.rows ?? []).slice().reverse().map((r) => {
            const qNum = Number(r.qty);
            return (
              <div key={r.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]">
                <div className="min-w-0">
                  <div className="font-semibold">{r.sourceType.replaceAll('_', ' ')}</div>
                  <div className="truncate text-[10px] opacity-65">
                    {formatDate(r.date)} · {r.note ?? '—'}
                  </div>
                </div>
                <div className="shrink-0 text-right tabular-nums">
                  <div className={`font-extrabold ${qNum >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {qNum >= 0 ? `+${Math.round(qNum)}` : Math.round(qNum)}
                  </div>
                  <div className="text-[9.5px] opacity-65">Bal {Math.round(Number(r.balance))}</div>
                </div>
              </div>
            );
          })}
          {!ledgerQ.isLoading && !(ledgerQ.data?.rows ?? []).length && (
            <div className="py-5 text-center text-xs opacity-65">No movements yet.</div>
          )}
        </div>
      </div>
    </SheetShell>
  );
}

/* =========================================================
   5. PARTY ACTIVITY SHEET (Statement PDF, WhatsApp Reminder, Bills)
   ========================================================= */
export function MobilePartyActivitySheet({
  partyId,
  companyName,
  theme,
  onClose,
  onOpenBill,
  onEditParty,
}: {
  partyId: string;
  companyName: string;
  theme: MobileSheetTheme;
  onClose: () => void;
  onOpenBill: (billId: string, docType: string) => void;
  onEditParty?: (ledger: LedgerDto) => void;
}) {
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');

  const q = useQuery({
    queryKey: ['ledger-activity', partyId, from, to],
    queryFn: () => {
      const p = new URLSearchParams();
      if (from) p.set('from', from);
      if (to) p.set('to', to);
      const s = p.toString();
      return apiFetch<{
        ledger: LedgerDto;
        bills: { id: string; docType: string; billNumber: string; date: string; total: string; pendingAmount: string; paymentStatus: 'OUTSTANDING' | 'PAID'; itemSummary: string }[];
        itemsSummary: { itemId: string; code: string; name: string; unit: string; direction: 'SALE' | 'PURCHASE'; totalQty: string; totalAmount: string }[];
      }>(`/ledgers/${partyId}/activity${s ? `?${s}` : ''}`);
    },
  });

  const ledger = q.data?.ledger;
  const bills = q.data?.bills ?? [];
  const totalPending = bills.reduce((s, b) => s.plus(b.pendingAmount || 0), new Decimal(0));

  async function openStatement() {
    const p = new URLSearchParams();
    if (from) p.set('from', from);
    if (to) p.set('to', to);
    const s = p.toString();
    const res = await fetch(`/api/v1/ledgers/${partyId}/statement-pdf${s ? `?${s}` : ''}`, { credentials: 'include' });
    const blob = await res.blob();
    window.open(URL.createObjectURL(blob), '_blank');
  }

  return (
    <SheetShell
      title={ledger?.name ?? 'Party Ledger'}
      subtitle={ledger ? `${ledger.category === 'BUYER' ? 'Customer' : 'Supplier'} · ${ledger.mobile}` : undefined}
      onClose={onClose}
      theme={theme}
    >
      {q.isLoading && <div className="py-8 text-center text-xs opacity-75">Loading ledger…</div>}
      {ledger && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <a
              href={`tel:${ledger.mobile}`}
              className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-[11px] font-bold ${cardSurfaceCls(theme.isDark)}`}
            >
              <Phone className="h-3.5 w-3.5" /> Call
            </a>
            <a
              href={`https://wa.me/${waNumber(ledger.mobile)}?text=${encodeURIComponent(
                `Hello ${ledger.name},\nFriendly reminder from ${companyName}. Current pending balance: ₹ ${formatINR(totalPending.toFixed(2))}. Please arrange payment at your convenience.`,
              )}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 py-2 text-[11px] font-bold text-white"
            >
              <MessageSquare className="h-3.5 w-3.5" /> Remind
            </a>
            <button
              type="button"
              onClick={openStatement}
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-2 text-[11px] font-bold text-[#28104F] cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" /> Statement
            </button>
          </div>
          {onEditParty && (
            <button
              type="button"
              onClick={() => onEditParty(ledger)}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-xl border py-2 text-[11px] font-bold cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
            >
              <Pencil className="h-3.5 w-3.5" /> Edit Party Details
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls(theme.isDark)} />
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls(theme.isDark)} />
          </div>

          <div className={`grid grid-cols-2 gap-2 rounded-2xl border p-3 ${cardSurfaceCls(theme.isDark)}`}>
            <div>
              <div className="text-[9.5px] uppercase opacity-65">Total Bills</div>
              <div className="text-base font-extrabold">{bills.length}</div>
            </div>
            <div className="text-right">
              <div className="text-[9.5px] uppercase opacity-65">Pending Due</div>
              <div className={`text-base font-extrabold tabular-nums ${totalPending.gt(0) ? 'text-rose-400' : 'text-emerald-400'}`}>
                ₹ {formatINR(totalPending.toFixed(2))}
              </div>
            </div>
          </div>

          <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-70">
            Transactions (tap to open)
          </div>
          <div className="space-y-2">
            {bills.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => onOpenBill(b.id, b.docType)}
                className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
              >
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-bold">{b.billNumber}</div>
                  <div className="truncate text-[10px] opacity-65">{formatDate(b.date)} · {b.itemSummary}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-xs font-extrabold tabular-nums">₹ {formatINR(b.total)}</div>
                  <div className={`text-[10px] font-bold ${b.paymentStatus === 'OUTSTANDING' ? 'text-rose-400' : 'text-emerald-400'}`}>
                    {b.paymentStatus === 'OUTSTANDING' ? `Due ₹${formatINR(b.pendingAmount)}` : 'Paid'}
                  </div>
                </div>
              </button>
            ))}
            {!bills.length && <div className="py-5 text-center text-xs opacity-65">No bills in range.</div>}
          </div>
        </div>
      )}
    </SheetShell>
  );
}

/* =========================================================
   6. REPORTS SHEET (All 6 Reports + PDF & Excel Download)
   ========================================================= */
const REPORT_TABS = [
  { id: 'all-series', label: 'All Series' },
  { id: 'taxwise-sales', label: 'TaxWise' },
  { id: 'hsn-summary', label: 'HSN' },
  { id: 'sales-register', label: 'Sales Reg' },
  { id: 'purchase-register', label: 'Purch Reg' },
  { id: 'day-book', label: 'Day Book' },
] as const;

export function MobileReportsSheet({
  company,
  theme,
  onClose,
  onOpenBill,
}: {
  company?: string;
  theme: MobileSheetTheme;
  onClose: () => void;
  onOpenBill?: (billId: string, docType: string) => void;
}) {
  const qc = useQueryClient();
  const co = company ?? qc.getQueryData<MeDto>(['me'])?.selectedCompany ?? 'ANGALAMMAN';

  const [rt, setRt] = React.useState<(typeof REPORT_TABS)[number]['id']>('all-series');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [partyId, setPartyId] = React.useState('');
  const [partySearch, setPartySearch] = React.useState('');
  const [searchText, setSearchText] = React.useState('');
  const [statusFilter, setStatusFilter] = React.useState<'ALL' | 'Paid' | 'Pending'>('ALL');
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [pdfBusy, setPdfBusy] = React.useState(false);
  const [pdfMsg, setPdfMsg] = React.useState<string | null>(null);

  const ledgersQ = useQuery({
    queryKey: ['ledgers', 'mobile-all', co],
    queryFn: () => apiFetch<{ items: LedgerDto[] }>('/ledgers?pageSize=500'),
  });

  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  if (partyId) qs.set('partyId', partyId);
  const qsStr = qs.toString();

  const q = useQuery({
    queryKey: ['mobile-report', co, rt, from, to, partyId],
    queryFn: () => apiFetch<{ items: Record<string, string | number>[] }>(`/reports/${rt}${qsStr ? `?${qsStr}` : ''}`),
  });

  const allRows = React.useMemo(() => q.data?.items ?? [], [q.data]);
  const hasStatusCol = React.useMemo(
    () => allRows.some((r) => r.paymentStatus !== undefined),
    [allRows],
  );

  const filteredRows = React.useMemo(() => {
    const needle = searchText.trim().toLowerCase();
    return allRows.filter((r) => {
      if (hasStatusCol && statusFilter !== 'ALL' && String(r.paymentStatus) !== statusFilter) return false;
      if (needle) {
        const hay = [
          r.partyName,
          r.party,
          r.billNumber,
          r.refNo,
          r.hsn,
          r.docType,
          r.type,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [allRows, hasStatusCol, statusFilter, searchText]);

  const totals = React.useMemo(() => {
    let net = new Decimal(0);
    let taxable = new Decimal(0);
    let gst = new Decimal(0);
    let paid = new Decimal(0);
    let pending = new Decimal(0);
    for (const r of filteredRows) {
      const rowTotal =
        r.total !== undefined
          ? new Decimal(r.total)
          : r.amount !== undefined
            ? new Decimal(r.amount)
            : new Decimal(0);
      net = net.plus(rowTotal);
      const rowTaxable =
        r.taxable !== undefined
          ? new Decimal(r.taxable)
          : new Decimal(r.gst18Taxable ?? 0)
              .plus(r.gst5Taxable ?? 0)
              .plus(r.exemptTaxable ?? 0)
              .plus(r.otherTaxable ?? 0);
      taxable = taxable.plus(rowTaxable);
      gst = gst.plus(r.cgst ?? 0).plus(r.sgst ?? 0).plus(r.igst ?? 0);
      if (r.paymentStatus === 'Paid') paid = paid.plus(rowTotal);
      else if (r.paymentStatus === 'Pending') pending = pending.plus(rowTotal);
    }
    return { net, taxable, gst, paid, pending };
  }, [filteredRows]);

  const now = new Date();
  const toIso = (dt: Date) => dt.toISOString().slice(0, 10);
  const todayIso = toIso(now);
  const d7Iso = toIso(new Date(Date.now() - 6 * 86_400_000));
  const monthStartIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const fyStartYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const fyStartIso = `${fyStartYear}-04-01`;
  const fyEndIso = `${fyStartYear + 1}-03-31`;

  const activePreset =
    !from && !to
      ? 'ALL'
      : from === todayIso && to === todayIso
        ? 'TODAY'
        : from === d7Iso && to === todayIso
          ? '7D'
          : from === monthStartIso && to === todayIso
            ? 'MONTH'
            : from === fyStartIso && to === fyEndIso
              ? 'FY'
              : 'CUSTOM';

  function applyDatePreset(preset: 'ALL' | 'TODAY' | '7D' | 'MONTH' | 'FY') {
    if (preset === 'ALL') {
      setFrom('');
      setTo('');
    } else if (preset === 'TODAY') {
      setFrom(todayIso);
      setTo(todayIso);
    } else if (preset === '7D') {
      setFrom(d7Iso);
      setTo(todayIso);
    } else if (preset === 'MONTH') {
      setFrom(monthStartIso);
      setTo(todayIso);
    } else {
      setFrom(fyStartIso);
      setTo(fyEndIso);
    }
  }

  const activeFilterCount = (from || to ? 1 : 0) + (partyId ? 1 : 0) + (statusFilter !== 'ALL' ? 1 : 0);
  const activePartyName = partyId
    ? (ledgersQ.data?.items ?? []).find((l) => l.id === partyId)?.name ?? 'Selected Party'
    : '';
  const filteredParties = React.useMemo(() => {
    const needle = partySearch.trim().toLowerCase();
    return (ledgersQ.data?.items ?? [])
      .filter((l) => l.isActive)
      .filter((l) => !needle || l.name.toLowerCase().includes(needle) || l.mobile.includes(needle))
      .slice(0, 40);
  }, [ledgersQ.data, partySearch]);

  const dateSchemeCls = theme.isDark ? '[color-scheme:dark]' : '';
  const rowDivideCls = theme.isDark ? 'divide-white/10 border-white/15 bg-white/5' : 'divide-[#E6D9F1] border-[#DFD1EC] bg-white/80';

  return (
    <SheetShell
      title="Reports & GST Summaries"
      subtitle={`${filteredRows.length} row${filteredRows.length === 1 ? '' : 's'} · ₹ ${formatINR(totals.net.toFixed(2))}`}
      onClose={onClose}
      theme={theme}
    >
      <div className="space-y-2.5">
        {/* Report Type Tabs */}
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
          {REPORT_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setRt(t.id);
                setStatusFilter('ALL');
              }}
              className={`shrink-0 rounded-full px-3 py-1 text-[10.5px] font-bold cursor-pointer ${
                rt === t.id ? 'bg-[#E1C07B] text-[#28104F]' : `border ${cardSurfaceCls(theme.isDark)}`
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Search + Filter Toggle + PDF/Excel */}
        <div className="flex items-center gap-1.5">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-60" />
            <input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search party, bill no, HSN..."
              className={`${inputCls(theme.isDark)} py-1.5 pl-8 pr-7 text-[11px]`}
            />
            {searchText && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setSearchText('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 opacity-65 hover:opacity-100 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setFilterOpen((o) => !o)}
            className={`inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[10.5px] font-bold cursor-pointer ${
              filterOpen || activeFilterCount > 0
                ? 'border-[#E1C07B] bg-[#E1C07B] text-[#28104F]'
                : cardSurfaceCls(theme.isDark)
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#28104F] text-[9px] font-extrabold text-[#F6E082]">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Collapsible Apple-Grade Filter Panel */}
        {filterOpen && (
          <div className={`space-y-2.5 rounded-2xl border p-3 ${cardSurfaceCls(theme.isDark)}`}>
            <div>
              <div className="mb-1.5 font-mono text-[9px] font-bold uppercase tracking-wider opacity-70">
                Date Range
              </div>
              <div className="mb-2 grid grid-cols-5 gap-1">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'TODAY', label: 'Today' },
                    { id: '7D', label: '7D' },
                    { id: 'MONTH', label: 'Month' },
                    { id: 'FY', label: 'FY' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyDatePreset(p.id)}
                    className={`rounded-lg border py-1 text-[10px] font-bold cursor-pointer ${
                      activePreset === p.id
                        ? 'border-[#E1C07B] bg-[#E1C07B] text-[#28104F]'
                        : theme.isDark
                          ? 'border-white/15 bg-white/8 text-white/85'
                          : 'border-[#DFD1EC] bg-white text-[#23112B]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-0.5 block text-[9px] font-semibold opacity-70">From</label>
                  <input
                    type="date"
                    value={from}
                    onChange={(e) => setFrom(e.target.value)}
                    className={`${inputCls(theme.isDark)} py-1.5 text-[10.5px] ${dateSchemeCls}`}
                  />
                </div>
                <div>
                  <label className="mb-0.5 block text-[9px] font-semibold opacity-70">To</label>
                  <input
                    type="date"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    className={`${inputCls(theme.isDark)} py-1.5 text-[10.5px] ${dateSchemeCls}`}
                  />
                </div>
              </div>
            </div>

            {hasStatusCol && (
              <div>
                <div className="mb-1.5 font-mono text-[9px] font-bold uppercase tracking-wider opacity-70">
                  Payment Status
                </div>
                <div className={`grid grid-cols-3 gap-1 rounded-xl p-0.5 ${theme.isDark ? 'bg-white/10' : 'bg-[#EFE6F7]'}`}>
                  {(['ALL', 'Paid', 'Pending'] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setStatusFilter(s)}
                      className={`rounded-lg py-1 text-[10px] font-bold cursor-pointer ${
                        statusFilter === s
                          ? 'bg-[#E1C07B] text-[#28104F] shadow-2xs'
                          : 'opacity-80'
                      }`}
                    >
                      {s === 'ALL' ? 'All' : s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="mb-1 font-mono text-[9px] font-bold uppercase tracking-wider opacity-70">
                Party ({activePartyName || 'All Parties'})
              </div>
              <div className="relative mb-1.5">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 opacity-60" />
                <input
                  value={partySearch}
                  onChange={(e) => setPartySearch(e.target.value)}
                  placeholder="Search party name or mobile..."
                  className={`${inputCls(theme.isDark)} py-1 pl-7 pr-7 text-[10.5px]`}
                />
                {partySearch && (
                  <button
                    type="button"
                    aria-label="Clear party search"
                    onClick={() => setPartySearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 opacity-65 hover:opacity-100 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
              <div className={`max-h-36 divide-y overflow-y-auto mobile-scroll rounded-xl border ${rowDivideCls}`}>
                <button
                  type="button"
                  onClick={() => setPartyId('')}
                  className="flex w-full items-center justify-between px-2.5 py-2 text-left text-[10.5px] font-semibold cursor-pointer hover:bg-current/5"
                >
                  <span>All Parties (Overall)</span>
                  {!partyId && <Check className={`h-3.5 w-3.5 ${theme.isDark ? 'text-[#F6E082]' : 'text-[#6D28D9]'}`} />}
                </button>
                {filteredParties.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => setPartyId(l.id)}
                    className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[10.5px] cursor-pointer hover:bg-current/5"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{l.name}</div>
                      <div className="text-[8.5px] opacity-65">
                        {l.category === 'BUYER' ? 'Customer' : l.category === 'SELLER' ? 'Supplier' : 'Customer & Seller'}
                        {l.city ? ` · ${l.city}` : ''}
                      </div>
                    </div>
                    {partyId === l.id && <Check className={`h-3.5 w-3.5 shrink-0 ${theme.isDark ? 'text-[#F6E082]' : 'text-[#6D28D9]'}`} />}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setFrom('');
                  setTo('');
                  setPartyId('');
                  setPartySearch('');
                  setStatusFilter('ALL');
                }}
                className="text-[10.5px] font-bold opacity-80 underline cursor-pointer"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setFilterOpen(false)}
                className="rounded-xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] px-4 py-1 text-[10.5px] font-extrabold text-[#28104F] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {/* Export Buttons */}
        {pdfMsg && (
          <div className={`rounded-xl px-3 py-1.5 text-[10.5px] font-medium ${theme.isDark ? 'bg-emerald-500/15 text-emerald-200' : 'border border-emerald-200 bg-emerald-50 text-emerald-800'}`}>
            {pdfMsg}
          </div>
        )}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={pdfBusy}
            onClick={() => apiDownload(`/reports/${rt}?format=pdf${qsStr ? `&${qsStr}` : ''}`, `${rt}.pdf`)}
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-2 text-[10.5px] font-extrabold text-[#28104F] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> PDF
          </button>
          <button
            type="button"
            disabled={pdfBusy}
            onClick={async () => {
              setPdfBusy(true);
              setPdfMsg(null);
              try {
                const res = await fetch(`/api/v1/reports/${rt}?format=pdf${qsStr ? `&${qsStr}` : ''}`, { credentials: 'include' });
                if (!res.ok) throw new Error('Failed to generate report PDF');
                const blob = await res.blob();
                const outcome = await sharePdfBlobOrFallback({
                  blob,
                  filename: `${rt}.pdf`,
                  title: `Report — ${rt.replaceAll('-', ' ').toUpperCase()}`,
                  text: `GST & Summary Report (${filteredRows.length} rows)`,
                });
                if (outcome === 'shared') setPdfMsg('Report PDF shared!');
                else if (outcome === 'downloaded') setPdfMsg('Report PDF downloaded for sharing!');
              } catch (ex) {
                setPdfMsg(ex instanceof Error ? ex.message : 'Share failed');
              } finally {
                setPdfBusy(false);
              }
            }}
            className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-[10.5px] font-bold cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
          >
            <Share2 className="h-3.5 w-3.5" /> Share
          </button>
          <button
            type="button"
            onClick={() => apiDownload(`/reports/${rt}?format=xlsx${qsStr ? `&${qsStr}` : ''}`, `${rt}.xlsx`)}
            className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-[10.5px] font-bold cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
          >
            <FileText className="h-3.5 w-3.5" /> Excel
          </button>
        </div>

        {/* Website-Parity 5-Metric Summary Card */}
        <div className={`grid grid-cols-3 gap-x-2 gap-y-1.5 rounded-2xl border p-2.5 ${cardSurfaceCls(theme.isDark)}`}>
          <div>
            <div className="text-[8px] font-bold uppercase opacity-65">Total Net ({filteredRows.length})</div>
            <div className="text-[11px] font-extrabold tabular-nums">₹ {formatINR(totals.net.toFixed(2), 0)}</div>
          </div>
          <div>
            <div className="text-[8px] font-bold uppercase opacity-65">Taxable</div>
            <div className="text-[11px] font-extrabold tabular-nums text-sky-400">₹ {formatINR(totals.taxable.toFixed(2), 0)}</div>
          </div>
          <div>
            <div className="text-[8px] font-bold uppercase opacity-65">GST</div>
            <div className="text-[11px] font-extrabold tabular-nums">₹ {formatINR(totals.gst.toFixed(2), 0)}</div>
          </div>
          <div>
            <div className="text-[8px] font-bold uppercase opacity-65">Pending</div>
            <div className={`text-[11px] font-extrabold tabular-nums ${theme.isDark ? 'text-rose-300' : 'text-rose-600'}`}>
              ₹ {formatINR(totals.pending.toFixed(2), 0)}
            </div>
          </div>
          <div className="col-span-2">
            <div className="text-[8px] font-bold uppercase opacity-65">Paid</div>
            <div className={`text-[11px] font-extrabold tabular-nums ${theme.isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
              ₹ {formatINR(totals.paid.toFixed(2), 0)}
            </div>
          </div>
        </div>

        {/* Full Un-truncated Report Rows (ALL matching rows, e.g. all 57 on All Series!) */}
        <div className="space-y-1.5">
          {q.isLoading && <div className="py-6 text-center text-xs opacity-70">Loading report…</div>}
          {!q.isLoading && !filteredRows.length && (
            <div className="py-6 text-center text-xs opacity-65">No records match these filters.</div>
          )}
          {filteredRows.map((r, idx) => {
            const billId = typeof r.id === 'string' && r.id.length > 0 ? r.id : '';
            const rawDoc = String(r.docType ?? r.type ?? '');
            const resolvedDoc =
              rawDoc || (rt === 'purchase-register' ? 'PURCHASE' : 'SALE_GST');
            const isVoucher =
              rt === 'day-book' &&
              !(SALES_DOC_TYPES as readonly string[]).includes(resolvedDoc) &&
              !(PURCHASE_DOC_TYPES as readonly string[]).includes(resolvedDoc);
            const canOpen = Boolean(billId && onOpenBill && rt !== 'hsn-summary' && !isVoucher);

            const content = (
              <>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-bold">
                      {String(r.partyName ?? r.party ?? `HSN ${r.hsn ?? ''}`)}
                    </span>
                  </div>
                  <div className="font-mono text-[9.5px] opacity-70">
                    {r.billNumber ?? r.refNo ?? `${r.gstPercent ?? ''}% GST`}
                    {r.docType ? ` · ${String(r.docType).replaceAll('_', ' ')}` : ''}
                    {r.date ? ` · ${formatDate(String(r.date))}` : ''}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-extrabold tabular-nums">
                    ₹ {formatINR(String(r.total ?? r.amount ?? r.taxable ?? '0'))}
                  </div>
                  {r.paymentStatus && (
                    <div
                      className={`text-[9.5px] font-bold ${
                        r.paymentStatus === 'Paid'
                          ? theme.isDark
                            ? 'text-emerald-300'
                            : 'text-emerald-700'
                          : theme.isDark
                            ? 'text-rose-300'
                            : 'text-rose-600'
                      }`}
                    >
                      {String(r.paymentStatus)}
                    </div>
                  )}
                </div>
              </>
            );

            return canOpen ? (
              <button
                key={`${billId}-${idx}`}
                type="button"
                onClick={() => onOpenBill!(billId, resolvedDoc)}
                className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-[11px] transition active:scale-[0.99] cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
              >
                {content}
              </button>
            ) : (
              <div
                key={idx}
                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${cardSurfaceCls(theme.isDark)}`}
              >
                {content}
              </div>
            );
          })}
        </div>
      </div>
    </SheetShell>
  );
}

/* =========================================================
   7. SPOTLIGHT UNIFIED SEARCH SHEET
   ========================================================= */
export function MobileSpotlightSheet({
  theme,
  onClose,
  onSelectItem,
  onSelectParty,
  onSelectBill,
}: {
  theme: MobileSheetTheme;
  onClose: () => void;
  onSelectItem: (item: MobileStockRow) => void;
  onSelectParty: (partyId: string) => void;
  onSelectBill: (billId: string, docType: string) => void;
}) {
  const qc = useQueryClient();
  const company = qc.getQueryData<MeDto>(['me'])?.selectedCompany ?? 'ANGALAMMAN';
  const [query, setQuery] = React.useState('');
  const needle = query.trim().toLowerCase();

  const stockQ = useQuery({ queryKey: ['stock-summary', 'mobile', company], queryFn: () => apiFetch<{ items: MobileStockRow[] }>('/stock/summary') });
  const partiesQ = useQuery({ queryKey: ['ledgers', 'mobile-all', company], queryFn: () => apiFetch<{ items: LedgerDto[] }>('/ledgers?pageSize=500') });
  const salesBillsQ = useQuery({ queryKey: ['sales', 'mobile-spot', company], queryFn: () => apiFetch<{ items: MobileBillSummary[] }>('/sales?pageSize=100') });
  const purchBillsQ = useQuery({ queryKey: ['purchases', 'mobile-spot', company], queryFn: () => apiFetch<{ items: MobileBillSummary[] }>('/purchases?pageSize=100') });

  const matchedItems = needle
    ? (stockQ.data?.items ?? []).filter((i) => i.name.toLowerCase().includes(needle) || i.code.toLowerCase().includes(needle)).slice(0, 5)
    : [];
  const matchedParties = needle
    ? (partiesQ.data?.items ?? []).filter((p) => p.name.toLowerCase().includes(needle) || p.mobile.includes(needle)).slice(0, 5)
    : [];
  const matchedBills = needle
    ? [...(salesBillsQ.data?.items ?? []), ...(purchBillsQ.data?.items ?? [])]
        .filter((b) => b.billNumber.toLowerCase().includes(needle) || b.partyName.toLowerCase().includes(needle))
        .slice(0, 6)
    : [];

  return (
    <SheetShell title="Quick Search" subtitle="Find products, parties, or bills" onClose={onClose} theme={theme}>
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 opacity-60" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Code, name, bill no, mobile..."
            className={`${inputCls(theme.isDark)} py-2.5 pl-9 text-sm`}
          />
        </div>
        {!needle && (
          <div className="py-6 text-center text-xs opacity-65">
            Type to search across stock products, ledgers, and recent bills.
          </div>
        )}
        {matchedItems.length > 0 && (
          <div className="space-y-1.5">
            <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-65">Products</div>
            {matchedItems.map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={() => onSelectItem(it)}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
              >
                <span className="truncate font-semibold">{it.name}</span>
                <span className="ml-2 shrink-0 font-mono text-[10px] opacity-75">{Math.round(Number(it.qty))} {it.unit}</span>
              </button>
            ))}
          </div>
        )}
        {matchedParties.length > 0 && (
          <div className="space-y-1.5">
            <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-65">Parties</div>
            {matchedParties.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelectParty(p.id)}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
              >
                <span className="truncate font-semibold">{p.name}</span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-65" />
              </button>
            ))}
          </div>
        )}
        {matchedBills.length > 0 && (
          <div className="space-y-1.5">
            <div className="font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-65">Bills</div>
            {matchedBills.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBill(b.id, b.docType)}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs cursor-pointer ${cardSurfaceCls(theme.isDark)}`}
              >
                <span className="truncate font-mono font-bold">{b.billNumber} · {b.partyName}</span>
                <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 opacity-65" />
              </button>
            ))}
          </div>
        )}
        {needle && !matchedItems.length && !matchedParties.length && !matchedBills.length && (
          <div className="py-6 text-center text-xs opacity-65">No matches found for &ldquo;{query}&rdquo;.</div>
        )}
      </div>
    </SheetShell>
  );
}

export function MobileArchiveSummaryCard({
  company,
  companyName,
  onOpenBill,
}: {
  company?: string;
  companyName: string;
  onOpenBill: (billId: string, docType: string) => void;
}) {
  const qc = useQueryClient();
  const co = company ?? qc.getQueryData<MeDto>(['me'])?.selectedCompany ?? 'ANGALAMMAN';
  const [fyId, setFyId] = React.useState<string>('');
  const q = useQuery({
    queryKey: ['past-bills', 'mobile', co, fyId],
    queryFn: () => {
      const p = new URLSearchParams({ pageSize: '200', category: 'ALL' });
      if (fyId) p.set('financialYearId', fyId);
      return apiFetch<{
        years: { id: string; label: string; totalSales: string; totalPurchases: string; totalOutstanding: string; billCount: number }[];
        selectedYearId: string | null;
        items: MobileBillSummary[];
        summary: { totalNet: string; totalOutstanding: string; totalCredit: string; totalCash: string };
      }>(`/past-bills?${p}`);
    },
  });
  const activeFyId = fyId || q.data?.selectedYearId || '';
  const activeYear = (q.data?.years ?? []).find((y) => y.id === activeFyId);

  async function downloadArchive(kind: 'pdf' | 'excel') {
    const body = JSON.stringify({ financialYearId: activeFyId || undefined, category: 'ALL' });
    const res = await fetch(`/api/v1/past-bills/${kind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body,
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    if (kind === 'pdf') {
      window.open(url, '_blank');
    } else {
      const a = document.createElement('a');
      a.href = url;
      a.download = `archive-${companyName.toLowerCase().replaceAll(/\s+/g, '-')}.xlsx`;
      a.click();
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
        {(q.data?.years ?? []).map((y) => (
          <button
            key={y.id}
            type="button"
            onClick={() => setFyId(y.id)}
            className={`shrink-0 rounded-full px-3 py-1 text-[10.5px] font-bold cursor-pointer ${
              activeFyId === y.id ? 'bg-[#E1C07B] text-[#28104F]' : 'border border-white/30 bg-white/80 text-[#23112B]'
            }`}
          >
            FY {y.label}
          </button>
        ))}
      </div>
      {activeYear && (
        <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-white/40 bg-white/90 p-2.5 text-[#23112B] shadow-sm">
          <div>
            <div className="text-[8.5px] font-bold uppercase text-[#5E4B75]">Sales</div>
            <div className="text-[11px] font-extrabold tabular-nums text-primary">
              ₹ {formatINR(activeYear.totalSales, 0)}
            </div>
          </div>
          <div>
            <div className="text-[8.5px] font-bold uppercase text-[#5E4B75]">Purchases</div>
            <div className="text-[11px] font-extrabold tabular-nums text-emerald-700">
              ₹ {formatINR(activeYear.totalPurchases, 0)}
            </div>
          </div>
          <div>
            <div className="text-[8.5px] font-bold uppercase text-[#5E4B75]">Pending</div>
            <div className="text-[11px] font-extrabold tabular-nums text-rose-600">
              ₹ {formatINR(activeYear.totalOutstanding, 0)}
            </div>
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => downloadArchive('pdf')}
          className="inline-flex items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-2 text-[11px] font-extrabold text-[#28104F] cursor-pointer"
        >
          <BarChart3 className="h-3.5 w-3.5" /> Archive PDF
        </button>
        <button
          type="button"
          onClick={() => downloadArchive('excel')}
          className="inline-flex items-center justify-center gap-1 rounded-xl border border-white/35 bg-white/85 py-2 text-[11px] font-bold text-[#23112B] cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" /> Archive Excel
        </button>
      </div>
      {(q.data?.items ?? []).map((b) => (
        <button
          key={b.id}
          type="button"
          onClick={() => onOpenBill(b.id, b.docType)}
          className="flex w-full items-center justify-between gap-2 rounded-2xl border border-white/40 bg-white/90 px-3 py-2.5 text-left text-[#23112B] shadow-sm cursor-pointer"
        >
          <div className="min-w-0">
            <div className="font-mono text-[11px] font-extrabold">{b.billNumber}</div>
            <div className="truncate text-[10.5px] font-medium">{b.partyName}</div>
            <div className="text-[9.5px] text-[#5E4B75]">{formatDate(b.date)} · {b.docType.replaceAll('_', ' ')}</div>
          </div>
          <div className="shrink-0 text-right">
            <div className="text-xs font-extrabold tabular-nums">₹ {formatINR(b.total)}</div>
            <div className={`text-[10px] font-bold ${b.paymentStatus === 'OUTSTANDING' ? 'text-rose-600' : 'text-emerald-700'}`}>
              {b.paymentStatus === 'OUTSTANDING' ? 'Pending' : 'Paid'}
            </div>
          </div>
        </button>
      ))}
    </div>
  );
}

export type MobileCompanyInfo = CompanyProfileDto;

/* =========================================================
   9. ADD / EDIT PRODUCT SHEET (Full Mobile Catalog Sync)
   ========================================================= */
export function MobileProductSheet({
  company,
  itemId,
  initialName,
  theme,
  onClose,
  onSaved,
}: {
  company: string;
  itemId?: string | null;
  initialName?: string;
  theme: MobileSheetTheme;
  onClose: () => void;
  onSaved?: (item: ItemDto) => void;
}) {
  const qc = useQueryClient();
  const [code, setCode] = React.useState('');
  const [name, setName] = React.useState(initialName ?? '');
  const [printName, setPrintName] = React.useState('');
  const [itemType, setItemType] = React.useState<'FINISHED' | 'RAW' | 'TRADING'>('FINISHED');
  const [unitId, setUnitId] = React.useState('');
  const [groupId, setGroupId] = React.useState('');
  const [hsn, setHsn] = React.useState('');
  const [gstPercent, setGstPercent] = React.useState('18.00');
  const [packing, setPacking] = React.useState('');
  const [purchaseRate, setPurchaseRate] = React.useState('0');
  const [costRate, setCostRate] = React.useState('0');
  const [saleRate, setSaleRate] = React.useState('0');
  const [mrp, setMrp] = React.useState('0');
  const [minStock, setMinStock] = React.useState('0');
  const [openingStock, setOpeningStock] = React.useState('0');
  const [isActive, setIsActive] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const itemQ = useQuery({
    queryKey: ['item-detail', itemId],
    queryFn: () => apiFetch<ItemDto>(`/items/${itemId}`),
    enabled: !!itemId,
  });
  const nextCodeQ = useQuery({
    queryKey: ['item-next-code', company],
    queryFn: () => apiFetch<{ code: string }>('/items/next-code'),
    enabled: !itemId,
  });
  const unitsQ = useQuery({
    queryKey: ['units', company],
    queryFn: () => apiFetch<{ items: SimpleMasterDto[] }>('/units'),
  });
  const groupsQ = useQuery({
    queryKey: ['item-groups', company],
    queryFn: () => apiFetch<{ items: SimpleMasterDto[] }>('/item-groups'),
  });
  const ratesQ = useQuery({
    queryKey: ['tax-rates', company],
    queryFn: () => apiFetch<{ items: TaxRateDto[] }>('/tax-rates'),
  });

  React.useEffect(() => {
    const it = itemQ.data;
    if (!it) return;
    setCode(it.code);
    setName(it.name);
    setPrintName(it.printName ?? '');
    setItemType(it.itemType);
    setUnitId(it.unitId);
    setGroupId(it.groupId ?? '');
    setHsn(it.hsn);
    setGstPercent(it.gstPercent);
    setPacking(it.packing ?? '');
    setPurchaseRate(it.purchaseRate);
    setCostRate(it.costRate);
    setSaleRate(it.saleRate);
    setMrp(it.mrp);
    setMinStock(String(Math.round(Number(it.minStock))));
    setOpeningStock(String(Math.round(Number(it.openingStock))));
    setIsActive(it.isActive);
  }, [itemQ.data]);

  React.useEffect(() => {
    if (!itemId && !code && nextCodeQ.data?.code) {
      setCode(nextCodeQ.data.code);
    }
  }, [itemId, code, nextCodeQ.data]);

  React.useEffect(() => {
    if (!unitId && unitsQ.data?.items[0]?.id) {
      setUnitId(unitsQ.data.items[0].id);
    }
  }, [unitId, unitsQ.data]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const parsed = itemInputSchema.safeParse({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      printName: printName.trim() || undefined,
      itemType,
      unitId,
      groupId: groupId || undefined,
      hsn: hsn.trim(),
      gstPercent,
      purchaseRate: purchaseRate || '0',
      costRate: costRate || '0',
      saleRate: saleRate || '0',
      mrp: mrp || '0',
      minStock: String(Math.max(0, Math.round(Number(minStock || 0)))),
      packing: packing.trim() || undefined,
      isActive,
      openingStock: String(Math.max(0, Math.round(Number(openingStock || 0)))),
    });
    if (!parsed.success) {
      setErr(parsed.error.issues[0]?.message ?? 'Please fill all required product fields');
      return;
    }
    setSaving(true);
    try {
      const saved = await apiFetch<ItemDto>(itemId ? `/items/${itemId}` : '/items', {
        method: itemId ? 'PUT' : 'POST',
        body: JSON.stringify(parsed.data),
      });
      await syncItemsCache(company as CompanyCode).catch(() => null);
      await qc.invalidateQueries();
      onSaved?.(saved);
      onClose();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus() {
    if (!itemId) return;
    setSaving(true);
    setErr(null);
    try {
      await apiFetch(`/items/${itemId}/${isActive ? 'deactivate' : 'activate'}`, { method: 'POST' });
      await syncItemsCache(company as CompanyCode).catch(() => null);
      await qc.invalidateQueries();
      onClose();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Status update failed');
      setSaving(false);
    }
  }

  return (
    <SheetShell
      title={itemId ? `Edit Product ${code || ''}` : 'Add New Product'}
      subtitle="Syncs live across Mobile & Website"
      onClose={onClose}
      theme={theme}
    >
      <form onSubmit={save} className="space-y-2.5">
        {err && (
          <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-[11px] font-medium text-rose-300">
            {err}
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Product Code *</label>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              required
              placeholder="SBF-001"
              className={`${inputCls(theme.isDark)} font-mono uppercase`}
            />
          </div>
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Type</label>
            <select
              value={itemType}
              onChange={(e) => setItemType(e.target.value as 'FINISHED' | 'RAW' | 'TRADING')}
              className={inputCls(theme.isDark)}
            >
              <option value="FINISHED">Finished</option>
              <option value="RAW">Raw Material</option>
              <option value="TRADING">Trading</option>
            </select>
          </div>
        </div>

        <div>
          <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Product Name *</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            placeholder="e.g. Front Bumper Clamp"
            className={inputCls(theme.isDark)}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Unit *</label>
            <select value={unitId} onChange={(e) => setUnitId(e.target.value)} className={inputCls(theme.isDark)}>
              {(unitsQ.data?.items ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Group</label>
            <select value={groupId} onChange={(e) => setGroupId(e.target.value)} className={inputCls(theme.isDark)}>
              <option value="">None</option>
              {(groupsQ.data?.items ?? []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">HSN Code * (4-8 digits)</label>
            <input
              value={hsn}
              onChange={(e) => setHsn(e.target.value.replace(/\D/g, ''))}
              required
              placeholder="8708"
              className={`${inputCls(theme.isDark)} font-mono`}
            />
          </div>
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">GST % *</label>
            <select value={gstPercent} onChange={(e) => setGstPercent(e.target.value)} className={inputCls(theme.isDark)}>
              {((ratesQ.data?.items?.length ?? 0) > 0
                ? ratesQ.data!.items.filter((r) => r.isActive).map((r) => r.percent)
                : ['0.00', '5.00', '12.00', '18.00', '28.00']
              ).map((rate) => (
                <option key={rate} value={rate}>
                  {rate}%
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Purchase Rate ₹</label>
            <input
              type="number"
              step="0.01"
              value={purchaseRate}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setPurchaseRate(e.target.value)}
              className={`${inputCls(theme.isDark)} text-right tabular-nums`}
            />
          </div>
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Cost Rate ₹</label>
            <input
              type="number"
              step="0.01"
              value={costRate}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setCostRate(e.target.value)}
              className={`${inputCls(theme.isDark)} text-right tabular-nums`}
            />
          </div>
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Sale Rate ₹ *</label>
            <input
              type="number"
              step="0.01"
              value={saleRate}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setSaleRate(e.target.value)}
              className={`${inputCls(theme.isDark)} text-right font-bold tabular-nums`}
            />
          </div>
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">MRP ₹</label>
            <input
              type="number"
              step="0.01"
              value={mrp}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setMrp(e.target.value)}
              className={`${inputCls(theme.isDark)} text-right tabular-nums`}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Min Stock Alert</label>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              value={minStock}
              onChange={(e) => setMinStock(e.target.value.replace(/\D/g, ''))}
              className={`${inputCls(theme.isDark)} text-right tabular-nums`}
            />
          </div>
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Opening Stock</label>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              value={openingStock}
              disabled={!!itemId}
              onChange={(e) => setOpeningStock(e.target.value.replace(/\D/g, ''))}
              className={`${inputCls(theme.isDark)} text-right tabular-nums disabled:opacity-60`}
            />
          </div>
        </div>

        <div>
          <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Packing / Note</label>
          <input
            value={packing}
            onChange={(e) => setPacking(e.target.value)}
            placeholder="Optional packing details"
            className={inputCls(theme.isDark)}
          />
        </div>

        <div className="flex gap-2 pt-1">
          {itemId && (
            <button
              type="button"
              disabled={saving}
              onClick={toggleStatus}
              className={`rounded-2xl border px-3 py-2.5 text-xs font-bold cursor-pointer ${
                isActive ? 'border-rose-400/40 bg-rose-500/15 text-rose-300' : 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300'
              }`}
            >
              {isActive ? 'Deactivate' : 'Activate'}
            </button>
          )}
          <button
            type="submit"
            disabled={saving || (!!itemId && itemQ.isLoading)}
            className="flex-1 rounded-2xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-3 text-sm font-extrabold text-[#28104F] shadow-md disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving…' : itemId ? 'Update Product' : 'Save Product'}
          </button>
        </div>
      </form>
    </SheetShell>
  );
}

/* =========================================================
   10. ADD / EDIT PARTY (LEDGER) SHEET
   ========================================================= */
export function MobilePartyFormSheet({
  company,
  ledger,
  defaultCategory = 'BUYER',
  theme,
  onClose,
  onSaved,
}: {
  company: string;
  ledger?: LedgerDto | null;
  defaultCategory?: 'BUYER' | 'SELLER' | 'BOTH';
  theme: MobileSheetTheme;
  onClose: () => void;
  onSaved?: (saved: LedgerDto) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = React.useState(ledger?.name ?? '');
  const [category, setCategory] = React.useState<'BUYER' | 'SELLER' | 'BOTH'>(ledger?.category ?? defaultCategory);
  const [addressLine1, setAddressLine1] = React.useState(ledger?.addressLine1 ?? '');
  const [city, setCity] = React.useState(ledger?.city ?? '');
  const [pin, setPin] = React.useState(ledger?.pin ?? '');
  const [country, setCountry] = React.useState(ledger?.country ?? 'India');
  const [stateCode, setStateCode] = React.useState(
    ledger?.stateCode ?? ((ledger?.country ?? 'India').trim().toUpperCase() === 'INDIA' ? '33' : ''),
  );
  const [gstin, setGstin] = React.useState(ledger?.gstin ?? '');
  const [mobile, setMobile] = React.useState(ledger?.mobile ?? '');
  const [whatsappNumber, setWhatsappNumber] = React.useState(ledger?.whatsappNumber ?? '');
  const [email, setEmail] = React.useState(ledger?.email ?? '');
  const [openingAmt, setOpeningAmt] = React.useState(ledger?.openingBalance?.amount ?? '0');
  const [openingType, setOpeningType] = React.useState<'DR' | 'CR'>(ledger?.openingBalance?.type ?? 'DR');
  const [saving, setSaving] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const statesQ = useQuery({
    queryKey: ['states', company],
    queryFn: () => apiFetch<{ items: { code: string; name: string }[] }>('/states'),
  });

  const previewRegion = deriveRegion(country, stateCode);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const parsed = ledgerInputSchema.safeParse({
      name: name.trim().toUpperCase(),
      category,
      addressLine1: addressLine1.trim(),
      city: city.trim() || undefined,
      pin: pin.trim() || undefined,
      country: country.trim() || 'India',
      stateCode: stateCode.trim() || undefined,
      gstin: gstin.trim().toUpperCase(),
      mobile: mobile.trim(),
      whatsappNumber: whatsappNumber.trim() || undefined,
      email: email.trim() || undefined,
      openingBalance: { amount: openingAmt || '0', type: openingType },
    });
    if (!parsed.success) {
      setErr(parsed.error.issues[0]?.message ?? 'Please fill required party fields');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<LedgerDto>(ledger ? `/ledgers/${ledger.id}` : '/ledgers', {
        method: ledger ? 'PUT' : 'POST',
        body: JSON.stringify(parsed.data),
      });
      await syncLedgersCache(company as CompanyCode).catch(() => null);
      await qc.invalidateQueries();
      onSaved?.(res);
      onClose();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SheetShell
      title={ledger ? `Edit ${ledger.name}` : 'Create New Party'}
      subtitle={`GST Tax Mode: ${previewRegion} · Syncs across devices`}
      onClose={onClose}
      theme={theme}
    >
      <form onSubmit={save} className="space-y-2.5">
        {err && (
          <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-[11px] font-medium text-rose-300">
            {err}
          </div>
        )}

        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { id: 'BUYER', label: 'Customer' },
              { id: 'SELLER', label: 'Supplier' },
              { id: 'BOTH', label: 'Both' },
            ] as const
          ).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory(c.id)}
              className={`rounded-xl py-1.5 text-[10.5px] font-bold cursor-pointer ${
                category === c.id ? 'bg-primary text-white shadow-sm' : 'bg-current/10 opacity-75'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div>
          <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Party Name * (auto CAPS)</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value.toUpperCase())}
            required
            placeholder="PARTY NAME"
            className={`${inputCls(theme.isDark)} uppercase`}
          />
        </div>

        <div>
          <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Address *</label>
          <input
            value={addressLine1}
            onChange={(e) => setAddressLine1(e.target.value)}
            required
            placeholder="Street / Area address"
            className={inputCls(theme.isDark)}
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">City</label>
            <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="Salem" className={inputCls(theme.isDark)} />
          </div>
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">PIN Code</label>
            <input value={pin} onChange={(e) => setPin(e.target.value)} placeholder="636015" className={inputCls(theme.isDark)} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Country</label>
            <input value={country} onChange={(e) => setCountry(e.target.value)} className={inputCls(theme.isDark)} />
          </div>
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">State</label>
            {country.trim().toUpperCase() === 'INDIA' ? (
              <select value={stateCode} onChange={(e) => setStateCode(e.target.value)} className={inputCls(theme.isDark)}>
                <option value="">Select</option>
                {(statesQ.data?.items ?? []).map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            ) : (
              <input value={stateCode} onChange={(e) => setStateCode(e.target.value)} className={inputCls(theme.isDark)} />
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Mobile *</label>
            <input value={mobile} onChange={(e) => setMobile(e.target.value)} required placeholder="9876543210" className={inputCls(theme.isDark)} />
          </div>
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">GSTIN / URD</label>
            <input value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} placeholder="33..." className={`${inputCls(theme.isDark)} uppercase`} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">WhatsApp (+91…)</label>
            <input value={whatsappNumber} onChange={(e) => setWhatsappNumber(e.target.value)} placeholder="+919876543210" className={inputCls(theme.isDark)} />
          </div>
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="party@gmail.com" className={inputCls(theme.isDark)} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Opening Balance</label>
            <input type="number" step="0.01" value={openingAmt} onChange={(e) => setOpeningAmt(e.target.value)} className={`${inputCls(theme.isDark)} text-right tabular-nums`} />
          </div>
          <div>
            <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">DR / CR</label>
            <select value={openingType} onChange={(e) => setOpeningType(e.target.value as 'DR' | 'CR')} className={inputCls(theme.isDark)}>
              <option value="DR">DR (Receivable)</option>
              <option value="CR">CR (Payable)</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-2xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-3 text-sm font-extrabold text-[#28104F] shadow-md disabled:opacity-60 cursor-pointer"
        >
          {saving ? 'Saving…' : ledger ? 'Update Party' : 'Save Party'}
        </button>
      </form>
    </SheetShell>
  );
}

/* =========================================================
   11. VOUCHERS & OVERDUE AGEING SHEET
   ========================================================= */
interface MobileOutstandingRow {
  billId: string;
  billNumber: string;
  date: string;
  partyId: string;
  partyName: string;
  total: string;
  pending: string;
  ageDays: number;
  overdueDays: number;
  bucket: '0-30' | '31-60' | '61-90' | '90+';
}

interface MobileVoucherRow {
  id: string;
  docType: string;
  voucherNumber: string;
  date: string;
  narration: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  lines: { id: string; type: 'DR' | 'CR'; amount: string; ledger: { name: string } }[];
}

export function MobileVouchersSheet({
  company,
  companyName,
  theme,
  onClose,
  onOpenBill,
}: {
  company: string;
  companyName: string;
  theme: MobileSheetTheme;
  onClose: () => void;
  onOpenBill: (billId: string, docType: string) => void;
}) {
  const qc = useQueryClient();
  const [subTab, setSubTab] = React.useState<'OVERDUE' | 'VOUCHERS' | 'NEW'>('OVERDUE');
  const [outType, setOutType] = React.useState<'RECEIVABLE' | 'PAYABLE'>('RECEIVABLE');
  const [bucket, setBucket] = React.useState<'ALL' | '0-30' | '31-60' | '61-90' | '90+'>('ALL');
  const [docType, setDocType] = React.useState<(typeof VOUCHER_DOC_TYPES)[number]>('RECEIPT');
  const [date, setDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [drLedgerId, setDrLedgerId] = React.useState('');
  const [crLedgerId, setCrLedgerId] = React.useState('');
  const [amount, setAmount] = React.useState('');
  const [narration, setNarration] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);

  const outstandingQ = useQuery({
    queryKey: ['outstanding', 'mobile', company, outType],
    queryFn: () => apiFetch<{ items: MobileOutstandingRow[] }>(`/outstanding?type=${outType}`),
    enabled: subTab === 'OVERDUE',
  });
  const vouchersQ = useQuery({
    queryKey: ['vouchers', 'mobile', company],
    queryFn: () => apiFetch<{ items: MobileVoucherRow[] }>('/vouchers?pageSize=100'),
    enabled: subTab === 'VOUCHERS',
  });
  const ledgersQ = useQuery({
    queryKey: ['ledgers', 'mobile-all', company],
    queryFn: () => apiFetch<{ items: LedgerDto[] }>('/ledgers?pageSize=500'),
  });

  const activeLedgers = React.useMemo(
    () => (ledgersQ.data?.items ?? []).filter((l) => l.isActive).sort((a, b) => a.name.localeCompare(b.name)),
    [ledgersQ.data],
  );

  const filteredOut = React.useMemo(
    () => (outstandingQ.data?.items ?? []).filter((r) => bucket === 'ALL' || r.bucket === bucket),
    [outstandingQ.data, bucket],
  );

  const outTotals = React.useMemo(() => {
    const rows = outstandingQ.data?.items ?? [];
    const total = rows.reduce((s, r) => s.plus(r.pending), new Decimal(0));
    const over90 = rows.filter((r) => r.bucket === '90+').reduce((s, r) => s.plus(r.pending), new Decimal(0));
    return { total: total.toFixed(0), over90: over90.toFixed(0), count: rows.length };
  }, [outstandingQ.data]);

  async function saveVoucher(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    const parsed = voucherInputSchema.safeParse({
      docType,
      date,
      narration: narration.trim() || undefined,
      lines: [
        { ledgerId: drLedgerId, type: 'DR', amount: amount.trim() },
        { ledgerId: crLedgerId, type: 'CR', amount: amount.trim() },
      ],
    });
    if (!parsed.success) {
      setErr(parsed.error.issues[0]?.message ?? 'Select both DR & CR ledgers and a valid amount');
      return;
    }
    setBusy(true);
    try {
      await apiFetch('/vouchers', {
        method: 'POST',
        body: JSON.stringify(parsed.data),
      });
      setAmount('');
      setNarration('');
      setMsg('Voucher saved!');
      setSubTab('VOUCHERS');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['vouchers'] }),
        qc.invalidateQueries({ queryKey: ['outstanding'] }),
        qc.invalidateQueries({ queryKey: ['ledgers'] }),
        qc.invalidateQueries({ queryKey: ['dashboard-tiles'] }),
      ]);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Failed to create voucher');
    } finally {
      setBusy(false);
    }
  }

  async function cancelVoucher(id: string) {
    setBusy(true);
    setErr(null);
    try {
      await apiFetch(`/vouchers/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled from mobile' }),
      });
      await qc.invalidateQueries();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Cancel failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SheetShell
      title="Vouchers & Overdue Ageing"
      subtitle={companyName}
      onClose={onClose}
      theme={theme}
    >
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-1 rounded-xl border border-current/15 bg-current/5 p-1">
          {(
            [
              { id: 'OVERDUE', label: 'Overdue' },
              { id: 'VOUCHERS', label: 'Vouchers' },
              { id: 'NEW', label: '+ New Entry' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSubTab(t.id);
                setErr(null);
              }}
              className={`rounded-lg py-1.5 text-[10.5px] font-bold cursor-pointer ${
                subTab === t.id ? 'bg-primary text-white shadow-sm' : 'opacity-75'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {msg && <div className="rounded-xl bg-emerald-500/20 px-3 py-2 text-[11px] font-bold text-emerald-300">{msg}</div>}
        {err && <div className="rounded-xl bg-rose-500/20 px-3 py-2 text-[11px] font-bold text-rose-300">{err}</div>}

        {subTab === 'OVERDUE' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setOutType('RECEIVABLE')}
                className={`rounded-xl py-1.5 text-[11px] font-bold cursor-pointer ${
                  outType === 'RECEIVABLE' ? 'bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] text-[#28104F]' : `border ${cardSurfaceCls(theme.isDark)}`
                }`}
              >
                Receivable (Due In)
              </button>
              <button
                type="button"
                onClick={() => setOutType('PAYABLE')}
                className={`rounded-xl py-1.5 text-[11px] font-bold cursor-pointer ${
                  outType === 'PAYABLE' ? 'bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] text-[#28104F]' : `border ${cardSurfaceCls(theme.isDark)}`
                }`}
              >
                Payable (Due Out)
              </button>
            </div>

            <div className={`grid grid-cols-3 gap-2 rounded-2xl border p-2.5 text-center ${cardSurfaceCls(theme.isDark)}`}>
              <div>
                <div className="text-[8.5px] uppercase opacity-65">Pending Bills</div>
                <div className="text-sm font-extrabold">{outTotals.count}</div>
              </div>
              <div>
                <div className="text-[8.5px] uppercase opacity-65">Total Due</div>
                <div className="text-sm font-extrabold text-rose-400 tabular-nums">₹{formatINR(outTotals.total, 0)}</div>
              </div>
              <div>
                <div className="text-[8.5px] uppercase opacity-65">90+ Days</div>
                <div className="text-sm font-extrabold text-amber-400 tabular-nums">₹{formatINR(outTotals.over90, 0)}</div>
              </div>
            </div>

            <div className="no-scrollbar flex gap-1 overflow-x-auto pb-0.5">
              {(['ALL', '0-30', '31-60', '61-90', '90+'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBucket(b)}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold cursor-pointer ${
                    bucket === b ? 'bg-primary text-white' : `border ${cardSurfaceCls(theme.isDark)}`
                  }`}
                >
                  {b === 'ALL' ? 'All Ages' : `${b}d`}
                </button>
              ))}
            </div>

            {filteredOut.map((r) => (
              <div key={r.billId} className={`flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 ${cardSurfaceCls(theme.isDark)}`}>
                <button
                  type="button"
                  onClick={() => onOpenBill(r.billId, outType === 'RECEIVABLE' ? 'SALE_GST' : 'PURCHASE')}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="truncate text-[11px] font-bold">{r.partyName}</div>
                  <div className="font-mono text-[9.5px] opacity-70">
                    {r.billNumber} · {formatDate(r.date)} · {r.ageDays}d ({r.bucket})
                  </div>
                </button>
                <div className="shrink-0 text-right">
                  <div className="text-xs font-extrabold text-rose-400 tabular-nums">₹ {formatINR(r.pending)}</div>
                  {r.overdueDays > 0 && (
                    <div className="text-[9px] font-bold text-amber-400">{r.overdueDays}d overdue</div>
                  )}
                </div>
              </div>
            ))}
            {!outstandingQ.isLoading && !filteredOut.length && (
              <div className="py-6 text-center text-xs opacity-65">No pending invoices in this bucket!</div>
            )}
          </div>
        )}

        {subTab === 'VOUCHERS' && (
          <div className="space-y-2">
            {(vouchersQ.data?.items ?? []).map((v) => (
              <div key={v.id} className={`rounded-2xl border p-2.5 ${cardSurfaceCls(theme.isDark)}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[10.5px] font-extrabold">{v.voucherNumber}</div>
                    <div className="text-[10px] opacity-70">
                      {v.docType.replaceAll('_', ' ')} · {formatDate(v.date)}
                    </div>
                  </div>
                  {v.status === 'ACTIVE' ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => cancelVoucher(v.id)}
                      className="rounded-lg bg-rose-500/20 px-2 py-1 text-[9.5px] font-bold text-rose-300 cursor-pointer"
                    >
                      Cancel
                    </button>
                  ) : (
                    <span className="text-[9.5px] font-bold text-rose-400">CANCELLED</span>
                  )}
                </div>
                {v.narration && <div className="mt-1 text-[10.5px] opacity-80">{v.narration}</div>}
                <div className="mt-1.5 space-y-0.5 border-t border-current/10 pt-1.5 text-[10.5px]">
                  {v.lines.map((l) => (
                    <div key={l.id} className="flex justify-between">
                      <span className="truncate">
                        <b className="mr-1 font-mono text-[9.5px] opacity-75">{l.type}</b>
                        {l.ledger.name}
                      </span>
                      <span className="shrink-0 font-bold tabular-nums">₹ {formatINR(l.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {!vouchersQ.isLoading && !(vouchersQ.data?.items ?? []).length && (
              <div className="py-6 text-center text-xs opacity-65">No vouchers recorded yet.</div>
            )}
          </div>
        )}

        {subTab === 'NEW' && (
          <form onSubmit={saveVoucher} className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Voucher Type</label>
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as (typeof VOUCHER_DOC_TYPES)[number])}
                  className={inputCls(theme.isDark)}
                >
                  {VOUCHER_DOC_TYPES.map((vt) => (
                    <option key={vt} value={vt}>
                      {vt.replaceAll('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Date</label>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls(theme.isDark)} />
              </div>
            </div>

            <div>
              <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Debit (DR) Account *</label>
              <select value={drLedgerId} onChange={(e) => setDrLedgerId(e.target.value)} required className={inputCls(theme.isDark)}>
                <option value="">Select DR ledger…</option>
                {activeLedgers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.category})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Credit (CR) Account *</label>
              <select value={crLedgerId} onChange={(e) => setCrLedgerId(e.target.value)} required className={inputCls(theme.isDark)}>
                <option value="">Select CR ledger…</option>
                {activeLedgers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.category})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Amount ₹ *</label>
              <input
                type="number"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                className={`${inputCls(theme.isDark)} text-right font-bold tabular-nums`}
              />
            </div>

            <div>
              <label className="mb-0.5 block font-mono text-[9px] uppercase opacity-70">Narration / Remark</label>
              <input
                value={narration}
                onChange={(e) => setNarration(e.target.value)}
                placeholder="Optional note or UTR reference"
                className={inputCls(theme.isDark)}
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-2xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-3 text-sm font-extrabold text-[#28104F] shadow-md disabled:opacity-60 cursor-pointer"
            >
              {busy ? 'Saving…' : 'Save Voucher'}
            </button>
          </form>
        )}
      </div>
    </SheetShell>
  );
}
