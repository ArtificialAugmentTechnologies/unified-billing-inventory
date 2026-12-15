import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { deriveRegion, formatINR, ledgerInputSchema } from '@ubi/shared';
import type { LedgerInput } from '@ubi/shared';
import { Download, Plus, Upload } from 'lucide-react';
import { apiDownload, apiFetch } from '../lib/api';
import { syncLedgersCache } from '../lib/cache';
import type { LedgerDto, MeDto } from '../lib/types';
import { Badge, Button, Card, Input, Modal, Select } from '../components/ui';

const col = createColumnHelper<LedgerDto>();

export function LedgersPage() {
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [active, setActive] = React.useState('true');
  const [editing, setEditing] = React.useState<LedgerDto | null>(null);
  const [modalOpen, setModalOpen] = React.useState(() => sp.get('new') === '1');
  const [importMsg, setImportMsg] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const me = qc.getQueryData<MeDto>(['me']);

  const listQuery = useQuery({
    queryKey: ['ledgers', q, category, active],
    queryFn: () => {
      const p = new URLSearchParams({ pageSize: '100', active });
      if (q.trim()) p.set('q', q.trim());
      if (category) p.set('category', category);
      return apiFetch<{ items: LedgerDto[]; total: number }>(`/ledgers?${p}`);
    },
  });

  const statesQuery = useQuery({
    queryKey: ['states'],
    queryFn: () => apiFetch<{ items: { code: string; name: string }[] }>('/states'),
  });

  React.useEffect(() => {
    if (sp.get('new') === '1') {
      setEditing(null);
      setModalOpen(true);
      setSp({}, { replace: true });
    }
  }, [sp, setSp]);

  async function refresh() {
    await qc.invalidateQueries({ queryKey: ['ledgers'] });
    if (me?.selectedCompany) void syncLedgersCache(me.selectedCompany);
  }

  async function toggleActive(l: LedgerDto) {
    await apiFetch(`/ledgers/${l.id}/${l.isActive ? 'deactivate' : 'activate'}`, { method: 'POST' });
    await refresh();
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const r = await apiFetch<{ created: number; skipped: number; errors: { row: number; message: string }[]; warnings: string[] }>(
        '/ledgers/import',
        { method: 'POST', body: fd },
      );
      setImportMsg(
        `Imported: ${r.created} created, ${r.skipped} skipped, ${r.errors.length} errors.` +
          (r.errors[0] ? ` First error (row ${r.errors[0].row}): ${r.errors[0].message}` : ''),
      );
      await refresh();
    } catch (ex) {
      setImportMsg(ex instanceof Error ? ex.message : 'Import failed');
    } finally {
      e.target.value = '';
    }
  }

  const columns = React.useMemo(
    () => [
      col.accessor('name', {
        header: 'Ledger Name',
        cell: (info) => (
          <div>
            <div className="font-semibold text-ink">{info.getValue()}</div>
            <div className="text-xs text-muted">{info.row.original.city ?? info.row.original.addressLine1}</div>
          </div>
        ),
      }),
      col.accessor('category', {
        header: 'Type',
        cell: (i) => <Badge tone={i.getValue() === 'BUYER' ? 'info' : 'neutral'}>{i.getValue()}</Badge>,
      }),
      col.accessor('region', {
        header: 'Region',
        cell: (i) => {
          const v = i.getValue();
          return <Badge tone={v === 'PRIMARY' ? 'success' : v === 'SECONDARY' ? 'warning' : 'info'}>{v}</Badge>;
        },
      }),
      col.accessor('gstin', { header: 'GSTIN', cell: (i) => <span className="font-mono text-xs">{i.getValue() || '—'}</span> }),
      col.accessor('mobile', { header: 'Mobile', cell: (i) => <span className="tabular-nums">{i.getValue()}</span> }),
      col.accessor('openingBalance', {
        header: 'Opening Bal',
        cell: (i) => {
          const ob = i.getValue();
          return (
            <span className="tabular-nums font-medium">
              ₹ {formatINR(ob.amount)} {ob.type}
            </span>
          );
        },
      }),
      col.display({
        id: 'actions',
        header: '',
        cell: ({ row }) => {
          const l = row.original;
          return (
            <div className="flex justify-end gap-1.5">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setEditing(l);
                  setModalOpen(true);
                }}
              >
                Edit
              </Button>
              <Button size="sm" variant="ghost" onClick={() => toggleActive(l)}>
                {l.isActive ? 'Deactivate' : 'Activate'}
              </Button>
            </div>
          );
        },
      }),
    ],
    [],
  );

  const table = useReactTable({
    data: listQuery.data?.items ?? [],
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-ink">Ledgers (Parties)</h1>
          <p className="text-xs text-muted">
            {listQuery.data ? `${listQuery.data.total} ledger(s)` : 'Loading…'} · Names auto-converted to CAPITALS
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={handleImport} />
          <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" /> Import Excel
          </Button>
          <Button variant="secondary" size="sm" onClick={() => apiDownload('/ledgers/export', 'ledgers.xlsx')}>
            <Download className="h-3.5 w-3.5" /> Export Excel
          </Button>
          <Button
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> New Ledger
          </Button>
        </div>
      </div>

      {importMsg && (
        <div className="rounded-md border border-border bg-surface px-3 py-2 text-xs text-ink">{importMsg}</div>
      )}

      <Card>
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <div className="min-w-64 flex-1">
            <Input
              label="Search (name, city, mobile, GSTIN)"
              placeholder="Type any part of name…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All</option>
            <option value="BUYER">Buyer</option>
            <option value="SELLER">Seller</option>
          </Select>
          <Select label="Status" value={active} onChange={(e) => setActive(e.target.value)}>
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
                  {hg.headers.map((h) => (
                    <th key={h.id} className="px-3 py-2">
                      {flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="border-b border-border even:bg-zebra/40 hover:bg-zebra">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-3 py-2">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
              {table.getRowModel().rows.length === 0 && (
                <tr>
                  <td colSpan={columns.length} className="px-3 py-6 text-center text-sm text-muted">
                    {listQuery.isLoading ? 'Loading…' : 'No ledgers found.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <LedgerModal
        open={modalOpen}
        editing={editing}
        states={statesQuery.data?.items ?? []}
        onClose={() => setModalOpen(false)}
        onSaved={async () => {
          setModalOpen(false);
          await refresh();
        }}
      />
    </div>
  );
}

function LedgerModal({
  open,
  editing,
  states,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: LedgerDto | null;
  states: { code: string; name: string }[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [err, setErr] = React.useState<string | null>(null);
  const [warnings, setWarnings] = React.useState<string[]>([]);
  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<LedgerInput>({
    resolver: zodResolver(ledgerInputSchema),
  });

  React.useEffect(() => {
    if (!open) return;
    setErr(null);
    setWarnings([]);
    reset(
      editing
        ? {
            name: editing.name,
            category: editing.category,
            addressLine1: editing.addressLine1,
            addressLine2: editing.addressLine2 ?? '',
            addressLine3: editing.addressLine3 ?? '',
            addressLine4: editing.addressLine4 ?? '',
            city: editing.city ?? '',
            pin: editing.pin ?? '',
            stateCode: editing.stateCode ?? '33',
            country: editing.country,
            gstin: editing.gstin ?? '',
            mobile: editing.mobile,
            whatsappNumber: editing.whatsappNumber ?? '',
            whatsappConsent: editing.whatsappConsent,
            doNotRemind: editing.doNotRemind,
            preferredLanguage: editing.preferredLanguage,
            email: editing.email ?? '',
            creditDays: editing.creditDays,
            creditLimit: editing.creditLimit ?? '',
            openingBalance: editing.openingBalance,
          }
        : {
            name: '',
            category: 'BUYER',
            addressLine1: '',
            country: 'India',
            stateCode: '33',
            mobile: '',
            whatsappConsent: false,
            doNotRemind: false,
            preferredLanguage: 'EN',
            openingBalance: { amount: '0', type: 'DR' },
          },
    );
  }, [open, editing, reset]);

  const country = watch('country') ?? 'India';
  const stateCode = watch('stateCode');
  const previewRegion = deriveRegion(country, stateCode);

  async function onSubmit(data: LedgerInput) {
    setErr(null);
    try {
      const res = await apiFetch<{ warnings?: string[] }>(
        editing ? `/ledgers/${editing.id}` : '/ledgers',
        { method: editing ? 'PUT' : 'POST', body: JSON.stringify(data) },
      );
      if (res.warnings?.length) {
        setWarnings(res.warnings);
      }
      await onSaved();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Save failed');
    }
  }

  return (
    <Modal open={open} wide title={editing ? `Edit Ledger: ${editing.name}` : 'Create Ledger'} onClose={onClose}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
        {err && <div className="rounded bg-danger/10 px-3 py-2 text-xs text-danger">{err}</div>}
        {warnings.map((w) => (
          <div key={w} className="rounded bg-warning/15 px-3 py-2 text-xs text-warning">{w}</div>
        ))}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Input
              label="Ledger Name (auto CAPITALS)"
              error={errors.name?.message}
              className="uppercase"
              autoFocus
              {...register('name', {
                onChange: (e) => {
                  e.target.value = String(e.target.value).toUpperCase();
                },
              })}
            />
          </div>
          <Select label="Category" error={errors.category?.message} {...register('category')}>
            <option value="BUYER">Buyer</option>
            <option value="SELLER">Seller</option>
          </Select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Address Line 1" error={errors.addressLine1?.message} {...register('addressLine1')} />
          <Input label="Address Line 2" {...register('addressLine2')} />
          <Input label="Address Line 3" {...register('addressLine3')} />
          <Input label="Address Line 4" {...register('addressLine4')} />
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <Input label="City / District" {...register('city')} />
          <Input label="PIN (6 digits)" error={errors.pin?.message} {...register('pin')} />
          <Input label="Country" error={errors.country?.message} {...register('country')} />
          <Select label="State (India)" disabled={country.trim().toUpperCase() !== 'INDIA'} {...register('stateCode')}>
            <option value="">— Select —</option>
            {states.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name} ({s.code})
              </option>
            ))}
          </Select>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted">
          <span>Order Region Flag (auto):</span>
          <Badge tone={previewRegion === 'PRIMARY' ? 'success' : previewRegion === 'SECONDARY' ? 'warning' : 'info'}>
            {previewRegion}
          </Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="GSTIN (or URD / blank)"
            error={errors.gstin?.message}
            className="uppercase"
            {...register('gstin')}
          />
          <Input label="Mobile / Phone" error={errors.mobile?.message} {...register('mobile')} />
          <Input label="Email" type="email" error={errors.email?.message} {...register('email')} />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="WhatsApp (+91…)"
            error={errors.whatsappNumber?.message}
            placeholder="+919876543210"
            {...register('whatsappNumber')}
          />
          <Select label="Preferred Language" {...register('preferredLanguage')}>
            <option value="EN">English</option>
            <option value="TA">Tamil</option>
          </Select>
          <div className="flex flex-col justify-end gap-1.5 text-xs">
            <label className="flex items-center gap-2">
              <input type="checkbox" {...register('whatsappConsent')} /> WhatsApp consent
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" {...register('doNotRemind')} /> Do not remind
            </label>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <Input label="Credit Days" type="number" {...register('creditDays', { setValueAs: (v) => (v === '' ? undefined : Number(v)) })} />
          <Input label="Credit Limit" {...register('creditLimit')} />
          <Input label="Opening Balance" error={errors.openingBalance?.amount?.message} {...register('openingBalance.amount')} />
          <Select label="Dr / Cr" {...register('openingBalance.type')}>
            <option value="DR">DR</option>
            <option value="CR">CR</option>
          </Select>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : 'Save Ledger'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
