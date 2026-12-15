import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { formatDate, formatINR } from '@ubi/shared';
import { Eye, EyeOff, PackagePlus, UserPlus } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { Button, Card } from '../components/ui';

export function DashboardPage() {
  const [hideSecondary, setHideSecondary] = React.useState(
    () => localStorage.getItem('ubi_dash_simple') === '1',
  );
  const ledgers = useQuery({
    queryKey: ['ledgers', 'count'],
    queryFn: () => apiFetch<{ total: number }>('/ledgers?pageSize=1'),
  });
  const items = useQuery({
    queryKey: ['items', 'count'],
    queryFn: () => apiFetch<{ total: number }>('/items?pageSize=1'),
  });

  const today = formatDate(new Date());

  function toggleSimple() {
    const next = !hideSecondary;
    setHideSecondary(next);
    localStorage.setItem('ubi_dash_simple', next ? '1' : '0');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Dashboard</h1>
          <p className="text-xs text-muted">As of {today}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={toggleSimple}>
          {hideSecondary ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          {hideSecondary ? 'Show all cards' : 'Keep screen simple'}
        </Button>
      </div>

      {/* FR-B1: Four summary tiles */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Expenses', value: formatINR('0'), sub: `Updated ${today}`, tone: 'text-ink' },
          { label: 'Receipts', value: formatINR('0'), sub: `Updated ${today}`, tone: 'text-success' },
          { label: 'Receivables (Outstanding)', value: formatINR('0'), sub: 'Bills due in Phase 1B/1C', tone: 'text-warning' },
          { label: 'Payables', value: formatINR('0'), sub: 'Purchases due in Phase 1C', tone: 'text-danger' },
        ].map((t) => (
          <div key={t.label} className="rounded-lg border border-border bg-surface p-4 shadow-xs">
            <div className="text-xs font-medium text-muted">{t.label}</div>
            <div className={`mt-1.5 text-2xl font-bold tabular-nums ${t.tone}`}>₹ {t.value}</div>
            <div className="mt-1 text-[11px] text-muted">{t.sub}</div>
          </div>
        ))}
      </div>

      {/* FR-B3: Quick actions */}
      <Card title="Quick Actions">
        <div className="flex flex-wrap gap-2.5">
          <Link to="/ledgers?new=1">
            <Button>
              <UserPlus className="h-4 w-4" /> Ledger Create
            </Button>
          </Link>
          <Link to="/items?new=1">
            <Button variant="secondary">
              <PackagePlus className="h-4 w-4" /> Item Create
            </Button>
          </Link>
          <Link to="/ledgers">
            <Button variant="secondary">Ledgers ({ledgers.data?.total ?? '…'})</Button>
          </Link>
          <Link to="/items">
            <Button variant="secondary">Items ({items.data?.total ?? '…'})</Button>
          </Link>
          <Button variant="ghost" disabled title="Coming in Phase 1B">
            Sales Create (Phase 1B)
          </Button>
          <Button variant="ghost" disabled title="Coming in Phase 1C">
            Purchase / Voucher (Phase 1C)
          </Button>
        </div>
      </Card>

      {!hideSecondary && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card title="Sales &amp; Purchase Overview (FR-B2)">
            <p className="text-sm text-muted">
              Date-wise Sales, Purchase, and Sales vs Purchase charts will populate once Sales (Phase 1B) and Purchases (Phase 1C) are active.
            </p>
          </Card>
          <Card title="Today's Highlights (FR-B4)">
            <ul className="space-y-1 text-sm text-muted">
              <li>Active Ledgers: <span className="font-semibold text-ink tabular-nums">{ledgers.data?.total ?? '…'}</span></li>
              <li>Active Items: <span className="font-semibold text-ink tabular-nums">{items.data?.total ?? '…'}</span></li>
              <li>Top 5 customers, low-stock items, and overdue bills appear in Phases 1B–1C.</li>
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}
