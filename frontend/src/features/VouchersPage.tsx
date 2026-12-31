import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate, formatINR, VOUCHER_DOC_TYPES } from '@ubi/shared';
import { Plus } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { getCachedLedgers, subscribeSnapshotRefresh, syncLedgersCache } from '../lib/cache';
import type { LedgerDto, MeDto } from '../lib/types';
import { Badge, Button, Card, Input, Modal, Select, ShortcutBadge } from '../components/ui';

export function VouchersPage() {
  const qc = useQueryClient();
  const me = qc.getQueryData<MeDto>(['me']);
  const company = me?.selectedCompany ?? 'ANGALAMMAN';

  const [tab, setTab] = React.useState<'vouchers' | 'outstanding'>('vouchers');
  const [ledgers, setLedgers] = React.useState<LedgerDto[]>([]);
  const [open, setOpen] = React.useState(false);
  const [docType, setDocType] = React.useState('RECEIPT');
  const [date, setDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [narration, setNarration] = React.useState('');
  const [lines, setLines] = React.useState([
    { ledgerId: '', type: 'CR' as 'DR' | 'CR', amount: '0' },
    { ledgerId: '', type: 'DR' as 'DR' | 'CR', amount: '0' },
  ]);
  const [err, setErr] = React.useState<string | null>(null);

  const vouchersQ = useQuery({
    queryKey: ['vouchers'],
    queryFn: () =>
      apiFetch<{
        items: {
          id: string;
          docType: string;
          voucherNumber: string;
          date: string;
          narration: string | null;
          totalAmount: string;
          status: string;
          lines: { ledgerName: string; type: string; amount: string }[];
        }[];
      }>('/vouchers'),
  });

  const outstandingQ = useQuery({
    queryKey: ['outstanding'],
    queryFn: () =>
      apiFetch<{
        items: {
          billId: string;
          billNumber: string;
          date: string;
          partyName: string;
          total: string;
          pending: string;
          ageDays: number;
          overdueDays: number;
          bucket: string;
        }[];
      }>('/outstanding?type=RECEIVABLE'),
  });

  React.useEffect(() => {
    void getCachedLedgers(company).then(setLedgers);
    void syncLedgersCache(company).then(setLedgers).catch(() => null);
    return subscribeSnapshotRefresh(() => {
      void syncLedgersCache(company).then(setLedgers).catch(() => null);
    });
  }, [company]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await apiFetch('/vouchers', {
        method: 'POST',
        body: JSON.stringify({ docType, date, narration: narration || undefined, lines }),
      });
      setOpen(false);
      await qc.invalidateQueries({ queryKey: ['vouchers'] });
      await qc.invalidateQueries({ queryKey: ['outstanding'] });
      await qc.invalidateQueries({ queryKey: ['dashboard-tiles'] });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Save failed');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink">Vouchers &amp; Outstanding</h1>
            <ShortcutBadge keys="Alt + 7" />
          </div>
          <p className="text-xs text-muted">Receipts, Payments, Journals, Contra, Debit/Credit Notes &amp; Ageing (FR-H1, FR-H2)</p>
        </div>
        <div className="flex gap-2">
          <Button variant={tab === 'vouchers' ? 'primary' : 'secondary'} size="sm" onClick={() => setTab('vouchers')}>
            Vouchers
          </Button>
          <Button variant={tab === 'outstanding' ? 'primary' : 'secondary'} size="sm" onClick={() => setTab('outstanding')}>
            Outstanding Ageing
          </Button>
          <Button size="sm" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> New Voucher</Button>
        </div>
      </div>

      {tab === 'vouchers' ? (
        <Card>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-zebra text-left text-xs font-semibold text-muted">
                <th className="px-3 py-2">Voucher No</th>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Particulars</th>
                <th className="px-3 py-2 text-left">Amount</th>
              </tr>
            </thead>
            <tbody>
              {(vouchersQ.data?.items ?? []).map((v) => (
                <tr key={v.id} className="border-b border-border hover:bg-zebra">
                  <td className="px-3 py-2 font-mono text-xs font-semibold">{v.voucherNumber}</td>
                  <td className="px-3 py-2 text-xs tabular-nums">{formatDate(v.date)}</td>
                  <td className="px-3 py-2"><Badge>{v.docType}</Badge></td>
                  <td className="px-3 py-2 text-xs">
                    {v.lines.map((l, i) => (
                      <div key={i}>{l.type} {l.ledgerName}: ₹{formatINR(l.amount)}</div>
                    ))}
                    {v.narration && <div className="text-muted">{v.narration}</div>}
                  </td>
                  <td className="px-3 py-2 text-left tabular-nums font-semibold">₹ {formatINR(v.totalAmount)}</td>
                </tr>
              ))}
              {!vouchersQ.data?.items.length && (
                <tr><td colSpan={5} className="px-3 py-6 text-center text-muted">No vouchers recorded yet.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
      ) : (
        <Card title="Receivables Ageing">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-zebra text-left text-xs font-semibold text-muted">
                <th className="px-3 py-2">Bill No</th>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Party</th>
                <th className="px-3 py-2">Age Bucket</th>
                <th className="px-3 py-2 text-left">Bill Total</th>
                <th className="px-3 py-2 text-left">Pending</th>
              </tr>
            </thead>
            <tbody>
              {(outstandingQ.data?.items ?? []).map((o) => (
                <tr key={o.billId} className="border-b border-border hover:bg-zebra">
                  <td className="px-3 py-2 font-mono text-xs font-semibold">{o.billNumber}</td>
                  <td className="px-3 py-2 text-xs tabular-nums">{formatDate(o.date)}</td>
                  <td className="px-3 py-2 font-medium">{o.partyName}</td>
                  <td className="px-3 py-2"><Badge tone={o.overdueDays > 0 ? 'danger' : 'info'}>{o.bucket} days</Badge></td>
                  <td className="px-3 py-2 text-left tabular-nums">₹ {formatINR(o.total)}</td>
                  <td className="px-3 py-2 text-left tabular-nums font-bold text-danger">₹ {formatINR(o.pending)}</td>
                </tr>
              ))}
              {!outstandingQ.data?.items.length && (
                <tr><td colSpan={6} className="px-3 py-6 text-center text-muted">No pending receivables.</td></tr>
              )}
            </tbody>
          </table>
        </Card>
      )}

      <Modal open={open} wide title="New Voucher" onClose={() => setOpen(false)}>
        <form onSubmit={save} className="space-y-3">
          {err && <div className="rounded bg-danger/10 px-3 py-2 text-xs text-danger">{err}</div>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Select label="Voucher Type" value={docType} onChange={(e) => setDocType(e.target.value)}>
              {VOUCHER_DOC_TYPES.map((t) => <option key={t} value={t}>{t.replaceAll('_', ' ')}</option>)}
            </Select>
            <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          {lines.map((l, idx) => (
            <div key={idx} className="flex gap-2 items-center">
              <select
                value={l.type}
                onChange={(e) => setLines((p) => p.map((r, i) => (i === idx ? { ...r, type: e.target.value as 'DR' | 'CR' } : r)))}
                className="w-20 rounded border border-border px-2 py-1.5 text-xs font-semibold"
              >
                <option value="DR">DR</option>
                <option value="CR">CR</option>
              </select>
              <select
                value={l.ledgerId}
                onChange={(e) => setLines((p) => p.map((r, i) => (i === idx ? { ...r, ledgerId: e.target.value } : r)))}
                className="flex-1 rounded border border-border px-2 py-1.5 text-xs"
                required
              >
                <option value="">— Select Ledger —</option>
                {ledgers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
              <Input
                value={l.amount}
                onChange={(e) => setLines((p) => p.map((r, i) => (i === idx ? { ...r, amount: e.target.value } : r)))}
                className="w-32"
                required
              />
            </div>
          ))}
          <Input label="Narration" value={narration} onChange={(e) => setNarration(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">Save Voucher</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
