import React from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { deriveRegion, formatDate, formatINR, ledgerInputSchema } from '@ubi/shared';
import type { LedgerInput } from '@ubi/shared';
import { ArrowLeft, Download, Pencil, Plus, Printer, Upload } from 'lucide-react';
import { apiDownload, apiFetch } from '../lib/api';
import { subscribeSnapshotRefresh, syncLedgersCache } from '../lib/cache';
import { COUNTRIES } from '../lib/countries';
import type { LedgerDto, MeDto } from '../lib/types';
import { Badge, Button, Card, Input, Modal, PartySearchSelect, Select, ShortcutBadge } from '../components/ui';

const col = createColumnHelper<LedgerDto>();

export function LedgersPage({ initialNew = false }: { initialNew?: boolean }) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = React.useState('');
  const [partyFilter, setPartyFilter] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [active, setActive] = React.useState('true');
  const [editing, setEditing] = React.useState<LedgerDto | null>(null);
  const [modalOpen, setModalOpen] = React.useState(() => initialNew || sp.get('new') === '1');
  const [importMsg, setImportMsg] = React.useState<string | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (initialNew) {
      setEditing(null);
      setModalOpen(true);
    }
  }, [initialNew]);

  const me = qc.getQueryData<MeDto>(['me']);

  const listQuery = useQuery({
    queryKey: ['ledgers', q, category, active],
    queryFn: () => {
      const p = new URLSearchParams({ pageSize: '100', active });
      if (q.trim()) p.set('q', q.trim());
      if (category) p.set('category', category);
      return apiFetch<{ items: LedgerDto[]; total: number }>(`/ledgers?${p}`);
    },
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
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

  React.useEffect(() => {
    return subscribeSnapshotRefresh(() => {
      void qc.invalidateQueries({ queryKey: ['ledgers'] });
    });
  }, [qc]);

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
            <div className="font-semibold text-accent-text hover:underline">{info.getValue()}</div>
            <div className="text-xs text-muted">{info.row.original.city ?? info.row.original.addressLine1}</div>
          </div>
        ),
      }),
      col.accessor('category', {
        header: 'Category',
        cell: (i) => {
          const cat = i.getValue();
          return (
            <Badge tone={cat === 'BUYER' ? 'info' : cat === 'BOTH' ? 'warning' : 'neutral'}>
              {cat === 'BUYER' ? 'Customer' : cat === 'SELLER' ? 'Seller' : 'Customer & Seller'}
            </Badge>
          );
        },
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
      col.display({
        id: 'balance',
        header: 'Current Bal',
        cell: ({ row }) => {
          const l = row.original;
          const bal = l.currentBalance ?? l.openingBalance;
          const ob = l.openingBalance;
          const hasOpening = Number(ob.amount) > 0;
          return (
            <div>
              <span className="tabular-nums font-semibold">
                ₹ {formatINR(bal.amount)} {bal.type}
              </span>
              {hasOpening && (
                <div className="text-[11px] tabular-nums text-muted">
                  Opening: ₹ {formatINR(ob.amount)} {ob.type}
                </div>
              )}
            </div>
          );
        },
      }),
      col.display({
        id: 'purchaseAction',
        header: '',
        cell: ({ row }) => {
          const l = row.original;
          return (
            <div className="flex justify-start" onClick={(e) => e.stopPropagation()}>
              {(l.category === 'SELLER' || l.category === 'BOTH') && (
                <Link to={`/purchases?new=1&partyId=${l.id}`}>
                  <Button size="sm" variant="primary" className="whitespace-nowrap">
                    Purchase / Add Products
                  </Button>
                </Link>
              )}
            </div>
          );
        },
      }),
      col.display({
        id: 'actions',
        header: 'Actions',
        cell: ({ row }) => {
          const l = row.original;
          return (
            <div className="flex justify-start gap-1.5" onClick={(e) => e.stopPropagation()}>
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
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink">Ledgers (Parties)</h1>
            <ShortcutBadge keys="Alt + 6" />
          </div>
          <p className="text-xs text-muted">
            {listQuery.data ? `${listQuery.data.total} ledger(s)` : 'Loading…'}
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
          <PartySearchSelect
            label="Party"
            value={partyFilter}
            onChange={(id, opt) => {
              setPartyFilter(id);
              setQ(opt?.name ?? '');
            }}
            options={listQuery.data?.items ?? []}
            allLabel="All Parties"
            className="min-w-48"
          />
          <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All</option>
            <option value="BUYER">Customer (Buyer)</option>
            <option value="SELLER">Seller (Supplier)</option>
            <option value="BOTH">Both (Customer &amp; Seller)</option>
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
                <tr
                  key={row.id}
                  onClick={() => nav(`/ledgers/${row.original.id}`)}
                  className="cursor-pointer border-b border-border even:bg-zebra/40 hover:bg-zebra"
                >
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
        onClose={() => {
          setModalOpen(false);
          if (initialNew) nav('/ledgers', { replace: true });
        }}
        onSaved={async () => {
          setModalOpen(false);
          await refresh();
          if (initialNew) nav('/ledgers', { replace: true });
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
  const { t } = useTranslation();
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
            city: editing.city ?? '',
            pin: editing.pin ?? '',
            stateCode: editing.stateCode ?? (editing.country.trim().toUpperCase() === 'INDIA' ? '33' : ''),
            country: editing.country,
            gstin: editing.gstin ?? '',
            mobile: editing.mobile,
            whatsappNumber: editing.whatsappNumber ?? '',
            whatsappConsent: editing.whatsappConsent,
            doNotRemind: editing.doNotRemind,
            email: editing.email ?? '',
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
            <option value="BUYER">Customer (Buyer)</option>
            <option value="SELLER">Seller (Supplier)</option>
            <option value="BOTH">Both (Customer &amp; Seller)</option>
          </Select>
        </div>

        <div>
          <Input label={t('ledger.address')} error={errors.addressLine1?.message} {...register('addressLine1')} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Input label={t('ledger.city')} {...register('city')} />
          <Input
            label={country.trim().toUpperCase() === 'INDIA' ? `${t('ledger.pincode')} (6 digits)` : t('ledger.pincode')}
            error={errors.pin?.message}
            {...register('pin')}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {country.trim().toUpperCase() === 'INDIA' ? (
            <Select label={t('ledger.state')} error={errors.stateCode?.message} {...register('stateCode')}>
              <option value="">— Select —</option>
              {states.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code})
                </option>
              ))}
            </Select>
          ) : (
            <Input label={t('ledger.state')} error={errors.stateCode?.message} {...register('stateCode')} />
          )}
          <Select label={t('ledger.country')} error={errors.country?.message} {...register('country')}>
            {COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {c}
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

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="WhatsApp (+91…)"
            error={errors.whatsappNumber?.message}
            placeholder="+919876543210"
            {...register('whatsappNumber')}
          />
          <div className="flex flex-col justify-end gap-1.5 text-xs">
            <label className="flex items-center gap-2">
              <input type="checkbox" {...register('whatsappConsent')} /> WhatsApp consent
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" {...register('doNotRemind')} /> Do not remind
            </label>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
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

interface LedgerActivityDto {
  ledger: LedgerDto;
  bills: {
    id: string;
    docType: string;
    billNumber: string;
    date: string;
    total: string;
    pendingAmount: string;
    paymentStatus: 'OUTSTANDING' | 'PAID';
    itemSummary: string;
  }[];
  itemsSummary: {
    itemId: string;
    code: string;
    name: string;
    unit: string;
    direction: 'SALE' | 'PURCHASE';
    totalQty: string;
    lastRate: string;
    totalAmount: string;
    billCount: number;
    latestBillId?: string;
    latestDocType?: string;
  }[];
}

const PURCHASE_TYPES = new Set(['PURCHASE', 'PURCHASE_RETURN', 'PURCHASE_ORDER', 'INWARD']);

export function LedgerActivityPage() {
  const { id } = useParams<{ id: string }>();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [editOpen, setEditOpen] = React.useState(false);
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [activeTab, setActiveTab] = React.useState<'all' | 'items' | 'bills'>('all');

  const activityQuery = useQuery({
    queryKey: ['ledger-activity', id, fromDate, toDate],
    queryFn: () => {
      const params = new URLSearchParams();
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      const qs = params.toString();
      return apiFetch<LedgerActivityDto>(`/ledgers/${id}/activity${qs ? `?${qs}` : ''}`);
    },
    enabled: Boolean(id),
  });

  const statesQuery = useQuery({
    queryKey: ['states'],
    queryFn: () => apiFetch<{ items: { code: string; name: string }[] }>('/masters/states'),
  });

  const ledger = activityQuery.data?.ledger;
  const bills = activityQuery.data?.bills ?? [];
  const itemsSummary = activityQuery.data?.itemsSummary ?? [];

  if (activityQuery.isLoading) {
    return (
      <Card>
        <div className="p-6 text-sm text-muted">Loading party activity…</div>
      </Card>
    );
  }

  if (!ledger) {
    return (
      <Card>
        <div className="flex flex-col items-start gap-3 p-6">
          <div className="text-sm font-semibold text-danger">Ledger not found.</div>
          <Button variant="secondary" size="sm" onClick={() => nav('/ledgers')}>
            <ArrowLeft className="h-4 w-4" /> Back to Ledgers
          </Button>
        </div>
      </Card>
    );
  }

  const paidCount = bills.filter((b) => b.paymentStatus === 'PAID').length;
  const pendingCount = bills.length - paidCount;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" onClick={() => nav('/ledgers')}>
            <ArrowLeft className="h-4 w-4" /> Ledgers
          </Button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold text-ink">{ledger.name}</h1>
              <Badge tone={ledger.category === 'BUYER' ? 'info' : ledger.category === 'BOTH' ? 'warning' : 'neutral'}>
                {ledger.category === 'BUYER' ? 'Customer' : ledger.category === 'SELLER' ? 'Seller' : 'Customer & Seller'}
              </Badge>
              <Badge tone={ledger.region === 'PRIMARY' ? 'success' : ledger.region === 'SECONDARY' ? 'warning' : 'info'}>
                {ledger.region}
              </Badge>
            </div>
            <p className="text-xs text-muted">
              {ledger.addressLine1}
              {ledger.city ? `, ${ledger.city}` : ''}
              {ledger.pin ? ` - ${ledger.pin}` : ''} · {ledger.country}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={async () => {
              const params = new URLSearchParams();
              if (fromDate) params.set('from', fromDate);
              if (toDate) params.set('to', toDate);
              const qs = params.toString();
              const res = await fetch(`/api/v1/ledgers/${id}/statement-pdf${qs ? `?${qs}` : ''}`, {
                credentials: 'include',
              });
              const blob = await res.blob();
              window.open(URL.createObjectURL(blob), '_blank');
            }}
          >
            <Printer className="h-4 w-4" /> Print Statement
          </Button>
          {(ledger.category === 'BUYER' || ledger.category === 'BOTH') && (
            <Link to={`/sales?new=1&partyId=${ledger.id}`}>
              <Button size="sm" variant="primary">New Sale</Button>
            </Link>
          )}
          {(ledger.category === 'SELLER' || ledger.category === 'BOTH') && (
            <Link to={`/purchases?new=1&partyId=${ledger.id}`}>
              <Button size="sm" variant={ledger.category === 'BOTH' ? 'secondary' : 'primary'}>New Purchase</Button>
            </Link>
          )}
          <Button size="sm" variant="secondary" onClick={() => setEditOpen(true)}>
            <Pencil className="h-4 w-4" /> Edit Party
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Card className="p-3">
          <div className="text-xs text-muted">GSTIN & Contact</div>
          <div className="mt-1 font-mono text-xs font-semibold text-ink">{ledger.gstin || 'Unregistered'}</div>
          <div className="mt-0.5 text-xs text-ink tabular-nums">Mob: {ledger.mobile}</div>
          {ledger.email && <div className="text-xs text-muted truncate">{ledger.email}</div>}
        </Card>
        <Card className="p-3">
          <div className="text-xs text-muted">Opening Balance</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-ink">
            ₹ {formatINR(ledger.openingBalance.amount)} {ledger.openingBalance.type}
          </div>
        </Card>
        <Card className="p-3">
          <div className="text-xs text-muted">Total Bills</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-ink">{bills.length}</div>
          <div className="text-xs text-muted">{paidCount} Paid · {pendingCount} Pending</div>
        </Card>
        <Card className="p-3">
          <div className="text-xs text-muted">Products Traded</div>
          <div className="mt-1 text-lg font-bold tabular-nums text-ink">{itemsSummary.length}</div>
          <div className="text-xs text-muted">Distinct products</div>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={activeTab === 'all' ? 'primary' : 'secondary'}
              onClick={() => setActiveTab('all')}
            >
              All ({itemsSummary.length + bills.length})
            </Button>
            <Button
              size="sm"
              variant={activeTab === 'items' ? 'primary' : 'secondary'}
              onClick={() => setActiveTab('items')}
            >
              Purchased / Sold ({itemsSummary.length})
            </Button>
            <Button
              size="sm"
              variant={activeTab === 'bills' ? 'primary' : 'secondary'}
              onClick={() => setActiveTab('bills')}
            >
              Bill Transactions ({bills.length})
            </Button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <Input label="From Date" type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
            <Input label="To Date" type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
            {(fromDate || toDate) && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </div>
      </Card>

      {(activeTab === 'all' || activeTab === 'items') && (
      <Card title="Products Purchased / Sold in Our Shop (Click any row to open latest bill)">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-zebra text-left text-xs font-semibold text-muted">
                <th className="px-3 py-2">Code</th>
                <th className="px-3 py-2">Product Name</th>
                <th className="px-3 py-2">Activity</th>
                <th className="px-3 py-2 text-left">Total Qty</th>
                <th className="px-3 py-2 text-left">Last Rate</th>
                <th className="px-3 py-2 text-left">Total Amount</th>
                <th className="px-3 py-2 text-left">Bills</th>
              </tr>
            </thead>
            <tbody>
              {itemsSummary.map((it) => (
                <tr
                  key={`${it.itemId}-${it.direction}`}
                  onClick={() => {
                    if (it.latestBillId) {
                      nav(
                        PURCHASE_TYPES.has(it.latestDocType ?? '')
                          ? `/purchases?edit=${it.latestBillId}`
                          : `/sales?edit=${it.latestBillId}`,
                      );
                    }
                  }}
                  className={`border-b border-border even:bg-zebra/40 ${it.latestBillId ? 'cursor-pointer hover:bg-zebra' : ''}`}
                >
                  <td className="px-3 py-2 font-mono text-xs">{it.code}</td>
                  <td className="px-3 py-2 font-medium text-ink">{it.name}</td>
                  <td className="px-3 py-2">
                    <Badge tone={it.direction === 'SALE' ? 'info' : 'warning'}>
                      {it.direction === 'SALE' ? 'Bought from Us (Sale)' : 'Sold to Us (Purchase)'}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-left tabular-nums">{it.totalQty} {it.unit}</td>
                  <td className="px-3 py-2 text-left tabular-nums">₹ {formatINR(it.lastRate)}</td>
                  <td className="px-3 py-2 text-left tabular-nums font-semibold">₹ {formatINR(it.totalAmount)}</td>
                  <td className="px-3 py-2 text-left tabular-nums">{it.billCount}</td>
                </tr>
              ))}
              {itemsSummary.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-sm text-muted">
                    No product transactions found for this party yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      )}

      {(activeTab === 'all' || activeTab === 'bills') && (
      <Card title="Bills & Transactions (Click any row to open)">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border bg-zebra text-left text-xs font-semibold text-muted">
                <th className="px-3 py-2">Bill No</th>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Products</th>
                <th className="px-3 py-2 text-left">Total</th>
                <th className="px-3 py-2 text-left">Pending</th>
                <th className="px-3 py-2 text-left">Status</th>
                <th className="px-3 py-2 text-left">Print</th>
              </tr>
            </thead>
            <tbody>
              {bills.map((b) => (
                <tr
                  key={b.id}
                  onClick={() => nav(PURCHASE_TYPES.has(b.docType) ? `/purchases?edit=${b.id}` : `/sales?edit=${b.id}`)}
                  className="cursor-pointer border-b border-border even:bg-zebra/40 hover:bg-zebra"
                >
                  <td className="px-3 py-2 font-mono text-xs font-semibold text-accent-text">{b.billNumber}</td>
                  <td className="px-3 py-2 tabular-nums">{formatDate(b.date)}</td>
                  <td className="px-3 py-2 text-xs">{b.docType}</td>
                  <td className="px-3 py-2 text-xs text-muted truncate max-w-[260px]">{b.itemSummary || '—'}</td>
                  <td className="px-3 py-2 text-left tabular-nums font-semibold">₹ {formatINR(b.total)}</td>
                  <td className="px-3 py-2 text-left tabular-nums">₹ {formatINR(b.pendingAmount)}</td>
                  <td className="px-3 py-2 text-left">
                    <span className={`font-bold text-xs ${b.paymentStatus === 'PAID' ? 'text-emerald-700' : 'text-danger'}`}>
                      {b.paymentStatus === 'PAID' ? 'Paid' : 'Pending'}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-left" onClick={(e) => e.stopPropagation()}>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        const res = await fetch('/api/v1/print/pdf', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          credentials: 'include',
                          body: JSON.stringify({ billIds: [b.id], paperSize: 'A4', copies: ['Original for Recipient'] }),
                        });
                        const blob = await res.blob();
                        window.open(URL.createObjectURL(blob), '_blank');
                      }}
                    >
                      <Printer className="h-3.5 w-3.5" /> Print
                    </Button>
                  </td>
                </tr>
              ))}
              {bills.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-6 text-center text-sm text-muted">
                    No bills found for this party yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
      )}

      <LedgerModal
        open={editOpen}
        editing={ledger}
        states={statesQuery.data?.items ?? []}
        onClose={() => setEditOpen(false)}
        onSaved={async () => {
          setEditOpen(false);
          await qc.invalidateQueries({ queryKey: ['ledger-activity', id] });
          await qc.invalidateQueries({ queryKey: ['ledgers'] });
        }}
      />
    </div>
  );
}
