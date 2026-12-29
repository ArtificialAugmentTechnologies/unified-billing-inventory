import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Decimal, formatDate, formatINR } from '@ubi/shared';
import { Plus } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { getCachedItems, subscribeSnapshotRefresh, syncItemsCache } from '../lib/cache';
import type { ItemDto, MeDto } from '../lib/types';
import { Badge, Button, Card, Input, Modal, Select, ShortcutBadge } from '../components/ui';

interface StockRow {
  id: string;
  code: string;
  name: string;
  unit: string;
  group: string | null;
  itemType: string;
  qty: string;
  minStock: string;
  isLow: boolean;
  value: string;
}

export function InventoryPage() {
  const qc = useQueryClient();
  const [sp] = useSearchParams();
  const [q, setQ] = React.useState('');
  const [lowOnly, setLowOnly] = React.useState(() => sp.get('low') === '1');
  const [ledgerItemId, setLedgerItemId] = React.useState<string | null>(null);
  const [adjOpen, setAdjOpen] = React.useState(false);
  const [adjMode, setAdjMode] = React.useState<'ADD' | 'DEDUCT'>('ADD');
  const [adjItemId, setAdjItemId] = React.useState('');
  const [adjQty, setAdjQty] = React.useState('');
  const [adjNote, setAdjNote] = React.useState('');
  const [adjErr, setAdjErr] = React.useState<string | null>(null);
  const [editTarget, setEditTarget] = React.useState<StockRow | null>(null);
  const [newStockQty, setNewStockQty] = React.useState('');
  const [editReason, setEditReason] = React.useState('Physical stock count update');
  const [inlineAdjOpen, setInlineAdjOpen] = React.useState(false);
  const [inlineAdjMode, setInlineAdjMode] = React.useState<'ADD' | 'DEDUCT'>('ADD');
  const [inlineAdjQty, setInlineAdjQty] = React.useState('');
  const [inlineAdjNote, setInlineAdjNote] = React.useState('New stock added');
  const [inlineAdjErr, setInlineAdjErr] = React.useState<string | null>(null);
  const [inlineAdjSaving, setInlineAdjSaving] = React.useState(false);

  React.useEffect(() => {
    return subscribeSnapshotRefresh(() => {
      void qc.invalidateQueries({ queryKey: ['stock-summary'] });
      void qc.invalidateQueries({ queryKey: ['item-stock-ledger'] });
    });
  }, [qc]);

  const stockQ = useQuery({
    queryKey: ['stock-summary', q, lowOnly],
    queryFn: () => apiFetch<{ items: StockRow[] }>(`/stock/summary?lowOnly=${lowOnly}${q ? `&q=${encodeURIComponent(q)}` : ''}`),
    refetchInterval: 15_000,
    refetchIntervalInBackground: false,
  });

  const itemLedgerQ = useQuery({
    queryKey: ['item-stock-ledger', ledgerItemId],
    queryFn: () =>
      apiFetch<{
        item: { code: string; name: string; unit: string };
        rows: { id: string; date: string; sourceType: string; qty: string; rate: string; balance: string; note: string | null }[];
        currentStock: string;
      }>(`/stock/items/${ledgerItemId}/ledger`),
    enabled: !!ledgerItemId,
  });

  async function submitInlineAdj(e: React.FormEvent) {
    e.preventDefault();
    if (!ledgerItemId) return;
    setInlineAdjErr(null);
    const absNum = Math.abs(Math.round(Number(inlineAdjQty.trim())));
    if (!absNum || Number.isNaN(absNum)) {
      setInlineAdjErr('Enter a valid whole number quantity');
      return;
    }
    setInlineAdjSaving(true);
    try {
      const signed = inlineAdjMode === 'DEDUCT' ? `-${absNum}` : `${absNum}`;
      await apiFetch('/stock/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          itemId: ledgerItemId,
          date: new Date().toISOString().slice(0, 10),
          qty: signed,
          note: inlineAdjNote.trim() || (inlineAdjMode === 'ADD' ? 'New stock added' : 'Stock deducted'),
        }),
      });
      setInlineAdjQty('');
      setInlineAdjOpen(false);
      await qc.invalidateQueries({ queryKey: ['item-stock-ledger', ledgerItemId] });
      await qc.invalidateQueries({ queryKey: ['stock-summary'] });
      await qc.invalidateQueries({ queryKey: ['dashboard-tiles'] });
    } catch (ex) {
      setInlineAdjErr(ex instanceof Error ? ex.message : 'Failed to save stock');
    } finally {
      setInlineAdjSaving(false);
    }
  }

  async function submitEditStock(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    const wholeTarget = Math.round(Number(newStockQty || '0'));
    const diff = new Decimal(wholeTarget).minus(editTarget.qty);
    if (diff.isZero()) {
      setEditTarget(null);
      return;
    }
    await apiFetch('/stock/adjustments', {
      method: 'POST',
      body: JSON.stringify({
        itemId: editTarget.id,
        date: new Date().toISOString().slice(0, 10),
        qty: diff.toFixed(0),
        note: editReason || 'Stock edit',
      }),
    });
    setEditTarget(null);
    await qc.invalidateQueries({ queryKey: ['stock-summary'] });
    await qc.invalidateQueries({ queryKey: ['dashboard-tiles'] });
  }

  async function submitAdj(e: React.FormEvent) {
    e.preventDefault();
    setAdjErr(null);
    try {
      const raw = adjQty.trim().replace(/^\+/, '');
      const absNum = Math.abs(Math.round(Number(raw)));
      if (!absNum || Number.isNaN(absNum)) {
        setAdjErr('Enter a valid whole number quantity');
        return;
      }
      const signed = adjMode === 'DEDUCT' || raw.startsWith('-') ? `-${absNum}` : `${absNum}`;
      await apiFetch('/stock/adjustments', {
        method: 'POST',
        body: JSON.stringify({
          itemId: adjItemId,
          date: new Date().toISOString().slice(0, 10),
          qty: signed,
          note: adjNote || (adjMode === 'ADD' ? 'New stock added' : 'Stock deducted'),
        }),
      });
      setAdjOpen(false);
      setAdjQty('');
      setAdjNote('');
      await qc.invalidateQueries({ queryKey: ['stock-summary'] });
      await qc.invalidateQueries({ queryKey: ['dashboard-tiles'] });
    } catch (ex) {
      setAdjErr(ex instanceof Error ? ex.message : 'Failed to save stock adjustment');
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink">Inventory &amp; Stock Ledger</h1>
            <ShortcutBadge keys="Alt + 3" />
          </div>
          <p className="text-xs text-muted">Movement-based stock — reconciles across sales, purchases, adjustments &amp; production</p>
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => {
              setAdjMode('ADD');
              setAdjErr(null);
              setAdjNote('New stock added');
              setAdjOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add New Stock
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setAdjMode('DEDUCT');
              setAdjErr(null);
              setAdjNote('');
              setAdjOpen(true);
            }}
          >
            Stock Adjustment
          </Button>
        </div>
      </div>

      <Card>
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-56">
            <Input label="Search Product" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code or name…" />
          </div>
          <label className="flex items-center gap-2 pb-2 text-xs font-medium">
            <input type="checkbox" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} /> Low Stock Only
          </label>
        </div>

        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-border bg-zebra text-left text-xs font-semibold text-muted">
              <th className="px-3 py-2">Code</th>
              <th className="px-3 py-2">Product</th>
              <th className="px-3 py-2">Type</th>
              <th className="px-3 py-2 text-left">Stock</th>
              <th className="px-3 py-2 text-left">Min</th>
              <th className="px-3 py-2 text-left">Value</th>
              <th className="px-3 py-2 text-left">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(stockQ.data?.items ?? []).map((r) => (
              <tr
                key={r.id}
                onClick={() => {
                  setInlineAdjOpen(false);
                  setInlineAdjQty('');
                  setInlineAdjErr(null);
                  setLedgerItemId(r.id);
                }}
                className="cursor-pointer border-b border-border hover:bg-zebra"
              >
                <td className="px-3 py-2 font-mono text-xs font-semibold">{r.code}</td>
                <td className="px-3 py-2 font-medium">{r.name}</td>
                <td className="px-3 py-2"><Badge>{r.itemType}</Badge></td>
                <td className="px-3 py-2 text-left tabular-nums font-semibold">
                  <span className={r.isLow ? 'text-danger' : 'text-ink'}>{Math.round(Number(r.qty))} {r.unit}</span>
                </td>
                <td className="px-3 py-2 text-left tabular-nums text-xs text-muted">{Math.round(Number(r.minStock))}</td>
                <td className="px-3 py-2 text-left tabular-nums">₹ {formatINR(r.value)}</td>
                <td className="px-3 py-2 text-left" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-start gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setEditTarget(r);
                        setNewStockQty(String(Math.round(Number(r.qty))));
                        setEditReason('Physical stock count update');
                      }}
                    >
                      Edit Stock
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setInlineAdjOpen(false);
                        setInlineAdjQty('');
                        setInlineAdjErr(null);
                        setLedgerItemId(r.id);
                      }}
                    >
                      View Ledger
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Modal open={!!ledgerItemId} wide title={`Product Stock Details: ${itemLedgerQ.data?.item.name ?? ''}`} onClose={() => setLedgerItemId(null)}>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-zebra px-3 py-2 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span>Code: <b className="font-mono">{itemLedgerQ.data?.item.code}</b></span>
              <span>Unit: <b>{itemLedgerQ.data?.item.unit}</b></span>
              <span>Remaining Stock: <b className="text-sm text-primary tabular-nums">{Math.round(Number(itemLedgerQ.data?.currentStock ?? 0))} {itemLedgerQ.data?.item.unit}</b></span>
            </div>
            <Button
              size="sm"
              variant={inlineAdjOpen ? 'secondary' : 'primary'}
              onClick={() => {
                setInlineAdjErr(null);
                setInlineAdjMode('ADD');
                setInlineAdjNote('New stock added');
                setInlineAdjOpen((o) => !o);
              }}
            >
              {inlineAdjOpen ? 'Hide Stock Form' : '+ Add / Adjust Stock'}
            </Button>
          </div>
          {inlineAdjOpen && (
            <form onSubmit={submitInlineAdj} className="space-y-2 rounded-lg border border-border bg-zebra/50 p-3">
              {inlineAdjErr && <div className="rounded bg-danger/10 px-2.5 py-1.5 text-xs text-danger">{inlineAdjErr}</div>}
              <div className="grid gap-2 sm:grid-cols-4 items-end">
                <Select
                  label="Action"
                  value={inlineAdjMode}
                  onChange={(e) => {
                    const next = e.target.value as 'ADD' | 'DEDUCT';
                    setInlineAdjMode(next);
                    setInlineAdjNote(next === 'ADD' ? 'New stock added' : 'Stock deducted');
                  }}
                >
                  <option value="ADD">Add Stock (+)</option>
                  <option value="DEDUCT">Deduct Stock (-)</option>
                </Select>
                <Input
                  label={`Qty (${itemLedgerQ.data?.item.unit ?? ''})`}
                  type="number"
                  step="1"
                  min="1"
                  inputMode="numeric"
                  value={inlineAdjQty}
                  onChange={(e) => setInlineAdjQty(e.target.value.replace(/\D/g, ''))}
                  required
                  placeholder="e.g. 50"
                />
                <Input
                  label="Reason / Note"
                  value={inlineAdjNote}
                  onChange={(e) => setInlineAdjNote(e.target.value)}
                  required
                />
                <Button type="submit" disabled={inlineAdjSaving}>
                  {inlineAdjSaving ? 'Saving…' : inlineAdjMode === 'ADD' ? 'Add Stock' : 'Save Adjustment'}
                </Button>
              </div>
            </form>
          )}
          <div className="max-h-[60vh] overflow-y-auto rounded border border-border">
            <table className="w-full text-xs">
              <thead className="sticky top-0 bg-zebra text-left">
                <tr className="border-b border-border">
                  <th className="px-2 py-1.5">Date</th>
                  <th className="px-2 py-1.5">How Received / Issued</th>
                  <th className="px-2 py-1.5 text-left">In / Out Qty</th>
                  <th className="px-2 py-1.5 text-left">Rate</th>
                  <th className="px-2 py-1.5 text-left">Remaining</th>
                  <th className="px-2 py-1.5">Details / Bill</th>
                </tr>
              </thead>
              <tbody>
                {(itemLedgerQ.data?.rows ?? []).map((m) => (
                  <tr key={m.id} className="border-b border-border">
                    <td className="px-2 py-1.5 tabular-nums">{formatDate(m.date)}</td>
                    <td className="px-2 py-1.5"><Badge>{m.sourceType.replaceAll('_', ' ')}</Badge></td>
                    <td className={`px-2 py-1.5 text-left tabular-nums font-semibold ${Number(m.qty) < 0 ? 'text-danger' : 'text-success'}`}>
                      {Math.round(Number(m.qty)) > 0 ? `+${Math.round(Number(m.qty))}` : Math.round(Number(m.qty))}
                    </td>
                    <td className="px-2 py-1.5 text-left tabular-nums">₹ {formatINR(m.rate)}</td>
                    <td className="px-2 py-1.5 text-left tabular-nums font-semibold">{Math.round(Number(m.balance))}</td>
                    <td className="px-2 py-1.5 text-muted">{m.note ?? '—'}</td>
                  </tr>
                ))}
                {!itemLedgerQ.data?.rows.length && (
                  <tr><td colSpan={6} className="px-3 py-4 text-center text-muted">No stock movements recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </Modal>

      <Modal open={!!editTarget} title={`Edit Stock: ${editTarget?.name ?? ''}`} onClose={() => setEditTarget(null)}>
        <form onSubmit={submitEditStock} className="space-y-3">
          <div className="rounded bg-zebra px-3 py-2 text-xs text-muted">
            Current Stock: <b className="text-ink tabular-nums">{editTarget ? Math.round(Number(editTarget.qty)) : 0} {editTarget?.unit}</b>
          </div>
          <Input
            label={`New Stock Quantity (${editTarget?.unit ?? ''})`}
            type="number"
            step="1"
            inputMode="numeric"
            value={newStockQty}
            onChange={(e) => setNewStockQty(e.target.value.replace(/[^\d-]/g, ''))}
            required
            autoFocus
          />
          <Input
            label="Reason / Note"
            value={editReason}
            onChange={(e) => setEditReason(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>Cancel</Button>
            <Button type="submit">Save Stock</Button>
          </div>
        </form>
      </Modal>

      <Modal open={adjOpen} title={adjMode === 'ADD' ? 'Add New Stock' : 'Stock Adjustment'} onClose={() => setAdjOpen(false)}>
        <form onSubmit={submitAdj} className="space-y-3">
          {adjErr && <div className="rounded bg-danger/10 px-3 py-2 text-xs text-danger">{adjErr}</div>}
          <Select label="Action" value={adjMode} onChange={(e) => setAdjMode(e.target.value as 'ADD' | 'DEDUCT')}>
            <option value="ADD">Add Stock (+)</option>
            <option value="DEDUCT">Deduct Stock (-)</option>
          </Select>
          <Select label="Product" value={adjItemId} onChange={(e) => setAdjItemId(e.target.value)} required>
            <option value="">— Select Product —</option>
            {(stockQ.data?.items ?? []).map((i) => <option key={i.id} value={i.id}>{i.code} — {i.name}</option>)}
          </Select>
          <Input
            label="Quantity (Whole Number)"
            type="number"
            step="1"
            min="1"
            inputMode="numeric"
            value={adjQty}
            onChange={(e) => setAdjQty(e.target.value.replace(/\D/g, ''))}
            required
            placeholder="e.g. 80"
          />
          <Input label="Reason / Note" value={adjNote} onChange={(e) => setAdjNote(e.target.value)} required />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setAdjOpen(false)}>Cancel</Button>
            <Button type="submit">{adjMode === 'ADD' ? 'Add Stock' : 'Save Adjustment'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

interface ProductionInputDto {
  rawItemId: string;
  rawItemCode: string;
  rawItemName: string;
  unit: string;
  qtyConsumed: string;
  unitCost: string;
  lineCost: string;
}

interface ProductionDto {
  id: string;
  prodNumber: string;
  date: string;
  finishedItemId: string;
  finishedItemCode: string;
  finishedItemName: string;
  qtyProduced: string;
  unit: string;
  saleRate: string;
  totalMaterialCost: string;
  unitCostPrice: string;
  note: string | null;
  inputs: ProductionInputDto[];
}

export function ProductionPage() {
  const qc = useQueryClient();
  const me = qc.getQueryData<MeDto>(['me']);
  const company = me?.selectedCompany ?? 'ANGALAMMAN';

  const [items, setItems] = React.useState<ItemDto[]>([]);
  const [editingProdId, setEditingProdId] = React.useState<string | null>(null);
  const [editingProdNo, setEditingProdNo] = React.useState<string>('');
  const [prodDate, setProdDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [finishedId, setFinishedId] = React.useState('');
  const [qtyProduced, setQtyProduced] = React.useState('1');
  const [saleRate, setSaleRate] = React.useState('0.00');
  const [inputs, setInputs] = React.useState([{ rawItemId: '', qtyConsumed: '1', rate: '0.00' }]);
  const [note, setNote] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const [selectedProd, setSelectedProd] = React.useState<ProductionDto | null>(null);

  const listQ = useQuery({
    queryKey: ['production'],
    queryFn: () => apiFetch<{ items: ProductionDto[] }>('/production'),
  });

  React.useEffect(() => {
    void getCachedItems(company).then(setItems);
    void syncItemsCache(company).then(setItems).catch(() => null);
    return subscribeSnapshotRefresh(() => {
      void syncItemsCache(company).then(setItems).catch(() => null);
    });
  }, [company]);

  function openNewProd() {
    setEditingProdId(null);
    setEditingProdNo('');
    setProdDate(new Date().toISOString().slice(0, 10));
    setFinishedId('');
    setQtyProduced('1');
    setSaleRate('0.00');
    setInputs([{ rawItemId: '', qtyConsumed: '1', rate: '0.00' }]);
    setNote('');
    setOpen(true);
  }

  function openEditProd(p: ProductionDto) {
    setSelectedProd(null);
    setEditingProdId(p.id);
    setEditingProdNo(p.prodNumber);
    setProdDate(p.date);
    setFinishedId(p.finishedItemId);
    setQtyProduced(String(Math.round(Number(p.qtyProduced))));
    setSaleRate(p.saleRate);
    setInputs(
      p.inputs.length
        ? p.inputs.map((i) => ({ rawItemId: i.rawItemId, qtyConsumed: String(Math.round(Number(i.qtyConsumed))), rate: i.unitCost }))
        : [{ rawItemId: '', qtyConsumed: '1', rate: '0.00' }],
    );
    setNote(p.note ?? '');
    setOpen(true);
  }

  async function loadBom(itemId: string, qty: string) {
    if (!itemId) return;
    const bom = await apiFetch<{ items: { rawItemId: string; qtyPerUnit: string }[] }>(`/items/${itemId}/bom`);
    if (bom.items.length) {
      const q = new Decimal(qty || '1');
      setInputs(
        bom.items.map((b) => {
          const rawItem = items.find((x) => x.id === b.rawItemId);
          return {
            rawItemId: b.rawItemId,
            qtyConsumed: String(Math.max(1, Math.round(q.times(b.qtyPerUnit).toNumber()))),
            rate: rawItem?.purchaseRate ?? '0.00',
          };
        }),
      );
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const payload = {
      date: prodDate,
      finishedItemId: finishedId,
      qtyProduced,
      saleRate,
      note: note || undefined,
      inputs: inputs.filter((i) => i.rawItemId).map((i) => ({
        rawItemId: i.rawItemId,
        qtyConsumed: i.qtyConsumed,
        rate: i.rate,
      })),
    };
    if (editingProdId) {
      await apiFetch(`/production/${editingProdId}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await apiFetch('/production', { method: 'POST', body: JSON.stringify(payload) });
    }
    setOpen(false);
    await qc.invalidateQueries({ queryKey: ['production'] });
    await qc.invalidateQueries({ queryKey: ['stock-summary'] });
    await qc.invalidateQueries({ queryKey: ['items'] });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-ink">Production Entry</h1>
            <ShortcutBadge keys="Alt + 4" />
          </div>
          <p className="text-xs text-muted">Select finished goods produced &amp; raw materials consumed (FR-G1, FR-G2)</p>
        </div>
        <Button onClick={openNewProd}><Plus className="h-4 w-4" /> New Production</Button>
      </div>

      <Card>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-zebra text-left text-xs font-semibold text-muted">
              <th className="px-3 py-2">Prod No</th>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Finished Product</th>
              <th className="px-3 py-2 text-left">Qty Produced</th>
              <th className="px-3 py-2 text-left">Material Cost</th>
              <th className="px-3 py-2 text-left">Unit Cost</th>
              <th className="px-3 py-2 text-left">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(listQ.data?.items ?? []).map((p) => (
              <tr
                key={p.id}
                onClick={() => setSelectedProd(p)}
                className="cursor-pointer border-b border-border hover:bg-zebra"
              >
                <td className="px-3 py-2 font-mono text-xs font-semibold text-accent-text">{p.prodNumber}</td>
                <td className="px-3 py-2 text-xs tabular-nums">{formatDate(p.date)}</td>
                <td className="px-3 py-2 font-medium">{p.finishedItemName}</td>
                <td className="px-3 py-2 text-left tabular-nums font-semibold">{Math.round(Number(p.qtyProduced))} {p.unit}</td>
                <td className="px-3 py-2 text-left tabular-nums">₹ {formatINR(p.totalMaterialCost)}</td>
                <td className="px-3 py-2 text-left tabular-nums font-semibold">₹ {formatINR(p.unitCostPrice)}</td>
                <td className="px-3 py-2 text-left" onClick={(e) => e.stopPropagation()}>
                  <Button size="sm" variant="secondary" onClick={() => openEditProd(p)}>Edit</Button>
                </td>
              </tr>
            ))}
            {!listQ.data?.items.length && (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-muted">No production entries yet.</td></tr>
            )}
          </tbody>
        </table>
      </Card>

      <Modal open={!!selectedProd} wide title={`Production Details — ${selectedProd?.prodNumber ?? ''}`} onClose={() => setSelectedProd(null)}>
        {selectedProd && (
          <div className="space-y-4">
            <div className="grid gap-3 rounded-lg border border-border bg-zebra/50 p-3 text-xs sm:grid-cols-4">
              <div>
                <div className="text-muted">Date</div>
                <div className="font-semibold text-ink">{formatDate(selectedProd.date)}</div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-muted">Finished Product</div>
                <div className="font-semibold text-ink">{selectedProd.finishedItemCode} — {selectedProd.finishedItemName}</div>
              </div>
              <div>
                <div className="text-muted">Qty Produced</div>
                <div className="font-bold text-ink tabular-nums">{Math.round(Number(selectedProd.qtyProduced))} {selectedProd.unit}</div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border bg-zebra text-left text-muted">
                    <th className="px-3 py-2">Code</th>
                    <th className="px-3 py-2">Raw Material</th>
                    <th className="px-3 py-2 text-left">Qty Used</th>
                    <th className="px-3 py-2 text-left">Raw Rate</th>
                    <th className="px-3 py-2 text-left">Line Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedProd.inputs.map((inp, idx) => (
                    <tr key={`${inp.rawItemId}-${idx}`} className="border-b border-border even:bg-zebra/40">
                      <td className="px-3 py-2 font-mono">{inp.rawItemCode}</td>
                      <td className="px-3 py-2 font-medium">{inp.rawItemName}</td>
                      <td className="px-3 py-2 text-left tabular-nums">{Math.round(Number(inp.qtyConsumed))} {inp.unit}</td>
                      <td className="px-3 py-2 text-left tabular-nums">₹ {formatINR(inp.unitCost)}</td>
                      <td className="px-3 py-2 text-left tabular-nums font-semibold">₹ {formatINR(inp.lineCost)}</td>
                    </tr>
                  ))}
                  {!selectedProd.inputs.length && (
                    <tr><td colSpan={5} className="px-3 py-4 text-center text-muted">No raw materials recorded.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-surface p-3">
                <div className="text-[11px] font-semibold uppercase text-muted">Total Raw Material Cost</div>
                <div className="mt-0.5 text-lg font-extrabold tabular-nums text-ink">₹ {formatINR(selectedProd.totalMaterialCost)}</div>
              </div>
              <div className="rounded-lg border border-border bg-surface p-3">
                <div className="text-[11px] font-semibold uppercase text-muted">Cost Price / {selectedProd.unit}</div>
                <div className="mt-0.5 text-lg font-extrabold tabular-nums text-primary">₹ {formatINR(selectedProd.unitCostPrice)}</div>
              </div>
              <div className="rounded-lg border border-border bg-surface p-3">
                <div className="text-[11px] font-semibold uppercase text-muted">Finished Sale Rate</div>
                <div className="mt-0.5 text-lg font-extrabold tabular-nums text-success">₹ {formatINR(selectedProd.saleRate)}</div>
              </div>
            </div>

            {selectedProd.note && (
              <div className="rounded bg-zebra px-3 py-2 text-xs text-muted">Note: {selectedProd.note}</div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setSelectedProd(null)}>Close</Button>
              <Button type="button" onClick={() => openEditProd(selectedProd)}>Edit Production</Button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={open} wide title={editingProdId ? `Edit Production — ${editingProdNo}` : 'Record Production'} onClose={() => setOpen(false)}>
        <form onSubmit={save} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Select
                label="Finished Product"
                value={finishedId}
                onChange={(e) => {
                  const id = e.target.value;
                  const it = items.find((x) => x.id === id);
                  setFinishedId(id);
                  if (it) setSaleRate(it.saleRate);
                  void loadBom(id, qtyProduced);
                }}
                required
              >
                <option value="">— Select Finished Product —</option>
                {items.filter((i) => i.itemType === 'FINISHED').map((i) => <option key={i.id} value={i.id}>{i.code} — {i.name}</option>)}
              </Select>
            </div>
            <Input
              label="Qty Produced"
              type="number"
              step="1"
              min="1"
              inputMode="numeric"
              value={qtyProduced}
              onChange={(e) => setQtyProduced(e.target.value.replace(/\D/g, ''))}
              required
            />
            <Input label="Sale Price (₹)" type="number" step="0.01" value={saleRate} onChange={(e) => setSaleRate(e.target.value)} required />
          </div>

          <div className="space-y-2">
            <div className="grid grid-cols-12 gap-2 text-[11px] font-semibold text-muted">
              <span className="col-span-5">Raw Material</span>
              <span className="col-span-2 text-right">Qty Used</span>
              <span className="col-span-2 text-right">Cost / Unit (₹)</span>
              <span className="col-span-2 text-right">Line Cost</span>
              <span className="col-span-1"></span>
            </div>
            {inputs.map((inp, idx) => {
              const lineCost = new Decimal(inp.qtyConsumed || 0).times(inp.rate || 0);
              return (
                <div key={idx} className="grid grid-cols-12 items-center gap-2">
                  <select
                    value={inp.rawItemId}
                    onChange={(e) => {
                      const raw = items.find((x) => x.id === e.target.value);
                      setInputs((p) =>
                        p.map((r, i) =>
                          i === idx ? { ...r, rawItemId: e.target.value, rate: raw?.purchaseRate ?? r.rate } : r,
                        ),
                      );
                    }}
                    className="col-span-5 rounded border border-border px-2 py-1.5 text-xs"
                  >
                    <option value="">— Raw Material —</option>
                    {items.map((i) => <option key={i.id} value={i.id}>{i.code} — {i.name}</option>)}
                  </select>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    inputMode="numeric"
                    value={inp.qtyConsumed}
                    onChange={(e) =>
                      setInputs((p) =>
                        p.map((r, i) => (i === idx ? { ...r, qtyConsumed: e.target.value.replace(/\D/g, '') } : r)),
                      )
                    }
                    className="col-span-2 rounded border border-border px-2 py-1.5 text-right text-xs tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.01"
                    value={inp.rate}
                    onChange={(e) => setInputs((p) => p.map((r, i) => (i === idx ? { ...r, rate: e.target.value } : r)))}
                    className="col-span-2 rounded border border-border px-2 py-1.5 text-right text-xs tabular-nums"
                  />
                  <div className="col-span-2 text-right text-xs font-semibold tabular-nums">
                    ₹ {formatINR(lineCost.toFixed(2))}
                  </div>
                  <div className="col-span-1 text-center">
                    {inputs.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setInputs((p) => p.filter((_, i) => i !== idx))}
                        className="text-xs font-bold text-danger cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            <Button type="button" size="sm" variant="secondary" onClick={() => setInputs((p) => [...p, { rawItemId: '', qtyConsumed: '1', rate: '0.00' }])}>
              + Add Raw Material
            </Button>
          </div>

          {(() => {
            const totalMatCost = inputs.reduce(
              (s, inp) => s.plus(new Decimal(inp.qtyConsumed || 0).times(inp.rate || 0)),
              new Decimal(0),
            );
            const qProd = new Decimal(qtyProduced || 0);
            const unitCost = qProd.gt(0) ? totalMatCost.div(qProd) : new Decimal(0);
            return (
              <div className="flex flex-wrap justify-between gap-4 rounded-lg bg-zebra px-3 py-2 text-xs tabular-nums">
                <span>Total Raw Material Cost: <b>₹ {formatINR(totalMatCost.toFixed(2))}</b></span>
                <span>Cost Price / Unit: <b className="text-primary">₹ {formatINR(unitCost.toFixed(2))}</b></span>
                <span>Sale Price / Unit: <b className="text-success">₹ {formatINR(saleRate || '0')}</b></span>
              </div>
            );
          })()}

          <div className="grid gap-3 sm:grid-cols-3">
            <Input label="Date" type="date" value={prodDate} onChange={(e) => setProdDate(e.target.value)} required />
            <div className="sm:col-span-2">
              <Input label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit">{editingProdId ? 'Update Production' : 'Save Production'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
