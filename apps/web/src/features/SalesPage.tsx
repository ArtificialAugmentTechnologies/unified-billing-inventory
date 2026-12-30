import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { del, get, set } from 'idb-keyval';
import {
  calculateBill,
  Decimal,
  financialYearFromStart,
  formatDate,
  formatINR,
  formatSeriesNumber,
  SALES_DOC_TYPES,
} from '@ubi/shared';
import type { TaxMode } from '@ubi/shared';
import {
  ClipboardPaste,
  Copy,
  Download,
  FileText,
  Mail,
  MessageSquare,
  Package,
  Plus,
  Printer,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import { apiDownload, apiFetch, isServerReachable, subscribeConnection } from '../lib/api';
import { formatPlaceOfSupply, loadAddonDefaults } from '../lib/addonDefaults';
import { getCachedItems, getCachedLedgers, subscribeSnapshotRefresh, syncItemsCache, syncLedgersCache } from '../lib/cache';
import type { ItemDto, LedgerDto, MeDto } from '../lib/types';
import { Badge, Button, Input, Modal, PartySearchSelect, Select, ShortcutBadge } from '../components/ui';

interface GridLine {
  itemId: string;
  code: string;
  description: string;
  hsn: string;
  gstPercent: string;
  qty: string;
  unitId: string;
  unit: string;
  rate: string;
  discountPct: string;
  discountAmt: string;
  discountMode: 'pct' | 'amt';
}

const emptyLine = (): GridLine => ({
  itemId: '',
  code: '',
  description: '',
  hsn: '',
  gstPercent: '18.00',
  qty: '1',
  unitId: '',
  unit: '',
  rate: '0.00',
  discountPct: '0',
  discountAmt: '0.00',
  discountMode: 'pct',
});

function calcDiscAmtFromPct(qty: string, rate: string, pct: string): string {
  const gross = new Decimal(qty || 0).times(rate || 0);
  const p = Number(pct);
  const safePct = Number.isFinite(p) ? Math.max(0, Math.min(100, p)) : 0;
  return gross.times(safePct).div(100).toFixed(2);
}

function recalcLineDiscount(row: GridLine, nextQty?: string, nextRate?: string): GridLine {
  const q = nextQty ?? row.qty;
  const r = nextRate ?? row.rate;
  const gross = new Decimal(q || 0).times(r || 0);
  if (row.discountMode === 'amt') {
    const rawAmt = Number(row.discountAmt);
    const safeAmt = Number.isFinite(rawAmt) ? Math.max(0, Math.min(gross.toNumber(), rawAmt)) : 0;
    const pct = gross.gt(0) ? (safeAmt / gross.toNumber()) * 100 : 0;
    return {
      ...row,
      qty: q,
      rate: r,
      discountAmt: safeAmt.toFixed(2),
      discountPct: gross.gt(0) ? Number(pct.toFixed(2)).toString() : '0',
    };
  }
  return {
    ...row,
    qty: q,
    rate: r,
    discountAmt: calcDiscAmtFromPct(q, r, row.discountPct),
  };
}

interface BillDto {
  id: string;
  docType: string;
  billNumber: string;
  date: string;
  partyId: string;
  partyName: string;
  shipToId: string | null;
  region: string;
  taxMode: TaxMode;
  counter: string;
  saleType: 'RETAIL' | 'WHOLESALE' | 'EXPORT';
  creditCash: 'CREDIT' | 'CASH';
  freight?: string;
  otherCharges?: string;
  received: string;
  pendingAmount?: string;
  paymentStatus?: 'OUTSTANDING' | 'PAID';
  total: string;
  roundOff: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  status: string;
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
  }[];
}

interface RecentRateRow {
  billId: string;
  billNumber: string;
  seriesNumber: number;
  date: string;
  docType: string;
  partyId: string;
  partyName: string;
  qty: string;
  rate: string;
  totalCost?: string;
  taxRate: string;
  gstPercent: string;
  discountPct: string;
  discountAmt: string;
}

interface NumberSeriesDto {
  docType: string;
  prefix: string;
  format: string;
  padding: number;
  nextNumber: number;
}

const DOC_TYPE_LABELS: Record<string, string> = {
  SALE_GST: 'TAX INVOICE',
  ESTIMATE: 'ESTIMATE',
  QUOTATION: 'QUOTATION',
  SALES_ORDER: 'SALES ORDER',
  DELIVERY_CHALLAN: 'DELIVERY CHALLAN',
  SALE_RETURN: 'SALE RETURN',
  SALE_EXPORT: 'EXPORT',
  SALE_HARDWARE: 'HARDWARE',
};

export function SalesPage() {
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const me = qc.getQueryData<MeDto>(['me']);
  const company = me?.selectedCompany;

  const [mode, setMode] = React.useState<'list' | 'entry'>(() => (sp.get('new') === '1' || sp.get('edit') ? 'entry' : 'list'));
  const [editingId, setEditingId] = React.useState<string | null>(() => sp.get('edit'));
  const [convertSource, setConvertSource] = React.useState<BillDto | null>(null);
  const [printBill, setPrintBill] = React.useState<BillDto | null>(null);
  const [savedNotice, setSavedNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!savedNotice) return;
    const tmr = setTimeout(() => setSavedNotice(null), 2000);
    return () => clearTimeout(tmr);
  }, [savedNotice]);

  React.useEffect(() => {
    const editParam = sp.get('edit');
    if (editParam) {
      setEditingId(editParam);
      setConvertSource(null);
      setMode('entry');
      setSp({}, { replace: true });
    } else if (sp.get('new') === '1') {
      setEditingId(null);
      setConvertSource(null);
      setMode('entry');
      setSp({}, { replace: true });
    }
  }, [sp, setSp]);

  return mode === 'list' ? (
    <SalesList
      savedNotice={savedNotice}
      onDismissNotice={() => setSavedNotice(null)}
      onNew={() => {
        setSavedNotice(null);
        setEditingId(null);
        setConvertSource(null);
        setMode('entry');
      }}
      onEdit={(b) => {
        setSavedNotice(null);
        setEditingId(b.id);
        setConvertSource(null);
        setMode('entry');
      }}
      onConvertToSale={(b) => {
        setSavedNotice(null);
        setEditingId(null);
        setConvertSource(b);
        setMode('entry');
      }}
      onPrint={(b) => setPrintBill(b)}
      printBill={printBill}
      onClosePrint={() => setPrintBill(null)}
    />
  ) : (
    <SalesEntry
      company={company ?? 'ANGALAMMAN'}
      editingId={editingId}
      convertSource={convertSource}
      onDone={(saved) => {
        setConvertSource(null);
        setMode('list');
        if (saved) setSavedNotice(`Saved bill ${saved.billNumber} (₹ ${formatINR(saved.total)})`);
      }}
      onCancel={() => {
        setConvertSource(null);
        setMode('list');
      }}
    />
  );
}

function SalesList({
  savedNotice,
  onDismissNotice,
  onNew,
  onEdit,
  onConvertToSale,
  onPrint,
  printBill,
  onClosePrint,
}: {
  savedNotice: string | null;
  onDismissNotice: () => void;
  onNew: () => void;
  onEdit: (b: BillDto) => void;
  onConvertToSale: (b: BillDto) => void;
  onPrint: (b: BillDto) => void;
  printBill: BillDto | null;
  onClosePrint: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const me = qc.getQueryData<MeDto>(['me']);
  const company = me?.selectedCompany;
  const [q, setQ] = React.useState('');
  const [docType, setDocType] = React.useState('');
  const [partyId, setPartyId] = React.useState('');
  const [paymentStatus, setPaymentStatus] = React.useState<'ALL' | 'OUTSTANDING' | 'PAID'>('ALL');
  const [creditCash, setCreditCash] = React.useState<'ALL' | 'CASH' | 'CREDIT' | 'BOTH'>('ALL');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [ledgers, setLedgers] = React.useState<LedgerDto[]>([]);
  const [cancelTarget, setCancelTarget] = React.useState<BillDto | null>(null);
  const [cancelReason, setCancelReason] = React.useState('');
  const [lostTarget, setLostTarget] = React.useState<BillDto | null>(null);
  const [lostReason, setLostReason] = React.useState('');
  const [detailOrder, setDetailOrder] = React.useState<BillDto | null>(null);

  React.useEffect(() => {
    if (!company) return;
    void getCachedLedgers(company).then((l) => { if (l.length) setLedgers(l); });
    void syncLedgersCache(company).then(setLedgers).catch(() => null);
    return subscribeSnapshotRefresh(() => {
      void syncLedgersCache(company).then(setLedgers).catch(() => null);
      void qc.invalidateQueries({ queryKey: ['sales'] });
    });
  }, [company, qc]);

  const listQ = useQuery({
    queryKey: ['sales', q, docType, partyId, paymentStatus, creditCash, from, to, page],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), pageSize: '50' });
      if (q.trim()) p.set('q', q.trim());
      if (docType) p.set('docType', docType);
      if (partyId) p.set('partyId', partyId);
      if (paymentStatus !== 'ALL') p.set('paymentStatus', paymentStatus);
      if (creditCash === 'CASH' || creditCash === 'CREDIT') p.set('creditCash', creditCash);
      if (from) p.set('from', from);
      if (to) p.set('to', to);
      return apiFetch<{
        items: BillDto[];
        total: number;
        summary?: { totalNet: string; totalOutstanding: string; totalCredit: string; totalCash: string };
      }>(`/sales?${p}`);
    },
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  React.useEffect(() => {
    setPage(1);
  }, [q, docType, partyId, paymentStatus, creditCash, from, to]);

  async function doCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    await apiFetch(`/sales/${cancelTarget.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: cancelReason }),
    });
    setCancelTarget(null);
    setCancelReason('');
    await qc.invalidateQueries({ queryKey: ['sales'] });
    await qc.invalidateQueries({ queryKey: ['dashboard-tiles'] });
    await qc.invalidateQueries({ queryKey: ['stock-summary'] });
    await qc.invalidateQueries({ queryKey: ['past-bills'] });
  }

  async function doMarkLost(e: React.FormEvent) {
    e.preventDefault();
    if (!lostTarget) return;
    await apiFetch(`/sales/${lostTarget.id}/mark-lost`, {
      method: 'POST',
      body: JSON.stringify({ reason: lostReason.trim() || undefined }),
    });
    setLostTarget(null);
    setLostReason('');
    await qc.invalidateQueries({ queryKey: ['sales'] });
  }

  return (
    <div className="flex h-[calc(100dvh-74px)] flex-col gap-2 overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink">{t('sales.title')}</h1>
            <ShortcutBadge keys="Alt + 1" />
          </div>
          <p className="text-xs text-muted">{listQ.data ? `${listQ.data.total} document(s)` : t('app.loading')}</p>
        </div>
        <Button onClick={onNew}>
          <Plus className="h-4 w-4" /> {t('sales.newBill')}
        </Button>
      </div>

      {savedNotice && (
        <div className="flex shrink-0 items-center justify-between rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-xs font-medium text-success">
          <span>{savedNotice}</span>
          <button type="button" onClick={onDismissNotice} className="ml-4 underline">Dismiss</button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <div className="grid shrink-0 grid-cols-2 items-end gap-2 p-2.5 sm:grid-cols-4 lg:grid-cols-7">
          <Input label="Search Bill No / Party" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. 386 or Murugan" />
          <PartySearchSelect
            label="Party"
            value={partyId}
            onChange={(id) => setPartyId(id)}
            options={ledgers.filter((l) => l.isActive)}
            allLabel="All Parties"
          />
          <Select label="Document Type" value={docType} onChange={(e) => setDocType(e.target.value)}>
            <option value="">All Sales Docs</option>
            {SALES_DOC_TYPES.map((t) => (
              <option key={t} value={t}>{t.replaceAll('_', ' ')}</option>
            ))}
          </Select>
          <Select label="Payment Status" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as 'ALL' | 'OUTSTANDING' | 'PAID')}>
            <option value="ALL">All</option>
            <option value="OUTSTANDING">Outstanding</option>
            <option value="PAID">Paid</option>
          </Select>
          <Select label="Mode" value={creditCash} onChange={(e) => setCreditCash(e.target.value as 'ALL' | 'CASH' | 'CREDIT' | 'BOTH')}>
            <option value="ALL">All (Cash &amp; Credit)</option>
            <option value="CASH">Cash</option>
            <option value="CREDIT">Credit</option>
            <option value="BOTH">Both (Cash &amp; Credit)</option>
          </Select>
          <Input label="From Date" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <div className="flex items-end gap-1">
            <div className="min-w-0 flex-1">
              <Input label="To Date" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
            {(from || to) && (
              <Button size="sm" variant="ghost" onClick={() => { setFrom(''); setTo(''); }} className="shrink-0 px-2">
                ✕
              </Button>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto border-t border-border">
          <table className="w-full border-collapse text-sm">
            <thead className="sticky top-0 z-10 bg-zebra shadow-sm">
              <tr className="border-b border-border bg-zebra text-left text-xs font-semibold text-muted">
                <th className="px-3 py-2">Bill No</th>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Mode</th>
                <th className="px-3 py-2">Party</th>
                <th className="px-3 py-2 text-left">Total</th>
                <th className="px-3 py-2 text-left">Received</th>
                <th className="px-3 py-2 text-left">Pending</th>
                <th className="px-3 py-2 text-left"></th>
                <th className="px-3 py-2 text-left">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(listQ.data?.items ?? [])
                .filter((b) => {
                  if (creditCash !== 'BOTH') return true;
                  const isQ = b.docType === 'QUOTATION' || b.docType === 'ESTIMATE';
                  const pend = Number(b.pendingAmount ?? Math.max(0, Number(b.total) - Number(b.received || 0)));
                  return b.transport?.payMode === 'SPLIT' || (!isQ && Number(b.received || 0) > 0 && pend > 0);
                })
                .map((b) => {
                const isQuote = b.docType === 'QUOTATION' || b.docType === 'ESTIMATE';
                const isOrder = b.docType === 'SALES_ORDER' || b.docType === 'DELIVERY_CHALLAN';
                const qStatus = b.quotationStatus ?? 'PENDING';
                const isPendingQuote = isQuote && qStatus === 'PENDING';
                const isConvertedOrder = isOrder && (!!b.convertedBillId || b.quotationStatus === 'CONVERTED');
                return (
                  <tr
                    key={b.id}
                    onClick={() => {
                      if (!isQuote || isPendingQuote) onEdit(b);
                    }}
                    className={`${!isQuote || isPendingQuote ? 'cursor-pointer' : ''} border-b border-border even:bg-zebra/40 hover:bg-zebra`}
                  >
                    <td className="px-3 py-2 font-mono text-xs font-semibold whitespace-nowrap">
                      <div>{b.billNumber}</div>
                      {isQuote && b.validUntil && (
                        <div className="text-[10px] font-normal text-muted">Valid: {formatDate(b.validUntil)}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-xs whitespace-nowrap">{formatDate(b.date)}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="flex flex-nowrap items-center gap-1.5">
                        <Badge>{b.docType.replaceAll('_', ' ')}</Badge>
                        {isQuote && (
                          <span
                            className={`text-xs font-bold ${
                              qStatus === 'CONVERTED'
                                ? 'text-emerald-700'
                                : qStatus === 'LOST'
                                  ? 'text-muted'
                                  : 'text-danger'
                            }`}
                          >
                            {qStatus === 'CONVERTED' ? 'Converted' : qStatus === 'LOST' ? 'Lost' : 'Pending'}
                          </span>
                        )}
                        {isConvertedOrder && (
                          <span className="text-xs font-bold text-emerald-700">Converted</span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {(() => {
                        const isSplit = b.transport?.payMode === 'SPLIT';
                        const isBoth =
                          isSplit ||
                          (!isQuote && Number(b.received || 0) > 0 && Number(b.pendingAmount ?? Math.max(0, Number(b.total) - Number(b.received || 0))) > 0);
                        return (
                          <Badge tone={isBoth ? 'warning' : b.creditCash === 'CASH' ? 'success' : 'info'}>
                            {isBoth ? 'CASH & CREDIT' : b.creditCash}
                          </Badge>
                        );
                      })()}
                    </td>
                    <td className="px-3 py-2 font-medium">{b.partyName}</td>
                    <td className="px-3 py-2 text-left tabular-nums font-semibold whitespace-nowrap">₹ {formatINR(b.total)}</td>
                    <td className="px-3 py-2 text-left tabular-nums text-success font-medium whitespace-nowrap">
                      {isQuote ? <span className="text-muted">—</span> : `₹ ${formatINR(b.received)}`}
                    </td>
                    <td className="px-3 py-2 text-left tabular-nums font-medium whitespace-nowrap">
                      {isQuote ? (
                        <span className="text-muted">—</span>
                      ) : b.paymentStatus === 'OUTSTANDING' ? (
                        <span className="text-danger">₹ {formatINR(b.pendingAmount ?? b.total)}</span>
                      ) : (
                        <span className="text-muted">₹ 0.00</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-left whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {isPendingQuote ? (
                        <div className="flex flex-nowrap justify-start gap-1.5">
                          <Button size="sm" onClick={() => onConvertToSale(b)} className="whitespace-nowrap">
                            Convert to Sale
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => setLostTarget(b)} className="whitespace-nowrap">
                            Mark as Lost
                          </Button>
                        </div>
                      ) : isOrder && !isConvertedOrder ? (
                        <div className="flex flex-nowrap justify-start gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => setDetailOrder(b)} className="whitespace-nowrap">
                            Details
                          </Button>
                          <Button size="sm" onClick={() => onConvertToSale(b)} className="whitespace-nowrap">
                            Convert to Sale
                          </Button>
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-left whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="flex flex-nowrap justify-start gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => onPrint(b)} className="whitespace-nowrap">
                          <Printer className="h-3.5 w-3.5" /> Print
                        </Button>
                        {(!isQuote || isPendingQuote) && (
                          <Button size="sm" variant="secondary" onClick={() => onEdit(b)}>Edit</Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!listQ.data?.items.length && (
                <tr><td colSpan={10} className="px-3 py-8 text-center text-muted">No bills yet. Click "New Sales Bill" to start.</td></tr>
              )}
            </tbody>
          </table>
        </div>

        {(() => {
          const sum = listQ.data?.summary;
          const total = listQ.data?.total ?? 0;
          const totalPages = Math.max(1, Math.ceil(total / 50));
          return (
            <>
              {total > 50 && (
                <div className="flex items-center justify-between border-t border-border bg-surface px-4 py-1.5 text-xs text-muted">
                  <span>Page {page} of {totalPages} ({total} bills)</span>
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label="Previous page"
                      title="Previous page"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      &lt;
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label="Next page"
                      title="Next page"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      &gt;
                    </Button>
                  </div>
                </div>
              )}
              <div className="grid shrink-0 grid-cols-2 divide-y divide-border border-t border-border bg-zebra/50 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                <div className="px-4 py-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Total Net Sales</div>
                  <div className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">₹ {formatINR(sum?.totalNet ?? '0.00')}</div>
                </div>
                <div className="px-4 py-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Total Outstanding</div>
                  <div className="mt-0.5 text-lg font-extrabold tabular-nums text-danger">₹ {formatINR(sum?.totalOutstanding ?? '0.00')}</div>
                </div>
                <div className="px-4 py-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Total Credit</div>
                  <div className="mt-0.5 text-lg font-extrabold tabular-nums text-info">₹ {formatINR(sum?.totalCredit ?? '0.00')}</div>
                </div>
                <div className="px-4 py-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Total Cash</div>
                  <div className="mt-0.5 text-lg font-extrabold tabular-nums text-success">₹ {formatINR(sum?.totalCash ?? '0.00')}</div>
                </div>
              </div>
            </>
          );
        })()}
      </div>

      <Modal open={!!detailOrder} wide title={`${detailOrder?.docType.replaceAll('_', ' ') ?? 'Order'} Details — ${detailOrder?.billNumber ?? ''}`} onClose={() => setDetailOrder(null)}>
        {detailOrder && (
          <div className="space-y-3">
            <div className="grid gap-2 rounded-lg border border-border bg-zebra/50 p-3 text-xs sm:grid-cols-4">
              <div><div className="text-muted">Party</div><div className="font-bold text-ink">{detailOrder.partyName}</div></div>
              <div><div className="text-muted">Date</div><div className="font-semibold tabular-nums">{formatDate(detailOrder.date)}</div></div>
              <div><div className="text-muted">Mode</div><div className="font-semibold">{detailOrder.creditCash} · {detailOrder.saleType}</div></div>
              <div><div className="text-muted">Total</div><div className="font-extrabold text-primary tabular-nums">₹ {formatINR(detailOrder.total)}</div></div>
            </div>
            <div className="max-h-64 overflow-y-auto rounded-lg border border-border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-zebra text-left text-muted">
                  <tr className="border-b border-border">
                    <th className="px-2 py-1.5">SNo</th>
                    <th className="px-2 py-1.5">Product</th>
                    <th className="px-2 py-1.5">HSN</th>
                    <th className="px-2 py-1.5 text-left">Qty</th>
                    <th className="px-2 py-1.5 text-left">Rate</th>
                    <th className="px-2 py-1.5 text-left">GST %</th>
                  </tr>
                </thead>
                <tbody>
                  {detailOrder.lines.map((l, idx) => (
                    <tr key={`${l.itemId}-${idx}`} className="border-b border-border">
                      <td className="px-2 py-1.5 text-muted tabular-nums">{idx + 1}</td>
                      <td className="px-2 py-1.5 font-medium">{l.description}</td>
                      <td className="px-2 py-1.5 font-mono">{l.hsn}</td>
                      <td className="px-2 py-1.5 tabular-nums">{Math.round(Number(l.qty))} {l.unit}</td>
                      <td className="px-2 py-1.5 tabular-nums">₹ {formatINR(l.rate)}</td>
                      <td className="px-2 py-1.5 tabular-nums">{l.gstPercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-surface p-2.5 text-xs">
              <div><span className="text-muted">Taxable:</span> <b className="tabular-nums">₹ {formatINR(detailOrder.taxable)}</b></div>
              <div><span className="text-muted">Received:</span> <b className="text-success tabular-nums">₹ {formatINR(detailOrder.received)}</b></div>
              <div><span className="text-muted">Pending:</span> <b className="text-danger tabular-nums">₹ {formatINR(detailOrder.pendingAmount ?? '0.00')}</b></div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button size="sm" variant="secondary" onClick={() => setDetailOrder(null)}>Close</Button>
              <Button size="sm" variant="secondary" onClick={() => { const b = detailOrder; setDetailOrder(null); onPrint(b); }}>
                <Printer className="h-3.5 w-3.5" /> Print
              </Button>
              <Button size="sm" variant="secondary" onClick={() => { const b = detailOrder; setDetailOrder(null); onConvertToSale(b); }}>
                Convert to Sale
              </Button>
              <Button size="sm" onClick={() => { const b = detailOrder; setDetailOrder(null); onEdit(b); }}>
                Edit Order
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!cancelTarget} title={`Cancel Bill ${cancelTarget?.billNumber ?? ''}`} onClose={() => setCancelTarget(null)}>
        <form onSubmit={doCancel} className="space-y-3">
          <p className="text-xs text-muted">Bills are never silently deleted. Stock movements will be reversed and logged (BR-13).</p>
          <Input label="Cancellation Reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} required minLength={2} autoFocus />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCancelTarget(null)}>Close</Button>
            <Button type="submit" variant="danger">Confirm Cancel</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!lostTarget} title={`Mark ${lostTarget?.billNumber ?? ''} as Lost`} onClose={() => setLostTarget(null)}>
        <form onSubmit={doMarkLost} className="space-y-3">
          <p className="text-xs text-muted">
            Once marked Lost, this {lostTarget?.docType.toLowerCase()} cannot be converted to a sale again.
          </p>
          <Input
            label="Reason (Optional)"
            value={lostReason}
            onChange={(e) => setLostReason(e.target.value)}
            placeholder="e.g. Customer went with competitor / Price issue"
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setLostTarget(null)}>Close</Button>
            <Button type="submit" variant="danger">Confirm Lost</Button>
          </div>
        </form>
      </Modal>

      <PrintShareModal bill={printBill} onClose={onClosePrint} />
    </div>
  );
}

function SalesEntry({
  company,
  editingId,
  convertSource,
  onDone,
  onCancel,
}: {
  company: string;
  editingId: string | null;
  convertSource?: BillDto | null;
  onDone: (saved?: BillDto) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const draftKey = `ubi_sales_draft_${company}`;
  const [items, setItems] = React.useState<ItemDto[]>([]);
  const [ledgers, setLedgers] = React.useState<LedgerDto[]>([]);
  const [rules, setRules] = React.useState<Record<string, TaxMode>>({ PRIMARY: 'CGST_SGST', SECONDARY: 'IGST', THIRD: 'EXEMPT' });
  const [estimateEnabled, setEstimateEnabled] = React.useState(true);
  const [seriesList, setSeriesList] = React.useState<NumberSeriesDto[]>([]);
  const [editingBillNumber, setEditingBillNumber] = React.useState<string>('');

  const [docType, setDocType] = React.useState<string>(company === 'BHAGAVATHI' ? 'SALE_HARDWARE' : 'SALE_GST');
  const [date, setDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [validUntil, setValidUntil] = React.useState(() => new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10));
  const [partyId, setPartyId] = React.useState('');
  const [partyQuery, setPartyQuery] = React.useState('');
  const [partyDropOpen, setPartyDropOpen] = React.useState(false);
  const [partyHighlight, setPartyHighlight] = React.useState(0);
  const [shipToId, setShipToId] = React.useState('');
  const [counter, setCounter] = React.useState('Main Counter');
  const [saleType, setSaleType] = React.useState<'RETAIL' | 'WHOLESALE' | 'EXPORT'>('WHOLESALE');
  const [creditCash, setCreditCash] = React.useState<'CREDIT' | 'CASH'>('CREDIT');
  const [freight, setFreight] = React.useState('0');
  const [otherCharges, setOtherCharges] = React.useState('0');
  const [received, setReceived] = React.useState('0');
  const [splitPayOpen, setSplitPayOpen] = React.useState(false);
  const [payCash, setPayCash] = React.useState('');
  const [payBank, setPayBank] = React.useState('');
  const [lines, setLines] = React.useState<GridLine[]>([emptyLine()]);
  const [focusedRowIdx, setFocusedRowIdx] = React.useState(0);
  const [itemDropIdx, setItemDropIdx] = React.useState<number | null>(null);
  const [itemSearch, setItemSearch] = React.useState('');
  const [itemHighlight, setItemHighlight] = React.useState(0);
  const [transport, setTransport] = React.useState<Record<string, string>>({});
  const [addonsOpen, setAddonsOpen] = React.useState(false);
  const [optionOpen, setOptionOpen] = React.useState(false);
  const [pasteOpen, setPasteOpen] = React.useState(false);
  const [pasteText, setPasteText] = React.useState('');
  const [discountOpen, setDiscountOpen] = React.useState(false);
  const [billDiscMode, setBillDiscMode] = React.useState<'PCT' | 'AMT'>('PCT');
  const [billDiscVal, setBillDiscVal] = React.useState('0');
  const [entryCancelOpen, setEntryCancelOpen] = React.useState(false);
  const [entryCancelReason, setEntryCancelReason] = React.useState('');

  const [allPartiesRecent, setAllPartiesRecent] = React.useState(false);
  const [recentData, setRecentData] = React.useState<{ items: RecentRateRow[]; lastPurchaseCost: string | null }>({ items: [], lastPurchaseCost: null });
  const [recentHighlight, setRecentHighlight] = React.useState(0);
  const [inspectItemId, setInspectItemId] = React.useState<string | null>(null);

  const inspectItemQ = useQuery({
    queryKey: ['item-stock-ledger', inspectItemId],
    queryFn: () =>
      apiFetch<{
        item: { code: string; name: string; unit: string };
        rows: { id: string; date: string; sourceType: string; qty: string; rate: string; balance: string; note: string | null }[];
        currentStock: string;
      }>(`/stock/items/${inspectItemId}/ledger`),
    enabled: !!inspectItemId,
  });

  const [partyBal, setPartyBal] = React.useState<{ amount: string; type: string } | null>(null);
  const [lastRates, setLastRates] = React.useState<Record<string, { rate: string }>>({});
  const [err, setErr] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [draftNotice, setDraftNotice] = React.useState<string | null>(null);

  const headerRefs = React.useRef<Record<string, HTMLElement | null>>({});
  const cellRefs = React.useRef<Record<string, HTMLInputElement | HTMLSelectElement | null>>({});
  const recentPanelRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const loadMasters = async () => {
      const [freshItems, freshLedgers] = await Promise.all([
        syncItemsCache(company as never).catch(() => getCachedItems(company as never)),
        syncLedgersCache(company as never).catch(() => getCachedLedgers(company as never)),
      ]);
      setItems(freshItems);
      setLedgers(freshLedgers);

      if (!editingId && !convertSource) {
        const d = await get<{ partyId: string; partyQuery?: string; docType: string; date: string; lines: GridLine[] }>(draftKey);
        if (d && d.lines?.some((l) => l.itemId)) {
          const itemById = new Map(freshItems.map((it) => [it.id, it]));
          const itemByCode = new Map(freshItems.map((it) => [it.code.toUpperCase(), it]));
          const validParty = freshLedgers.find((l) => l.id === d.partyId)
            ?? (d.partyQuery ? freshLedgers.find((l) => l.name.toUpperCase() === d.partyQuery!.toUpperCase()) : undefined);

          const remappedLines = d.lines
            .map((l) => {
              if (!l.itemId) return l;
              const match = itemById.get(l.itemId) ?? (l.code ? itemByCode.get(l.code.toUpperCase()) : undefined);
              if (!match) return null;
              return {
                ...l,
                itemId: match.id,
                unitId: match.unitId,
                unit: match.unit,
                discountAmt: l.discountAmt ?? calcDiscAmtFromPct(l.qty, l.rate, l.discountPct),
                discountMode: l.discountMode ?? 'pct',
              };
            })
            .filter((x): x is GridLine => x !== null);

          if (remappedLines.some((l) => l.itemId) && (validParty || !d.partyId)) {
            if (validParty) {
              setPartyId(validParty.id);
              setPartyQuery(validParty.name);
            }
            setDocType(d.docType);
            setDate(d.date);
            setLines(remappedLines);
            setDraftNotice('Restored unsaved local draft (BR-12).');
          } else {
            await del(draftKey);
          }
        }
      }
    };

    void loadMasters();
    const unsubSync = subscribeSnapshotRefresh(() => {
      void Promise.all([syncItemsCache(company as never), syncLedgersCache(company as never)])
        .then(([fi, fl]) => {
          setItems(fi);
          setLedgers(fl);
        })
        .catch(() => null);
    });
    void apiFetch<{ rules: { region: string; taxMode: TaxMode }[] }>('/tax-config/region-rules').then((r) => {
      setRules(Object.fromEntries(r.rules.map((x) => [x.region, x.taxMode])));
    });
    void apiFetch<{ estimateEnabled: boolean }>('/settings').then((s) => setEstimateEnabled(s.estimateEnabled));
    void apiFetch<{ items: NumberSeriesDto[] }>('/number-series').then((r) => setSeriesList(r.items)).catch(() => null);

    if (editingId) {
      void apiFetch<BillDto>(`/sales/${editingId}`).then((b) => {
        setDocType(b.docType);
        setEditingBillNumber(b.billNumber);
        setDate(b.date);
        if (b.validUntil) setValidUntil(b.validUntil);
        setPartyId(b.partyId);
        setPartyQuery(b.partyName);
        setShipToId(b.shipToId ?? '');
        setCounter(b.counter);
        setSaleType(b.saleType);
        setCreditCash(b.creditCash);
        setReceived(b.received);
        setFreight(b.freight ?? '0');
        setOtherCharges(b.otherCharges ?? '0');
        setTransport(b.transport ?? {});
        if (b.transport?.payMode === 'SPLIT' || Number(b.transport?.payCash || 0) > 0 || Number(b.transport?.payBank || 0) > 0) {
          setSplitPayOpen(true);
          setPayCash(b.transport?.payCash ?? '');
          setPayBank(b.transport?.payBank ?? '');
        } else {
          setSplitPayOpen(false);
          setPayCash('');
          setPayBank('');
        }
        setLines(
          b.lines.map((l) => {
            const qStr = String(Math.round(Number(l.qty)));
            return {
              itemId: l.itemId,
              code: '',
              description: l.description,
              hsn: l.hsn,
              gstPercent: l.gstPercent,
              qty: qStr,
              unitId: l.unitId,
              unit: l.unit,
              rate: l.rate,
              discountPct: l.discountPct,
              discountAmt: calcDiscAmtFromPct(qStr, l.rate, l.discountPct),
              discountMode: 'pct',
            };
          }),
        );
      });
    } else if (convertSource) {
      setDocType(company === 'BHAGAVATHI' ? 'SALE_HARDWARE' : 'SALE_GST');
      setDate(new Date().toISOString().slice(0, 10));
      setPartyId(convertSource.partyId);
      setPartyQuery(convertSource.partyName);
      setShipToId(convertSource.shipToId ?? '');
      setCounter(convertSource.counter);
      setSaleType(convertSource.saleType);
      setCreditCash(convertSource.creditCash);
      setFreight(convertSource.freight ?? '0');
      setOtherCharges(convertSource.otherCharges ?? '0');
      const srcIsQuote = convertSource.docType === 'QUOTATION' || convertSource.docType === 'ESTIMATE';
      setReceived(srcIsQuote ? '0' : (convertSource.received || '0'));
      setTransport({
        ...(convertSource.transport ?? {}),
        ...(convertSource.transport?.orderNo ? {} : { orderNo: convertSource.billNumber }),
        ...(convertSource.transport?.orderDate ? {} : { orderDate: formatDate(convertSource.date) }),
      });
      setLines(
        convertSource.lines.map((l) => {
          const qStr = String(Math.round(Number(l.qty)));
          return {
            itemId: l.itemId,
            code: '',
            description: l.description,
            hsn: l.hsn,
            gstPercent: l.gstPercent,
            qty: qStr,
            unitId: l.unitId,
            unit: l.unit,
            rate: l.rate,
            discountPct: l.discountPct,
            discountAmt: calcDiscAmtFromPct(qStr, l.rate, l.discountPct),
            discountMode: 'pct',
          };
        }),
      );
      setDraftNotice(`Converting ${convertSource.docType} ${convertSource.billNumber} to Sales Bill — enter Received Amount and Save to mark it Converted.`);
    }
    return unsubSync;
  }, [company, editingId, convertSource, draftKey]);

  React.useEffect(() => {
    if (!items.length) return;
    setLines((prev) =>
      prev.some((l) => l.itemId && !l.code)
        ? prev.map((l) => (l.itemId && !l.code ? { ...l, code: items.find((it) => it.id === l.itemId)?.code ?? '' } : l))
        : prev,
    );
  }, [items]);

  React.useEffect(() => {
    if (!editingId && partyId && !partyQuery) {
      const p = ledgers.find((l) => l.id === partyId);
      if (p) setPartyQuery(p.name);
    }
  }, [ledgers, partyId, partyQuery, editingId]);

  React.useEffect(() => {
    if (editingId) return;
    if (lines.some((l) => l.itemId)) {
      void set(draftKey, { partyId, partyQuery, docType, date, lines });
    }
  }, [partyId, partyQuery, docType, date, lines, editingId, draftKey]);

  React.useEffect(() => {
    if (!partyId) {
      setPartyBal(null);
      setLastRates({});
      return;
    }
    void apiFetch<{ amount: string; type: string }>(`/ledgers/${partyId}/balance`).then(setPartyBal).catch(() => null);
    void apiFetch<{ rates: Record<string, { rate: string }> }>(`/ledgers/${partyId}/last-rates`).then((r) => setLastRates(r.rates)).catch(() => null);
  }, [partyId]);

  const focusedItemId = lines[focusedRowIdx]?.itemId ?? '';

  React.useEffect(() => {
    if (!focusedItemId) {
      setRecentData({ items: [], lastPurchaseCost: null });
      return;
    }
    const qs = new URLSearchParams({
      itemId: focusedItemId,
      limit: '20',
      allParties: String(allPartiesRecent),
      ...(partyId ? { partyId } : {}),
    });
    void apiFetch<{ items: RecentRateRow[]; lastPurchaseCost: string | null }>(`/sales/recent-rates?${qs}`)
      .then((res) => {
        setRecentData(res);
        setRecentHighlight(0);
      })
      .catch(() => null);
  }, [focusedItemId, partyId, allPartiesRecent]);

  const activeLedgers = React.useMemo(
    () => ledgers.filter((l) => l.isActive && (l.category === 'BUYER' || l.category === 'BOTH' || l.id === partyId)),
    [ledgers, partyId],
  );
  const filteredLedgers = React.useMemo(() => {
    const q = partyQuery.trim().toUpperCase();
    if (!q) return activeLedgers.slice(0, 50);
    const starts: LedgerDto[] = [];
    const wordStarts: LedgerDto[] = [];
    const contains: LedgerDto[] = [];
    for (const l of activeLedgers) {
      const name = l.name.toUpperCase();
      const city = (l.city ?? '').toUpperCase();
      if (name.startsWith(q)) starts.push(l);
      else if (name.includes(` ${q}`) || city.startsWith(q)) wordStarts.push(l);
      else if (name.includes(q) || city.includes(q)) contains.push(l);
    }
    return [...starts, ...wordStarts, ...contains].slice(0, 50);
  }, [activeLedgers, partyQuery]);

  const party = ledgers.find((l) => l.id === partyId);
  const taxMode: TaxMode = party ? (rules[party.region] ?? 'CGST_SGST') : 'CGST_SGST';

  // Auto-fill Addons fields on new bills; tracks auto-filled values so switching Party or Cash/Credit updates cleanly without overwriting manual edits
  const lastAutoAddonRef = React.useRef<{ partyId?: string; creditCash?: string; dest?: string; pos?: string; terms?: string }>({});
  React.useEffect(() => {
    if (editingId) {
      lastAutoAddonRef.current = {};
      return;
    }
    const defs = loadAddonDefaults(company);
    const prevAuto = lastAutoAddonRef.current;

    if (party && prevAuto.partyId !== party.id) {
      if (!convertSource && (!freight || freight === '0') && defs.defaultFreight && defs.defaultFreight !== '0') {
        setFreight(defs.defaultFreight);
      }
      if (!convertSource && (!otherCharges || otherCharges === '0') && defs.defaultOtherCharges && defs.defaultOtherCharges !== '0') {
        setOtherCharges(defs.defaultOtherCharges);
      }
    }

    const nextDest = defs.autoFillFromParty && party ? (party.city ?? '') : '';
    const nextPos = defs.autoFillFromParty && party ? formatPlaceOfSupply(party.stateCode) : '';
    const nextTerms = defs.termsOfPayment || (creditCash === 'CASH' ? 'Immediate / Cash' : 'Credit');

    setTransport((prev) => {
      const next: Record<string, string> = { ...prev };
      let changed = false;

      const setAuto = (k: string, val: string, prevVal?: string) => {
        if (!val) return;
        const cur = next[k] ?? '';
        if (!cur || cur === prevVal) {
          if (cur !== val) {
            next[k] = val;
            changed = true;
          }
        }
      };

      setAuto('dispatchedThrough', defs.dispatchedThrough);
      setAuto('vehicleNo', defs.vehicleNo);
      setAuto('deliveryNote', defs.deliveryNote);
      setAuto('termsOfPayment', nextTerms, prevAuto.terms);
      if (party) {
        setAuto('destination', nextDest, prevAuto.dest);
        setAuto('placeOfSupply', nextPos, prevAuto.pos);
      }
      return changed ? next : prev;
    });

    lastAutoAddonRef.current = {
      partyId: party?.id,
      creditCash,
      dest: nextDest,
      pos: nextPos,
      terms: nextTerms,
    };
  }, [company, editingId, convertSource, party, creditCash, freight, otherCharges]);

  const previewBillNo = React.useMemo(() => {
    if (editingId && editingBillNumber) return editingBillNumber;
    const s = seriesList.find((x) => x.docType === docType);
    if (!s) return 'AUTO';
    const d = new Date(`${date}T00:00:00Z`);
    const m = d.getUTCMonth();
    const startYear = m >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1;
    return formatSeriesNumber(s.format, {
      prefix: s.prefix,
      number: s.nextNumber,
      fy: financialYearFromStart(startYear),
      padding: s.padding,
    });
  }, [editingId, editingBillNumber, seriesList, docType, date]);

  const validCalcLines = lines
    .filter((l) => l.itemId && Number(l.qty) > 0)
    .map((l) => {
      const pctNum = Number(l.discountPct);
      const safePct = Number.isFinite(pctNum) ? Math.max(0, Math.min(100, pctNum)) : 0;
      const amtNum = Number(l.discountAmt);
      const safeAmt = Number.isFinite(amtNum) ? Math.max(0, amtNum) : 0;
      return {
        itemId: l.itemId,
        description: l.description,
        hsn: l.hsn,
        gstPercent: l.gstPercent,
        qty: l.qty || '0',
        unitId: l.unitId,
        rate: l.rate || '0',
        discountPct: new Decimal(safePct).toFixed(2),
        ...(l.discountMode === 'amt' ? { discountAmt: new Decimal(safeAmt).toFixed(2) } : {}),
      };
    });

  const calc = calculateBill({
    lines: validCalcLines,
    taxMode,
    freight: freight || '0',
    otherCharges: otherCharges || '0',
    isEstimate: docType === 'ESTIMATE',
  });

  const totalQty = React.useMemo(
    () => lines.reduce((acc, l) => (l.itemId ? acc.plus(l.qty || 0) : acc), new Decimal(0)),
    [lines],
  );
  const totalDiscAmt = React.useMemo(
    () => calc.lines.reduce((acc, l) => acc.plus(l.discountAmt), new Decimal(0)),
    [calc.lines],
  );
  const netTotalDec = new Decimal(calc.total || 0);
  const balanceDec = netTotalDec.minus(received || 0);

  function selectParty(l: LedgerDto) {
    setPartyId(l.id);
    setPartyQuery(l.name);
    setPartyDropOpen(false);
    setTimeout(() => headerRefs.current.docType?.focus(), 10);
  }

  function selectItem(idx: number, itemId: string) {
    const it = items.find((x) => x.id === itemId);
    if (!it) return;
    const lr = lastRates[it.id]?.rate;
    const autoRate = lr && Number(lr) > 0 ? lr : it.saleRate;
    setLines((prev) =>
      prev.map((row, i) =>
        i === idx
          ? recalcLineDiscount(
              {
                ...row,
                itemId: it.id,
                code: it.code,
                description: it.printName || it.name,
                hsn: it.hsn,
                gstPercent: it.gstPercent,
                unitId: it.unitId,
                unit: it.unit,
                rate: autoRate,
              },
              row.qty,
              autoRate,
            )
          : row,
      ),
    );
    setFocusedRowIdx(idx);
  }

  function updateLine(idx: number, patch: Partial<GridLine>) {
    setLines((prev) =>
      prev.map((r, i) => {
        if (i !== idx) return r;
        const merged = { ...r, ...patch };
        if (
          ('qty' in patch || 'rate' in patch) &&
          !('discountPct' in patch) &&
          !('discountAmt' in patch) &&
          !('discountMode' in patch)
        ) {
          return recalcLineDiscount(merged);
        }
        return merged;
      }),
    );
  }

  function applyRecentRow(r: RecentRateRow) {
    const gross = new Decimal(lines[focusedRowIdx]?.qty || 0).times(r.rate || 0);
    updateLine(focusedRowIdx, {
      rate: r.rate,
      discountPct: r.discountPct,
      discountAmt: gross.times(r.discountPct || 0).div(100).toFixed(2),
      discountMode: 'pct',
    });
    cellRefs.current[`rate-${focusedRowIdx}`]?.focus();
  }

  function handleGridKey(e: React.KeyboardEvent, idx: number, field: 'code' | 'item' | 'qty' | 'rate' | 'disc') {
    if (e.key === 'F4') {
      e.preventDefault();
      recentPanelRef.current?.focus();
      return;
    }
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (field === 'code') {
      const codeNeedle = (lines[idx]?.code ?? '').trim().toUpperCase();
      if (codeNeedle) {
        const match = items.find((x) => x.code.toUpperCase() === codeNeedle);
        if (match) {
          selectItem(idx, match.id);
          cellRefs.current[`qty-${idx}`]?.focus();
          return;
        }
      }
      cellRefs.current[`item-${idx}`]?.focus();
    } else if (field === 'item') {
      cellRefs.current[`qty-${idx}`]?.focus();
    } else if (field === 'qty') {
      cellRefs.current[`rate-${idx}`]?.focus();
    } else if (field === 'rate') {
      cellRefs.current[`disc-${idx}`]?.focus();
    } else if (field === 'disc') {
      if (idx === lines.length - 1) {
        setLines((prev) => [...prev, emptyLine()]);
      }
      setFocusedRowIdx(idx + 1);
      setTimeout(() => cellRefs.current[`code-${idx + 1}`]?.focus(), 20);
    }
  }

  function applyBillDiscount() {
    const val = new Decimal(billDiscVal || 0);
    if (val.lt(0)) return;
    if (billDiscMode === 'PCT') {
      const pct = val.gt(100) ? new Decimal(100) : val;
      const pctStr = pct.toFixed(2);
      setLines((prev) =>
        prev.map((l) =>
          l.itemId
            ? {
                ...l,
                discountMode: 'pct',
                discountPct: pctStr,
                discountAmt: calcDiscAmtFromPct(l.qty, l.rate, pctStr),
              }
            : l,
        ),
      );
    } else {
      const activeIndices = lines.map((l, i) => (l.itemId && Number(l.qty) > 0 ? i : -1)).filter((i) => i >= 0);
      const grossTotal = activeIndices.reduce(
        (s, i) => s.plus(new Decimal(lines[i]!.qty || 0).times(lines[i]!.rate || 0)),
        new Decimal(0),
      );
      if (grossTotal.gt(0)) {
        const capped = val.gt(grossTotal) ? grossTotal : val;
        let allocated = new Decimal(0);
        setLines((prev) =>
          prev.map((l, i) => {
            const pos = activeIndices.indexOf(i);
            if (pos === -1) return l;
            const gross = new Decimal(l.qty || 0).times(l.rate || 0);
            const share =
              pos === activeIndices.length - 1
                ? capped.minus(allocated)
                : new Decimal(gross.div(grossTotal).times(capped).toFixed(2));
            allocated = allocated.plus(share);
            const safeShare = share.lt(0) ? new Decimal(0) : share.gt(gross) ? gross : share;
            const pct = gross.gt(0) ? safeShare.div(gross).times(100).toFixed(2) : '0';
            return {
              ...l,
              discountMode: 'amt',
              discountAmt: safeShare.toFixed(2),
              discountPct: Number(pct).toString(),
            };
          }),
        );
      }
    }
    setDiscountOpen(false);
  }

  async function copyPreviousBill() {
    if (!partyId) {
      setErr('Select a party first to copy their previous bill.');
      return;
    }
    try {
      const prev = await apiFetch<BillDto>(`/sales/party/${partyId}/previous`);
      setLines(
        prev.lines.map((l) => {
          const qStr = String(Number(l.qty));
          return {
            itemId: l.itemId,
            code: items.find((it) => it.id === l.itemId)?.code ?? '',
            description: l.description,
            hsn: l.hsn,
            gstPercent: l.gstPercent,
            qty: qStr,
            unitId: l.unitId,
            unit: l.unit,
            rate: l.rate,
            discountPct: l.discountPct,
            discountAmt: calcDiscAmtFromPct(qStr, l.rate, l.discountPct),
            discountMode: 'pct',
          };
        }),
      );
      setDraftNotice(`Copied ${prev.lines.length} line(s) from bill ${prev.billNumber}.`);
      setOptionOpen(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No previous bill found');
    }
  }

  function applyExcelPaste() {
    const rows = pasteText.split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
    const parsed: GridLine[] = [];
    for (const r of rows) {
      const [codeOrName = '', qtyStr = '1', rateStr] = r.split(/\t|,/);
      const needle = codeOrName.trim().toLowerCase();
      const it = items.find((x) => x.code.toLowerCase() === needle || x.name.toLowerCase().includes(needle));
      if (!it) continue;
      parsed.push({
        itemId: it.id,
        code: it.code,
        description: it.printName || it.name,
        hsn: it.hsn,
        gstPercent: it.gstPercent,
        qty: qtyStr.trim() || '1',
        unitId: it.unitId,
        unit: it.unit,
        rate: rateStr?.trim() || lastRates[it.id]?.rate || it.saleRate,
        discountPct: '0',
        discountAmt: '0.00',
        discountMode: 'pct',
      });
    }
    if (parsed.length) setLines(parsed);
    setPasteOpen(false);
    setPasteText('');
  }

  const saveBillAction = React.useCallback(async (overrideDocType?: string) => {
    setErr(null);
    if (!partyId) {
      setErr('Select a party.');
      return;
    }
    if (!validCalcLines.length) {
      setErr('Add at least one product.');
      return;
    }
    const effectiveDocType = overrideDocType ?? docType;
    const isQuoteDoc = effectiveDocType === 'QUOTATION' || effectiveDocType === 'ESTIMATE';
    const payload = {
      docType: effectiveDocType,
      date,
      partyId,
      shipToId: shipToId || null,
      counter,
      saleType,
      creditCash,
      freight: freight || '0',
      otherCharges: otherCharges || '0',
      received: isQuoteDoc ? '0.00' : received || '0',
      ...(isQuoteDoc && validUntil ? { validUntil } : {}),
      ...(convertSource && !isQuoteDoc ? { convertedFromId: convertSource.id } : {}),
      transport,
      lines: validCalcLines,
    };

    if (!isServerReachable()) {
      await set(`${draftKey}_pending`, payload);
      setDraftNotice('Offline: bill queued locally and will auto-save when connection returns (BR-12).');
      return;
    }

    setSaving(true);
    try {
      const saved = await apiFetch<BillDto>(editingId ? `/sales/${editingId}` : '/sales', {
        method: editingId ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      await del(draftKey);
      await del(`${draftKey}_pending`);
      await qc.invalidateQueries({ queryKey: ['sales'] });
      await qc.invalidateQueries({ queryKey: ['dashboard-tiles'] });
      await qc.invalidateQueries({ queryKey: ['stock-summary'] });
      await qc.invalidateQueries({ queryKey: ['past-bills'] });
      onDone(saved);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }, [partyId, validCalcLines, docType, date, validUntil, convertSource, shipToId, counter, saleType, creditCash, freight, otherCharges, received, transport, draftKey, editingId, qc, onDone]);

  React.useEffect(() => {
    return subscribeConnection((online) => {
      if (!online) return;
      void get<Record<string, unknown>>(`${draftKey}_pending`).then(async (p) => {
        if (!p) return;
        try {
          const saved = await apiFetch<BillDto>('/sales', { method: 'POST', body: JSON.stringify(p) });
          await del(`${draftKey}_pending`);
          await del(draftKey);
          await qc.invalidateQueries({ queryKey: ['sales'] });
          onDone(saved);
        } catch {
          /* retry next reconnect */
        }
      });
    });
  }, [draftKey, qc, onDone]);

  const activeItems = React.useMemo(() => items.filter((i) => i.isActive), [items]);

  const filteredItemsForRow = React.useMemo(() => {
    const q = itemSearch.trim().toUpperCase();
    if (!q) return activeItems.slice(0, 40);
    const starts: ItemDto[] = [];
    const contains: ItemDto[] = [];
    for (const it of activeItems) {
      const n = it.name.toUpperCase();
      const c = it.code.toUpperCase();
      if (n.startsWith(q) || c.startsWith(q)) starts.push(it);
      else if (n.includes(q) || c.includes(q)) contains.push(it);
    }
    return [...starts, ...contains].slice(0, 40);
  }, [activeItems, itemSearch]);

  return (
    <div className="flex h-[calc(100dvh-74px)] flex-col gap-3 overflow-hidden">
      <div className="flex shrink-0 items-center justify-between">
        <h1 className="text-lg font-bold text-ink">
          {editingId ? `Edit Bill ${editingBillNumber}` : 'New Sales'}
        </h1>
      </div>
      {err && <div className="shrink-0 rounded bg-danger/10 px-3 py-2 text-xs text-danger">{err}</div>}
      {draftNotice && (
        <div className="flex shrink-0 items-center justify-between rounded bg-info/10 px-3 py-2 text-xs text-info">
          <span>{draftNotice}</span>
          <button
            type="button"
            onClick={() => {
              void del(draftKey);
              setDraftNotice(null);
              setPartyId('');
              setPartyQuery('');
              setLines([emptyLine()]);
            }}
            className="ml-3 font-semibold underline cursor-pointer"
          >
            Clear Draft
          </button>
        </div>
      )}

      {/* 3-Column Header on 12-col CSS Grid (equal height boxes) */}
      <div className="grid shrink-0 grid-cols-1 items-stretch gap-3 min-[1100px]:grid-cols-12">
        {/* COLUMN 1 (4/12): PARTY */}
        <div className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-border bg-surface p-3 shadow-sm min-[1100px]:col-span-4">
          <div className="relative">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted">
                {t('sales.partyName')}
              </label>
              <div className="inline-flex rounded-md border border-border bg-zebra p-0.5 text-[10px] font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    if (docType === 'ESTIMATE') setDocType('SALE_GST');
                  }}
                  className={`rounded px-2 py-0.5 cursor-pointer ${
                    docType !== 'ESTIMATE' ? 'bg-[#1E1B3A] text-white' : 'text-muted hover:text-ink'
                  }`}
                >
                  With GST
                </button>
                <button
                  type="button"
                  onClick={() => setDocType('ESTIMATE')}
                  className={`rounded px-2 py-0.5 cursor-pointer ${
                    docType === 'ESTIMATE' ? 'bg-[#1E1B3A] text-white' : 'text-muted hover:text-ink'
                  }`}
                >
                  Without GST
                </button>
              </div>
            </div>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input
                type="text"
                autoFocus
                value={partyQuery}
                placeholder="SEARCH PARTY NAME..."
                className="h-9 w-full rounded-lg border border-border bg-surface pl-8 pr-7 text-sm font-semibold uppercase text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
                onFocus={() => setPartyDropOpen(true)}
                onBlur={() => setTimeout(() => setPartyDropOpen(false), 150)}
                onChange={(e) => {
                  setPartyQuery(e.target.value.toUpperCase());
                  setPartyDropOpen(true);
                  setPartyHighlight(0);
                  if (!e.target.value) setPartyId('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setPartyDropOpen(true);
                    setPartyHighlight((h) => Math.min(h + 1, Math.max(0, filteredLedgers.length - 1)));
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setPartyHighlight((h) => Math.max(0, h - 1));
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const chosen = filteredLedgers[partyHighlight] ?? filteredLedgers[0];
                    if (partyDropOpen && chosen) selectParty(chosen);
                    else headerRefs.current.docType?.focus();
                  }
                }}
              />
              {partyQuery && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setPartyQuery('');
                    setPartyId('');
                    setPartyDropOpen(true);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted hover:text-ink cursor-pointer"
                  title="Clear party search"
                >
                  ✕
                </button>
              )}
            </div>
            {partyDropOpen && filteredLedgers.length > 0 && (
              <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-52 overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
                {filteredLedgers.map((l, idx) => (
                  <button
                    key={l.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectParty(l);
                    }}
                    className={`flex w-full items-center justify-between px-3 py-1.5 text-left text-xs ${
                      idx === partyHighlight ? 'bg-accent/15 font-semibold text-ink' : 'hover:bg-zebra'
                    }`}
                  >
                    <span className="truncate">{l.name}</span>
                    <span className="ml-2 shrink-0 text-[10px] text-muted">{l.city ?? l.region}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="mt-2 h-10 overflow-hidden text-xs text-muted">
            {party ? (
              <p className="line-clamp-2 leading-snug" title={`${party.addressLine1}${party.city ? `, ${party.city}` : ''}${party.pin ? ` - ${party.pin}` : ''}`}>
                {party.addressLine1}
                {party.city ? `, ${party.city}` : ''}
                {party.pin ? ` - ${party.pin}` : ''}
              </p>
            ) : (
              <p className="italic text-muted/70">Address will appear here</p>
            )}
          </div>

          <div className="mt-1.5 flex h-6 items-center justify-between gap-2 border-t border-border/60 pt-1 text-[11px] text-ink">
            <span className="truncate">
              <b>GST:</b> {party?.gstin || '—'} · <b>Cell:</b> {party?.mobile || '—'} · <b>State:</b> {party?.stateCode || '—'}
            </span>
            {partyBal && (
              <span className="shrink-0 font-semibold tabular-nums text-primary">
                Bal: ₹{formatINR(partyBal.amount)} {partyBal.type}
              </span>
            )}
          </div>
        </div>

        {/* COLUMN 2 (3/12): DOCUMENT DETAILS */}
        <div className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-border bg-surface p-3 shadow-sm min-[1100px]:col-span-3">
          <div className="space-y-2">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted">
                {t('sales.docType')}
              </label>
              <select
                ref={(el) => { headerRefs.current.docType = el; }}
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    headerRefs.current.billType?.focus();
                  }
                }}
                className="mt-1 h-9 w-full rounded-lg border border-border bg-surface px-2 text-xs font-semibold text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
              >
                {SALES_DOC_TYPES.filter((t) => (t === 'ESTIMATE' ? estimateEnabled : true)).map((t) => (
                  <option key={t} value={t}>
                    {DOC_TYPE_LABELS[t] ?? t.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted">{t('sales.billType')}</label>
                <select
                  ref={(el) => { headerRefs.current.billType = el; }}
                  value={splitPayOpen ? 'BOTH' : creditCash}
                  onChange={(e) => {
                    const v = e.target.value as 'CREDIT' | 'CASH' | 'BOTH';
                    if (v === 'BOTH') {
                      setSplitPayOpen(true);
                      if (!payCash && !payBank && Number(received) > 0) setPayCash(received);
                    } else {
                      setSplitPayOpen(false);
                      setCreditCash(v);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      headerRefs.current.salesType?.focus();
                    }
                  }}
                  className="mt-0.5 h-8 w-full rounded-lg border border-border bg-surface px-2 text-xs text-ink outline-none focus:border-accent"
                >
                  <option value="CREDIT">Credit</option>
                  <option value="CASH">Cash</option>
                  <option value="BOTH">Both (Cash &amp; Credit)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted">{t('sales.salesType')}</label>
                <select
                  ref={(el) => { headerRefs.current.salesType = el; }}
                  value={saleType}
                  onChange={(e) => setSaleType(e.target.value as 'RETAIL' | 'WHOLESALE' | 'EXPORT')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      headerRefs.current.billDate?.focus();
                    }
                  }}
                  className="mt-0.5 h-8 w-full rounded-lg border border-border bg-surface px-2 text-xs text-ink outline-none focus:border-accent"
                >
                  <option value="WHOLESALE">Wholesale</option>
                  <option value="RETAIL">Retail</option>
                  <option value="EXPORT">Export</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted">{t('sales.billNo')}</label>
                <input
                  type="text"
                  readOnly
                  value={previewBillNo}
                  className="mt-0.5 h-8 w-full rounded-lg border border-border bg-zebra px-2 font-mono text-xs font-bold text-ink"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-muted">{t('sales.billDate')}</label>
                <input
                  ref={(el) => { headerRefs.current.billDate = el; }}
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      cellRefs.current['code-0']?.focus();
                    }
                  }}
                  className="mt-0.5 h-8 w-full rounded-lg border border-border bg-surface px-2 text-xs text-ink outline-none focus:border-accent"
                />
              </div>
            </div>
          </div>
        </div>

        {/* COLUMN 3 (5/12): RECENT SALES PANEL */}
        <div
          ref={recentPanelRef}
          tabIndex={0}
          onKeyDown={(e) => {
            if (!recentData.items.length) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setRecentHighlight((h) => Math.min(h + 1, recentData.items.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setRecentHighlight((h) => Math.max(0, h - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              const row = recentData.items[recentHighlight];
              if (row) applyRecentRow(row);
            }
          }}
          className="flex h-full min-h-[192px] min-w-0 flex-col rounded-xl border border-border bg-surface p-2.5 shadow-sm outline-none focus:ring-2 focus:ring-accent/30 min-[1100px]:col-span-5"
        >
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wide text-ink">
              {t('sales.recentSales')} <span className="font-normal text-muted">(F4)</span>
            </span>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-muted">
              <input
                type="checkbox"
                checked={allPartiesRecent}
                onChange={(e) => setAllPartiesRecent(e.target.checked)}
              />
              {t('sales.allParties')}
            </label>
          </div>

          <div className="flex-1 overflow-y-auto overflow-x-hidden rounded border border-border">
            {!focusedItemId ? (
              <div className="flex h-full items-center justify-center text-xs text-muted">
                Select a product to see previous sales
              </div>
            ) : !recentData.items.length ? (
              <div className="flex h-full items-center justify-center text-xs text-muted">
                No previous sales for this product
              </div>
            ) : (
              <table className="w-full table-fixed border-collapse text-[11px]">
                <thead className="sticky top-0 z-10 bg-zebra text-left text-muted">
                  <tr className="border-b border-border">
                    <th className="w-[15%] px-1 py-1 text-left">Bill No</th>
                    <th className="w-[15%] px-1 py-1 text-left">Date</th>
                    <th className="w-[8%] px-1 py-1 text-left">Qty</th>
                    <th className="w-[12%] px-1 py-1 text-left">Rate</th>
                    <th className="w-[14%] px-1 py-1 text-left">Total</th>
                    <th className="w-[14%] px-1 py-1 text-left">Tax Rate</th>
                    <th className="w-[10%] px-1 py-1 text-left">Dis%</th>
                    <th className="w-[12%] px-1 py-1 text-left">Dis</th>
                  </tr>
                </thead>
                <tbody>
                  {recentData.items.map((r, i) => (
                    <tr
                      key={`${r.billId}-${i}`}
                      onClick={() => applyRecentRow(r)}
                      className={`cursor-pointer border-b border-border/60 tabular-nums ${
                        i === recentHighlight
                          ? 'bg-accent/15 font-semibold'
                          : 'hover:bg-zebra'
                      }`}
                    >
                      <td className="truncate px-1 py-1 font-mono" title={r.partyName}>
                        {r.billNumber}
                      </td>
                      <td className="px-1 py-1">{formatDate(r.date)}</td>
                      <td className="px-1 py-1 text-left">{Number(r.qty)}</td>
                      <td className="px-1 py-1 text-left font-semibold">{r.rate}</td>
                      <td className="px-1 py-1 text-left font-semibold">{r.totalCost ?? new Decimal(r.qty).times(r.rate).toFixed(2)}</td>
                      <td className="px-1 py-1 text-left">{r.taxRate}</td>
                      <td className="px-1 py-1 text-left">{Number(r.discountPct)}</td>
                      <td className="px-1 py-1 text-left">{r.discountAmt}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="mt-1 flex items-center justify-end text-[11px] text-muted">
            {party && (
              <Badge tone={party.region === 'PRIMARY' ? 'success' : party.region === 'SECONDARY' ? 'warning' : 'info'}>
                {party.region} ({taxMode})
              </Badge>
            )}
          </div>
        </div>
      </div>

      {/* ITEM GRID */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full table-fixed border-collapse text-xs">
            <thead className="sticky top-0 z-10 bg-zebra text-left text-muted shadow-sm">
              <tr className="border-b border-border">
                <th className="w-12 px-2 py-2 text-left">{t('sales.sno')}</th>
                <th className="w-28 px-1.5 py-2 text-left">{t('sales.code')}</th>
                <th className="w-[30%] px-1.5 py-2 text-left">{t('sales.itemName')}</th>
                <th className="w-20 px-1.5 py-2 text-left">{t('sales.qty')}</th>
                <th className="w-24 px-1.5 py-2 text-left">{t('sales.rate')}</th>
                <th className="w-20 px-1.5 py-2 text-left">Dis %</th>
                <th className="w-28 px-2 py-2 text-left">{t('sales.amount')}</th>
                <th className="w-24 px-1.5 py-2 text-left">{t('sales.disAmt')}</th>
                <th className="w-24 px-2 py-2 text-left">{t('sales.tax')}</th>
                <th className="w-20 px-1.5 py-2 text-left"></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, idx) => {
                const qtyNum = Number(line.qty) || 0;
                const rateNum = Number(line.rate) || 0;
                const discPctNum = Number(line.discountPct) || 0;
                const gross = qtyNum * rateNum;
                const discAmt =
                  line.discountMode === 'amt'
                    ? Math.min(gross, Math.max(0, Number(line.discountAmt) || 0))
                    : (gross * discPctNum) / 100;
                const lineTaxable = gross - discAmt;
                const gstMultiplier = docType === 'ESTIMATE' ? 1 : 1 + (Number(line.gstPercent) || 0) / 100;
                const lineAmt = lineTaxable * gstMultiplier;

                return (
                  <tr
                    key={idx}
                    onClick={() => setFocusedRowIdx(idx)}
                    onFocus={() => setFocusedRowIdx(idx)}
                    className={`cursor-pointer border-b border-border ${focusedRowIdx === idx ? 'bg-accent/10' : ''}`}
                  >
                    <td className="px-2 py-1.5 text-left text-muted tabular-nums">{idx + 1}</td>
                    <td className="px-1.5 py-1">
                      <input
                        ref={(el) => { cellRefs.current[`code-${idx}`] = el; }}
                        type="text"
                        value={line.code}
                        placeholder="CODE"
                        onChange={(e) => {
                          const v = e.target.value.toUpperCase();
                          const match = items.find((x) => x.isActive && x.code.toUpperCase() === v);
                          if (match) selectItem(idx, match.id);
                          else updateLine(idx, { code: v });
                        }}
                        onKeyDown={(e) => handleGridKey(e, idx, 'code')}
                        className="h-7 w-full rounded border border-border bg-surface px-1.5 font-mono text-xs uppercase outline-none focus:border-accent"
                      />
                    </td>
                    <td className="relative px-1.5 py-1">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted" />
                        <input
                          ref={(el) => { cellRefs.current[`item-${idx}`] = el; }}
                          type="text"
                          value={
                            itemDropIdx === idx
                              ? itemSearch
                              : line.itemId
                                ? `${line.description}${line.code ? ` (${line.code})` : ''}`
                                : ''
                          }
                          placeholder="Search product name or code..."
                          onFocus={() => {
                            setFocusedRowIdx(idx);
                            setItemDropIdx(idx);
                            setItemSearch('');
                            setItemHighlight(0);
                          }}
                          onBlur={() => setTimeout(() => setItemDropIdx((cur) => (cur === idx ? null : cur)), 150)}
                          onChange={(e) => {
                            setItemDropIdx(idx);
                            setItemSearch(e.target.value);
                            setItemHighlight(0);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setItemDropIdx(idx);
                              setItemHighlight((h) => Math.min(h + 1, Math.max(0, filteredItemsForRow.length - 1)));
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setItemHighlight((h) => Math.max(0, h - 1));
                            } else if (e.key === 'Enter') {
                              e.preventDefault();
                              if (itemDropIdx === idx && filteredItemsForRow[itemHighlight]) {
                                selectItem(idx, filteredItemsForRow[itemHighlight]!.id);
                                setItemDropIdx(null);
                                cellRefs.current[`qty-${idx}`]?.focus();
                              } else {
                                handleGridKey(e, idx, 'item');
                              }
                            } else if (e.key === 'Escape') {
                              setItemDropIdx(null);
                            }
                          }}
                          className="h-7 w-full rounded border border-border bg-surface pl-6 pr-2 text-xs outline-none focus:border-accent"
                        />
                        {itemDropIdx === idx && filteredItemsForRow.length > 0 && (
                          <div className="absolute left-0 right-0 z-30 mt-0.5 max-h-52 overflow-auto rounded-lg border border-border bg-surface shadow-xl">
                            {filteredItemsForRow.map((it, i) => (
                              <button
                                key={it.id}
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  selectItem(idx, it.id);
                                  setItemDropIdx(null);
                                  cellRefs.current[`qty-${idx}`]?.focus();
                                }}
                                className={`flex w-full items-center justify-between px-2.5 py-1.5 text-left text-xs ${
                                  i === itemHighlight ? 'bg-accent/15 font-semibold text-ink' : 'hover:bg-zebra'
                                }`}
                              >
                                <span className="truncate">{it.name}</span>
                                <span className="ml-2 shrink-0 font-mono text-[10px] text-muted">{it.code}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-1.5 py-1">
                      <input
                        ref={(el) => { cellRefs.current[`qty-${idx}`] = el; }}
                        type="number"
                        step="1"
                        min="1"
                        inputMode="numeric"
                        value={line.qty}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => updateLine(idx, { qty: e.target.value.replace(/\D/g, '') })}
                        onKeyDown={(e) => handleGridKey(e, idx, 'qty')}
                        className="h-7 w-full rounded border border-border px-1.5 text-left text-xs tabular-nums outline-none focus:border-accent"
                      />
                    </td>
                    <td className="px-1.5 py-1">
                      <input
                        ref={(el) => { cellRefs.current[`rate-${idx}`] = el; }}
                        type="number"
                        step="0.01"
                        value={line.rate}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => updateLine(idx, { rate: e.target.value })}
                        onKeyDown={(e) => handleGridKey(e, idx, 'rate')}
                        className="h-7 w-full rounded border border-border px-1.5 text-left text-xs tabular-nums outline-none focus:border-accent"
                      />
                    </td>
                    <td className="px-1.5 py-1">
                      <input
                        ref={(el) => { cellRefs.current[`disc-${idx}`] = el; }}
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={line.discountPct}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            updateLine(idx, { discountMode: 'pct', discountPct: '', discountAmt: '0.00' });
                            return;
                          }
                          const v = Number(raw);
                          if (!Number.isFinite(v)) return;
                          const clampedNum = Math.max(0, Math.min(100, v));
                          const nextPct = v > 100 ? '100' : v < 0 ? '0' : raw;
                          const nextAmt = gross > 0 ? ((gross * clampedNum) / 100).toFixed(2) : '0.00';
                          updateLine(idx, { discountMode: 'pct', discountPct: nextPct, discountAmt: nextAmt });
                        }}
                        onBlur={() => {
                          const v = Number(line.discountPct);
                          const cleanPct = Number.isFinite(v) && line.discountPct !== '' ? Math.max(0, Math.min(100, v)).toString() : '0';
                          updateLine(idx, {
                            discountPct: cleanPct,
                            discountAmt: line.discountMode === 'pct' ? calcDiscAmtFromPct(line.qty, line.rate, cleanPct) : line.discountAmt,
                          });
                        }}
                        onKeyDown={(e) => handleGridKey(e, idx, 'disc')}
                        className="h-7 w-full rounded border border-border px-1.5 text-left text-xs tabular-nums outline-none focus:border-accent"
                      />
                    </td>
                    <td className="px-2 py-1 text-left font-semibold tabular-nums">
                      {line.itemId ? formatINR(lineAmt.toFixed(2)) : '0.00'}
                    </td>
                    <td className="px-1.5 py-1">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={line.discountAmt}
                        onFocus={(e) => e.target.select()}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            updateLine(idx, { discountMode: 'amt', discountAmt: '', discountPct: '0' });
                            return;
                          }
                          const num = Number(raw);
                          if (!Number.isFinite(num)) return;
                          if (gross > 0) {
                            const clamped = Math.max(0, Math.min(gross, num));
                            const nextAmt = num > gross ? gross.toFixed(2) : num < 0 ? '0' : raw;
                            const pct = Number(((clamped / gross) * 100).toFixed(2)).toString();
                            updateLine(idx, { discountMode: 'amt', discountAmt: nextAmt, discountPct: pct });
                          } else {
                            updateLine(idx, { discountMode: 'amt', discountAmt: num < 0 ? '0' : raw, discountPct: '0' });
                          }
                        }}
                        onBlur={() => {
                          const num = Number(line.discountAmt);
                          const safe = Number.isFinite(num) && line.discountAmt !== '' ? Math.max(0, gross > 0 ? Math.min(gross, num) : num) : 0;
                          const pct = gross > 0 ? Number(((safe / gross) * 100).toFixed(2)).toString() : '0';
                          updateLine(idx, {
                            discountAmt: safe.toFixed(2),
                            discountPct: gross > 0 ? pct : line.discountPct,
                          });
                        }}
                        onKeyDown={(e) => handleGridKey(e, idx, 'disc')}
                        className="h-7 w-full rounded border border-border px-1.5 text-left text-xs tabular-nums text-ink outline-none focus:border-accent"
                      />
                    </td>
                    <td className="px-2 py-1 text-left text-[11px] font-medium text-muted">
                      {line.itemId ? (docType === 'ESTIMATE' ? 'NIL' : `GST ${Number(line.gstPercent)}%`) : '—'}
                    </td>
                    <td className="px-1.5 py-1 text-left" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-start gap-0.5">
                        {line.itemId && (
                          <button
                            type="button"
                            onClick={() => setInspectItemId(line.itemId)}
                            className="rounded p-1 text-primary hover:bg-zebra cursor-pointer"
                            title="View Product Details & Stock"
                          >
                            <Package className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                            className="rounded p-1 text-muted hover:text-danger cursor-pointer"
                            title="Remove row"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              {/* Yellow Footer Row */}
              <tr className="border-t-2 border-amber-300 bg-amber-100 text-xs font-bold text-ink">
                <td className="px-2 py-2" colSpan={3}>
                  Products ({validCalcLines.length})
                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = lines.length;
                      setLines((p) => [...p, emptyLine()]);
                      setFocusedRowIdx(nextIdx);
                    }}
                    className="ml-3 rounded border border-amber-400 bg-white/80 px-2 py-0.5 text-[11px] font-semibold hover:bg-white"
                  >
                    + Add Line
                  </button>
                </td>
                <td className="px-1.5 py-2 text-left tabular-nums">{totalQty.toFixed(0)}</td>
                <td className="px-1.5 py-2"></td>
                <td className="px-1.5 py-2"></td>
                <td className="px-2 py-2 text-left tabular-nums">₹ {formatINR(calc.total)}</td>
                <td className="px-1.5 py-2 text-left tabular-nums">₹ {formatINR(totalDiscAmt.toFixed(2))}</td>
                <td colSpan={2} className="px-2 py-2 text-left text-[11px] font-normal text-muted">
                  Taxable ₹{formatINR(calc.taxable)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* BOTTOM TOTALS & BUTTONS */}
      <div className="rounded-xl border border-border bg-surface p-2.5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-wrap items-start gap-8">
            {docType === 'QUOTATION' || docType === 'ESTIMATE' ? (
              <>
                <div className="w-36">
                  <label className="block text-[11px] font-semibold uppercase leading-none tracking-wide text-muted">Valid Until</label>
                  <input
                    type="date"
                    value={validUntil}
                    onChange={(e) => setValidUntil(e.target.value)}
                    className="mt-1.5 h-9 w-full rounded-lg border border-border bg-surface px-2 text-xs text-ink outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase leading-none tracking-wide text-muted">Status</div>
                  <div className="mt-1.5 flex h-9 items-center text-sm font-bold leading-none text-danger">Pending</div>
                </div>
              </>
            ) : (
              <>
                <div className="w-32">
                  <div className="flex items-center justify-between gap-1">
                    <label className="block text-[11px] font-semibold uppercase leading-none tracking-wide text-muted">{t('sales.received')}</label>
                    <button
                      type="button"
                      onClick={() => {
                        setSplitPayOpen((prev) => {
                          const next = !prev;
                          if (next && !payCash && !payBank && Number(received) > 0) {
                            setPayCash(received);
                          }
                          return next;
                        });
                      }}
                      className={`cursor-pointer rounded px-1.5 py-0.5 text-[9.5px] font-bold transition ${
                        splitPayOpen ? 'bg-primary text-white' : 'bg-zebra text-primary hover:bg-primary/15'
                      }`}
                    >
                      Split
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    autoFocus={!!convertSource}
                    value={received}
                    readOnly={splitPayOpen}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => setReceived(e.target.value)}
                    className={`mt-1.5 h-9 w-full rounded-lg border border-border px-2.5 text-right text-sm font-semibold tabular-nums outline-none focus:border-accent ${
                      splitPayOpen ? 'bg-zebra/60' : ''
                    }`}
                  />
                </div>

                {splitPayOpen && (
                  <>
                    <div className="w-28">
                      <label className="block text-[11px] font-semibold uppercase leading-none tracking-wide text-emerald-700">Cash (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={payCash}
                        placeholder="0"
                        onChange={(e) => {
                          const cVal = e.target.value;
                          setPayCash(cVal);
                          const cNum = Number(cVal) || 0;
                          const bNum = Number(payBank) || 0;
                          const tot = new Decimal(cNum).plus(bNum).toFixed(2);
                          setReceived(tot);
                          setTransport((prev) => ({
                            ...prev,
                            payMode: 'SPLIT',
                            payCash: cVal || '0',
                            payBank: payBank || '0',
                            termsOfPayment: `Split: Cash ₹${formatINR(cNum.toFixed(0))} + Bank/UPI ₹${formatINR(bNum.toFixed(0))}`,
                          }));
                        }}
                        className="mt-1.5 h-9 w-full rounded-lg border border-emerald-400 bg-emerald-50/40 px-2.5 text-right text-sm font-semibold tabular-nums outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div className="w-28">
                      <label className="block text-[11px] font-semibold uppercase leading-none tracking-wide text-primary">Bank / UPI (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={payBank}
                        placeholder="0"
                        onChange={(e) => {
                          const bVal = e.target.value;
                          setPayBank(bVal);
                          const cNum = Number(payCash) || 0;
                          const bNum = Number(bVal) || 0;
                          const tot = new Decimal(cNum).plus(bNum).toFixed(2);
                          setReceived(tot);
                          setTransport((prev) => ({
                            ...prev,
                            payMode: 'SPLIT',
                            payCash: payCash || '0',
                            payBank: bVal || '0',
                            termsOfPayment: `Split: Cash ₹${formatINR(cNum.toFixed(0))} + Bank/UPI ₹${formatINR(bNum.toFixed(0))}`,
                          }));
                        }}
                        className="mt-1.5 h-9 w-full rounded-lg border border-primary/40 bg-primary/5 px-2.5 text-right text-sm font-semibold tabular-nums outline-none focus:border-primary"
                      />
                    </div>
                  </>
                )}

                <div>
                  <div className="text-[11px] font-semibold uppercase leading-none tracking-wide text-muted">{t('sales.balance')}</div>
                  <div className="mt-1.5 flex h-9 items-center text-xl font-bold leading-none tabular-nums text-info">
                    ₹ {formatINR(balanceDec.toFixed(2))}
                  </div>
                </div>
              </>
            )}

            <div>
              <div className="text-[11px] font-bold uppercase leading-none tracking-wide text-muted">{t('sales.netTotal')}</div>
              <div className="mt-1.5 flex h-9 items-center text-2xl font-extrabold leading-none tabular-nums text-danger">
                ₹ {formatINR(calc.total)}
              </div>
              <div className="mt-1 text-[11px] tabular-nums text-muted">
                {t('sales.roundOff')}: {calc.roundOff}
                {Number(calc.cgst) > 0 && ` · CGST ₹${formatINR(calc.cgst)}`}
                {Number(calc.sgst) > 0 && ` · SGST ₹${formatINR(calc.sgst)}`}
                {Number(calc.igst) > 0 && ` · IGST ₹${formatINR(calc.igst)}`}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={saving} onClick={() => void saveBillAction('QUOTATION')}>
              Quotation
            </Button>
            <Button size="sm" variant="secondary" disabled={saving} onClick={() => void saveBillAction('SALES_ORDER')}>
              Order
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setAddonsOpen(true)}>
              <Truck className="h-3.5 w-3.5" /> Addons
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setOptionOpen(true)}>
              Option
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setDiscountOpen(true)}>
              {t('sales.discount')}
            </Button>
            {editingId && (
              <Button size="sm" variant="danger" onClick={() => setEntryCancelOpen(true)}>
                Cancel Order
              </Button>
            )}
            <Button variant="ghost" onClick={onCancel}>
              {t('common.exit')}
            </Button>
            <Button disabled={saving} onClick={() => void saveBillAction()}>
              {saving ? t('common.saving') : editingId ? t('common.edit') : t('common.save')}
            </Button>
          </div>
        </div>
      </div>

      {/* Addons Modal (Transport / E-Way + Freight + Other Charges) */}
      <Modal open={addonsOpen} title="Addons: Transport, Freight & Other Charges" onClose={() => setAddonsOpen(false)}>
        <div className="space-y-3">
          <div className="rounded-lg border border-border bg-zebra/50 px-3 py-2 text-[11px] text-muted">
            Freight &amp; Other Charges are added once post-tax to Net Total (no double-counting). Blank fields auto-fill from the selected party &amp; your Settings defaults.
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Freight" type="number" step="0.01" value={freight} onChange={(e) => setFreight(e.target.value)} />
            <Input label="Other Charges" type="number" step="0.01" value={otherCharges} onChange={(e) => setOtherCharges(e.target.value)} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ['orderNo', 'Order No'], ['orderDate', 'Order Date'],
              ['lrNo', 'LR / Bill of Lading No'], ['lrDate', 'LR Date'],
              ['dispatchedThrough', 'Dispatched Through'], ['vehicleNo', 'Vehicle No'],
              ['deliveryNote', 'Delivery Note'], ['termsOfPayment', 'Terms of Payment'],
              ['destination', 'Destination'], ['placeOfSupply', 'Place of Supply'],
              ['ewayBillNo', 'E-Way Bill No'], ['referenceNo', 'Reference No'],
            ].map(([k, lbl]) => (
              <Input
                key={k}
                label={lbl}
                value={transport[k!] ?? ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setTransport((t) => {
                    const next: Record<string, string> = { ...t, [k!]: val };
                    // Auto-fill LR Date from bill date when LR No is entered
                    if (k === 'lrNo' && val.trim() && !t.lrDate) {
                      next.lrDate = formatDate(date);
                    }
                    return next;
                  });
                }}
              />
            ))}
          </div>
          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                const defs = loadAddonDefaults(company);
                if (!editingId && (!freight || freight === '0') && defs.defaultFreight && defs.defaultFreight !== '0') {
                  setFreight(defs.defaultFreight);
                }
                if (!editingId && (!otherCharges || otherCharges === '0') && defs.defaultOtherCharges && defs.defaultOtherCharges !== '0') {
                  setOtherCharges(defs.defaultOtherCharges);
                }
                setTransport((prev) => ({
                  ...prev,
                  orderNo: prev.orderNo || (convertSource?.billNumber ?? (previewBillNo !== 'AUTO' ? previewBillNo : '')),
                  orderDate: prev.orderDate || (convertSource ? formatDate(convertSource.date) : formatDate(date)),
                  referenceNo:
                    prev.referenceNo || (convertSource?.billNumber ?? (previewBillNo !== 'AUTO' ? previewBillNo : '')),
                  dispatchedThrough: prev.dispatchedThrough || defs.dispatchedThrough || '',
                  vehicleNo: prev.vehicleNo || defs.vehicleNo || '',
                  deliveryNote: prev.deliveryNote || defs.deliveryNote || '',
                  termsOfPayment:
                    prev.termsOfPayment || defs.termsOfPayment || (creditCash === 'CASH' ? 'Immediate / Cash' : 'Credit'),
                  destination: prev.destination || (defs.autoFillFromParty ? party?.city ?? '' : ''),
                  placeOfSupply:
                    prev.placeOfSupply || (defs.autoFillFromParty ? formatPlaceOfSupply(party?.stateCode) : ''),
                }));
              }}
            >
              Auto-fill
            </Button>
            <Button onClick={() => setAddonsOpen(false)}>Done</Button>
          </div>
        </div>
      </Modal>

      {/* Option Modal (Copy Previous Bill / Paste from Excel) */}
      <Modal open={optionOpen} title="Bill Options" onClose={() => setOptionOpen(false)}>
        <div className="space-y-3">
          <Button variant="secondary" className="w-full justify-start" onClick={copyPreviousBill}>
            <Copy className="h-4 w-4" /> Copy Previous Bill for Selected Party
          </Button>
          <Button
            variant="secondary"
            className="w-full justify-start"
            onClick={() => {
              setOptionOpen(false);
              setPasteOpen(true);
            }}
          >
            <ClipboardPaste className="h-4 w-4" /> Paste Lines from Excel
          </Button>
        </div>
      </Modal>

      {/* Paste Excel Modal */}
      <Modal open={pasteOpen} title="Paste Lines from Excel" onClose={() => setPasteOpen(false)}>
        <div className="space-y-3">
          <p className="text-xs text-muted">Paste rows with columns: <code>ProductCodeOrName [Tab] Qty [Tab] Rate(optional)</code></p>
          <textarea
            rows={6}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            className="w-full rounded border border-border p-2 text-xs font-mono"
            placeholder={'BS-HERO-001\t25\t850\nLH-HONDA-001\t10'}
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPasteOpen(false)}>Cancel</Button>
            <Button onClick={applyExcelPaste}>Apply Lines</Button>
          </div>
        </div>
      </Modal>

      {/* Discount Modal (Bill-level % or Amount) */}
      <Modal open={discountOpen} title="Bill Discount" onClose={() => setDiscountOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            applyBillDiscount();
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-2 gap-3">
            <Select label="Discount Type" value={billDiscMode} onChange={(e) => setBillDiscMode(e.target.value as 'PCT' | 'AMT')}>
              <option value="PCT">Percentage (%)</option>
              <option value="AMT">Amount (₹)</option>
            </Select>
            <Input label="Value" type="number" step="0.01" min="0" value={billDiscVal} onChange={(e) => setBillDiscVal(e.target.value)} autoFocus />
          </div>
          <div className="flex justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setBillDiscVal('0');
                setLines((prev) =>
                  prev.map((l) =>
                    l.itemId ? { ...l, discountMode: 'pct', discountPct: '0', discountAmt: '0.00' } : l,
                  ),
                );
                setDiscountOpen(false);
              }}
            >
              Clear Discount
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={() => setDiscountOpen(false)}>Cancel</Button>
              <Button type="submit">Apply Discount</Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Cancel Order Modal (inside Edit mode) */}
      <Modal open={entryCancelOpen} title={`Cancel Order ${previewBillNo}`} onClose={() => setEntryCancelOpen(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!editingId) return;
            await apiFetch(`/sales/${editingId}/cancel`, {
              method: 'POST',
              body: JSON.stringify({ reason: entryCancelReason }),
            });
            setEntryCancelOpen(false);
            setEntryCancelReason('');
            await qc.invalidateQueries({ queryKey: ['sales'] });
            await qc.invalidateQueries({ queryKey: ['stock-summary'] });
            await qc.invalidateQueries({ queryKey: ['dashboard-tiles'] });
            onCancel();
          }}
          className="space-y-3"
        >
          <p className="text-xs text-muted">Bills are never silently deleted. Stock movements will be reversed and logged.</p>
          <Input label="Cancellation Reason" value={entryCancelReason} onChange={(e) => setEntryCancelReason(e.target.value)} required minLength={2} autoFocus />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEntryCancelOpen(false)}>Close</Button>
            <Button type="submit" variant="danger">Confirm Cancel</Button>
          </div>
        </form>
      </Modal>

      {/* Product Details & Stock Modal */}
      <Modal open={!!inspectItemId} wide title={`Product Details: ${inspectItemQ.data?.item.name ?? ''}`} onClose={() => setInspectItemId(null)}>
        {(() => {
          const itemMeta = items.find((x) => x.id === inspectItemId);
          return (
            <div className="space-y-3">
              <div className="grid gap-2 rounded-lg bg-zebra p-3 text-xs sm:grid-cols-4">
                <div>Code: <b className="font-mono">{itemMeta?.code ?? inspectItemQ.data?.item.code}</b></div>
                <div>HSN: <b className="font-mono">{itemMeta?.hsn ?? '—'}</b></div>
                <div>Sale Rate: <b className="tabular-nums">₹ {itemMeta ? formatINR(itemMeta.saleRate) : '—'}</b></div>
                <div>Remaining Stock: <b className="text-primary tabular-nums">{inspectItemQ.data?.currentStock ?? '—'} {inspectItemQ.data?.item.unit}</b></div>
              </div>
              <div className="max-h-64 overflow-y-auto rounded border border-border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-zebra text-left">
                    <tr className="border-b border-border">
                      <th className="px-2 py-1.5">Date</th>
                      <th className="px-2 py-1.5">Source</th>
                      <th className="px-2 py-1.5 text-left">Qty</th>
                      <th className="px-2 py-1.5 text-left">Rate</th>
                      <th className="px-2 py-1.5 text-left">Balance</th>
                      <th className="px-2 py-1.5">Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(inspectItemQ.data?.rows ?? []).slice().reverse().map((m) => (
                      <tr key={m.id} className="border-b border-border">
                        <td className="px-2 py-1 tabular-nums">{formatDate(m.date)}</td>
                        <td className="px-2 py-1"><Badge>{m.sourceType.replaceAll('_', ' ')}</Badge></td>
                        <td className={`px-2 py-1 text-left tabular-nums font-semibold ${Number(m.qty) < 0 ? 'text-danger' : 'text-success'}`}>
                          {Number(m.qty) > 0 ? `+${m.qty}` : m.qty}
                        </td>
                        <td className="px-2 py-1 text-left tabular-nums">₹ {formatINR(m.rate)}</td>
                        <td className="px-2 py-1 text-left tabular-nums">{m.balance}</td>
                        <td className="px-2 py-1 text-muted">{m.note ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}

function PrintShareModal({ bill, onClose }: { bill: BillDto | null; onClose: () => void }) {
  const [paperSize, setPaperSize] = React.useState<'A4' | 'HALF_A4'>('A4');
  const [copies, setCopies] = React.useState<string[]>(['Original for Recipient']);
  const [msg, setMsg] = React.useState<string | null>(null);

  if (!bill) return null;

  async function openPdf() {
    const res = await fetch('/api/v1/print/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ billIds: [bill!.id], paperSize, copies }),
    });
    const blob = await res.blob();
    window.open(URL.createObjectURL(blob), '_blank');
  }

  async function share(channel: 'gmail' | 'whatsapp') {
    setMsg(null);
    try {
      await apiFetch(`/share/${channel}`, { method: 'POST', body: JSON.stringify({ billId: bill!.id }) });
      setMsg(`Queued for ${channel.toUpperCase()} delivery.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Share failed');
    }
  }

  function toggleCopy(label: string) {
    setCopies((prev) => (prev.includes(label) ? (prev.length > 1 ? prev.filter((x) => x !== label) : prev) : [...prev, label]));
  }

  return (
    <Modal open={!!bill} title={`Print & Share — ${bill.billNumber}`} onClose={onClose}>
      <div className="space-y-4">
        {msg && <div className="rounded bg-info/10 px-3 py-2 text-xs text-info">{msg}</div>}
        <Select label="Paper Size" value={paperSize} onChange={(e) => setPaperSize(e.target.value as 'A4' | 'HALF_A4')}>
          <option value="A4">Full A4</option>
          <option value="HALF_A4">Half A4</option>
        </Select>
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-muted">Copy Labels (Top-Right Stamp)</div>
          {['Original for Recipient', 'Duplicate for Transporter', 'Triplicate for Supplier', 'Office Copy'].map((lbl) => (
            <label key={lbl} className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={copies.includes(lbl)} onChange={() => toggleCopy(lbl)} /> {lbl}
            </label>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 pt-2 sm:grid-cols-4">
          <Button size="sm" onClick={openPdf} className="whitespace-nowrap"><FileText className="h-3.5 w-3.5" /> Preview / PDF</Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => apiDownload(`/print/${bill.id}/excel`, `bill-${bill.billNumber.replaceAll('/', '-')}.xlsx`)}
            className="whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" /> Download Excel
          </Button>
          <Button size="sm" variant="secondary" onClick={() => share('gmail')} className="whitespace-nowrap"><Mail className="h-3.5 w-3.5" /> Send Gmail</Button>
          <Button size="sm" variant="secondary" onClick={() => share('whatsapp')} className="whitespace-nowrap"><MessageSquare className="h-3.5 w-3.5" /> WhatsApp</Button>
        </div>
      </div>
    </Modal>
  );
}
