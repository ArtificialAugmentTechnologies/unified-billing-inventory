import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate, formatINR, PURCHASE_DOC_TYPES, SALES_DOC_TYPES } from '@ubi/shared';
import { Download, Printer } from 'lucide-react';
import { apiDownload, apiFetch } from '../lib/api';
import { getCachedLedgers, syncLedgersCache } from '../lib/cache';
import type { LedgerDto, MeDto } from '../lib/types';
import { Badge, Button, Card, Input, Select } from '../components/ui';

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

  React.useEffect(() => {
    if (!company) return;
    void getCachedLedgers(company).then((l) => { if (l.length) setLedgers(l); });
    void syncLedgersCache(company).then(setLedgers).catch(() => null);
  }, [company]);

  const qs = new URLSearchParams();
  if (from) qs.set('from', from);
  if (to) qs.set('to', to);
  if (partyId) qs.set('partyId', partyId);
  const qsStr = qs.toString();

  const q = useQuery({
    queryKey: ['report', reportType, from, to, partyId],
    queryFn: () => apiFetch<{ items: Record<string, string | number>[] }>(`/reports/${reportType}?${qsStr}`),
  });

  const rows = q.data?.items ?? [];
  const visibleCols = rows[0] ? Object.keys(rows[0]).filter((k) => k !== 'id') : [];
  const currentLabel = REPORT_OPTIONS.find((o) => o.id === reportType)?.label ?? 'Report';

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Reports &amp; GST Summaries</h1>
          <p className="text-xs text-muted">All transactions in one series, or filter by TaxWise Sales, HSN Summary &amp; Registers</p>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" /> Print
          </Button>
          {reportType !== 'day-book' && (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => apiDownload(`/reports/${reportType}?format=xlsx&${qsStr}`, `${reportType}.xlsx`)}
            >
              <Download className="h-3.5 w-3.5" /> Export Excel
            </Button>
          )}
        </div>
      </div>

      <Card className="no-print">
        <div className="grid gap-3 sm:grid-cols-4 items-end">
          <Select label="Report Type" value={reportType} onChange={(e) => setReportType(e.target.value as ReportTab)}>
            {REPORT_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>{o.label}</option>
            ))}
          </Select>
          <Select label="Party" value={partyId} onChange={(e) => setPartyId(e.target.value)}>
            <option value="">All Parties (Overall)</option>
            {ledgers.filter((l) => l.isActive).map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </Select>
          <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      </Card>

      <Card title={currentLabel}>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-border bg-zebra text-left text-muted">
                {visibleCols.map((k) => (
                  <th key={k} className="px-2.5 py-2 capitalize">
                    {k.replace(/([A-Z])/g, ' $1')}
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
                    className={`border-b border-border hover:bg-zebra ${clickable ? 'cursor-pointer' : ''}`}
                  >
                    {visibleCols.map((k) => {
                      const v = r[k];
                      if (k === 'paymentStatus') {
                        return (
                          <td key={k} className="px-2.5 py-1.5">
                            <Badge tone={v === 'Paid' ? 'success' : 'warning'}>{String(v)}</Badge>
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
                        <td key={k} className={`px-2.5 py-1.5 ${isNum ? 'text-right tabular-nums font-medium' : ''}`}>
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
      </Card>
    </div>
  );
}
