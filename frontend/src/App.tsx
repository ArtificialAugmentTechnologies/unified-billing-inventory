// # Root React Router & Lazy-Loaded Feature Routes (Auth -> Company Select -> AppShell)
import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError, apiFetch } from './lib/api';
import { subscribeDataChanged } from './lib/sync';
import type { MeDto } from './lib/types';
import { AppShell } from './components/AppShell';
import { LoginPage } from './features/LoginPage';
import { CompanySelectPage } from './features/CompanySelectPage';
import { HomePage } from './features/HomePage';

const LedgersPage = React.lazy(() => import('./features/LedgersPage').then((m) => ({ default: m.LedgersPage })));
const LedgerActivityPage = React.lazy(() => import('./features/LedgersPage').then((m) => ({ default: m.LedgerActivityPage })));
const ItemsPage = React.lazy(() => import('./features/ItemsPage').then((m) => ({ default: m.ItemsPage })));
const SalesPage = React.lazy(() => import('./features/SalesPage').then((m) => ({ default: m.SalesPage })));
const PurchasesPage = React.lazy(() => import('./features/PurchasesPage').then((m) => ({ default: m.PurchasesPage })));
const InventoryPage = React.lazy(() => import('./features/InventoryProductionPage').then((m) => ({ default: m.InventoryPage })));
const ProductionPage = React.lazy(() => import('./features/InventoryProductionPage').then((m) => ({ default: m.ProductionPage })));
const VouchersPage = React.lazy(() => import('./features/VouchersPage').then((m) => ({ default: m.VouchersPage })));
const ReportsPage = React.lazy(() => import('./features/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const PastBillsPage = React.lazy(() => import('./features/PastBillsPage').then((m) => ({ default: m.PastBillsPage })));
const RemindersPage = React.lazy(() => import('./features/RemindersPage').then((m) => ({ default: m.RemindersPage })));
const MastersPage = React.lazy(() => import('./features/MorePages').then((m) => ({ default: m.MastersPage })));
const TaxConfigPage = React.lazy(() => import('./features/MorePages').then((m) => ({ default: m.TaxConfigPage })));
const SeriesPage = React.lazy(() => import('./features/MorePages').then((m) => ({ default: m.SeriesPage })));
const CompanySettingsPage = React.lazy(() => import('./features/MorePages').then((m) => ({ default: m.CompanySettingsPage })));
const AuditLogPage = React.lazy(() => import('./features/MorePages').then((m) => ({ default: m.AuditLogPage })));
const BarcodesPage = React.lazy(() => import('./features/BarcodesPage').then((m) => ({ default: m.BarcodesPage })));
const ScanSalesPage = React.lazy(() => import('./features/ScanSalesPage').then((m) => ({ default: m.ScanSalesPage })));
const MobileViewPage = React.lazy(() => import('./features/MobileViewPage').then((m) => ({ default: m.MobileViewPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, err) => !(err instanceof ApiError && err.status === 401) && count < 1,
      staleTime: 10_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
  },
});

function DataSyncBridge() {
  const qc = useQueryClient();
  React.useEffect(() => {
    const unsub = subscribeDataChanged((kind) => {
      if (kind === 'session') {
        qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
        void qc.refetchQueries({ queryKey: ['me'] });
        void qc.invalidateQueries();
      } else {
        void qc.invalidateQueries();
      }
    });
    return unsub;
  }, [qc]);
  return null;
}

function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => apiFetch<MeDto>('/auth/me'),
    retry: (count, err) => !(err instanceof ApiError && err.status === 401) && count < 1,
  });
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const me = useMe();
  if (me.isLoading) return <div className="p-8 text-center text-sm text-muted">Loading…</div>;
  if (me.error instanceof ApiError && me.error.status === 401) return <Navigate to="/login" replace />;
  if (!me.data) return <div className="p-8 text-center text-sm text-muted">Connecting to server…</div>;
  return <>{children}</>;
}

function ResponsiveRouteBridge() {
  const loc = useLocation();
  const nav = useNavigate();

  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');

    const sync = () => {
      const params = new URLSearchParams(window.location.search);
      if (params.get('view') === 'desktop') {
        sessionStorage.setItem('ubi_prefer_desktop', '1');
        sessionStorage.removeItem('ubi_auto_mobile');
        return;
      }

      const preferDesktop = sessionStorage.getItem('ubi_prefer_desktop') === '1';
      if (preferDesktop) return;

      const isMobile = mq.matches;
      const isOnMobileRoute = window.location.pathname === '/mobile';

      if (isMobile && !isOnMobileRoute) {
        sessionStorage.setItem('ubi_auto_mobile', '1');
        nav('/mobile', { replace: true });
      } else if (!isMobile && isOnMobileRoute && sessionStorage.getItem('ubi_auto_mobile') === '1') {
        sessionStorage.removeItem('ubi_auto_mobile');
        nav('/', { replace: true });
      }
    };

    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, [loc.pathname, nav]);

  return null;
}

function RequireCompany() {
  const me = useMe();
  if (me.isLoading) return <div className="p-8 text-center text-sm text-muted">Loading…</div>;
  if (me.error instanceof ApiError && me.error.status === 401) return <Navigate to="/login" replace />;
  if (!me.data) return <div className="p-8 text-center text-sm text-muted">Connecting to server…</div>;
  if (!me.data.selectedCompany) return <Navigate to="/select-company" replace />;
  return <AppShell me={me.data} />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <DataSyncBridge />
      <BrowserRouter>
        <ResponsiveRouteBridge />
        <React.Suspense fallback={<div className="p-6 text-sm text-muted">Loading…</div>}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/select-company"
            element={
              <RequireAuth>
                <CompanySelectPage />
              </RequireAuth>
            }
          />
          <Route path="/mobile" element={<MobileViewPage />} />
          <Route element={<RequireCompany />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/sales" element={<SalesPage />} />
            <Route path="/scan-sales" element={<ScanSalesPage />} />
            <Route path="/barcodes" element={<BarcodesPage />} />
            <Route path="/purchases" element={<PurchasesPage />} />
            <Route path="/inventory" element={<InventoryPage />} />
            <Route path="/production" element={<ProductionPage />} />
            <Route path="/vouchers" element={<VouchersPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/past-bills" element={<PastBillsPage />} />
            <Route path="/reminders" element={<RemindersPage />} />
            <Route path="/ledgers" element={<LedgersPage />} />
            <Route path="/ledgers/new" element={<LedgersPage initialNew />} />
            <Route path="/ledgers/:id" element={<LedgerActivityPage />} />
            <Route path="/items" element={<ItemsPage />} />
            <Route path="/more/masters" element={<MastersPage />} />
            <Route path="/more/tax" element={<TaxConfigPage />} />
            <Route path="/more/series" element={<SeriesPage />} />
            <Route path="/more/company" element={<CompanySettingsPage />} />
            <Route path="/more/audit" element={<AuditLogPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </React.Suspense>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
