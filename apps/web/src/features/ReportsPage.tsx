import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Decimal, formatDate, formatINR, PURCHASE_DOC_TYPES, SALES_DOC_TYPES } from '@ubi/shared';
import { Download, FileText, Printer } from 'lucide-react';
import { apiDownload, apiFetch } from '../lib/api';
import { getCachedLedgers, subscribeSnapshotRefresh, syncLedgersCache } from '../lib/cache';
import type { CompanyProfileDto, LedgerDto, MeDto } from '../lib/types';
import { Button, Card, Input, Modal, PartySearchSelect, Select, ShortcutBadge } from '../components/ui';

type ReportTab = 'all-series' | 'taxwise-sales' | 'hsn-summary' | 'sales-register' | 'purchase-register' | 'day-book';

const REPORT_OPTIONS: { id: ReportTab; label: string }[] = [
  { id: 'all-series', label: 'All Reports (Overall Series)' },
  { id: 'taxwise-sales', label: 'TaxWise Sales' },
  { id: 'hsn-summary', label: 'HSN Summary' },
  { id: 'sales-register', label: 'Sales Register' },
  { id: 'purchase-register', label: 'Purchase Register' },
  { id: 'day-book', label: 'Day Book' },
];

export function ReportsPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const me = qc.getQueryData<MeDto>(['me']);
  const company = me?.selectedCompany;

  const [reportType, setReportType] = React.useState<ReportTab>('all-series');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [partyId, setPartyId] = React.useState('');
  const [ledgers, setLedgers] = React.useState<LedgerDto[]>([]);
  const [printOpen, setPrintOpen] = React.useState(false);
  const [pdfBusy, setPdfBusy] = React.useState(false);

  React.useEffect(() => {
    if (!company) return;
    void getCachedLedgers(company).then((l) => { if (l.length) setLedgers(l); });
    void syncLedgersCache(company).then(setLedgers).catch(() => null);
    return subscribeSnapshotRefresh(() => {
      void syncLedgersCache(company).then(setLedgers).catch(() => null);
      void qc.invalidateQueries({ queryKey: ['report'] });
    });
  }, [company, qc]);

  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  if (partyId) qs.set('partyId', partyId);
  const qsStr = qs.toString();

  const companyQuery = useQuery({
    queryKey: ['company', company],
    queryFn: () => apiFetch<CompanyProfileDto>('/company'),
    enabled: !!company,
  });
  const co = companyQuery.data;

  const q = useQuery({
    queryKey: ['report', reportType, from, to, partyId],
    queryFn: () => apiFetch<{ items: Record<string, string | number>[] }>(`/reports/${reportType}?${qsStr}`),
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  const rows = q.data?.items ?? [];
  const visibleCols = rows[0] ? Object.keys(rows[0]).filter((k) => k !== 'id') : [];
  const currentLabel = REPORT_OPTIONS.find((o) => o.id === reportType)?.label ?? 'Report';

  const COL_LABELS: Record<string, string> = {
    sno: 'SNo',
    date: 'Date',
    billNumber: 'Bill No',
    docType: 'Type',
    partyName: 'Party Name',
    gstin: 'GSTIN',
    taxable: 'Taxable',
    cgst: 'CGST',
    sgst: 'SGST',
    igst: 'IGST',
    roundOff: 'Round Off',
    total: 'Total',
    amount: 'Amount',
    paymentStatus: 'Status',
    gst18Taxable: '18% Taxable',
    gst5Taxable: '5% Taxable',
    exemptTaxable: 'Exempt',
    otherTaxable: 'Other',
    hsn: 'HSN',
    gstPercent: 'GST %',
    totalTax: 'Total Tax',
    refNo: 'Ref No',
    state: 'State',
    type: 'Type',
    party: 'Party',
  };
  const NUM_COLS = new Set([
    'taxable', 'cgst', 'sgst', 'igst', 'roundOff', 'total', 'amount', 'totalTax',
    'gst18Taxable', 'gst5Taxable', 'exemptTaxable', 'otherTaxable', 'gstPercent',
  ]);
  const colAlign = () => 'text-left';

  function openRow(r: Record<string, string | number>) {
    const id = typeof r.id === 'string' ? r.id : '';
    if (!id) return;
    if (reportType === 'sales-register' || reportType === 'taxwise-sales') {
      nav(`/sales?edit=${encodeURIComponent(id)}`);
    } else if (reportType === 'purchase-register') {
      nav(`/purchases?edit=${encodeURIComponent(id)}`);
    } else if (reportType === 'day-book' || reportType === 'all-series') {
      const docType = String(r.docType ?? r.type ?? '');
      if ((SALES_DOC_TYPES as readonly string[]).includes(docType)) {
        nav(`/sales?edit=${encodeURIComponent(id)}`);
      } else if ((PURCHASE_DOC_TYPES as readonly string[]).includes(docType)) {
        nav(`/purchases?edit=${encodeURIComponent(id)}`);
      } else {
        nav('/vouchers');
      }
    }
  }

  return (
    <div className="flex h-[calc(100dvh-74px)] flex-col gap-3 overflow-hidden print:h-auto print:overflow-visible">
      {/* Print-Only Company Header with SBF Logo */}
      <div className="hidden print:flex items-center justify-between border-b-2 border-slate-800 pb-3 mb-2">
        <div className="flex items-center gap-3">
          <img src="/sbf-logo-print.png" alt="SBF" className="h-14 w-auto object-contain" />
          <div>
            <div className="text-lg font-extrabold uppercase text-slate-900">
              {co?.name ?? (company === 'BHAGAVATHI' ? 'Sri Bhagavathi Fittings' : 'Sri Angalamman Fittings')}
            </div>
            {co?.addressLines?.length ? (
              <div className="text-xs text-slate-700">{co.addressLines.join(', ')}</div>
            ) : null}
            <div className="text-xs text-slate-700">
              {co?.gstin ? `GSTIN: ${co.gstin}` : ''}
              {co?.phones?.length ? ` · Ph: ${co.phones.join(', ')}` : ''}
            </div>
          </div>
        </div>
        <div className="text-right text-xs text-slate-700">
          <div className="text-sm font-bold text-slate-900">{currentLabel}</div>
          <div>
            {from || to ? `Period: ${from || 'Start'} to ${to || 'Today'}` : 'Period: All Dates'}
          </div>
          <div>Printed: {formatDate(new Date())}</div>
        </div>
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink">Reports &amp; GST Summaries</h1>
            <ShortcutBadge keys="Alt + 8" />
          </div>
          <p className="text-xs text-muted">All transactions in one series, or filter by TaxWise Sales, HSN Summary &amp; Registers</p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => setPrintOpen(true)}>
            <Printer className="h-3.5 w-3.5" /> Print
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => apiDownload(`/reports/${reportType}?format=xlsx&${qsStr}`, `${reportType}.xlsx`)}
          >
            <Download className="h-3.5 w-3.5" /> Export Excel
          </Button>
        </div>
      </div>

      <Card className="no-print shrink-0 p-3">
        <div className="grid gap-3 sm:grid-cols-4 items-end">
          <Select label="Report Type" value={reportType} onChange={(e) => setReportType(e.target.value as ReportTab)}>
            {REPORT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </Select>
          <PartySearchSelect
            label="Party"
            value={partyId}
            onChange={(id) => setPartyId(id)}
            options={ledgers.filter((l) => l.isActive)}
            allLabel="All Parties (Overall)"
          />
          <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </Card>

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
        <div className="shrink-0 border-b border-border px-4 py-2 text-sm font-semibold text-ink">
          {currentLabel}
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-10 shadow-sm">
              <tr className="text-[11px] font-bold uppercase tracking-wider">
                {visibleCols.map((k) => (
                  <th key={k} className={`px-3 py-2.5 ${colAlign()}`}>
                    {COL_LABELS[k] ?? k.replace(/([A-Z])/g, ' $1')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const clickable = typeof r.id === 'string' && r.id.length > 0;
                return (
                  <tr
                    key={i}
                    onClick={() => clickable && openRow(r)}
                    className={`border-b border-border ${clickable ? 'cursor-pointer' : ''}`}
                  >
                    {visibleCols.map((k) => {
                      const v = r[k];
                      if (k === 'paymentStatus') {
                        return (
                          <td key={k} className="px-3 py-1.5 text-left">
                            <span className={`font-bold ${v === 'Paid' ? 'text-emerald-700' : 'text-danger'}`}>
                              {String(v)}
                            </span>
                          </td>
                        );
                      }
                      const isDate = k === 'date' && typeof v === 'string';
                      const isNum =
                        !isDate &&
                        k !== 'sno' &&
                        k !== 'hsn' &&
                        k !== 'billNumber' &&
                        k !== 'gstin' &&
                        typeof v === 'string' &&
                        /^-?\d+\.\d{2}$/.test(v);
                      return (
                        <td
                          key={k}
                          className={`px-3 py-1.5 ${colAlign()} ${isNum || NUM_COLS.has(k) ? 'tabular-nums font-medium' : ''} ${k === 'date' ? 'tabular-nums' : ''} ${k === 'billNumber' || k === 'refNo' ? 'font-mono' : ''}`}
                        >
                          {isDate ? formatDate(v) : isNum ? formatINR(v) : String(v ?? '')}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={Math.max(1, visibleCols.length)} className="px-3 py-6 text-center text-muted">
                    No records in this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {(() => {
          let totalNet = new Decimal(0);
          let totalTaxable = new Decimal(0);
          let totalGst = new Decimal(0);
          let paidNet = new Decimal(0);
          let pendingNet = new Decimal(0);

          for (const r of rows) {
            const rowTotal = r.total !== undefined ? new Decimal(r.total) : r.amount !== undefined ? new Decimal(r.amount) : new Decimal(0);
            totalNet = totalNet.plus(rowTotal);

            const rowTaxable = r.taxable !== undefined
              ? new Decimal(r.taxable)
              : new Decimal(r.gst18Taxable ?? 0)
                  .plus(r.gst5Taxable ?? 0)
                  .plus(r.exemptTaxable ?? 0)
                  .plus(r.otherTaxable ?? 0);
            totalTaxable = totalTaxable.plus(rowTaxable);

            const rowGst = new Decimal(r.cgst ?? 0).plus(r.sgst ?? 0).plus(r.igst ?? 0);
            totalGst = totalGst.plus(rowGst);

            if (r.paymentStatus === 'Paid') paidNet = paidNet.plus(rowTotal);
            else if (r.paymentStatus === 'Pending') pendingNet = pendingNet.plus(rowTotal);
          }

          return (
            <div className="grid shrink-0 grid-cols-2 divide-y divide-border border-t border-border bg-zebra/50 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
              <div className="px-4 py-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Total Net ({rows.length} rows)</div>
                <div className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">₹ {formatINR(totalNet.toFixed(2))}</div>
              </div>
              <div className="px-4 py-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Total Taxable</div>
                <div className="mt-0.5 text-lg font-extrabold tabular-nums text-info">₹ {formatINR(totalTaxable.toFixed(2))}</div>
              </div>
              <div className="px-4 py-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Total GST</div>
                <div className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">₹ {formatINR(totalGst.toFixed(2))}</div>
              </div>
              <div className="px-4 py-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Pending</div>
                <div className="mt-0.5 text-lg font-extrabold tabular-nums text-danger">₹ {formatINR(pendingNet.toFixed(2))}</div>
              </div>
              <div className="px-4 py-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted">Paid</div>
                <div className="mt-0.5 text-lg font-extrabold tabular-nums text-emerald-700">₹ {formatINR(paidNet.toFixed(2))}</div>
              </div>
            </div>
          );
        })()}
      </div>

      <Modal open={printOpen} title={`Print & Download — ${currentLabel}`} onClose={() => setPrintOpen(false)}>
        <div className="space-y-4">
          <p className="text-xs text-muted">
            Choose to print this report directly or download a formatted A4 PDF with your company logo, GSTIN, and summary totals.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setPrintOpen(false);
                setTimeout(() => window.print(), 120);
              }}
            >
              <Printer className="h-3.5 w-3.5" /> Print Page
            </Button>
            <Button
              size="sm"
              disabled={pdfBusy}
              onClick={async () => {
                setPdfBusy(true);
                try {
                  const sep = qsStr ? `&${qsStr}` : '';
                  await apiDownload(`/reports/${reportType}?format=pdf${sep}`, `${reportType}.pdf`);
                  setPrintOpen(false);
                } finally {
                  setPdfBusy(false);
                }
              }}
            >
              <FileText className="h-3.5 w-3.5" /> {pdfBusy ? 'Generating PDF…' : 'Download as PDF'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
