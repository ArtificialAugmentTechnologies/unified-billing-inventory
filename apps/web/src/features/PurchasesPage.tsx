import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Decimal,
  financialYearFromStart,
  formatDate,
  formatINR,
  formatSeriesNumber,
  PURCHASE_DOC_TYPES,
} from '@ubi/shared';
import { Plus, Printer, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { subscribeSnapshotRefresh, syncItemsCache, syncLedgersCache } from '../lib/cache';
import type { ItemDto, LedgerDto, MeDto } from '../lib/types';
import { Badge, Button, Input, Modal, PartySearchSelect, Select, ShortcutBadge } from '../components/ui';

interface PurchaseLineDto {
  itemId: string;
  description: string;
  hsn: string;
  gstPercent: string;
  qty: string;
  unitId: string;
  rate: string;
}

interface PurchaseDto {
  id: string;
  docType: string;
  billNumber: string;
  date: string;
  partyId: string;
  partyName: string;
  supplierBillNo: string | null;
  supplierBillDate: string | null;
  freight: string;
  otherCharges: string;
  total: string;
  received?: string;
  creditCash?: 'CREDIT' | 'CASH';
  pendingAmount?: string;
  paymentStatus?: 'OUTSTANDING' | 'PAID';
  status: string;
  lines: PurchaseLineDto[];
}

interface NumberSeriesDto {
  docType: string;
  prefix: string;
  format: string;
  padding: number;
  nextNumber: number;
}

interface PurchaseGridLine {
  itemId: string;
  code: string;
  qty: string;
  rate: string;
}

const emptyPurchaseLine = (): PurchaseGridLine => ({ itemId: '', code: '', qty: '1', rate: '0.00' });

export function PurchasesPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const me = qc.getQueryData<MeDto>(['me']);
  const company = me?.selectedCompany ?? 'ANGALAMMAN';

  const [open, setOpen] = React.useState(() => sp.get('new') === '1');
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingBillNo, setEditingBillNo] = React.useState<string>('');
  const [items, setItems] = React.useState<ItemDto[]>([]);
  const [ledgers, setLedgers] = React.useState<LedgerDto[]>([]);
  const [seriesList, setSeriesList] = React.useState<NumberSeriesDto[]>([]);
  const [docType, setDocType] = React.useState('PURCHASE');
  const [date, setDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [partyId, setPartyId] = React.useState(() => sp.get('partyId') ?? '');
  const [supNo, setSupNo] = React.useState('');
  const [supDate, setSupDate] = React.useState('');
  const [freight, setFreight] = React.useState('0');
  const [otherCharges, setOtherCharges] = React.useState('0');
  const [billCreditCash, setBillCreditCash] = React.useState<'CREDIT' | 'CASH'>('CREDIT');
  const [paidAmount, setPaidAmount] = React.useState('0.00');
  const [lines, setLines] = React.useState<PurchaseGridLine[]>([emptyPurchaseLine()]);
  const [focusedRowIdx, setFocusedRowIdx] = React.useState(0);
  const [allSuppliersRecent, setAllSuppliersRecent] = React.useState(false);
  const [filterPartyId, setFilterPartyId] = React.useState('');
  const [paymentStatus, setPaymentStatus] = React.useState<'ALL' | 'OUTSTANDING' | 'PAID'>('ALL');
  const [creditCash, setCreditCash] = React.useState<'ALL' | 'CASH' | 'CREDIT'>('ALL');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [detailPo, setDetailPo] = React.useState<PurchaseDto | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [cancelTarget, setCancelTarget] = React.useState<PurchaseDto | null>(null);
  const [cancelReason, setCancelReason] = React.useState('');

  const listQ = useQuery({
    queryKey: ['purchases', filterPartyId, paymentStatus, creditCash, from, to, page],
    queryFn: () => {
      const p = new URLSearchParams({ page: String(page), pageSize: '50' });
      if (filterPartyId) p.set('partyId', filterPartyId);
      if (paymentStatus !== 'ALL') p.set('paymentStatus', paymentStatus);
      if (creditCash !== 'ALL') p.set('creditCash', creditCash);
      if (from) p.set('from', from);
      if (to) p.set('to', to);
      return apiFetch<{
        items: PurchaseDto[];
        total: number;
        summary?: { totalNet: string; totalOutstanding: string; totalCredit: string; totalCash: string };
      }>(`/purchases?${p}`);
    },
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  React.useEffect(() => {
    setPage(1);
  }, [filterPartyId, paymentStatus, creditCash, from, to]);

  const focusedItemId = lines[focusedRowIdx]?.itemId ?? '';
  const recentPurchaseQ = useQuery({
    queryKey: ['purchase-recent-rates', focusedItemId, partyId, allSuppliersRecent],
    queryFn: () => {
      const qs = new URLSearchParams({
        itemId: focusedItemId,
        limit: '20',
        allParties: String(allSuppliersRecent),
        ...(partyId ? { partyId } : {}),
      });
      return apiFetch<{
        items: { billId: string; billNumber: string; date: string; partyName: string; qty: string; rate: string; totalCost: string; taxRate: string; taxTotal: string }[];
      }>(`/purchases/recent-rates?${qs}`);
    },
    enabled: open && !!focusedItemId,
  });

  const refreshMasters = React.useCallback(async () => {
    const [freshItems, freshLedgers] = await Promise.all([
      syncItemsCache(company),
      syncLedgersCache(company),
    ]);
    setItems(freshItems);
    setLedgers(freshLedgers);
    void apiFetch<{ items: NumberSeriesDto[] }>('/number-series').then((r) => setSeriesList(r.items)).catch(() => null);
  }, [company]);

  React.useEffect(() => {
    void refreshMasters();
    return subscribeSnapshotRefresh(() => {
      void refreshMasters();
      void qc.invalidateQueries({ queryKey: ['purchases'] });
    });
  }, [refreshMasters, open, qc]);

  React.useEffect(() => {
    const editParam = sp.get('edit');
    if (editParam) {
      void openEdit({ id: editParam } as PurchaseDto);
      setSp({}, { replace: true });
    } else if (sp.get('new') === '1') {
      const pid = sp.get('partyId');
      resetForm(pid ?? '');
      setOpen(true);
      setSp({}, { replace: true });
    }
  }, [sp, setSp]);

  function resetForm(pid = '') {
    setEditingId(null);
    setEditingBillNo('');
    setDocType('PURCHASE');
    setDate(new Date().toISOString().slice(0, 10));
    setPartyId(pid);
    setSupNo('');
    setSupDate('');
    setFreight('0');
    setOtherCharges('0');
    setBillCreditCash('CREDIT');
    setPaidAmount('0.00');
    setLines([emptyPurchaseLine()]);
    setFocusedRowIdx(0);
    setErr(null);
  }

  async function openEdit(p: PurchaseDto) {
    setErr(null);
    const full = await apiFetch<PurchaseDto>(`/purchases/${p.id}`);
    setEditingId(full.id);
    setEditingBillNo(full.billNumber);
    setDocType(full.docType);
    setDate(full.date);
    setPartyId(full.partyId);
    setSupNo(full.supplierBillNo ?? '');
    setSupDate(full.supplierBillDate ?? '');
    setFreight(full.freight);
    setOtherCharges(full.otherCharges);
    setBillCreditCash(full.creditCash ?? 'CREDIT');
    setPaidAmount(full.received ?? '0.00');
    setFocusedRowIdx(0);
    setLines(
      full.lines.map((l) => ({
        itemId: l.itemId,
        code: items.find((it) => it.id === l.itemId)?.code ?? '',
        qty: String(Math.round(Number(l.qty))),
        rate: l.rate,
      })),
    );
    setOpen(true);
  }

  async function doCancel(e: React.FormEvent) {
    e.preventDefault();
    if (!cancelTarget) return;
    await apiFetch(`/purchases/${cancelTarget.id}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason: cancelReason }),
    });
    setCancelTarget(null);
    setCancelReason('');
    setOpen(false);
    resetForm();
    await qc.invalidateQueries({ queryKey: ['purchases'] });
    await qc.invalidateQueries({ queryKey: ['stock-summary'] });
    await qc.invalidateQueries({ queryKey: ['dashboard-tiles'] });
    await qc.invalidateQueries({ queryKey: ['past-bills'] });
  }

  const previewBillNo = React.useMemo(() => {
    if (editingId && editingBillNo) return editingBillNo;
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
  }, [editingId, editingBillNo, seriesList, docType, date]);

  // Filter to Suppliers (Seller) and Both (Customer & Seller) so Buyer-only ledgers do not clutter Purchases
  const sortedSuppliers = React.useMemo(() => {
    return [...ledgers]
      .filter((l) => l.isActive && (l.category === 'SELLER' || l.category === 'BOTH' || l.id === partyId))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [ledgers, partyId]);

  const subtotal = lines.reduce((sum, l) => {
    const q = Number(l.qty) || 0;
    const r = Number(l.rate) || 0;
    return sum.plus(new Decimal(q).times(r));
  }, new Decimal(0));
  const grandTotal = subtotal.plus(Number(freight) || 0).plus(Number(otherCharges) || 0);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const valid = lines
      .map((l) => {
        const it = items.find((x) => x.id === l.itemId);
        if (!it) return null;
        return {
          itemId: it.id,
          description: it.name,
          hsn: it.hsn,
          gstPercent: it.gstPercent,
          qty: l.qty,
          unitId: it.unitId,
          rate: l.rate,
          discountPct: '0',
        };
      })
      .filter((x): x is NonNullable<typeof x> => !!x);

    if (!partyId || !valid.length) {
      setErr('Select a supplier and at least one product.');
      return;
    }

    setSaving(true);
    try {
      await apiFetch(editingId ? `/purchases/${editingId}` : '/purchases', {
        method: editingId ? 'PUT' : 'POST',
        body: JSON.stringify({
          docType,
          date,
          partyId,
          supplierBillNo: supNo || undefined,
          supplierBillDate: supDate || undefined,
          freight: freight || '0',
          otherCharges: otherCharges || '0',
          creditCash: billCreditCash,
          received: paidAmount || '0',
          lines: valid,
        }),
      });
      setOpen(false);
      resetForm();
      await qc.invalidateQueries({ queryKey: ['purchases'] });
      await qc.invalidateQueries({ queryKey: ['stock-summary'] });
      await qc.invalidateQueries({ queryKey: ['dashboard-tiles'] });
      await qc.invalidateQueries({ queryKey: ['past-bills'] });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex h-[calc(100dvh-74px)] flex-col gap-2 overflow-hidden">
      {!open && (
        <>
      <div className="flex shrink-0 items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink">{t('purchases.title')}</h1>
            <ShortcutBadge keys="Alt + 2" />
          </div>
          <p className="text-xs text-muted">Purchase, Purchase Return, PO, Inward &amp; RCM</p>
        </div>
        <Button
          onClick={() => {
            resetForm();
            setOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> {t('purchases.newPurchase')}
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <div className="grid shrink-0 grid-cols-2 items-end gap-2 p-2.5 sm:grid-cols-3 lg:grid-cols-5">
          <PartySearchSelect
            label="Party (Supplier)"
            value={filterPartyId}
            onChange={(id) => setFilterPartyId(id)}
            options={sortedSuppliers}
            allLabel="All Parties"
          />
          <Select label="Payment Status" value={paymentStatus} onChange={(e) => setPaymentStatus(e.target.value as 'ALL' | 'OUTSTANDING' | 'PAID')}>
            <option value="ALL">All</option>
            <option value="OUTSTANDING">Outstanding</option>
            <option value="PAID">Paid</option>
          </Select>
          <Select label="Mode" value={creditCash} onChange={(e) => setCreditCash(e.target.value as 'ALL' | 'CASH' | 'CREDIT')}>
            <option value="ALL">All (Cash &amp; Credit)</option>
            <option value="CASH">Cash</option>
            <option value="CREDIT">Credit</option>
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
            <thead className="sticky top-0 z-10 shadow-sm">
              <tr className="text-left text-xs font-semibold">
                <th className="w-28 px-3 py-2.5 text-left">No</th>
                <th className="w-28 px-3 py-2.5 text-left">Date</th>
                <th className="w-24 px-3 py-2.5 text-left">Mode</th>
                <th className="px-3 py-2.5 text-left">Supplier</th>
                <th className="w-36 px-3 py-2.5 text-left">Supplier Bill</th>
                <th className="w-32 px-3 py-2.5 text-left">Total</th>
                <th className="w-32 px-3 py-2.5 text-left">Received</th>
                <th className="w-32 px-3 py-2.5 text-left">Pending</th>
                <th className="w-36 px-3 py-2.5 text-left">Actions</th>
              </tr>
            </thead>
            <tbody>
              {(listQ.data?.items ?? []).map((p) => (
                <tr
                  key={p.id}
                  onClick={() => {
                    if (p.docType === 'PURCHASE_ORDER') {
                      void apiFetch<PurchaseDto>(`/purchases/${p.id}`).then(setDetailPo);
                    } else {
                      void openEdit(p);
                    }
                  }}
                  className="cursor-pointer border-b border-border even:bg-zebra/40 hover:bg-zebra"
                >
                  <td className="px-3 py-2 font-mono text-xs font-semibold">{p.billNumber}</td>
                  <td className="px-3 py-2 text-xs tabular-nums">{formatDate(p.date)}</td>
                  <td className="px-3 py-2">
                    <Badge tone={p.creditCash === 'CASH' ? 'success' : 'info'}>{p.creditCash ?? 'CREDIT'}</Badge>
                  </td>
                  <td className="px-3 py-2 font-medium">{p.partyName}</td>
                  <td className="px-3 py-2 text-xs">{p.supplierBillNo || '—'}</td>
                  <td className="px-3 py-2 text-left tabular-nums font-semibold">₹ {formatINR(p.total)}</td>
                  <td className="px-3 py-2 text-left tabular-nums font-medium text-success">₹ {formatINR(p.received ?? '0.00')}</td>
                  <td className="px-3 py-2 text-left tabular-nums font-bold">
                    {p.paymentStatus === 'OUTSTANDING' ? (
                      <span className="text-danger">₹ {formatINR(p.pendingAmount ?? p.total)}</span>
                    ) : (
                      <span className="text-muted font-medium">₹ 0.00</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-left" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-start gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          const res = await fetch('/api/v1/print/pdf', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'include',
                            body: JSON.stringify({ billIds: [p.id], paperSize: 'A4', copies: ['Original for Recipient'] }),
                          });
                          const blob = await res.blob();
                          window.open(URL.createObjectURL(blob), '_blank');
                        }}
                      >
                        <Printer className="h-3.5 w-3.5" /> Print
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => void openEdit(p)}>Edit</Button>
                    </div>
                  </td>
                </tr>
              ))}
              {!listQ.data?.items.length && (
                <tr><td colSpan={9} className="px-3 py-6 text-center text-muted">No purchase entries yet.</td></tr>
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
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Total Net Purchases</div>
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
        </>
      )}

      {open && (() => {
        const selectedSupplier = ledgers.find((l) => l.id === partyId);
        const totalQty = lines.reduce((s, l) => (l.itemId ? s + (parseInt(l.qty, 10) || 0) : s), 0);
        const validLinesCount = lines.filter((l) => l.itemId).length;
        const estimatedGst = lines.reduce((s, l) => {
          const it = items.find((x) => x.id === l.itemId);
          const rowTaxable = new Decimal(l.qty || 0).times(l.rate || 0);
          return s.plus(rowTaxable.times(it?.gstPercent || 0).div(100));
        }, new Decimal(0));
        const netTotal = new Decimal(grandTotal).plus(estimatedGst).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
        return (
          <form onSubmit={save} className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
            {err && <div className="shrink-0 rounded border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">{err}</div>}

            {/* 3-Column Header matching Sales Entry (equal height boxes) */}
            <div className="grid shrink-0 grid-cols-1 items-stretch gap-3 min-[1100px]:grid-cols-12">
              {/* Col 1 (4/12): Supplier */}
              <div className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-border bg-surface p-3 shadow-sm min-[1100px]:col-span-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold uppercase tracking-wide text-muted">Supplier Name</label>
                    <Link to="/ledgers/new" className="text-[11px] font-semibold text-primary hover:underline">
                      + New Seller
                    </Link>
                  </div>
                  <select
                    value={partyId}
                    onChange={(e) => setPartyId(e.target.value)}
                    required
                    className="h-9 w-full rounded border border-border bg-surface px-2.5 text-sm font-medium text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/25"
                  >
                    <option value="">— Select Supplier —</option>
                    {sortedSuppliers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}{l.category === 'BOTH' ? ' (Customer & Seller)' : ''}
                      </option>
                    ))}
                  </select>
                  <div className="min-h-[34px] text-xs text-muted">
                    {selectedSupplier ? (
                      <>
                        {selectedSupplier.addressLine1}
                        {selectedSupplier.city ? `, ${selectedSupplier.city}` : ''}
                        {selectedSupplier.pin ? ` - ${selectedSupplier.pin}` : ''}
                      </>
                    ) : (
                      'Select a supplier to view address and GST details.'
                    )}
                  </div>
                </div>
                <div className="truncate border-t border-border/60 pt-1.5 text-[11px] text-ink tabular-nums">
                  {selectedSupplier ? (
                    <>
                      <span className="font-semibold">GST:</span> {selectedSupplier.gstin || '—'} ·{' '}
                      <span className="font-semibold">Cell:</span> {selectedSupplier.mobile} ·{' '}
                      <span className="font-semibold">State:</span> {selectedSupplier.stateCode || '—'}
                    </>
                  ) : (
                    'GST: — · Cell: — · State: —'
                  )}
                </div>
              </div>

              {/* Col 2 (3/12): Document Details */}
              <div className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-border bg-surface p-3 shadow-sm min-[1100px]:col-span-3">
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-muted">Document Type</label>
                      <select
                        value={docType}
                        onChange={(e) => setDocType(e.target.value)}
                        disabled={!!editingId}
                        className="h-9 w-full rounded border border-border bg-surface px-2 text-xs font-semibold text-ink outline-none focus:border-accent"
                      >
                        {PURCHASE_DOC_TYPES.map((t) => (
                          <option key={t} value={t}>{t.replaceAll('_', ' ')}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-muted">Bill Type</label>
                      <select
                        value={billCreditCash}
                        onChange={(e) => setBillCreditCash(e.target.value as 'CREDIT' | 'CASH')}
                        className="h-9 w-full rounded border border-border bg-surface px-2 text-xs font-semibold text-ink outline-none focus:border-accent"
                      >
                        <option value="CREDIT">Credit</option>
                        <option value="CASH">Cash</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">Bill No</label>
                      <input
                        value={previewBillNo}
                        readOnly
                        className="h-8 w-full rounded border border-border bg-zebra px-2 font-mono text-xs font-semibold text-ink"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">Bill Date</label>
                      <input
                        type="date"
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className="h-8 w-full rounded border border-border bg-surface px-1.5 text-xs text-ink outline-none focus:border-accent"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">Supplier Bill No</label>
                      <input
                        value={supNo}
                        onChange={(e) => setSupNo(e.target.value)}
                        placeholder="Optional"
                        className="h-8 w-full rounded border border-border bg-surface px-2 text-xs text-ink outline-none focus:border-accent"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-muted">Sup. Bill Date</label>
                      <input
                        type="date"
                        value={supDate}
                        onChange={(e) => setSupDate(e.target.value)}
                        className="h-8 w-full rounded border border-border bg-surface px-1.5 text-xs text-ink outline-none focus:border-accent"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Col 3 (5/12): Recent Purchases Panel */}
              <div className="flex h-full min-w-0 flex-col justify-between rounded-xl border border-border bg-surface p-3 shadow-sm min-[1100px]:col-span-5">
                <div className="mb-1.5 flex items-center justify-between text-[11px]">
                  <span className="font-bold uppercase tracking-wide text-ink">
                    Recent Purchases
                  </span>
                  <label className="flex cursor-pointer items-center gap-1.5 text-muted">
                    <input
                      type="checkbox"
                      checked={allSuppliersRecent}
                      onChange={(e) => setAllSuppliersRecent(e.target.checked)}
                    />
                    All suppliers
                  </label>
                </div>
                <div className="h-[118px] overflow-y-auto rounded border border-border">
                  {!focusedItemId ? (
                    <div className="flex h-full items-center justify-center text-xs text-muted">
                      Select a product row to see previous purchase prices
                    </div>
                  ) : !(recentPurchaseQ.data?.items.length) ? (
                    <div className="flex h-full items-center justify-center text-xs text-muted">
                      No previous purchases for this product
                    </div>
                  ) : (
                    <table className="w-full text-[11px]">
                      <thead className="sticky top-0 bg-zebra text-left text-muted">
                        <tr className="border-b border-border">
                          <th className="px-2 py-1">Bill No</th>
                          <th className="px-2 py-1">Date</th>
                          <th className="px-2 py-1">Supplier</th>
                          <th className="px-2 py-1 text-left">Qty</th>
                          <th className="px-2 py-1 text-left">Rate</th>
                          <th className="px-2 py-1 text-left">Total</th>
                          <th className="px-2 py-1 text-left">Incl. GST</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recentPurchaseQ.data.items.map((r, i) => (
                          <tr
                            key={`${r.billId}-${i}`}
                            onClick={() =>
                              setLines((prev) => prev.map((row, rIdx) => (rIdx === focusedRowIdx ? { ...row, rate: r.rate } : row)))
                            }
                            className={`cursor-pointer border-b border-border/60 tabular-nums hover:bg-accent/15 ${i === 0 ? 'bg-emerald-50/70 font-semibold' : ''}`}
                          >
                            <td className="px-2 py-1 font-mono">{r.billNumber}</td>
                            <td className="px-2 py-1">{formatDate(r.date)}</td>
                            <td className="max-w-[90px] truncate px-2 py-1">{r.partyName}</td>
                            <td className="px-2 py-1 text-left">{Number(r.qty)}</td>
                            <td className="px-2 py-1 text-left font-semibold">₹{r.rate}</td>
                            <td className="px-2 py-1 text-left font-semibold">₹{formatINR(r.totalCost)}</td>
                            <td className="px-2 py-1 text-left">₹{r.taxRate}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
                <div className="mt-1 flex items-center justify-between text-[11px] text-muted">
                  <span>Click any recent row to fill Unit Price</span>
                  <Link to="/items?new=1" className="font-semibold text-primary hover:underline">
                    + Add New Product
                  </Link>
                </div>
              </div>
            </div>

            {/* Item Grid */}
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
              <div className="min-h-0 flex-1 overflow-auto">
                <table className="w-full table-fixed border-collapse text-xs">
                  <thead className="sticky top-0 z-10 shadow-sm">
                    <tr>
                      <th className="w-12 px-2 py-2.5 text-left">Sno</th>
                      <th className="w-28 px-1.5 py-2.5 text-left">Code</th>
                      <th className="w-[36%] px-1.5 py-2.5 text-left">Product Name</th>
                      <th className="w-24 px-1.5 py-2.5 text-left">Quantity</th>
                      <th className="w-28 px-1.5 py-2.5 text-left">Unit Price</th>
                      <th className="w-28 px-2 py-2.5 text-left">Total Cost</th>
                      <th className="w-20 px-2 py-2.5 text-left">GST</th>
                      <th className="w-12 px-1.5 py-2.5 text-left"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l, idx) => {
                      const it = items.find((x) => x.id === l.itemId);
                      const rowTotal = new Decimal(Number(l.qty) || 0).times(Number(l.rate) || 0);
                      return (
                        <tr
                          key={idx}
                          onClick={() => setFocusedRowIdx(idx)}
                          onFocusCapture={() => setFocusedRowIdx(idx)}
                          className={`cursor-pointer border-b border-border ${focusedRowIdx === idx ? 'bg-accent/10' : ''}`}
                        >
                          <td className="px-2 py-1.5 text-left text-muted tabular-nums">{idx + 1}</td>
                          <td className="px-1.5 py-1">
                            <input
                              type="text"
                              value={l.code}
                              placeholder="CODE"
                              onChange={(e) => {
                                const v = e.target.value.toUpperCase();
                                const m = items.find((x) => x.code.toUpperCase() === v);
                                setLines((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, code: v, ...(m ? { itemId: m.id, rate: m.purchaseRate || r.rate } : {}) } : r,
                                  ),
                                );
                              }}
                              className="h-7 w-full rounded border border-border bg-surface px-1.5 font-mono text-xs uppercase outline-none focus:border-accent"
                            />
                          </td>
                          <td className="px-1.5 py-1">
                            <select
                              value={l.itemId}
                              onChange={(e) => {
                                const picked = items.find((x) => x.id === e.target.value);
                                setLines((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, itemId: e.target.value, code: picked?.code ?? '', rate: picked?.purchaseRate ?? '0.00' } : r,
                                  ),
                                );
                              }}
                              className="h-7 w-full truncate rounded border border-border bg-surface px-1.5 text-xs outline-none focus:border-accent"
                            >
                              <option value="">— Select Product —</option>
                              {items.filter((x) => x.isActive).map((item) => (
                                <option key={item.id} value={item.id}>{item.name} ({item.code})</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-1.5 py-1">
                            <input
                              type="number"
                              step="1"
                              min="1"
                              inputMode="numeric"
                              value={l.qty}
                              onChange={(e) => setLines((p) => p.map((r, i) => (i === idx ? { ...r, qty: e.target.value.replace(/\D/g, '') } : r)))}
                              className="h-7 w-full rounded border border-border px-1.5 text-left text-xs tabular-nums outline-none focus:border-accent"
                            />
                          </td>
                          <td className="px-1.5 py-1">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={l.rate}
                              onChange={(e) => setLines((p) => p.map((r, i) => (i === idx ? { ...r, rate: e.target.value } : r)))}
                              className="h-7 w-full rounded border border-border px-1.5 text-left text-xs tabular-nums outline-none focus:border-accent"
                            />
                          </td>
                          <td className="px-2 py-1 text-left font-semibold tabular-nums">
                            ₹ {formatINR(rowTotal)}
                          </td>
                          <td className="px-2 py-1 text-left text-[11px] font-medium text-muted">
                            {it ? `GST ${Number(it.gstPercent)}%` : '—'}
                          </td>
                          <td className="px-1.5 py-1 text-left" onClick={(e) => e.stopPropagation()}>
                            {lines.length > 1 && (
                              <button
                                type="button"
                                title="Remove row"
                                onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                                className="rounded p-1 text-danger hover:bg-zebra cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    <tr className="border-t-2 border-amber-300 bg-amber-100 text-xs font-bold text-ink">
                      <td className="px-2 py-2" colSpan={3}>
                        Products ({validLinesCount})
                        <button
                          type="button"
                          onClick={() => {
                            const nextIdx = lines.length;
                            setLines((p) => [...p, emptyPurchaseLine()]);
                            setFocusedRowIdx(nextIdx);
                          }}
                          className="ml-3 rounded border border-amber-400 bg-white/80 px-2 py-0.5 text-[11px] font-semibold hover:bg-white"
                        >
                          + Add Line
                        </button>
                      </td>
                      <td className="px-1.5 py-2 text-left tabular-nums">{totalQty}</td>
                      <td className="px-1.5 py-2"></td>
                      <td className="px-2 py-2 text-left tabular-nums">₹ {formatINR(subtotal)}</td>
                      <td className="px-2 py-2 text-left text-[11px] font-normal text-muted" colSpan={2}>
                        Est. GST ₹{formatINR(estimatedGst.toFixed(2))}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Bottom Totals & Actions Card */}
            <div className="flex shrink-0 flex-wrap items-start justify-between gap-4 rounded-xl border border-border bg-surface p-3 shadow-sm">
              <div className="flex flex-wrap items-start gap-6">
                <div>
                  <div className="text-[11px] font-bold uppercase leading-none tracking-wide text-muted">Net Total</div>
                  <div className="mt-1.5 flex h-9 items-center text-2xl font-extrabold leading-none tabular-nums text-danger">
                    ₹ {formatINR(netTotal)}
                  </div>
                  <div className="mt-1 text-[11px] tabular-nums text-muted">
                    Subtotal ₹{formatINR(subtotal)} · GST ₹{formatINR(estimatedGst.toFixed(2))}
                  </div>
                </div>
                <div className="w-28">
                  <label className="block text-[11px] font-semibold uppercase leading-none tracking-wide text-muted">Paid (₹)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={paidAmount}
                    onChange={(e) => setPaidAmount(e.target.value)}
                    className="mt-1.5 h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-right text-sm font-semibold tabular-nums outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase leading-none tracking-wide text-muted">Balance</div>
                  <div
                    className={`mt-1.5 flex h-9 items-center text-xl font-extrabold leading-none tabular-nums ${
                      Decimal.max(0, new Decimal(netTotal).minus(Number(paidAmount) || 0)).gt(0)
                        ? 'text-danger'
                        : 'text-success'
                    }`}
                  >
                    ₹ {formatINR(Decimal.max(0, new Decimal(netTotal).minus(Number(paidAmount) || 0)).toFixed(2))}
                  </div>
                </div>
                <div className="w-24">
                  <label className="block text-[11px] font-semibold uppercase leading-none tracking-wide text-muted">Freight</label>
                  <input
                    type="number"
                    step="0.01"
                    value={freight}
                    onChange={(e) => setFreight(e.target.value)}
                    className="mt-1.5 h-9 w-full rounded-lg border border-border bg-surface px-2 text-right text-sm tabular-nums outline-none focus:border-accent"
                  />
                </div>
                <div className="w-28">
                  <label className="block text-[11px] font-semibold uppercase leading-none tracking-wide text-muted">Other Charges</label>
                  <input
                    type="number"
                    step="0.01"
                    value={otherCharges}
                    onChange={(e) => setOtherCharges(e.target.value)}
                    className="mt-1.5 h-9 w-full rounded-lg border border-border bg-surface px-2 text-right text-sm tabular-nums outline-none focus:border-accent"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                {editingId && (
                  <Button
                    type="button"
                    variant="danger"
                    onClick={() =>
                      setCancelTarget({
                        id: editingId,
                        billNumber: editingBillNo,
                      } as PurchaseDto)
                    }
                  >
                    Cancel Purchase
                  </Button>
                )}
                <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                  Exit
                </Button>
                <Button type="submit" disabled={saving}>
                  {saving ? t('common.saving') : editingId ? t('purchases.updatePurchase') : t('purchases.savePurchase')}
                </Button>
              </div>
            </div>
          </form>
        );
      })()}

      <Modal open={!!detailPo} wide title={`Purchase Order Details — ${detailPo?.billNumber ?? ''}`} onClose={() => setDetailPo(null)}>
        {detailPo && (
          <div className="space-y-3">
            <div className="grid gap-2 rounded-lg border border-border bg-zebra/50 p-3 text-xs sm:grid-cols-4">
              <div><div className="text-muted">Supplier</div><div className="font-bold text-ink">{detailPo.partyName}</div></div>
              <div><div className="text-muted">Date</div><div className="font-semibold tabular-nums">{formatDate(detailPo.date)}</div></div>
              <div><div className="text-muted">Supplier Bill</div><div className="font-mono">{detailPo.supplierBillNo || '—'}</div></div>
              <div><div className="text-muted">Total</div><div className="font-extrabold text-primary tabular-nums">₹ {formatINR(detailPo.total)}</div></div>
            </div>
            <div className="max-h-64 overflow-y-auto rounded-lg border border-border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-zebra text-left text-muted">
                  <tr className="border-b border-border">
                    <th className="px-2 py-1.5">Product</th>
                    <th className="px-2 py-1.5 text-left">HSN</th>
                    <th className="px-2 py-1.5 text-left">Qty</th>
                    <th className="px-2 py-1.5 text-left">Rate</th>
                    <th className="px-2 py-1.5 text-left">GST %</th>
                  </tr>
                </thead>
                <tbody>
                  {detailPo.lines.map((l, idx) => (
                    <tr key={`${l.itemId}-${idx}`} className="border-b border-border">
                      <td className="px-2 py-1.5 font-medium">{l.description}</td>
                      <td className="px-2 py-1.5 font-mono">{l.hsn}</td>
                      <td className="px-2 py-1.5 tabular-nums">{Math.round(Number(l.qty))}</td>
                      <td className="px-2 py-1.5 tabular-nums">₹ {formatINR(l.rate)}</td>
                      <td className="px-2 py-1.5 tabular-nums">{l.gstPercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button size="sm" variant="secondary" onClick={() => setDetailPo(null)}>Close</Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  const res = await fetch('/api/v1/print/pdf', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({ billIds: [detailPo.id], paperSize: 'A4', copies: ['Original for Recipient'] }),
                  });
                  const blob = await res.blob();
                  window.open(URL.createObjectURL(blob), '_blank');
                }}
              >
                <Printer className="h-3.5 w-3.5" /> Print
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  const target = detailPo;
                  setDetailPo(null);
                  void openEdit(target);
                }}
              >
                Edit Order
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={!!cancelTarget} title={`Cancel Purchase ${cancelTarget?.billNumber ?? ''}`} onClose={() => setCancelTarget(null)}>
        <form onSubmit={doCancel} className="space-y-3">
          <p className="text-xs text-muted">Cancelled purchases keep their number, reverse stock movements, and log to the audit trail.</p>
          <Input label="Cancellation Reason" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} required minLength={2} autoFocus />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setCancelTarget(null)}>Close</Button>
            <Button type="submit" variant="danger">Confirm Cancel</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
