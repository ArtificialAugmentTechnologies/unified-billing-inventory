import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { formatDate, formatINR, PURCHASE_DOC_TYPES } from '@ubi/shared';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  BarChart3,
  BookOpen,
  CalendarCheck,
  Clock,
  IndianRupee,
  MessageSquareText,
  Package,
  Plus,
  Printer,
  Receipt,
  ShoppingCart,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { MeDto } from '../lib/types';
import { Badge, Button, Card, Modal } from '../components/ui';

type DashPeriod = '7d' | 'month' | 'year';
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
    docType?: string;
    type: string;
    billNumber: string;
    partyName: string;
    amount: string;
    date: string;
    status: string;
  }[];
  chart: { label: string; sales: number; purchases: number }[];
}

interface TxDetailDto {
  id: string;
  docType: string;
  billNumber: string;
  date: string;
  partyName: string;
  total: string;
  received: string;
  pendingAmount: string;
  lines: { itemId: string; description: string; hsn: string; qty: string; unit: string; rate: string; amount: string }[];
}

export function DashboardPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const me = qc.getQueryData<MeDto>(['me']);
  const bannerImg =
    me?.selectedCompany === 'BHAGAVATHI' ? '/banner-bhagavathi.jpg' : '/banner-angalamman.jpg';

  const [period, setPeriod] = React.useState<DashPeriod>('7d');
  const [from, setFrom] = React.useState('');
  const [to, setTo] = React.useState('');
  const [stockModalOpen, setStockModalOpen] = React.useState(false);
  const [stockTab, setStockTab] = React.useState<StockBucket>('inStock');
  const [selectedTx, setSelectedTx] = React.useState<{ id: string; docType: string } | null>(null);

  const txDetailQ = useQuery({
    queryKey: ['dash-tx-detail', selectedTx?.id, selectedTx?.docType],
    queryFn: () => {
      const isP = (PURCHASE_DOC_TYPES as readonly string[]).includes(selectedTx!.docType);
      return apiFetch<TxDetailDto>(`${isP ? '/purchases' : '/sales'}/${selectedTx!.id}`);
    },
    enabled: !!selectedTx,
  });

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
        : period === 'month'
          ? 'This Month (Weekly)'
          : 'This Year (Jan–Dec)';

  const openStockDetails = (bucket: StockBucket) => {
    setStockTab(bucket);
    setStockModalOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Welcome Banner (Version 3: #28104F -> #1F234B -> #12213F) */}
      <div
        className="relative overflow-hidden rounded-2xl bg-[#28104F] bg-cover bg-right p-5 text-white shadow-sm"
        style={{ backgroundImage: `url('${bannerImg}')` }}
      >
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: 'linear-gradient(115deg, rgba(40,16,79,0.95) 0%, rgba(31,35,75,0.82) 52%, rgba(18,33,63,0.45) 100%)',
          }}
        />
        <div className="relative flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight">{t('dashboard.welcome')}</h1>
            <p className="mt-0.5 text-xs text-purple-100/80">
              {me?.selectedCompany === 'BHAGAVATHI' ? 'Sri Bhagavathi Fittings' : 'Sri Angalamman Fittings'} · {formatDate(new Date())}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link to="/reports">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#E1C07B] px-3.5 py-1.5 text-xs font-semibold text-[#28104F] hover:bg-[#edd298]">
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

      {/* 5 Version 3 Mixed Royal Purple / Indigo / Gold KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          {
            label: t('dashboard.totalSales'),
            value: `₹ ${formatINR(d?.totalSales ?? '0', 0)}`,
            icon: IndianRupee,
            glowStyle: 'radial-gradient(circle at 92% 18%, rgba(225, 192, 123, 0.28), transparent 60%), linear-gradient(135deg, #381B68 0%, #3E1F63 100%)',
            iconCls: 'bg-[#E1C07B]/20 text-[#F0D9A3] ring-1 ring-[#E1C07B]/40',
          },
          {
            label: t('dashboard.totalPurchases'),
            value: `₹ ${formatINR(d?.totalPurchases ?? '0', 0)}`,
            icon: ShoppingCart,
            glowStyle: 'radial-gradient(circle at 92% 18%, rgba(5, 150, 105, 0.26), transparent 60%), linear-gradient(135deg, #28104F 0%, #1F234B 100%)',
            iconCls: 'bg-[#059669]/25 text-emerald-300 ring-1 ring-emerald-400/40',
          },
          {
            label: t('dashboard.inventoryValue'),
            value: `₹ ${formatINR(d?.inventoryValue ?? '0', 0)}`,
            icon: Package,
            glowStyle: 'radial-gradient(circle at 92% 18%, rgba(132, 96, 184, 0.34), transparent 60%), linear-gradient(135deg, #381B68 0%, #572F95 100%)',
            iconCls: 'bg-[#8460B8]/30 text-purple-200 ring-1 ring-purple-300/40',
          },
          {
            label: t('dashboard.outstanding'),
            value: `₹ ${formatINR(d?.receivables ?? '0', 0)}`,
            icon: Clock,
            glowStyle: 'radial-gradient(circle at 92% 18%, rgba(225, 192, 123, 0.26), transparent 60%), linear-gradient(135deg, #381B68 0%, #4A3528 100%)',
            iconCls: 'bg-[#E1C07B]/20 text-[#F0D9A3] ring-1 ring-[#E1C07B]/40',
          },
          {
            label: t('dashboard.todayTxns'),
            value: String(d?.todayTransactions ?? 0),
            icon: CalendarCheck,
            glowStyle: 'radial-gradient(circle at 92% 18%, rgba(132, 96, 184, 0.28), transparent 60%), linear-gradient(135deg, #28104F 0%, #12213F 100%)',
            iconCls: 'bg-sky-400/20 text-sky-200 ring-1 ring-sky-300/40',
          },
        ].map((k) => (
          <div
            key={k.label}
            style={{ backgroundImage: k.glowStyle }}
            className="flex items-center justify-between gap-3 rounded-2xl border border-[#572F95]/40 p-4 text-white shadow-md"
          >
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-purple-200/80 truncate">{k.label}</div>
              <div className="mt-1 text-xl font-extrabold tabular-nums text-white truncate">{k.value}</div>
            </div>
            <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${k.iconCls}`}>
              <k.icon className="h-4 w-4" />
            </div>
          </div>
        ))}
      </div>

      {/* Period Selector Bar (Last 7 Days / Month / Year + Custom Range) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-2.5 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: '7d', label: 'Last 7 Days' },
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
              <div className="bg-[#572F95] transition-all" style={{ width: `${cashPct}%` }} />
              <div className="bg-[#E1C07B] transition-all" style={{ width: `${cashCreditSum > 0 ? 100 - cashPct : 0}%` }} />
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
          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={() => openStockDetails(stockTab)}
              title="Click to view stock products breakdown"
              className="relative flex h-28 w-28 shrink-0 items-center justify-center rounded-full shadow-sm transition-transform hover:scale-105 cursor-pointer"
              style={{
                background: `conic-gradient(#572F95 0% ${inPct}%, #E1C07B ${inPct}% ${inPct + lowPct}%, #BE123C ${inPct + lowPct}% 100%)`,
              }}
            >
              <div className="flex h-[74px] w-[74px] flex-col items-center justify-center rounded-full bg-surface shadow-inner">
                <span
                  className={`text-lg font-extrabold tabular-nums ${
                    stockTab === 'inStock' ? 'text-[#572F95]' : stockTab === 'lowStock' ? 'text-[#B78D33]' : 'text-[#BE123C]'
                  }`}
                >
                  {stockTab === 'inStock' ? inPct : stockTab === 'lowStock' ? lowPct : outPct}%
                </span>
                <span className="text-[10px] font-medium text-muted">
                  {stockTab === 'inStock' ? 'In Stock' : stockTab === 'lowStock' ? 'Low Stock' : 'Out Stock'}
                </span>
              </div>
            </button>
            <div className="w-full space-y-1.5 text-xs">
              <button
                type="button"
                onClick={() => openStockDetails('inStock')}
                className={`flex w-full justify-between rounded-lg px-2 py-1 cursor-pointer transition-colors ${
                  stockTab === 'inStock' ? 'bg-primary/10 font-semibold' : 'hover:bg-zebra'
                }`}
              >
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#572F95]" />In Stock</span>
                <b className="tabular-nums">{stock.inStock} ({inPct}%)</b>
              </button>
              <button
                type="button"
                onClick={() => openStockDetails('lowStock')}
                className={`flex w-full justify-between rounded-lg px-2 py-1 cursor-pointer transition-colors ${
                  stockTab === 'lowStock' ? 'bg-warning/10 font-semibold' : 'hover:bg-zebra'
                }`}
              >
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#E1C07B]" />Low Stock</span>
                <b className="tabular-nums">{stock.lowStock} ({lowPct}%)</b>
              </button>
              <button
                type="button"
                onClick={() => openStockDetails('outOfStock')}
                className={`flex w-full justify-between rounded-lg px-2 py-1 cursor-pointer transition-colors ${
                  stockTab === 'outOfStock' ? 'bg-danger/10 font-semibold' : 'hover:bg-zebra'
                }`}
              >
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[#BE123C]" />Out of Stock</span>
                <b className="tabular-nums">{stock.outOfStock} ({outPct}%)</b>
              </button>
            </div>
          </div>
        </Card>

        <Card title={t('dashboard.quickActions')} className="lg:col-span-4">
          <div className="grid grid-cols-2 gap-2.5">
            {[
              {
                label: t('dashboard.newBill'),
                to: '/sales?new=1',
                icon: Plus,
                glowStyle: 'radial-gradient(circle at 92% 18%, rgba(225, 192, 123, 0.28), transparent 62%), linear-gradient(135deg, #381B68 0%, #4A3528 100%)',
                iconWrap: 'bg-[#E1C07B]/20 text-[#F0D9A3] ring-1 ring-[#E1C07B]/40',
              },
              {
                label: t('dashboard.createLedger'),
                to: '/ledgers/new',
                icon: BookOpen,
                glowStyle: 'radial-gradient(circle at 92% 18%, rgba(132, 96, 184, 0.30), transparent 62%), linear-gradient(135deg, #381B68 0%, #3E1F63 100%)',
                iconWrap: 'bg-[#8460B8]/30 text-purple-200 ring-1 ring-purple-300/40',
              },
              {
                label: t('dashboard.addItem'),
                to: '/items?new=1',
                icon: Package,
                glowStyle: 'radial-gradient(circle at 92% 18%, rgba(5, 150, 105, 0.25), transparent 62%), linear-gradient(135deg, #28104F 0%, #1F234B 100%)',
                iconWrap: 'bg-[#059669]/25 text-emerald-300 ring-1 ring-emerald-400/40',
              },
              {
                label: t('dashboard.addPurchase'),
                to: '/purchases?new=1',
                icon: ShoppingCart,
                glowStyle: 'radial-gradient(circle at 92% 18%, rgba(225, 192, 123, 0.26), transparent 62%), linear-gradient(135deg, #381B68 0%, #4A3528 100%)',
                iconWrap: 'bg-[#E1C07B]/20 text-[#F0D9A3] ring-1 ring-[#E1C07B]/40',
              },
              {
                label: t('dashboard.viewReports'),
                to: '/reports',
                icon: BarChart3,
                glowStyle: 'radial-gradient(circle at 92% 18%, rgba(56, 189, 248, 0.22), transparent 62%), linear-gradient(135deg, #28104F 0%, #12213F 100%)',
                iconWrap: 'bg-sky-400/20 text-sky-200 ring-1 ring-sky-300/40',
              },
              {
                label: t('dashboard.lowStock'),
                to: '/inventory?low=1',
                icon: AlertTriangle,
                glowStyle: 'radial-gradient(circle at 92% 18%, rgba(225, 192, 123, 0.24), transparent 62%), linear-gradient(135deg, #381B68 0%, #4A3528 100%)',
                iconWrap: 'bg-amber-400/20 text-amber-200 ring-1 ring-amber-300/40',
              },
              {
                label: 'Vouchers',
                to: '/vouchers',
                icon: Receipt,
                glowStyle: 'radial-gradient(circle at 92% 18%, rgba(20, 184, 166, 0.24), transparent 62%), linear-gradient(135deg, #28104F 0%, #1F234B 100%)',
                iconWrap: 'bg-teal-400/20 text-teal-200 ring-1 ring-teal-300/40',
              },
              {
                label: 'Past Bills',
                to: '/past-bills',
                icon: Archive,
                glowStyle: 'radial-gradient(circle at 92% 18%, rgba(225, 192, 123, 0.25), transparent 62%), linear-gradient(135deg, #381B68 0%, #3E1F63 100%)',
                iconWrap: 'bg-[#E1C07B]/20 text-[#F0D9A3] ring-1 ring-[#E1C07B]/40',
              },
            ].map((a) => (
              <Link
                key={a.label}
                to={a.to}
                style={{ backgroundImage: a.glowStyle }}
                className="flex items-center gap-2.5 rounded-xl border border-[#572F95]/40 px-3 py-2.5 text-xs font-semibold text-white shadow-sm transition-all hover:brightness-110"
              >
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${a.iconWrap}`}>
                  <a.icon className="h-3.5 w-3.5" />
                </span>
                <span className="truncate">{a.label}</span>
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
                <th className="px-2 py-1.5">Type</th>
                <th className="px-2 py-1.5">Party</th>
                <th className="px-2 py-1.5 text-left">Amount</th>
                <th className="px-2 py-1.5 text-left">Status</th>
              </tr>
            </thead>
            <tbody>
              {(d?.recentTransactions ?? []).map((tx) => (
                <tr
                  key={tx.id}
                  onClick={() =>
                    setSelectedTx({
                      id: tx.id,
                      docType: tx.docType ?? (tx.type === 'Purchase' ? 'PURCHASE' : 'SALE_GST'),
                    })
                  }
                  className="cursor-pointer border-b border-border last:border-0 hover:bg-zebra"
                >
                  <td className="px-2 py-1.5 font-medium">
                    <div>{tx.type}</div>
                    <div className="font-mono text-[10px] text-muted">{tx.billNumber}</div>
                  </td>
                  <td className="px-2 py-1.5 truncate max-w-[140px]">{tx.partyName}</td>
                  <td className="px-2 py-1.5 text-left tabular-nums font-semibold">₹ {formatINR(tx.amount, 0)}</td>
                  <td className="px-2 py-1.5 text-left">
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
                  <th className="px-3 py-2">Product Name</th>
                  <th className="px-3 py-2 text-left">Current Stock</th>
                  <th className="px-3 py-2 text-left">Min Stock</th>
                </tr>
              </thead>
              <tbody>
                {(d?.stockItems?.[stockTab] ?? []).map((it) => (
                  <tr key={it.id} className="border-b border-border even:bg-zebra/40">
                    <td className="px-3 py-2 font-mono">{it.code}</td>
                    <td className="px-3 py-2 font-medium">{it.name}</td>
                    <td className="px-3 py-2 text-left font-bold tabular-nums">{it.qty} {it.unit}</td>
                    <td className="px-3 py-2 text-left tabular-nums text-muted">{it.minStock} {it.unit}</td>
                  </tr>
                ))}
                {!(d?.stockItems?.[stockTab]?.length) && (
                  <tr>
                    <td colSpan={4} className="px-3 py-6 text-center text-muted">No products in this category.</td>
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

      <Modal
        open={!!selectedTx}
        wide
        title={`Order / Bill Details — ${txDetailQ.data?.billNumber ?? ''}`}
        onClose={() => setSelectedTx(null)}
      >
        {txDetailQ.isLoading ? (
          <div className="py-6 text-center text-xs text-muted">Loading details…</div>
        ) : txDetailQ.data ? (
          <div className="space-y-3">
            <div className="grid gap-2 rounded-lg border border-border bg-zebra/50 p-3 text-xs sm:grid-cols-4">
              <div><div className="text-muted">Party</div><div className="font-bold text-ink">{txDetailQ.data.partyName}</div></div>
              <div><div className="text-muted">Type</div><div className="font-semibold">{txDetailQ.data.docType.replaceAll('_', ' ')}</div></div>
              <div><div className="text-muted">Date</div><div className="font-semibold tabular-nums">{formatDate(txDetailQ.data.date)}</div></div>
              <div><div className="text-muted">Total</div><div className="font-extrabold text-primary tabular-nums">₹ {formatINR(txDetailQ.data.total)}</div></div>
            </div>
            <div className="max-h-60 overflow-y-auto rounded-lg border border-border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-zebra text-left text-muted">
                  <tr className="border-b border-border">
                    <th className="px-2 py-1.5">Product</th>
                    <th className="px-2 py-1.5">HSN</th>
                    <th className="px-2 py-1.5 text-left">Qty</th>
                    <th className="px-2 py-1.5 text-left">Rate</th>
                    <th className="px-2 py-1.5 text-left">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {txDetailQ.data.lines.map((l, idx) => (
                    <tr key={`${l.itemId}-${idx}`} className="border-b border-border">
                      <td className="px-2 py-1.5 font-medium">{l.description}</td>
                      <td className="px-2 py-1.5 font-mono">{l.hsn}</td>
                      <td className="px-2 py-1.5 tabular-nums">{Math.round(Number(l.qty))} {l.unit}</td>
                      <td className="px-2 py-1.5 tabular-nums">₹ {formatINR(l.rate)}</td>
                      <td className="px-2 py-1.5 font-semibold tabular-nums">₹ {formatINR(l.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setSelectedTx(null)}>Close</Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  const res = await fetch('/api/v1/print/pdf', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    credentials: 'include',
                    body: JSON.stringify({ billIds: [txDetailQ.data!.id], paperSize: 'A4', copies: ['Original for Recipient'] }),
                  });
                  const blob = await res.blob();
                  window.open(URL.createObjectURL(blob), '_blank');
                }}
              >
                <Printer className="h-3.5 w-3.5" /> Print PDF
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  const isP = (PURCHASE_DOC_TYPES as readonly string[]).includes(txDetailQ.data!.docType);
                  const id = txDetailQ.data!.id;
                  setSelectedTx(null);
                  nav(isP ? `/purchases?edit=${id}` : `/sales?edit=${id}`);
                }}
              >
                Edit Order / Bill
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function MiniBarChart({ data }: { data: { label: string; sales: number; purchases: number }[] }) {
  const [hoveredIdx, setHoveredIdx] = React.useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = React.useState<number | null>(null);
  const max = Math.max(1, ...data.flatMap((d) => [d.sales, d.purchases]));
  const activeIdx = hoveredIdx ?? selectedIdx;
  const activeItem = activeIdx !== null ? data[activeIdx] : null;

  return (
    <div className="space-y-2">
      <div className="flex min-h-[22px] items-center justify-between rounded bg-zebra/70 px-2.5 py-1 text-[11px]">
        {activeItem ? (
          <>
            <span className="font-semibold text-ink">{activeItem.label}</span>
            <span className="tabular-nums">
              <span className="font-semibold text-[#572F95]">Sales: ₹{formatINR(activeItem.sales, 0)}</span>
              <span className="mx-1.5 text-muted">·</span>
              <span className="font-semibold text-[#B78D33]">Purchases: ₹{formatINR(activeItem.purchases, 0)}</span>
            </span>
          </>
        ) : (
          <span className="text-muted">Hover or click any bar to see exact Sales &amp; Purchase amounts</span>
        )}
      </div>
      <div className="flex h-32 items-end gap-1.5 pt-2">
        {data.map((d, idx) => {
          const isSelected = selectedIdx === idx;
          return (
            <button
              key={d.label}
              type="button"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => setSelectedIdx((cur) => (cur === idx ? null : idx))}
              className={`group relative flex h-full flex-1 flex-col items-center justify-end gap-1 rounded px-0.5 pt-2 transition-colors cursor-pointer ${
                isSelected ? 'bg-accent/15 ring-1 ring-accent' : 'hover:bg-zebra'
              }`}
            >
              <div className="flex w-full flex-1 items-end justify-center gap-0.5">
                <div
                  title={`Sales (${d.label}): ₹${formatINR(d.sales, 0)}`}
                  className="w-2.5 rounded-t bg-[#572F95] transition-all group-hover:bg-[#28104F]"
                  style={{ height: `${Math.max(4, Math.round((d.sales / max) * 100))}%` }}
                />
                <div
                  title={`Purchases (${d.label}): ₹${formatINR(d.purchases, 0)}`}
                  className="w-2.5 rounded-t bg-[#E1C07B] transition-all group-hover:bg-[#B78D33]"
                  style={{ height: `${Math.max(4, Math.round((d.purchases / max) * 100))}%` }}
                />
              </div>
              <span className="text-[10px] font-medium text-muted">{d.label}</span>
            </button>
          );
        })}
      </div>
      <div className="flex justify-center gap-4 text-[11px] text-muted">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#572F95]" />Sales</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#E1C07B]" />Purchases</span>
      </div>
    </div>
  );
}
