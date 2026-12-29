import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { formatINR, itemInputSchema } from '@ubi/shared';
import { Download, Plus, RefreshCw, Upload } from 'lucide-react';
import { apiDownload, apiFetch } from '../lib/api';
import { getCachedItems, getCachedLedgers, subscribeSnapshotRefresh, syncItemsCache, syncLedgersCache } from '../lib/cache';
import type { ItemDto, LedgerDto, MeDto, SimpleMasterDto, TaxRateDto } from '../lib/types';
import { Badge, Button, Card, Input, Modal, PartySearchSelect, Select, ShortcutBadge } from '../components/ui';

const col = createColumnHelper<ItemDto>();
const EMPTY_UNITS: SimpleMasterDto[] = [];
const EMPTY_GROUPS: SimpleMasterDto[] = [];
const EMPTY_RATES: TaxRateDto[] = [];

export function ItemsPage() {
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const me = qc.getQueryData<MeDto>(['me']);
  const company = me?.selectedCompany;

  const [q, setQ] = React.useState('');
  const [groupId, setGroupId] = React.useState('');
  const [unitId, setUnitId] = React.useState('');
  const [gstPercent, setGstPercent] = React.useState('');
  const [partyId, setPartyId] = React.useState('');
  const [active, setActive] = React.useState('true');
  const [cached, setCached] = React.useState<ItemDto[]>([]);
  const [ledgers, setLedgers] = React.useState<LedgerDto[]>([]);
  const [editing, setEditing] = React.useState<ItemDto | null>(null);
  const [modalOpen, setModalOpen] = React.useState(() => sp.get('new') === '1');
  const [importMsg, setImportMsg] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const unitsQuery = useQuery({
    queryKey: ['units'],
    queryFn: () => apiFetch<{ items: SimpleMasterDto[] }>('/units'),
  });
  const groupsQuery = useQuery({
    queryKey: ['item-groups'],
    queryFn: () => apiFetch<{ items: SimpleMasterDto[] }>('/item-groups'),
  });
  const ratesQuery = useQuery({
    queryKey: ['tax-rates'],
    queryFn: () => apiFetch<{ items: TaxRateDto[] }>('/tax-rates'),
  });

  const partyItemsQuery = useQuery({
    queryKey: ['items-by-party', partyId],
    queryFn: () => apiFetch<{ items: ItemDto[] }>(`/items?partyId=${partyId}&pageSize=500&active=all`),
    enabled: !!partyId,
  });

  // Load from IndexedDB immediately, then sync incremental changes (FR-D5).
  const refresh = React.useCallback(async () => {
    if (!company) return;
    const [local, localLedgers] = await Promise.all([getCachedItems(company), getCachedLedgers(company)]);
    if (local.length) setCached(local);
    if (localLedgers.length) setLedgers(localLedgers);
    const [fresh, freshLedgers] = await Promise.all([syncItemsCache(company), syncLedgersCache(company)]);
    setCached(fresh);
    setLedgers(freshLedgers);
    void qc.invalidateQueries({ queryKey: ['stock-summary'] });
    void qc.invalidateQueries({ queryKey: ['dashboard-tiles'] });
  }, [company, qc]);

  React.useEffect(() => {
    void refresh();
    const unsub = subscribeSnapshotRefresh(() => {
      void refresh();
    });
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refresh();
      }
    }, 15_000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, [refresh]);

  React.useEffect(() => {
    const queryParam = sp.get('q');
    const openId = sp.get('open');
    if (queryParam !== null) {
      setQ(queryParam);
    }
    if (openId && cached.length) {
      const found = cached.find((x) => x.id === openId);
      if (found) {
        setEditing(found);
        setModalOpen(true);
        const next = new URLSearchParams(sp);
        next.delete('open');
        setSp(next, { replace: true });
      }
    }
    if (sp.get('new') === '1') {
      setEditing(null);
      setModalOpen(true);
      setSp({}, { replace: true });
    }
  }, [sp, setSp, cached]);

  // Instant in-browser filter over ~2,500 cached items (< 5ms).
  const filtered = React.useMemo(() => {
    const needle = q.trim().toLowerCase();
    const partySet = partyId && partyItemsQuery.data ? new Set(partyItemsQuery.data.items.map((x) => x.id)) : null;
    return cached.filter((it) => {
      if (active !== 'all' && it.isActive !== (active === 'true')) return false;
      if (partySet && !partySet.has(it.id)) return false;
      if (groupId && it.groupId !== groupId) return false;
      if (unitId && it.unitId !== unitId) return false;
      if (gstPercent && it.gstPercent !== gstPercent) return false;
      if (needle && !it.name.toLowerCase().includes(needle) && !it.code.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [cached, q, groupId, unitId, gstPercent, active, partyId, partyItemsQuery.data]);

  async function toggleActive(i: ItemDto) {
    await apiFetch(`/items/${i.id}/${i.isActive ? 'deactivate' : 'activate'}`, { method: 'POST' });
    await refresh();
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const r = await apiFetch<{ created: number; skipped: number; errors: { row: number; message: string }[] }>(
        '/items/import',
        { method: 'POST', body: fd },
      );
      setImportMsg(`Imported: ${r.created} created, ${r.skipped} skipped, ${r.errors.length} errors.`);
      await refresh();
    } catch (ex) {
      setImportMsg(ex instanceof Error ? ex.message : 'Import failed');
    } finally {
      e.target.value = '';
    }
  }

  const columns = React.useMemo(
    () => [
      col.accessor('code', { header: 'Product Code', cell: (i) => <span className="font-mono text-xs font-semibold">{i.getValue()}</span> }),
      col.accessor('name', {
        header: 'Product Name',
        cell: (i) => (
          <div>
            <div className="font-medium text-ink">{i.getValue()}</div>
            {i.row.original.group && <div className="text-xs text-muted">{i.row.original.group}</div>}
          </div>
        ),
      }),
      col.accessor('hsn', { header: 'HSN', cell: (i) => <span className="font-mono text-xs">{i.getValue()}</span> }),
      col.accessor('gstPercent', { header: 'GST %', cell: (i) => <span className="tabular-nums">{i.getValue()}%</span> }),
      col.accessor('unit', { header: 'Unit' }),
      col.accessor('saleRate', { header: 'Sale Rate', cell: (i) => <span className="tabular-nums font-medium">₹ {formatINR(i.getValue())}</span> }),
      col.accessor('itemType', { header: 'Type', cell: (i) => <Badge>{i.getValue()}</Badge> }),
      col.display({
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => {
          const it = row.original;
          return (
            <div className="flex justify-start gap-1.5" onClick={(e) => e.stopPropagation()}>
              <Button size="sm" variant="secondary" onClick={() => { setEditing(it); setModalOpen(true); }}>
                Edit
              </Button>
              <Button size="sm" variant="ghost" onClick={() => toggleActive(it)}>
                {it.isActive ? 'Deactivate' : 'Activate'}
              </Button>
            </div>
          );
        },
      }),
    ],
    [],
  );

  const visible = React.useMemo(() => filtered.slice(0, 100), [filtered]);
  const table = useReactTable({ data: visible, columns, getCoreRowModel: getCoreRowModel() });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink">Products</h1>
            <ShortcutBadge keys="Alt + 5" />
          </div>
          <p className="text-xs text-muted">
            {filtered.length} matching (of {cached.length} cached in browser)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImport} />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setQ('');
              setPartyId('');
              setGroupId('');
              setUnitId('');
              setGstPercent('');
              setActive('true');
              void refresh();
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </Button>
          <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" /> Import Excel
          </Button>
          <Button variant="secondary" size="sm" onClick={() => apiDownload('/items/export', 'products.xlsx')}>
            <Download className="h-3.5 w-3.5" /> Export Excel
          </Button>
          <Button onClick={() => { setEditing(null); setModalOpen(true); }}>
            <Plus className="h-4 w-4" /> New Product
          </Button>
        </div>
      </div>

      {importMsg && <div className="rounded border border-border bg-surface px-3 py-2 text-xs">{importMsg}</div>}

      <Card>
        <div className="mb-3 grid gap-3 sm:grid-cols-7">
          <div className="sm:col-span-2">
            <Input label="Fast Search (code or name)" placeholder="Instant search…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <PartySearchSelect
            label="Party"
            value={partyId}
            onChange={(id) => setPartyId(id)}
            options={ledgers.filter((l) => l.isActive)}
            allLabel="All Parties"
          />
          <Select id="filter-group" label="Group" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">All Groups</option>
            {groupsQuery.data?.items.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </Select>
          <Select id="filter-unit" label="Unit" value={unitId} onChange={(e) => setUnitId(e.target.value)}>
            <option value="">All Units</option>
            {unitsQuery.data?.items.map((u) => <option key={u.id} value={u.id}>{u.code}</option>)}
          </Select>
          <Select id="filter-gst" label="GST %" value={gstPercent} onChange={(e) => setGstPercent(e.target.value)}>
            <option value="">All Rates</option>
            {ratesQuery.data?.items.map((r) => <option key={r.id} value={r.percent}>{r.label}</option>)}
          </Select>
          <Select id="filter-status" label="Status" value={active} onChange={(e) => setActive(e.target.value)}>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
            <option value="all">All</option>
          </Select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id} className="border-b border-border bg-zebra text-left text-xs font-semibold text-muted">
                  {hg.headers.map((h) => <th key={h.id} className="px-3 py-2">{flexRender(h.column.columnDef.header, h.getContext())}</th>)}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => {
                    setEditing(row.original);
                    setModalOpen(true);
                  }}
                  className="cursor-pointer border-b border-border even:bg-zebra/40 hover:bg-zebra"
                >
                  {row.getVisibleCells().map((cell) => <td key={cell.id} className="px-3 py-2">{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}
                </tr>
              ))}
              {visible.length === 0 && (
                <tr><td colSpan={columns.length} className="px-3 py-6 text-center text-muted">No matching products.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {filtered.length > 100 && (
          <p className="mt-2 text-xs text-muted">Showing first 100 of {filtered.length} matches. Narrow your search to see more.</p>
        )}
      </Card>

      {modalOpen && (
        <ItemModal
          editing={editing}
          units={unitsQuery.data?.items ?? EMPTY_UNITS}
          groups={groupsQuery.data?.items ?? EMPTY_GROUPS}
          rates={ratesQuery.data?.items ?? EMPTY_RATES}
          onClose={() => setModalOpen(false)}
          onSaved={async () => {
            setModalOpen(false);
            await refresh();
          }}
        />
      )}
    </div>
  );
}

function ItemModal({
  editing, units, groups, rates, onClose, onSaved,
}: {
  editing: ItemDto | null; units: SimpleMasterDto[]; groups: SimpleMasterDto[]; rates: TaxRateDto[];
  onClose: () => void; onSaved: () => Promise<void>;
}) {
  const [err, setErr] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const [code, setCode] = React.useState(editing?.code ?? '');
  const [name, setName] = React.useState(editing?.name ?? '');
  const [printName, setPrintName] = React.useState(editing?.printName ?? '');
  const [itemType, setItemType] = React.useState<'FINISHED' | 'RAW' | 'TRADING'>(editing?.itemType ?? 'FINISHED');
  const [groupId, setGroupId] = React.useState(editing?.groupId ?? '');
  const [unitId, setUnitId] = React.useState(editing?.unitId ?? units[0]?.id ?? '');
  const [hsn, setHsn] = React.useState(editing?.hsn ?? '');
  const [gstPercent, setGstPercent] = React.useState(editing?.gstPercent ?? '18.00');
  const [packing, setPacking] = React.useState(editing?.packing ?? '');
  const [purchaseRate, setPurchaseRate] = React.useState(editing?.purchaseRate ?? '0');
  const [costRate, setCostRate] = React.useState(editing?.costRate ?? '0');
  const [saleRate, setSaleRate] = React.useState(editing?.saleRate ?? '0');
  const [mrp, setMrp] = React.useState(editing?.mrp ?? '0');
  const [minStock, setMinStock] = React.useState(editing ? String(Math.round(Number(editing.minStock))) : '0');
  const [openingStock, setOpeningStock] = React.useState(editing ? String(Math.round(Number(editing.openingStock))) : '0');

  React.useEffect(() => {
    if (!unitId && units[0]?.id) setUnitId(units[0].id);
  }, [unitId, units]);

  React.useEffect(() => {
    if (!editing && !code) {
      void apiFetch<{ code: string }>('/items/next-code')
        .then((r) => setCode((prev) => prev || r.code))
        .catch(() => null);
    }
  }, [editing, code]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    const parsed = itemInputSchema.safeParse({
      code,
      name,
      printName: printName || undefined,
      itemType,
      unitId,
      groupId: groupId || undefined,
      hsn,
      gstPercent,
      purchaseRate: purchaseRate || '0',
      costRate: costRate || '0',
      saleRate: saleRate || '0',
      mrp: mrp || '0',
      minStock: minStock || '0',
      packing: packing || undefined,
      isActive: editing?.isActive ?? true,
      openingStock: openingStock || '0',
    });
    if (!parsed.success) {
      setErr(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
      return;
    }
    setSaving(true);
    try {
      await apiFetch(editing ? `/items/${editing.id}` : '/items', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(parsed.data),
      });
      await onSaved();
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open wide title={editing ? `Edit Product: ${editing.code}` : 'New Product'} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-3">
        {err && <div className="rounded bg-danger/10 px-3 py-2 text-xs text-danger">{err}</div>}

        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="Product Code" value={code} onChange={(e) => setCode(e.target.value)} required autoFocus />
          <div className="sm:col-span-2">
            <Input label="Product Name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="Print Name (optional)" value={printName} onChange={(e) => setPrintName(e.target.value)} />
          <Select label="Product Type" value={itemType} onChange={(e) => setItemType(e.target.value as 'FINISHED' | 'RAW' | 'TRADING')}>
            <option value="FINISHED">Finished Goods</option>
            <option value="RAW">Raw Material</option>
            <option value="TRADING">Trading Goods</option>
          </Select>
          <Select label="Group" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">— None —</option>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </Select>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Select label="Unit" value={unitId} onChange={(e) => setUnitId(e.target.value)} required>
            {units.map((u) => <option key={u.id} value={u.id}>{u.code} — {u.name}</option>)}
          </Select>
          <Input label="HSN / SAC" value={hsn} onChange={(e) => setHsn(e.target.value)} required placeholder="e.g. 87141090" />
          <Select label="GST %" value={gstPercent} onChange={(e) => setGstPercent(e.target.value)}>
            {rates.filter((r) => r.isActive).map((r) => <option key={r.id} value={r.percent}>{r.label}</option>)}
          </Select>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="Purchase Rate" value={purchaseRate} onChange={(e) => setPurchaseRate(e.target.value)} />
          <Input label="Cost Rate" value={costRate} onChange={(e) => setCostRate(e.target.value)} />
          <Input label="Sale Rate" value={saleRate} onChange={(e) => setSaleRate(e.target.value)} />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="MRP" value={mrp} onChange={(e) => setMrp(e.target.value)} />
          <Input
            label="Min Stock"
            type="number"
            step="1"
            min="0"
            inputMode="numeric"
            value={minStock}
            onChange={(e) => setMinStock(e.target.value.replace(/\D/g, ''))}
          />
          <Input
            label="Opening Stock (current FY)"
            type="number"
            step="1"
            min="0"
            inputMode="numeric"
            value={openingStock}
            onChange={(e) => setOpeningStock(e.target.value.replace(/\D/g, ''))}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input label="Packing" value={packing} onChange={(e) => setPacking(e.target.value)} />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save Product'}</Button>
        </div>
      </form>
    </Modal>
  );
}
