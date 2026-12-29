import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { financialYearFromStart, formatDate, formatINR, PURCHASE_DOC_TYPES } from '@ubi/shared';
import { Archive, Download, Printer } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { getCachedLedgers, subscribeSnapshotRefresh, syncLedgersCache } from '../lib/cache';
import type { LedgerDto, MeDto } from '../lib/types';
import { Badge, Button, Input, PartySearchSelect, Select, ShortcutBadge } from '../components/ui';

interface FySummary {
  id: string;
  label: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isClosed: boolean;
  totalSales: string;
  totalPurchases: string;
  totalOutstanding: string;
  billCount: number;
  ledgerCount: number;
}

interface PastBillDto {
  id: string;
  docType: string;
  billNumber: string;
  date: string;
  partyId: string;
  partyName: string;
  creditCash: 'CREDIT' | 'CASH';
  total: string;
  received?: string;
  pendingAmount?: string;
  paymentStatus?: 'OUTSTANDING' | 'PAID';
  transport?: Record<string, string> | null;
}

export function PastBillsPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const me = qc.getQueryData<MeDto>(['me']);
  const company = me?.selectedCompany;

  const [financialYearId, setFinancialYearId] = React.useState('');
  const [category, setCategory] = React.useState<'ALL' | 'SALES' | 'PURCHASES'>('ALL');
  const [partyId, setPartyId] = React.useState('');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [q, setQ] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [ledgers, setLedgers] = React.useState<LedgerDto[]>([]);

  React.useEffect(() => {
    if (!company) return;
    void getCachedLedgers(company).then((l) => { if (l.length) setLedgers(l); });
    void syncLedgersCache(company).then(setLedgers).catch(() => null);
    return subscribeSnapshotRefresh(() => {
      void syncLedgersCache(company).then(setLedgers).catch(() => null);
      void qc.invalidateQueries({ queryKey: ['past-bills'] });
    });
  }, [company, qc]);

  React.useEffect(() => {
    setPage(1);
  }, [financialYearId, category, partyId, from, to, q]);

  const query = useQuery({
    queryKey: ['past-bills', financialYearId, category, partyId, from, to, q, page],
    queryFn: () => {
      const p = new URLSearchParams({ category, page: String(page), pageSize: '50' });
      if (financialYearId.startsWith('YEAR:')) p.set('year', financialYearId.slice(5));
      else if (financialYearId) p.set('financialYearId', financialYearId);
      if (partyId) p.set('partyId', partyId);
      if (from) p.set('from', from);
      if (to) p.set('to', to);
      if (q.trim()) p.set('q', q.trim());
      return apiFetch<{
        years: FySummary[];
        selectedYearId: string | null;
        items: PastBillDto[];
        total: number;
        summary: { totalNet: string; totalOutstanding: string; totalCredit: string; totalCash: string };
      }>(`/past-bills?${p}`);
    },
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  const years = query.data?.years ?? [];
  const activeYearId = financialYearId === 'ALL' || financialYearId.startsWith('YEAR:')
    ? financialYearId
    : (financialYearId || query.data?.selectedYearId || '');
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / 50));
  const sum = query.data?.summary;

  const existingLabels = new Set(years.map((y) => y.label));
  const minStartYear = years.length
    ? Math.min(...years.map((y) => Number(y.startDate.slice(0, 4))))
    : new Date().getFullYear();
  const earlierYears = Array.from({ length: Math.max(0, minStartYear - 2020) }, (_, i) => {
    const startYear = minStartYear - 1 - i;
    return financialYearFromStart(startYear);
  }).filter((y) => !existingLabels.has(y.label));

  const [printingYear, setPrintingYear] = React.useState(false);
  const [exportingExcel, setExportingExcel] = React.useState(false);

  async function exportYearExcel() {
    setExportingExcel(true);
    try {
      const body: Record<string, unknown> = { category };
      if (financialYearId.startsWith('YEAR:')) body.year = Number(financialYearId.slice(5));
      else if (financialYearId) body.financialYearId = financialYearId;
      if (partyId) body.partyId = partyId;
      if (from) body.from = from;
      if (to) body.to = to;
      if (q.trim()) body.q = q.trim();

      const res = await fetch('/api/v1/past-bills/excel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `past-bills-${financialYearId || 'archive'}.xlsx`.replaceAll(':', '-');
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExportingExcel(false);
    }
  }

  async function printYearRecords() {
    setPrintingYear(true);
    try {
      const body: Record<string, unknown> = { category };
      if (financialYearId.startsWith('YEAR:')) body.year = Number(financialYearId.slice(5));
      else if (financialYearId) body.financialYearId = financialYearId;
      if (partyId) body.partyId = partyId;
      if (from) body.from = from;
      if (to) body.to = to;
      if (q.trim()) body.q = q.trim();

      const res = await fetch('/api/v1/past-bills/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      const blob = await res.blob();
      window.open(URL.createObjectURL(blob), '_blank');
    } finally {
      setPrintingYear(false);
    }
  }

  async function printBill(billId: string) {
    const res = await fetch('/api/v1/print/pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ billIds: [billId], paperSize: 'A4', copies: ['Original for Recipient'] }),
    });
    const blob = await res.blob();
    window.open(URL.createObjectURL(blob), '_blank');
  }

  return (
    <div className="flex h-[calc(100dvh-74px)] flex-col gap-3 overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="flex items-center gap-2 text-xl font-bold text-ink">
              <Archive className="h-5 w-5 text-primary" /> Past Bills &amp; Financial Year Archive
            </h1>
            <ShortcutBadge keys="Alt + 9" />
          </div>
          <p className="text-xs text-muted">
            Long-term archive of sales, purchases, ledgers, and outstanding totals across every financial year
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted">Financial Year:</span>
          <Select
            value={activeYearId}
            onChange={(e) => setFinancialYearId(e.target.value)}
            aria-label="Select Financial Year"
            className="min-w-[190px]"
          >
            <option value="ALL">All Financial Years</option>
            {years.map((fy) => (
              <option key={fy.id} value={fy.id}>
                FY {fy.label}{fy.isCurrent ? ' (Current)' : ''}
              </option>
            ))}
            {earlierYears.length > 0 && (
              <optgroup label="Previous Years">
                {earlierYears.map((y) => (
                  <option key={y.startYear} value={`YEAR:${y.startYear}`}>
                    FY {y.label}
                  </option>
                ))}
              </optgroup>
            )}
          </Select>
          <Button
            size="sm"
            variant="secondary"
            disabled={printingYear}
            onClick={() => void printYearRecords()}
          >
            <Printer className="h-3.5 w-3.5" /> {printingYear ? 'Generating…' : 'Print Year Records'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={exportingExcel}
            onClick={() => void exportYearExcel()}
          >
            <Download className="h-3.5 w-3.5" /> {exportingExcel ? 'Exporting…' : 'Export Excel'}
          </Button>
        </div>
      </div>

      {/* Financial Year Cards */}
      <div className="grid shrink-0 grid-flow-col auto-cols-[minmax(260px,1fr)] gap-3 overflow-x-auto pb-1">
        {years.map((fy) => {
          const selected = fy.id === activeYearId;
          return (
            <button
              key={fy.id}
              type="button"
              onClick={() => setFinancialYearId(fy.id)}
              className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                selected
                  ? 'border-primary bg-primary/5 ring-2 ring-primary/20 shadow-sm'
                  : 'border-border bg-surface hover:bg-zebra/60'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-extrabold text-ink">FY {fy.label}</span>
                <div className="flex gap-1">
                  {fy.isCurrent && <Badge tone="success">Current</Badge>}
                  {fy.isClosed && <Badge tone="neutral">Closed</Badge>}
                </div>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-xs tabular-nums">
                <div>
                  <div className="text-muted">Total Sales</div>
                  <div className="font-bold text-ink">₹ {formatINR(fy.totalSales)}</div>
                </div>
                <div>
                  <div className="text-muted">Total Purchases</div>
                  <div className="font-bold text-ink">₹ {formatINR(fy.totalPurchases)}</div>
                </div>
                <div>
                  <div className="text-muted">Outstanding</div>
                  <div className="font-semibold text-danger">₹ {formatINR(fy.totalOutstanding)}</div>
                </div>
                <div>
                  <div className="text-muted">Bills / Ledgers</div>
                  <div className="font-semibold text-ink">{fy.billCount} / {fy.ledgerCount}</div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Bills Filter + Scrollable Table + Flush Summary */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <div className="flex shrink-0 flex-wrap items-end gap-3 p-3">
          <div className="flex-1 min-w-48">
            <Input label="Search Bill No / Party" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. 386 or Murugan" />
          </div>
          <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value as 'ALL' | 'SALES' | 'PURCHASES')}>
            <option value="ALL">All (Sales &amp; Purchases)</option>
            <option value="SALES">Sales Only</option>
            <option value="PURCHASES">Purchases Only</option>
          </Select>
          <PartySearchSelect
            label="Party"
            value={partyId}
            onChange={(id) => setPartyId(id)}
            options={ledgers}
            allLabel="All Parties"
          />
          <Input label="From Date" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="To Date" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          {(from || to || partyId || q) && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setFrom('');
                setTo('');
                setPartyId('');
                setQ('');
              }}
            >
              Clear
            </Button>
          )}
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
                <th className="px-3 py-2 text-left">Payment</th>
                <th className="px-3 py-2 text-left">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((b) => {
                const isPurchase = (PURCHASE_DOC_TYPES as readonly string[]).includes(b.docType);
                return (
                  <tr
                    key={b.id}
                    onClick={() => nav(isPurchase ? `/purchases?edit=${b.id}` : `/sales?edit=${b.id}`)}
                    className="cursor-pointer border-b border-border even:bg-zebra/40 hover:bg-zebra"
                  >
                    <td className="px-3 py-2 font-mono text-xs font-semibold text-accent-text">{b.billNumber}</td>
                    <td className="px-3 py-2 tabular-nums text-xs">{formatDate(b.date)}</td>
                    <td className="px-3 py-2"><Badge>{b.docType.replaceAll('_', ' ')}</Badge></td>
                    <td className="px-3 py-2">
                      {(() => {
                        const pendNum = Number(b.pendingAmount ?? 0);
                        const recNum = b.received !== undefined ? Number(b.received) : Math.max(0, Number(b.total) - pendNum);
                        const isBoth = b.transport?.payMode === 'SPLIT' || (recNum > 0 && pendNum > 0);
                        return (
                          <Badge tone={isBoth ? 'warning' : b.creditCash === 'CASH' ? 'success' : 'info'}>
                            {isBoth ? 'CASH & CREDIT' : b.creditCash}
                          </Badge>
                        );
                      })()}
                    </td>
                    <td className="px-3 py-2 font-medium">{b.partyName}</td>
                    <td className="px-3 py-2 text-left tabular-nums font-semibold">₹ {formatINR(b.total)}</td>
                    <td className="px-3 py-2 text-left">
                      {b.paymentStatus === 'OUTSTANDING' ? (
                        <span className="font-bold text-danger tabular-nums text-xs">
                          Pending ₹{formatINR(b.pendingAmount ?? b.total)}
                        </span>
                      ) : (
                        <span className="font-bold text-emerald-700 text-xs">Paid</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-left" onClick={(e) => e.stopPropagation()}>
                      <Button size="sm" variant="secondary" onClick={() => void printBill(b.id)}>
                        <Printer className="h-3.5 w-3.5" /> Print
                      </Button>
                    </td>
                  </tr>
                );
              })}
              {!items.length && (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-muted">
                    {query.isLoading ? 'Loading archive…' : 'No bills found for this financial year and filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {total > 50 && (
          <div className="flex shrink-0 items-center justify-between border-t border-border bg-surface px-4 py-1.5 text-xs text-muted">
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
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Total Net</div>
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
      </div>
    </div>
  );
}
