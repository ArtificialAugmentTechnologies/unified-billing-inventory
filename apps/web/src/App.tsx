import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { ApiError, apiFetch } from './lib/api';
import type { MeDto } from './lib/types';
import { AppShell } from './components/AppShell';
import { LoginPage } from './features/LoginPage';
import { CompanySelectPage } from './features/CompanySelectPage';
import { DashboardPage } from './features/DashboardPage';
import { LedgersPage } from './features/LedgersPage';
import { ItemsPage } from './features/ItemsPage';
import {
  AuditLogPage,
  CompanySettingsPage,
  MastersPage,
  SeriesPage,
  TaxConfigPage,
} from './features/MorePages';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, err) => !(err instanceof ApiError && err.status === 401) && count < 1,
      staleTime: 15_000,
    },
  },
});

function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => apiFetch<MeDto>('/auth/me'),
    retry: false,
  });
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const me = useMe();
  if (me.isLoading) return <div className="p-8 text-center text-sm text-muted">Loading…</div>;
  if (me.isError || !me.data) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireCompany() {
  const me = useMe();
  if (me.isLoading) return <div className="p-8 text-center text-sm text-muted">Loading…</div>;
  if (me.isError || !me.data) return <Navigate to="/login" replace />;
  if (!me.data.selectedCompany) return <Navigate to="/select-company" replace />;
  return <AppShell me={me.data} />;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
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
          <Route element={<RequireCompany />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/ledgers" element={<LedgersPage />} />
            <Route path="/items" element={<ItemsPage />} />
            <Route path="/more/masters" element={<MastersPage />} />
            <Route path="/more/tax" element={<TaxConfigPage />} />
            <Route path="/more/series" element={<SeriesPage />} />
            <Route path="/more/company" element={<CompanySettingsPage />} />
            <Route path="/more/audit" element={<AuditLogPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
