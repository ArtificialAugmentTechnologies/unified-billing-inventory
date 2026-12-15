import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CheckCircle2 } from 'lucide-react';
import type { CompanyCode } from '@ubi/shared';
import { apiFetch } from '../lib/api';
import type { CompanySummaryDto } from '../lib/types';
import { Button } from '../components/ui';

export function CompanySelectPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [selected, setSelected] = React.useState<CompanyCode | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const q = useQuery({
    queryKey: ['companies'],
    queryFn: () =>
      apiFetch<{ companies: CompanySummaryDto[]; lastCompany: CompanyCode | null; selected: CompanyCode | null }>(
        '/companies',
      ),
  });

  React.useEffect(() => {
    if (!q.data) return;
    if (!selected) {
      setSelected(q.data.selected ?? q.data.lastCompany ?? q.data.companies[0]?.code ?? null);
    }
  }, [q.data, selected]);

  async function enter(code: CompanyCode | null) {
    if (!code) return;
    setBusy(true);
    setErr(null);
    try {
      await apiFetch(`/companies/${code}/select`, { method: 'POST' });
      await qc.invalidateQueries({ queryKey: ['me'] });
      await qc.invalidateQueries({ queryKey: ['company'] });
      nav('/', { replace: true });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not select company');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-bg p-4">
      <div className="w-full max-w-2xl space-y-5">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-ink">Select Company</h1>
          <p className="text-sm text-muted">
            Each company has its own ledgers, items, stock, and bill series (BR-02).
          </p>
        </div>

        {err && <div className="rounded bg-danger/10 px-3 py-2 text-xs text-danger">{err}</div>}

        <div className="grid gap-4 sm:grid-cols-2">
          {q.data?.companies.map((c) => {
            const isSel = selected === c.code;
            const accent =
              c.code === 'ANGALAMMAN' ? 'border-angalamman ring-angalamman' : 'border-bhagavathi ring-bhagavathi';
            const badgeBg = c.code === 'ANGALAMMAN' ? 'bg-angalamman' : 'bg-bhagavathi';
            return (
              <button
                key={c.code}
                type="button"
                onClick={() => setSelected(c.code)}
                onDoubleClick={() => enter(c.code)}
                className={`relative flex flex-col items-start gap-3 rounded-xl border-2 bg-surface p-5 text-left transition-all cursor-pointer ${
                  isSel ? `${accent} ring-2 shadow-md` : 'border-border hover:bg-zebra'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className={`inline-flex h-10 w-10 items-center justify-center rounded-lg text-white ${badgeBg}`}>
                    <Building2 className="h-5 w-5" />
                  </span>
                  {isSel && <CheckCircle2 className="h-5 w-5 text-accent" />}
                </div>
                <div>
                  <div className="text-base font-bold text-ink">{c.name}</div>
                  <div className="mt-1 text-xs text-muted">
                    Financial Year: <span className="font-semibold text-ink">{c.financialYear}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex justify-center">
          <Button
            onClick={() => enter(selected)}
            disabled={!selected || busy}
            className="min-w-44"
          >
            {busy ? 'Opening...' : 'Login / Enter'}
          </Button>
        </div>
      </div>
    </div>
  );
}
