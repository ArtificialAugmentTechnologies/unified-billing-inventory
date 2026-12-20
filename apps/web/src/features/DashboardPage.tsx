import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { formatDate, formatINR } from '@ubi/shared';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarCheck,
  Clock,
  IndianRupee,
  MessageSquareText,
  Package,
  Plus,
  ShoppingCart,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { MeDto } from '../lib/types';
import { Badge, Button, Card, Modal } from '../components/ui';

type DashPeriod = '7d' | 'week' | 'month' | 'year';
type StockBucket = 'inStock' | 'lowStock' | 'outOfStock';

interface StockItemSummary {
  id: string;
  code: string;
  name: string;
  unit: string;
  qty: string;
  minStock: string;
}

interface DashboardTiles {
  totalSales: string;
  totalPurchases: string;
  periodSales: string;
  periodPurchases: string;
  periodCashSales: string;
  periodCreditSales: string;
  periodTxCount: number;
  receipts: string;
  expenses: string;
  receivables: string;
  payables: string;
  inventoryValue: string;
  todayTransactions: number;
  stockOverview: { inStock: number; lowStock: number; outOfStock: number; total: number };
  stockItems?: {
    inStock: StockItemSummary[];
    lowStock: StockItemSummary[];
    outOfStock: StockItemSummary[];
  };
  topCustomers: { name: string; total: string }[];
  recentTransactions: {
    id: string;
    type: string;
    billNumber: string;
    partyName: string;
    amount: string;
    date: string;
    status: string;
  }[];
  chart: { label: string; sales: number; purchases: number }[];
}

export function DashboardPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const me = qc.getQueryData<MeDto>(['me']);
  const bannerImg =
    me?.selectedCompany === 'BHAGAVATHI' ? '/banner-bhagavathi.jpg' : '/banner-angalamman.jpg';

  const [period, setPeriod] = React.useState<DashPeriod>('7d');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [stockModalOpen, setStockModalOpen] = React.useState(false);
  const [stockTab, setStockTab] = React.useState<StockBucket>('inStock');

  const q = useQuery({
    queryKey: ['dashboard-tiles', period, from, to],
    queryFn: () => {
      const p = new URLSearchParams({ period });
      if (from && to) {
        p.set('from', from);
        p.set('to', to);
      }
      return apiFetch<DashboardTiles>(`/dashboard/tiles?${p}`);
    },
  });

  const d = q.data;
  const stock = d?.stockOverview ?? { inStock: 0, lowStock: 0, outOfStock: 0, total: 0 };
  const inPct = stock.total ? Math.round((stock.inStock / stock.total) * 100) : 100;
  const lowPct = stock.total ? Math.round((stock.lowStock / stock.total) * 100) : 0;
  const outPct = stock.total ? Math.max(0, 100 - inPct - lowPct) : 0;

  const cashAmt = Number(d?.periodCashSales ?? 0);
  const creditAmt = Number(d?.periodCreditSales ?? 0);
  const cashCreditSum = cashAmt + creditAmt;
  const cashPct = cashCreditSum > 0 ? Math.round((cashAmt / cashCreditSum) * 100) : 0;

  const periodTitle =
    from && to
      ? `${formatDate(from)} – ${formatDate(to)}`
      : period === '7d'
        ? 'Last 7 Days'
        : period === 'week'
          ? 'This Week'
          : period === 'month'
            ? 'This Month (Weekly)'
            : 'This Year (Monthly)';

  const openStockDetails = (bucket: StockBucket) => {
    setStockTab(bucket);
    setStockModalOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Welcome Banner (company-specific background) */}
      <div
        className="relative overflow-hidden rounded-2xl bg-slate-900 bg-cover bg-right p-5 text-white shadow-sm"
        style={{ backgroundImage: `url('${bannerImg}')` }}
      >
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#1E1B3A]/95 via-[#1E1B3A]/60 to-transparent" />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">{t('dashboard.welcome')}</h1>
            <p className="mt-0.5 text-xs text-slate-300">
              {me?.selectedCompany === 'BHAGAVATHI' ? 'Sri Bhagavathi Fittings' : 'Sri Angalamman Fittings'} · {formatDate(new Date())}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/reports">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300">
                  <BarChart3 className="h-3.5 w-3.5" /> {t('dashboard.viewReports')} <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
              <Link to="/sales">
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-white/20">
                  {t('dashboard.quickBilling')} <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* 5 Two-Tone High-Contrast KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          {
            label: t('dashboard.totalSales'),
            value: `₹ ${formatINR(d?.totalSales ?? '0', 0)}`,
            sub: `Period: ₹ ${formatINR(d?.periodSales ?? '0', 0)}`,
            icon: IndianRupee,
            cardCls: 'from-[#1E1B3A] to-[#2F2A5E] border-[#3B3573]',
            iconCls: 'bg-blue-500/20 text-blue-300 ring-1 ring-blue-400/30',
          },
          {
            label: t('dashboard.totalPurchases'),
            value: `₹ ${formatINR(d?.totalPurchases ?? '0', 0)}`,
            sub: `Period: ₹ ${formatINR(d?.periodPurchases ?? '0', 0)}`,
            icon: ShoppingCart,
            cardCls: 'from-[#132A2E] to-[#1A4348] border-[#245C62]',
            iconCls: 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30',
          },
          {
            label: t('dashboard.inventoryValue'),
            value: `₹ ${formatINR(d?.inventoryValue ?? '0', 0)}`,
            sub: `${stock.total} Active Items`,
            icon: Package,
            cardCls: 'from-[#281E42] to-[#3E2E68] border-[#523D88]',
            iconCls: 'bg-violet-500/20 text-violet-300 ring-1 ring-violet-400/30',
          },
          {
            label: t('dashboard.outstanding'),
            value: `₹ ${formatINR(d?.receivables ?? '0', 0)}`,
            sub: `Payables: ₹ ${formatINR(d?.payables ?? '0', 0)}`,
            icon: Clock,
            cardCls: 'from-[#3B2118] to-[#5B2E1E] border-[#7B3D27]',
            iconCls: 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/30',
          },
          {
            label: t('dashboard.todayTxns'),
            value: String(d?.todayTransactions ?? 0),
            sub: `${d?.periodTxCount ?? 0} in ${periodTitle}`,
            icon: CalendarCheck,
            cardCls: 'from-[#14253D] to-[#1D3960] border-[#2A4E80]',
            iconCls: 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-400/30',
          },
        ].map((k) => (
          <div
            key={k.label}
            className={`flex items-center gap-3 rounded-xl border bg-gradient-to-br p-3.5 text-white shadow-sm ${k.cardCls}`}
          >
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${k.iconCls}`}>
              <k.icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-slate-300 truncate">{k.label}</div>
              <div className="text-lg font-extrabold tabular-nums text-white truncate">{k.value}</div>
              <div className="text-[10px] text-slate-300/80 truncate tabular-nums">{k.sub}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Period Selector Bar (Day / Week / Month / Year + Custom Range) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: '7d', label: 'Last 7 Days' },
              { id: 'week', label: 'This Week' },
              { id: 'month', label: 'This Month' },
              { id: 'year', label: 'This Year' },
            ] as const
          ).map((p) => {
            const active = period === p.id && !from && !to;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setFrom('');
                  setTo('');
                  setPeriod(p.id);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1E1B3A] text-white shadow-xs'
                    : 'bg-zebra text-ink hover:bg-border/70'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="h-8 rounded-lg border border-border bg-surface px-2 text-xs text-ink outline-none focus:border-accent"
          />
          <span className="text-muted">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="h-8 rounded-lg border border-border bg-surface px-2 text-xs text-ink outline-none focus:border-accent"
          />
          {(from || to) && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setFrom('');
                setTo('');
              }}
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      {/* Middle Row: Chart + Interactive Stock Overview + Quick Actions */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card title={`Sales & Purchase (${periodTitle})`} className="lg:col-span-5">
          <MiniBarChart data={d?.chart ?? []} />
          <div className="mt-3 border-t border-border pt-2.5">
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold">
              <span className="text-muted">Cash vs Credit Sales ({periodTitle})</span>
              <span className="tabular-nums text-ink">
                Cash ₹{formatINR(d?.periodCashSales ?? '0', 0)} · Credit ₹{formatINR(d?.periodCreditSales ?? '0', 0)}
              </span>
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-zebra">
              <div className="bg-emerald-500 transition-all" style={{ width: `${cashPct}%` }} />
              <div className="bg-amber-500 transition-all" style={{ width: `${cashCreditSum > 0 ? 100 - cashPct : 0}%` }} />
            </div>
          </div>
        </Card>

        <Card
          title="Stock Overview (Click for Details)"
          actions={
            <Link to="/inventory" className="text-xs font-medium text-primary hover:underline">
              View Inventory →
            </Link>
          }
          className="lg:col-span-3"
        >
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => openStockDetails('inStock')}
              title="Click to view stock items breakdown"
              className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-full transition-transform hover:scale-105 cursor-pointer"
              style={{
                background: `conic-gradient(#10B981 0% ${inPct}%, #F59E0B ${inPct}% ${inPct + lowPct}%, #EF4444 ${inPct + lowPct}% 100%)`,
              }}
            >
              <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full bg-surface">
                <span className="text-base font-bold tabular-nums">{inPct}%</span>
                <span className="text-[10px] text-muted">In Stock</span>
              </div>
            </button>
            <div className="space-y-1.5 text-xs flex-1">
              <button
                type="button"
                onClick={() => openStockDetails('inStock')}
                className="flex w-full justify-between rounded px-1.5 py-0.5 hover:bg-zebra cursor-pointer"
              >
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-success" />In Stock</span>
                <b className="tabular-nums">{stock.inStock} ({inPct}%)</b>
              </button>
              <button
                type="button"
                onClick={() => openStockDetails('lowStock')}
                className="flex w-full justify-between rounded px-1.5 py-0.5 hover:bg-zebra cursor-pointer"
              >
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-warning" />Low Stock</span>
                <b className="tabular-nums">{stock.lowStock} ({lowPct}%)</b>
              </button>
              <button
                type="button"
                onClick={() => openStockDetails('outOfStock')}
                className="flex w-full justify-between rounded px-1.5 py-0.5 hover:bg-zebra cursor-pointer"
              >
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-danger" />Out of Stock</span>
                <b className="tabular-nums">{stock.outOfStock} ({outPct}%)</b>
              </button>
            </div>
          </div>
        </Card>

        <Card title={t('dashboard.quickActions')} className="lg:col-span-4">
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: t('dashboard.newBill'), to: '/sales?new=1', icon: Plus, cls: 'bg-[#1E1B3A] text-white hover:bg-[#2F2A5E]' },
              { label: t('dashboard.createLedger'), to: '/ledgers/new', icon: BookOpen, cls: 'bg-indigo-600 text-white hover:bg-indigo-700' },
              { label: t('dashboard.addItem'), to: '/items?new=1', icon: Package, cls: 'bg-emerald-600 text-white hover:bg-emerald-700' },
              { label: t('dashboard.addPurchase'), to: '/purchases?new=1', icon: ShoppingCart, cls: 'bg-violet-600 text-white hover:bg-violet-700' },
              { label: t('dashboard.viewReports'), to: '/reports', icon: BarChart3, cls: 'bg-amber-500 text-slate-950 hover:bg-amber-400' },
              { label: t('dashboard.lowStock'), to: '/inventory?low=1', icon: AlertTriangle, cls: 'bg-rose-600 text-white hover:bg-rose-700' },
            ].map((a) => (
              <Link
                key={a.label}
                to={a.to}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold shadow-2xs transition-colors ${a.cls}`}
              >
                <a.icon className="h-4 w-4 shrink-0" />
                {a.label}
              </Link>
            ))}
          </div>
        </Card>
      </div>

      {/* Bottom Row: Recent Transactions + Top Customers + WhatsApp Reminders */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card
          title="Recent Transactions"
          actions={
            <Link to="/sales" className="text-xs font-medium text-primary hover:underline">
              View All →
            </Link>
          }
          className="lg:col-span-5"
        >
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-left text-muted">
                <th className="py-1.5">Type</th>
                <th className="py-1.5">Party</th>
                <th className="py-1.5 text-right">Amount</th>
                <th className="py-1.5 text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {(d?.recentTransactions ?? []).map((tx) => (
                <tr key={tx.id} className="border-b border-border last:border-0 hover:bg-zebra">
                  <td className="py-1.5 font-medium">{tx.type}</td>
                  <td className="py-1.5 truncate max-w-[140px]">{tx.partyName}</td>
                  <td className="py-1.5 text-right tabular-nums font-semibold">₹ {formatINR(tx.amount, 0)}</td>
                  <td className="py-1.5 text-right">
                    <Badge tone={tx.status === 'Paid' ? 'success' : 'info'}>{tx.status}</Badge>
                  </td>
                </tr>
              ))}
              {!d?.recentTransactions.length && (
                <tr><td colSpan={4} className="py-4 text-center text-muted">No bills yet. Create your first bill!</td></tr>
              )}
            </tbody>
          </table>
        </Card>

        <Card title={`Top Customers (${periodTitle})`} className="lg:col-span-4">
          <div className="space-y-2.5">
            {(d?.topCustomers ?? []).map((c, i) => {
              const max = Number(d?.topCustomers[0]?.total ?? 1) || 1;
              const pct = Math.min(100, Math.round((Number(c.total) / max) * 100));
              return (
                <div key={c.name} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="font-medium truncate">{i + 1}. {c.name}</span>
                    <span className="font-semibold tabular-nums">₹ {formatINR(c.total, 0)}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-zebra">
                    <div className="h-1.5 rounded-full bg-[#1E1B3A]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
            {!d?.topCustomers.length && <p className="text-xs text-muted">Top buyers will appear here.</p>}
          </div>
        </Card>

        <div className="lg:col-span-3 flex flex-col justify-between rounded-xl bg-gradient-to-br from-[#134E4A] to-[#0F766E] p-4 text-white shadow-sm">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold">
              <MessageSquareText className="h-5 w-5" /> WhatsApp Reminders
            </div>
            <p className="mt-2 text-xs text-emerald-50">
              Send polite, owner-approved payment reminders for overdue bills via Meta Cloud API.
            </p>
          </div>
          <Link to="/reminders" className="mt-4 inline-block">
            <Button size="sm" variant="secondary" className="w-full text-emerald-900">
              Open Reminders →
            </Button>
          </Link>
        </div>
      </div>

      {/* Interactive Stock Overview Details Modal */}
      <Modal open={stockModalOpen} wide title="Stock Overview Details" onClose={() => setStockModalOpen(false)}>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'inStock', label: `In Stock (${stock.inStock})`, cls: 'bg-success/15 text-success' },
                { id: 'lowStock', label: `Low Stock (${stock.lowStock})`, cls: 'bg-warning/15 text-warning' },
                { id: 'outOfStock', label: `Out of Stock (${stock.outOfStock})`, cls: 'bg-danger/15 text-danger' },
              ] as const
            ).map((tb) => (
              <Button
                key={tb.id}
                size="sm"
                variant={stockTab === tb.id ? 'primary' : 'secondary'}
                onClick={() => setStockTab(tb.id)}
              >
                {tb.label}
              </Button>
            ))}
          </div>

          <div className="max-h-80 overflow-y-auto rounded-lg border border-border">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-zebra text-left text-muted">
                <tr className="border-b border-border">
                  <th className="px-3 py-2">Code</th>
                  <th className="px-3 py-2">Item Name</th>
                  <th className="px-3 py-2 text-right">Current Stock</th>
                  <th className="px-3 py-2 text-right">Min Stock</th>
                </tr>
              </thead>
              <tbody>
                {(d?.stockItems?.[stockTab] ?? []).map((it) => (
                  <tr key={it.id} className="border-b border-border even:bg-zebra/40">
                    <td className="px-3 py-2 font-mono">{it.code}</td>
                    <td className="px-3 py-2 font-medium">{it.name}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">{it.qty} {it.unit}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-muted">{it.minStock} {it.unit}</td>
                  </tr>
                ))}
                {!(d?.stockItems?.[stockTab]?.length) && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-muted">No items in this category.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setStockModalOpen(false)}>Close</Button>
            <Link to={stockTab === 'lowStock' ? '/inventory?low=1' : '/inventory'}>
              <Button size="sm">Open Full Inventory</Button>
            </Link>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function MiniBarChart({ data }: { data: { label: string; sales: number; purchases: number }[] }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.sales, d.purchases]));
  return (
    <div className="space-y-2">
      <div className="flex h-36 items-end gap-2 pt-4">
        {data.map((d) => (
          <div key={d.label} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
            <div className="flex w-full items-end justify-center gap-1 flex-1">
              <div
                title={`Sales: ₹${formatINR(d.sales, 0)}`}
                className="w-2.5 rounded-t bg-blue-600 transition-all"
                style={{ height: `${Math.max(4, Math.round((d.sales / max) * 100))}%` }}
              />
              <div
                title={`Purchases: ₹${formatINR(d.purchases, 0)}`}
                className="w-2.5 rounded-t bg-emerald-500 transition-all"
                style={{ height: `${Math.max(4, Math.round((d.purchases / max) * 100))}%` }}
              />
            </div>
            <span className="text-[10px] text-muted">{d.label}</span>
          </div>
        ))}
      </div>
      <div className="flex justify-center gap-4 text-[11px] text-muted">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-600" />Sales</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" />Purchases</span>
      </div>
    </div>
  );
}
