import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@ubi/shared';
import type { Region, TaxMode } from '@ubi/shared';
import { Building2, FileSpreadsheet, KeyRound } from 'lucide-react';
import { loadAddonDefaults, saveAddonDefaults } from '../lib/addonDefaults';
import type { AddonDefaults } from '../lib/addonDefaults';
import { apiFetch } from '../lib/api';
import { setUiLanguage } from '../i18n';
import type {
  AuditLogDto,
  CompanyProfileDto,
  MeDto,
  NumberSeriesDto,
  RegionTaxRuleDto,
  SimpleMasterDto,
  TaxRateDto,
} from '../lib/types';
import { A2BrandShowcase, A2LogoMark } from '../components/A2Brand';
import { Badge, Button, Card, Input, Select, ShortcutBadge } from '../components/ui';

// ---------- Simple Masters (Units, Product Groups, Areas, Price Lists) ----------
export function MastersPage() {
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-lg font-bold text-ink">Masters (Dropdown Lists)</h2>
        <p className="text-xs text-muted">
          Shared lists used across Products, Ledgers, Sales, and Purchases so staff select consistent values instead of retyping them.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <SimpleMasterCard
          title="Units"
          helper="Measurement units for products & bills (e.g. NOS, BOX, KG, SET)."
          path="/units"
          hasCode
        />
        <SimpleMasterCard
          title="Product Groups"
          helper="Categories used to organize products & filter inventory/reports."
          path="/item-groups"
        />
        <SimpleMasterCard
          title="Areas / Routes"
          helper="Delivery regions or routes assigned to customer & supplier ledgers."
          path="/areas"
        />
        <SimpleMasterCard
          title="Price Lists"
          helper="Rate tiers for wholesale, retail, or special dealer pricing."
          path="/price-lists"
        />
      </div>
    </div>
  );
}

function SimpleMasterCard({
  title,
  helper,
  path,
  hasCode = false,
}: {
  title: string;
  helper: string;
  path: string;
  hasCode?: boolean;
}) {
  const qc = useQueryClient();
  const [code, setCode] = React.useState('');
  const [name, setName] = React.useState('');
  const [err, setErr] = React.useState<string | null>(null);
  const q = useQuery({ queryKey: [path], queryFn: () => apiFetch<{ items: SimpleMasterDto[] }>(path) });
  const items = q.data?.items ?? [];

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      await apiFetch(path, {
        method: 'POST',
        body: JSON.stringify(hasCode ? { code: code.trim().toUpperCase(), name: name.trim() } : { name: name.trim() }),
      });
      setCode('');
      setName('');
      await qc.invalidateQueries({ queryKey: [path] });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Failed to add');
    }
  }

  async function remove(id: string) {
    setErr(null);
    try {
      await apiFetch(`${path}/${id}`, { method: 'DELETE' });
      await qc.invalidateQueries({ queryKey: [path] });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Cannot delete (may be in use)');
    }
  }

  return (
    <Card title={`${title} (${items.length})`}>
      <p className="mb-2.5 text-[11px] text-muted">{helper}</p>
      {err && <div className="mb-2 rounded bg-danger/10 px-2.5 py-1.5 text-xs text-danger">{err}</div>}
      <form onSubmit={add} className="mb-3 flex items-center gap-2">
        {hasCode && (
          <Input
            placeholder="Code (e.g. NOS)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
            className="w-28 uppercase"
          />
        )}
        <Input
          placeholder="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          className="min-w-0 flex-1"
        />
        <Button type="submit" size="sm">Add</Button>
      </form>
      <ul className="max-h-52 divide-y divide-border overflow-y-auto text-sm">
        {items.length === 0 ? (
          <li className="py-2 text-xs text-muted">No entries yet.</li>
        ) : (
          items.map((x) => (
            <li key={x.id} className="flex items-center justify-between gap-2 py-1.5">
              <span className="min-w-0 truncate">
                {x.code ? (
                  <>
                    <span className="font-mono font-semibold">{x.code}</span> — {x.name}
                  </>
                ) : (
                  x.name
                )}
              </span>
              <Button size="sm" variant="ghost" onClick={() => remove(x.id)}>Delete</Button>
            </li>
          ))
        )}
      </ul>
    </Card>
  );
}

// ---------- Tax Rates & Region Rules ----------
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
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (rulesQ.data?.rules) setRules(rulesQ.data.rules);
  }, [rulesQ.data]);

  async function addRate(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    const num = Number(pct);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      setErr('Enter a valid GST percentage between 0 and 100.');
      return;
    }
    try {
      await apiFetch('/tax-rates', {
        method: 'POST',
        body: JSON.stringify({ percent: num.toFixed(2), label: label.trim() }),
      });
      setPct('');
      setLabel('');
      setMsg(`Added GST rate ${num.toFixed(2)}%.`);
      await qc.invalidateQueries({ queryKey: ['tax-rates'] });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Failed to add GST rate.');
    }
  }

  async function saveRules() {
    setMsg(null);
    setErr(null);
    try {
      await apiFetch('/tax-config/region-rules', {
        method: 'PUT',
        body: JSON.stringify({
          rules: rules.map((r) => ({ region: r.region, taxMode: r.taxMode, notes: r.notes ?? undefined })),
        }),
      });
      setMsg('Region tax rules saved.');
      await qc.invalidateQueries({ queryKey: ['region-rules'] });
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Failed to save region tax rules.');
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-lg font-bold text-ink">Tax Rates &amp; Region Rules</h2>
        <p className="text-xs text-muted">
          Controls which GST slabs appear on products/bills and automatically chooses CGST+SGST, IGST, or Exempt based on the party region.
        </p>
      </div>
      {msg && <div className="rounded bg-success/10 px-3 py-2 text-xs text-success">{msg}</div>}
      {err && <div className="rounded bg-danger/10 px-3 py-2 text-xs text-danger">{err}</div>}

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="GST Rates">
          <p className="mb-2.5 text-[11px] text-muted">
            Standard slabs (e.g. 0%, 5%, 12%, 18%, 28%) available when creating products and billing.
          </p>
          <form onSubmit={addRate} className="mb-3 flex items-center gap-2">
            <Input
              type="number"
              step="0.01"
              min="0"
              max="100"
              placeholder="% (e.g. 12)"
              value={pct}
              onChange={(e) => setPct(e.target.value)}
              required
              className="w-28"
            />
            <Input
              placeholder="Label (e.g. GST 12%)"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
              className="min-w-0 flex-1"
            />
            <Button type="submit" size="sm">Add</Button>
          </form>
          <ul className="divide-y divide-border text-sm">
            {ratesQ.data?.items.map((t) => (
              <li key={t.id} className="flex items-center justify-between py-1.5">
                <span>
                  <span className="font-semibold tabular-nums">{t.percent}%</span> — {t.label}
                </span>
                <Badge tone={t.isActive ? 'success' : 'neutral'}>{t.isActive ? 'Active' : 'Inactive'}</Badge>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Region → Tax Mode (GST Rules)">
          <p className="mb-2.5 text-[11px] text-muted">
            Auto-selects tax calculation when you pick a party on a Sales or Purchase bill.
          </p>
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
              <th className="px-3 py-2 text-left">Actions</th>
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
                <td className="px-3 py-2 text-left">
                  {editingId === s.id ? (
                    <div className="flex justify-start gap-1.5">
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

// ---------- Addons & Transport Defaults (Per-Company) ----------
function AddonDefaultsCard({ company }: { company: string | null }) {
  const [form, setForm] = React.useState<AddonDefaults>(() => loadAddonDefaults(company));
  const [savedMsg, setSavedMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    setForm(loadAddonDefaults(company));
    setSavedMsg(null);
  }, [company]);

  function onSave(e: React.FormEvent) {
    e.preventDefault();
    saveAddonDefaults(company, {
      ...form,
      defaultFreight: form.defaultFreight.trim() || '0',
      defaultOtherCharges: form.defaultOtherCharges.trim() || '0',
    });
    setSavedMsg('Addons & transport defaults saved. New Sales bills will auto-fill these values.');
  }

  return (
    <Card title="Addons & Transport Defaults">
      <p className="mb-3 text-xs text-muted">
        Pre-fill Freight, Other Charges, and transport details on new Sales bills. Freight &amp; Other Charges are added once post-tax to Net Total (no double-counting). You can still edit any field inside a bill&apos;s Addons modal.
      </p>
      {savedMsg && <div className="mb-3 rounded bg-success/10 px-3 py-2 text-xs text-success">{savedMsg}</div>}
      <form onSubmit={onSave} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
          <Input
            label="Default Freight (₹)"
            type="number"
            step="0.01"
            min="0"
            value={form.defaultFreight}
            onChange={(e) => setForm((f) => ({ ...f, defaultFreight: e.target.value }))}
          />
          <Input
            label="Default Other Charges (₹)"
            type="number"
            step="0.01"
            min="0"
            value={form.defaultOtherCharges}
            onChange={(e) => setForm((f) => ({ ...f, defaultOtherCharges: e.target.value }))}
          />
          <Input
            label="Default Dispatched Through"
            placeholder="e.g. VRL Logistics / By Road"
            value={form.dispatchedThrough}
            onChange={(e) => setForm((f) => ({ ...f, dispatchedThrough: e.target.value }))}
          />
          <Input
            label="Default Vehicle No"
            placeholder="e.g. TN 30 AB 1234"
            value={form.vehicleNo}
            onChange={(e) => setForm((f) => ({ ...f, vehicleNo: e.target.value }))}
          />
          <Input
            label="Default Terms of Payment"
            placeholder="e.g. 30 Days Credit"
            value={form.termsOfPayment}
            onChange={(e) => setForm((f) => ({ ...f, termsOfPayment: e.target.value }))}
          />
          <Input
            label="Default Delivery Note"
            placeholder="e.g. Standard Dispatch"
            value={form.deliveryNote}
            onChange={(e) => setForm((f) => ({ ...f, deliveryNote: e.target.value }))}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
            <input
              type="checkbox"
              checked={form.autoFillFromParty}
              onChange={(e) => setForm((f) => ({ ...f, autoFillFromParty: e.target.checked }))}
              className="h-4 w-4 rounded border-border accent-primary"
            />
            Auto-fill Destination (City) &amp; Place of Supply (State) from selected party
          </label>
          <Button type="submit" size="sm">Save Defaults</Button>
        </div>
      </form>
    </Card>
  );
}

// ---------- Company Details & Unified Settings Hub ----------
type SettingsTab = 'profile' | 'masters' | 'account' | 'brand';

export function CompanySettingsPage() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const rawTab = sp.get('tab');
  const activeTab: SettingsTab =
    rawTab === 'masters' || rawTab === 'account' || rawTab === 'brand' ? rawTab : 'profile';

  const setTab = (tab: SettingsTab) => {
    const next = new URLSearchParams(sp);
    if (tab === 'profile') next.delete('tab');
    else next.set('tab', tab);
    setSp(next, { replace: true });
  };

  const me = qc.getQueryData<MeDto>(['me']);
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

  // Account & Session form state (moved here from top-bar KeyRound icon)
  const [idle, setIdle] = React.useState(String(me?.idleMinutes ?? 30));
  const [curPw, setCurPw] = React.useState('');
  const [newPw, setNewPw] = React.useState('');
  const [acctMsg, setAcctMsg] = React.useState<string | null>(null);
  const [acctErr, setAcctErr] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (me?.idleMinutes !== undefined) setIdle(String(me.idleMinutes));
  }, [me?.idleMinutes]);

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

  async function saveTimeout(e: React.FormEvent) {
    e.preventDefault();
    setAcctErr(null);
    setAcctMsg(null);
    try {
      await apiFetch('/auth/session-timeout', {
        method: 'PUT',
        body: JSON.stringify({ minutes: Number(idle) }),
      });
      await qc.invalidateQueries({ queryKey: ['me'] });
      setAcctMsg('Idle session timeout updated.');
    } catch (ex) {
      setAcctErr(ex instanceof Error ? ex.message : 'Failed to update timeout');
    }
  }

  async function changePw(e: React.FormEvent) {
    e.preventDefault();
    setAcctErr(null);
    setAcctMsg(null);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: curPw, newPassword: newPw }),
      });
      setCurPw('');
      setNewPw('');
      setAcctMsg('Password changed. Other sessions signed out.');
    } catch (ex) {
      setAcctErr(ex instanceof Error ? ex.message : 'Failed to change password');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-bold text-ink">{t('settings.title')}</h1>
          <ShortcutBadge keys="Alt + -" />
        </div>
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-surface p-1 shadow-2xs">
          {(
            [
              { id: 'profile', label: t('settings.companyProfileTab'), icon: Building2 },
              { id: 'masters', label: t('settings.mastersTaxTab'), icon: FileSpreadsheet },
              { id: 'account', label: t('settings.accountSessionTab'), icon: KeyRound },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                activeTab === item.id
                  ? 'bg-primary text-white shadow-2xs'
                  : 'text-muted hover:bg-zebra hover:text-ink'
              }`}
            >
              <item.icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setTab('brand')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              activeTab === 'brand'
                ? 'bg-[#1B1934] text-[#F6F3EC] shadow-2xs'
                : 'text-muted hover:bg-zebra hover:text-ink'
            }`}
          >
            <A2LogoMark variant={activeTab === 'brand' ? 'reversed' : 'colour'} className="h-3.5 w-3.5" />
            A² Technologies
          </button>
        </div>
      </div>

      {activeTab === 'profile' && (
        <>
          {msg && <div className="rounded bg-success/10 px-3 py-2 text-xs text-success">{msg}</div>}
          {err && <div className="rounded bg-danger/10 px-3 py-2 text-xs text-danger">{err}</div>}

          <div className="grid gap-4 md:grid-cols-3">
            <Card title={t('settings.companyProfileCard')} className="md:col-span-2">
              <form onSubmit={saveProfile} className="space-y-3">
                <Input label={t('settings.companyName')} value={name} onChange={(e) => setName(e.target.value)} required />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label={t('settings.gstin')} value={gstin} onChange={(e) => setGstin(e.target.value.toUpperCase())} />
                  <Input label={t('settings.email')} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                <Input label={t('settings.phones')} value={phones} onChange={(e) => setPhones(e.target.value)} />
                <div>
                  <label className="text-xs font-medium text-muted">{t('settings.addressLines')}</label>
                  <textarea
                    rows={3}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input label={t('settings.bankName')} value={bankName} onChange={(e) => setBankName(e.target.value)} />
                  <Input label={t('settings.bankAccount')} value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} />
                  <Input label={t('settings.ifsc')} value={bankIfsc} onChange={(e) => setBankIfsc(e.target.value)} />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted">{t('settings.invoiceTerms')}</label>
                  <textarea
                    rows={2}
                    value={terms}
                    onChange={(e) => setTerms(e.target.value)}
                    className="mt-1 w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm"
                  />
                </div>
                <div className="flex justify-end">
                  <Button type="submit">{t('settings.saveProfile')}</Button>
                </div>
              </form>
            </Card>

            <Card title={t('settings.configurableBehaviour')}>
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
        </>
      )}

      {activeTab === 'masters' && (
        <div className="space-y-6">
          <AddonDefaultsCard company={me?.selectedCompany ?? null} />
          <MastersPage />
          <TaxConfigPage />
        </div>
      )}

      {activeTab === 'account' && (
        <div className="space-y-4">
          {acctMsg && <div className="rounded bg-success/10 px-3 py-2 text-xs text-success">{acctMsg}</div>}
          {acctErr && <div className="rounded bg-danger/10 px-3 py-2 text-xs text-danger">{acctErr}</div>}

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Idle Session Timeout">
              <form onSubmit={saveTimeout} className="space-y-3">
                <p className="text-xs text-muted">
                  Automatically sign out inactive browser sessions after the configured number of minutes.
                </p>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <Input
                      label="Minutes (5–1440)"
                      type="number"
                      min={5}
                      max={1440}
                      value={idle}
                      onChange={(e) => setIdle(e.target.value)}
                    />
                  </div>
                  <Button type="submit" variant="secondary">Update</Button>
                </div>
              </form>
            </Card>

            <Card title="Change Password">
              <form onSubmit={changePw} className="space-y-3">
                <Input label="Current Password" type="password" value={curPw} onChange={(e) => setCurPw(e.target.value)} required />
                <Input label="New Password (min 10 chars)" type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} minLength={10} required />
                <div className="flex justify-end">
                  <Button type="submit">Change Password</Button>
                </div>
              </form>
            </Card>
          </div>
        </div>
      )}

      {activeTab === 'brand' && <A2BrandShowcase />}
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
