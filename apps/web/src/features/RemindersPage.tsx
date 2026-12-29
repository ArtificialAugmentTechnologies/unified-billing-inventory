import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDate, formatINR } from '@ubi/shared';
import { Send } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { Badge, Button, Card, ShortcutBadge } from '../components/ui';

interface OverdueItem {
  ledgerId: string;
  partyName: string;
  whatsappNumber: string | null;
  whatsappConsent: boolean;
  doNotRemind: boolean;
  pendingAmount: string;
  billNumbers: string[];
  oldestBillDate: string;
  maxOverdueDays: number;
  eligible: boolean;
  previewText: string;
}

export function RemindersPage() {
  const qc = useQueryClient();
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  const overdueQ = useQuery({
    queryKey: ['reminders-overdue'],
    queryFn: () => apiFetch<{ items: OverdueItem[] }>('/reminders/overdue'),
  });

  const logQ = useQuery({
    queryKey: ['reminders-log'],
    queryFn: () =>
      apiFetch<{
        items: {
          id: string;
          partyName: string;
          whatsappNumber: string;
          pendingAmount: string;
          billNumbers: string;
          status: string;
          error: string | null;
          createdAt: string;
        }[];
        summary: { deliveredCount: number; estimatedCostInr: string };
      }>('/reminders/log'),
  });

  React.useEffect(() => {
    if (!overdueQ.data) return;
    setSelected(new Set(overdueQ.data.items.filter((i) => i.eligible).map((i) => i.ledgerId)));
  }, [overdueQ.data]);

  async function approveAndSend() {
    if (!overdueQ.data) return;
    setMsg(null);
    setErr(null);
    const items = overdueQ.data.items
      .filter((i) => i.eligible && selected.has(i.ledgerId))
      .map((i) => ({
        ledgerId: i.ledgerId,
        pendingAmount: i.pendingAmount,
        billNumbers: i.billNumbers.join(', '),
        oldestBillDate: i.oldestBillDate,
      }));
    if (!items.length) {
      setErr('Select at least one eligible party.');
      return;
    }
    try {
      await apiFetch('/reminders/send', { method: 'POST', body: JSON.stringify({ items }) });
      setMsg(`Queued ${items.length} WhatsApp payment reminder(s).`);
      await qc.invalidateQueries({ queryKey: ['reminders-log'] });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to send');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink">WhatsApp Payment Reminders (Phase 2)</h1>
            <ShortcutBadge keys="Alt + 0" />
          </div>
          <p className="text-xs text-muted">Owner-approved reminders via Meta Cloud API · Utility templates only (BR-14, FR-W1..W9)</p>
        </div>
        <Button onClick={approveAndSend}>
          <Send className="h-4 w-4" /> Approve &amp; Send ({selected.size})
        </Button>
      </div>

      {msg && <div className="rounded bg-success/10 px-3 py-2 text-xs text-success">{msg}</div>}
      {err && <div className="rounded bg-danger/10 px-3 py-2 text-xs text-danger">{err}</div>}

      <Card title="Overdue Parties Pending Approval">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border bg-zebra text-left text-muted">
              <th className="px-2 py-2 w-8">Send</th>
              <th className="px-2 py-2">Party</th>
              <th className="px-2 py-2">WhatsApp</th>
              <th className="px-2 py-2">Oldest Bill</th>
              <th className="px-2 py-2 text-left">Overdue Days</th>
              <th className="px-2 py-2 text-left">Pending</th>
              <th className="px-2 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {(overdueQ.data?.items ?? []).map((it) => (
              <tr key={it.ledgerId} className="border-b border-border hover:bg-zebra">
                <td className="px-2 py-2">
                  <input
                    type="checkbox"
                    disabled={!it.eligible}
                    checked={selected.has(it.ledgerId)}
                    onChange={(e) => {
                      const next = new Set(selected);
                      if (e.target.checked) next.add(it.ledgerId);
                      else next.delete(it.ledgerId);
                      setSelected(next);
                    }}
                  />
                </td>
                <td className="px-2 py-2">
                  <div className="font-semibold text-ink">{it.partyName}</div>
                  <div className="text-[11px] text-muted">{it.previewText}</div>
                </td>
                <td className="px-2 py-2 font-mono">{it.whatsappNumber || '—'}</td>
                <td className="px-2 py-2 tabular-nums">{formatDate(it.oldestBillDate)}</td>
                <td className="px-2 py-2 text-left tabular-nums">{it.maxOverdueDays}d</td>
                <td className="px-2 py-2 text-left tabular-nums font-bold">₹ {formatINR(it.pendingAmount)}</td>
                <td className="px-2 py-2">
                  {it.doNotRemind ? (
                    <Badge tone="danger">Do Not Remind</Badge>
                  ) : !it.whatsappConsent || !it.whatsappNumber ? (
                    <Badge tone="warning">No Consent / Number</Badge>
                  ) : (
                    <Badge tone="success">Eligible</Badge>
                  )}
                </td>
              </tr>
            ))}
            {!overdueQ.data?.items.length && (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-muted">No overdue bills found.</td></tr>
            )}
          </tbody>
        </table>
      </Card>

      <Card
        title="Delivery Log & Estimated Meta Cost (FR-W5, FR-W9)"
        actions={
          <span className="text-xs text-muted">
            Sent/Delivered: <b>{logQ.data?.summary.deliveredCount ?? 0}</b> · Est. Cost (incl. 18% GST):{' '}
            <b>₹ {logQ.data?.summary.estimatedCostInr ?? '0.00'}</b>
          </span>
        }
      >
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border bg-zebra text-left text-muted">
              <th className="px-2 py-2">Date</th>
              <th className="px-2 py-2">Party</th>
              <th className="px-2 py-2">Bills</th>
              <th className="px-2 py-2 text-left">Amount</th>
              <th className="px-2 py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {(logQ.data?.items ?? []).map((m) => (
              <tr key={m.id} className="border-b border-border">
                <td className="px-2 py-1.5 tabular-nums">{formatDate(new Date(m.createdAt))}</td>
                <td className="px-2 py-1.5 font-medium">{m.partyName}</td>
                <td className="px-2 py-1.5">{m.billNumbers}</td>
                <td className="px-2 py-1.5 text-left tabular-nums">₹ {formatINR(m.pendingAmount)}</td>
                <td className="px-2 py-1.5"><Badge tone={m.status === 'FAILED' ? 'danger' : 'info'}>{m.status}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
