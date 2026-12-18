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
import { Badge, Button, Card } from '../components/ui';

interface DashboardTiles {
  totalSales: string;
  totalPurchases: string;
  receipts: string;
  expenses: string;
  receivables: string;
  payables: string;
  inventoryValue: string;
  todayTransactions: number;
  stockOverview: { inStock: number; lowStock: number; outOfStock: number; total: number };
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

  const q = useQuery({
    queryKey: ['dashboard-tiles'],
    queryFn: () => apiFetch<DashboardTiles>('/dashboard/tiles'),
  });

  const d = q.data;
  const stock = d?.stockOverview ?? { inStock: 0, lowStock: 0, outOfStock: 0, total: 0 };
  const inPct = stock.total ? Math.round((stock.inStock / stock.total) * 100) : 100;
  const lowPct = stock.total ? Math.round((stock.lowStock / stock.total) * 100) : 0;
  const outPct = stock.total ? Math.max(0, 100 - inPct - lowPct) : 0;

  return (
    <div className="space-y-5">
      {/* Welcome Banner (company-specific background) */}
      <div
        className="relative overflow-hidden rounded-2xl bg-slate-900 bg-cover bg-right p-6 text-white shadow-sm"
        style={{ backgroundImage: `url('${bannerImg}')` }}
      >
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/45 to-transparent" />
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

      {/* 5 KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: t('dashboard.totalSales'), value: `₹ ${formatINR(d?.totalSales ?? '0', 0)}`, icon: IndianRupee, tone: 'bg-blue-500/10 text-blue-600' },
          { label: t('dashboard.totalPurchases'), value: `₹ ${formatINR(d?.totalPurchases ?? '0', 0)}`, icon: ShoppingCart, tone: 'bg-emerald-500/10 text-emerald-600' },
          { label: t('dashboard.inventoryValue'), value: `₹ ${formatINR(d?.inventoryValue ?? '0', 0)}`, icon: Package, tone: 'bg-violet-500/10 text-violet-600' },
          { label: t('dashboard.outstanding'), value: `₹ ${formatINR(d?.receivables ?? '0', 0)}`, icon: Clock, tone: 'bg-amber-500/15 text-amber-600' },
          { label: t('dashboard.todayTxns'), value: String(d?.todayTransactions ?? 0), icon: CalendarCheck, tone: 'bg-cyan-500/10 text-cyan-600' },
        ].map((k) => (
          <div key={k.label} className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-2xs">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${k.tone}`}>
              <k.icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="text-xs text-muted truncate">{k.label}</div>
              <div className="text-lg font-bold tabular-nums text-ink truncate">{k.value}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Middle Row: Chart + Stock Overview + Quick Actions */}
      <div className="grid gap-4 lg:grid-cols-12">
        <Card title="Sales & Purchase (Last 7 Days)" className="lg:col-span-5">
          <MiniBarChart data={d?.chart ?? []} />
        </Card>

        <Card
          title="Stock Overview"
          actions={
            <Link to="/inventory" className="text-xs font-medium text-primary hover:underline">
              View Inventory →
            </Link>
          }
          className="lg:col-span-3"
        >
          <div className="flex items-center justify-between gap-4">
            <div
              className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-full"
              style={{
                background: `conic-gradient(#10B981 0% ${inPct}%, #F59E0B ${inPct}% ${inPct + lowPct}%, #EF4444 ${inPct + lowPct}% 100%)`,
              }}
            >
              <div className="flex h-16 w-16 flex-col items-center justify-center rounded-full bg-surface">
                <span className="text-base font-bold tabular-nums">{inPct}%</span>
                <span className="text-[10px] text-muted">In Stock</span>
              </div>
            </div>
            <div className="space-y-1.5 text-xs flex-1">
              <div className="flex justify-between"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-success" />In Stock</span><b className="tabular-nums">{inPct}%</b></div>
              <div className="flex justify-between"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-warning" />Low Stock</span><b className="tabular-nums">{lowPct}%</b></div>
              <div className="flex justify-between"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-danger" />Out of Stock</span><b className="tabular-nums">{outPct}%</b></div>
            </div>
          </div>
        </Card>

        <Card title={t('dashboard.quickActions')} className="lg:col-span-4">
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: t('dashboard.newBill'), to: '/sales?new=1', icon: Plus, cls: 'bg-blue-50 text-blue-700 hover:bg-blue-100' },
              { label: t('dashboard.createLedger'), to: '/ledgers/new', icon: BookOpen, cls: 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100' },
              { label: t('dashboard.addItem'), to: '/items?new=1', icon: Package, cls: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' },
              { label: t('dashboard.addPurchase'), to: '/purchases?new=1', icon: ShoppingCart, cls: 'bg-violet-50 text-violet-700 hover:bg-violet-100' },
              { label: t('dashboard.viewReports'), to: '/reports', icon: BarChart3, cls: 'bg-amber-50 text-amber-700 hover:bg-amber-100' },
              { label: t('dashboard.lowStock'), to: '/inventory?low=1', icon: AlertTriangle, cls: 'bg-rose-50 text-rose-700 hover:bg-rose-100' },
            ].map((a) => (
              <Link
                key={a.label}
                to={a.to}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${a.cls}`}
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

        <Card title="Top Customers" className="lg:col-span-4">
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
                    <div className="h-1.5 rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
            {!d?.topCustomers.length && <p className="text-xs text-muted">Top buyers will appear here.</p>}
          </div>
        </Card>

        <div className="lg:col-span-3 flex flex-col justify-between rounded-xl bg-gradient-to-br from-emerald-600 to-teal-700 p-4 text-white shadow-sm">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold">
              <MessageSquareText className="h-5 w-5" /> WhatsApp Reminders
            </div>
            <p className="mt-2 text-xs text-emerald-50">
              Send polite, owner-approved payment reminders for overdue bills via Meta Cloud API.
            </p>
          </div>
          <Link to="/reminders" className="mt-4 inline-block">
            <Button size="sm" variant="secondary" className="w-full text-emerald-800">
              Open Reminders →
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

function MiniBarChart({ data }: { data: { label: string; sales: number; purchases: number }[] }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.sales, d.purchases]));
  return (
    <div className="space-y-2">
      <div className="flex items-end gap-2 h-32 pt-2">
        {data.map((d) => (
          <div key={d.label} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
            <div className="flex items-end gap-0.5 w-full justify-center h-24">
              <div
                title={`Sales: ₹${formatINR(d.sales, 0)}`}
                className="w-2.5 rounded-t bg-primary transition-all"
                style={{ height: `${Math.max(4, Math.round((d.sales / max) * 96))}%` }}
              />
              <div
                title={`Purchases: ₹${formatINR(d.purchases, 0)}`}
                className="w-2.5 rounded-t bg-success transition-all"
                style={{ height: `${Math.max(4, Math.round((d.purchases / max) * 96))}%` }}
              />
            </div>
            <span className="text-[10px] text-muted">{d.label}</span>
          </div>
        ))}
      </div>
      <div className="flex justify-center gap-4 text-[11px] text-muted">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-primary" />Sales</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-success" />Purchases</span>
      </div>
    </div>
  );
}
