import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@ubi/shared';
import type { Region, TaxMode } from '@ubi/shared';
import { apiFetch } from '../lib/api';
import { setUiLanguage } from '../i18n';
import type {
  AuditLogDto,
  CompanyProfileDto,
  NumberSeriesDto,
  RegionTaxRuleDto,
  SimpleMasterDto,
  TaxRateDto,
} from '../lib/types';
import { Badge, Button, Card, Input, Select } from '../components/ui';

// ---------- Simple Masters (Units, Item Groups, Areas, Price Lists) ----------
export function MastersPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-ink">More Masters</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <SimpleMasterCard title="Units" path="/units" hasCode />
        <SimpleMasterCard title="Item Groups" path="/item-groups" />
        <SimpleMasterCard title="Areas / Routes" path="/areas" />
        <SimpleMasterCard title="Price Lists" path="/price-lists" />
      </div>
    </div>
  );
}

function SimpleMasterCard({ title, path, hasCode = false }: { title: string; path: string; hasCode?: boolean }) {
  const qc = useQueryClient();
  const [code, setCode] = React.useState('');
  const [name, setName] = React.useState('');
  const [err, setErr] = React.useState<string | null>(null);
  const q = useQuery({ queryKey: [path], queryFn: () => apiFetch<{ items: SimpleMasterDto[] }>(path) });

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await apiFetch(path, {
        method: 'POST',
        body: JSON.stringify(hasCode ? { code, name } : { name }),
      });
      setCode('');
      setName('');
      await qc.invalidateQueries({ queryKey: [path] });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Failed');
    }
  }

  async function remove(id: string) {
    setErr(null);
    try {
      await apiFetch(`${path}/${id}`, { method: 'DELETE' });
      await qc.invalidateQueries({ queryKey: [path] });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Cannot delete');
    }
  }

  return (
    <Card title={title}>
      {err && <div className="mb-2 rounded bg-danger/10 px-2.5 py-1.5 text-xs text-danger">{err}</div>}
      <form onSubmit={add} className="mb-3 flex gap-2">
        {hasCode && <Input placeholder="Code (e.g. NOS)" value={code} onChange={(e) => setCode(e.target.value)} required className="w-28 uppercase" />}
        <Input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} required className="flex-1" />
        <Button type="submit" size="sm">Add</Button>
      </form>
      <ul className="divide-y divide-border text-sm">
        {q.data?.items.map((x) => (
          <li key={x.id} className="flex items-center justify-between py-1.5">
            <span>{x.code ? <><span className="font-mono font-semibold">{x.code}</span> — {x.name}</> : x.name}</span>
            <Button size="sm" variant="ghost" onClick={() => remove(x.id)}>Delete</Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ---------- Tax Rates & Region Rules (Q-07) ----------
export function TaxConfigPage() {
  const qc = useQueryClient();
  const ratesQ = useQuery({ queryKey: ['tax-rates'], queryFn: () => apiFetch<{ items: TaxRateDto[] }>('/tax-rates') });
  const rulesQ = useQuery({
    queryKey: ['region-rules'],
    queryFn: () => apiFetch<{ rules: RegionTaxRuleDto[]; status: string }>('/tax-config/region-rules'),
  });

  const [pct, setPct] = React.useState('');
  const [label, setLabel] = React.useState('');
  const [rules, setRules] = React.useState<RegionTaxRuleDto[]>([]);
  const [msg, setMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (rulesQ.data?.rules) setRules(rulesQ.data.rules);
  }, [rulesQ.data]);

  async function addRate(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/tax-rates', { method: 'POST', body: JSON.stringify({ percent: pct, label }) });
    setPct('');
    setLabel('');
    await qc.invalidateQueries({ queryKey: ['tax-rates'] });
  }

  async function saveRules() {
    await apiFetch('/tax-config/region-rules', {
      method: 'PUT',
      body: JSON.stringify({ rules: rules.map((r) => ({ region: r.region, taxMode: r.taxMode, notes: r.notes ?? undefined })) }),
    });
    setMsg('Region tax rules saved.');
    await qc.invalidateQueries({ queryKey: ['region-rules'] });
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-ink">Tax Rates &amp; Region Rules</h1>
      {msg && <div className="rounded bg-success/10 px-3 py-2 text-xs text-success">{msg}</div>}

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="GST Rates">
          <form onSubmit={addRate} className="mb-3 flex gap-2">
            <Input placeholder="% (e.g. 12.00)" value={pct} onChange={(e) => setPct(e.target.value)} required className="w-28" />
            <Input placeholder="Label (e.g. GST 12%)" value={label} onChange={(e) => setLabel(e.target.value)} required className="flex-1" />
            <Button type="submit" size="sm">Add</Button>
          </form>
          <ul className="divide-y divide-border text-sm">
            {ratesQ.data?.items.map((t) => (
              <li key={t.id} className="flex items-center justify-between py-1.5">
                <span><span className="font-semibold tabular-nums">{t.percent}%</span> — {t.label}</span>
                <Badge tone={t.isActive ? 'success' : 'neutral'}>{t.isActive ? 'Active' : 'Inactive'}</Badge>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Region → Tax Mode (Q-07, Pending CA)">
          <div className="space-y-3">
            {rules.map((r, idx) => (
              <div key={r.region} className="flex items-center justify-between gap-3 border-b border-border pb-2">
                <div className="text-sm font-medium">{r.region}</div>
                <Select
                  value={r.taxMode}
                  onChange={(e) => {
                    const next = [...rules];
                    next[idx] = { ...r, region: r.region as Region, taxMode: e.target.value as TaxMode };
                    setRules(next);
                  }}
                >
                  <option value="CGST_SGST">CGST + SGST</option>
                  <option value="IGST">IGST</option>
                  <option value="EXEMPT">Exempt / Zero-rated</option>
                </Select>
              </div>
            ))}
            <div className="flex justify-end">
              <Button size="sm" onClick={saveRules}>Save Region Rules</Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ---------- Number Series ----------
export function SeriesPage() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ['number-series'],
    queryFn: () => apiFetch<{ items: NumberSeriesDto[] }>('/number-series'),
  });
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [prefix, setPrefix] = React.useState('');
  const [format, setFormat] = React.useState('');
  const [nextNum, setNextNum] = React.useState('');
  const [err, setErr] = React.useState<string | null>(null);

  function startEdit(s: NumberSeriesDto) {
    setEditingId(s.id);
    setPrefix(s.prefix);
    setFormat(s.format);
    setNextNum(String(s.nextNumber));
    setErr(null);
  }

  async function save(s: NumberSeriesDto) {
    setErr(null);
    try {
      await apiFetch(`/number-series/${s.id}`, {
        method: 'PUT',
        body: JSON.stringify({ prefix, format, padding: s.padding, nextNumber: Number(nextNum) }),
      });
      setEditingId(null);
      await qc.invalidateQueries({ queryKey: ['number-series'] });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Update failed');
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold text-ink">Bill Number Series</h1>
        <p className="text-xs text-muted">Tokens: {'{prefix}'}, {'{number}'}, {'{fy}'}, {'{fyStart}'}. Next number can only move forward.</p>
      </div>
      {err && <div className="rounded bg-danger/10 px-3 py-2 text-xs text-danger">{err}</div>}
      <Card>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-zebra text-left text-xs font-semibold text-muted">
              <th className="px-3 py-2">Document Type</th>
              <th className="px-3 py-2">Prefix</th>
              <th className="px-3 py-2">Format</th>
              <th className="px-3 py-2">Next #</th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody>
            {q.data?.items.map((s) => (
              <tr key={s.id} className="border-b border-border hover:bg-zebra">
                <td className="px-3 py-2 font-mono text-xs font-semibold">{s.docType}</td>
                <td className="px-3 py-2">
                  {editingId === s.id ? <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} className="w-24" /> : s.prefix || '—'}
                </td>
                <td className="px-3 py-2 font-mono text-xs">
                  {editingId === s.id ? <Input value={format} onChange={(e) => setFormat(e.target.value)} className="w-40" /> : s.format}
                </td>
                <td className="px-3 py-2 tabular-nums">
                  {editingId === s.id ? <Input type="number" value={nextNum} onChange={(e) => setNextNum(e.target.value)} className="w-24" /> : s.nextNumber}
                </td>
                <td className="px-3 py-2 text-right">
                  {editingId === s.id ? (
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" onClick={() => save(s)}>Save</Button>
                      <Button size="sm" variant="secondary" onClick={() => setEditingId(null)}>Cancel</Button>
                    </div>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => startEdit(s)}>Edit</Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

// ---------- Company Details & Settings ----------
export function CompanySettingsPage() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const profileQ = useQuery({ queryKey: ['company'], queryFn: () => apiFetch<CompanyProfileDto>('/company') });
  const settingsQ = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ estimateEnabled: boolean; defaultPaperSize: 'A4' | 'HALF_A4'; defaultOverdueDays: number; uiLanguage?: 'en' | 'ta' }>('/settings'),
  });

  const [name, setName] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [phones, setPhones] = React.useState('');
  const [gstin, setGstin] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [bankName, setBankName] = React.useState('');
  const [bankAccount, setBankAccount] = React.useState('');
  const [bankIfsc, setBankIfsc] = React.useState('');
  const [terms, setTerms] = React.useState('');
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => {
    const p = profileQ.data;
    if (!p) return;
    setName(p.name);
    setAddress(p.addressLines.join('\n'));
    setPhones(p.phones.join(', '));
    setGstin(p.gstin ?? '');
    setEmail(p.email ?? '');
    setBankName(p.bankName ?? '');
    setBankAccount(p.bankAccount ?? '');
    setBankIfsc(p.bankIfsc ?? '');
    setTerms(p.terms ?? '');
  }, [profileQ.data]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/company', {
        method: 'PUT',
        body: JSON.stringify({
          name,
          addressLines: address.split('\n').map((s) => s.trim()).filter(Boolean),
          phones: phones.split(',').map((s) => s.trim()).filter(Boolean),
          gstin,
          email,
          stateCode: profileQ.data?.stateCode ?? '33',
          bankName,
          bankAccount,
          bankIfsc,
          terms,
        }),
      });
      await qc.invalidateQueries({ queryKey: ['company'] });
      setMsg('Company profile saved.');
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Save failed');
    }
  }

  async function updateSetting(key: string, value: unknown) {
    await apiFetch(`/settings/${key}`, { method: 'PUT', body: JSON.stringify({ value }) });
    await qc.invalidateQueries({ queryKey: ['settings'] });
    setMsg('Setting updated.');
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-ink">{t('settings.title')}</h1>
      {msg && <div className="rounded bg-success/10 px-3 py-2 text-xs text-success">{msg}</div>}
      {err && <div className="rounded bg-danger/10 px-3 py-2 text-xs text-danger">{err}</div>}

      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Company Profile (FR-L1)" className="md:col-span-2">
          <form onSubmit={saveProfile} className="space-y-3">
            <Input label="Company Name" value={name} onChange={(e) => setName(e.target.value)} required />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="GSTIN" value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} />
              <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <Input label="Phones (comma separated)" value={phones} onChange={(e) => setPhones(e.target.value)} />
            <div>
              <label className="text-xs font-medium text-muted">Address Lines (one per line)</label>
              <textarea
                rows={3}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="Bank Name" value={bankName} onChange={(e) => setBankName(e.target.value)} />
              <Input label="Bank Account" value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} />
              <Input label="IFSC" value={bankIfsc} onChange={(e) => setBankIfsc(e.target.value)} />
            </div>
            <div>
              <label className="text-xs font-medium text-muted">Invoice Terms &amp; Conditions</label>
              <textarea
                rows={2}
                value={terms}
                onChange={(e) => setTerms(e.target.value)}
                className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm"
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit">Save Profile</Button>
            </div>
          </form>
        </Card>

        <Card title="Configurable Behaviour">
          {settingsQ.data && (
            <div className="space-y-4 text-sm">
              <Select
                label={t('settings.language')}
                value={i18n.language === 'ta' ? 'ta' : 'en'}
                onChange={(e) => {
                  const lang = e.target.value === 'ta' ? 'ta' : 'en';
                  setUiLanguage(lang);
                  void updateSetting('uiLanguage', lang);
                }}
              >
                <option value="en">{t('settings.languageEn')}</option>
                <option value="ta">{t('settings.languageTa')}</option>
              </Select>
              <label className="flex items-center justify-between gap-2">
                <span>{t('settings.estimateEnabled')}</span>
                <input
                  type="checkbox"
                  checked={settingsQ.data.estimateEnabled}
                  onChange={(e) => updateSetting('estimateEnabled', e.target.checked)}
                />
              </label>
              <Select
                label={t('settings.defaultPaperSize')}
                value={settingsQ.data.defaultPaperSize}
                onChange={(e) => updateSetting('defaultPaperSize', e.target.value)}
              >
                <option value="A4">Full A4</option>
                <option value="HALF_A4">Half A4</option>
              </Select>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

// ---------- Audit Log ----------
export function AuditLogPage() {
  const q = useQuery({
    queryKey: ['audit-log'],
    queryFn: () => apiFetch<{ items: AuditLogDto[] }>('/audit-log?pageSize=100'),
  });

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-ink">Audit Log (FR-L4)</h1>
      <Card>
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-zebra text-left text-xs font-semibold text-muted">
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Entity</th>
              <th className="px-3 py-2">Action</th>
              <th className="px-3 py-2">Staff</th>
              <th className="px-3 py-2">Reason</th>
            </tr>
          </thead>
          <tbody>
            {q.data?.items.map((a) => (
              <tr key={a.id} className="border-b border-border hover:bg-zebra">
                <td className="px-3 py-2 tabular-nums text-xs">{formatDate(new Date(a.createdAt))}</td>
                <td className="px-3 py-2 font-medium">{a.entity}</td>
                <td className="px-3 py-2"><Badge>{a.action}</Badge></td>
                <td className="px-3 py-2 text-xs">{a.staffName || '—'}</td>
                <td className="px-3 py-2 text-xs text-muted">{a.reason || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
