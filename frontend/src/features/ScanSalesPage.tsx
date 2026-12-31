// # Fast Barcode Scan Sales (POS) — supports unique serial barcodes (no double-sell) AND legacy product codes
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { calculateBill, Decimal, formatINR } from '@ubi/shared';
import type { TaxMode } from '@ubi/shared';
import { CheckCircle2, Minus, Plus, ScanBarcode, Trash2 } from 'lucide-react';
import { ApiError, apiFetch } from '../lib/api';
import { notifyDataChanged } from '../lib/sync';
import type { ItemDto, LedgerDto, MeDto, RegionTaxRuleDto } from '../lib/types';
import { Button, Card, Input, PartySearchSelect } from '../components/ui';

interface CartLine {
  item: ItemDto;
  qty: number;
  rate: string;
  discountPct: string;
  barcodes: string[]; // unique serial barcodes attached to this line (prevents double-sell)
}

interface LookupResponse {
  kind: 'UNIQUE' | 'LEGACY';
  barcode: {
    id: string;
    barcode: string;
    serialNumber: number;
    status: 'AVAILABLE' | 'SOLD' | 'VOID';
    billNumber: string | null;
  } | null;
  item: ItemDto;
}

export function ScanSalesPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const me = qc.getQueryData<MeDto>(['me']);
  const company = me?.selectedCompany ?? 'ANGALAMMAN';

  const ledgersQ = useQuery({
    queryKey: ['ledgers-scan'],
    queryFn: () => apiFetch<{ items: LedgerDto[] }>('/ledgers?limit=2000'),
  });
  const rulesQ = useQuery({
    queryKey: ['region-rules'],
    queryFn: () => apiFetch<{ rules: RegionTaxRuleDto[] }>('/tax-config/region-rules'),
  });

  const customerLedgers = React.useMemo(
    () => (ledgersQ.data?.items ?? []).filter((l) => l.isActive !== false && (l.category === 'BUYER' || l.category === 'BOTH')),
    [ledgersQ.data],
  );

  const rules = React.useMemo(() => {
    const m: Record<string, TaxMode> = {};
    for (const r of rulesQ.data?.rules ?? []) m[r.region] = r.taxMode;
    return m;
  }, [rulesQ.data]);

  const scanRef = React.useRef<HTMLInputElement>(null);
  const [scanInput, setScanInput] = React.useState('');
  const [scanning, setScanning] = React.useState(false);
  const [scanMsg, setScanMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [partyId, setPartyId] = React.useState('');
  const [payMode, setPayMode] = React.useState<'CASH' | 'CREDIT' | 'SPLIT'>('CASH');
  const [payCash, setPayCash] = React.useState('');
  const [payBank, setPayBank] = React.useState('');
  const [received, setReceived] = React.useState('');
  const [cart, setCart] = React.useState<CartLine[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [lastSavedNo, setLastSavedNo] = React.useState<string | null>(null);

  React.useEffect(() => {
    scanRef.current?.focus();
  }, []);

  React.useEffect(() => {
    if (!partyId && customerLedgers.length > 0) {
      setPartyId(customerLedgers[0]!.id);
    }
  }, [customerLedgers, partyId]);

  const party = customerLedgers.find((l) => l.id === partyId);
  const taxMode: TaxMode = party ? (rules[party.region] ?? 'CGST_SGST') : 'CGST_SGST';

  const calc = React.useMemo(() => {
    if (cart.length === 0) {
      return calculateBill({ lines: [], taxMode });
    }
    return calculateBill({
      taxMode,
      lines: cart.map((c) => ({
        itemId: c.item.id,
        description: c.item.name,
        hsn: c.item.hsn || '0000',
        gstPercent: c.item.gstPercent || '0',
        qty: String(c.qty),
        unitId: c.item.unitId,
        rate: c.rate,
        discountPct: c.discountPct || '0',
      })),
    });
  }, [cart, taxMode]);

  function addItemToCart(it: ItemDto, uniqueSerial?: string) {
    setCart((prev) => {
      if (uniqueSerial && prev.some((c) => c.barcodes.includes(uniqueSerial))) {
        return prev;
      }
      const idx = prev.findIndex((c) => c.item.id === it.id);
      if (idx >= 0) {
        const cur = prev[idx]!;
        const next = [...prev];
        next[idx] = {
          ...cur,
          qty: cur.qty + 1,
          barcodes: uniqueSerial ? [...cur.barcodes, uniqueSerial] : cur.barcodes,
        };
        return next;
      }
      const rate = String(it.saleRate || it.mrp || '0');
      return [...prev, { item: it, qty: 1, rate, discountPct: '0', barcodes: uniqueSerial ? [uniqueSerial] : [] }];
    });
    setLastSavedNo(null);
  }

  async function handleScanSubmit(e: React.FormEvent) {
    e.preventDefault();
    const raw = scanInput.trim();
    if (!raw || scanning) return;
    const upper = raw.toUpperCase();

    if (cart.some((c) => c.barcodes.includes(upper))) {
      setScanMsg({ ok: false, text: `Duplicate scan blocked: "${upper}" is already in this cart.` });
      setScanInput('');
      return;
    }

    setScanning(true);
    setScanMsg(null);
    try {
      const res = await apiFetch<LookupResponse>(`/barcodes/lookup?code=${encodeURIComponent(raw)}`);
      if (res.kind === 'UNIQUE' && res.barcode) {
        if (res.barcode.status !== 'AVAILABLE') {
          setScanMsg({
            ok: false,
            text: `Blocked: "${res.barcode.barcode}" is already ${res.barcode.status}${res.barcode.billNumber ? ` (Bill ${res.barcode.billNumber})` : ''}.`,
          });
          setScanInput('');
          return;
        }
        addItemToCart(res.item, res.barcode.barcode);
        setScanMsg({ ok: true, text: `Added unique unit ${res.barcode.barcode} — ${res.item.name}` });
      } else {
        addItemToCart(res.item);
        setScanMsg({ ok: true, text: `Added ${res.item.code} (legacy label) — ${res.item.name}` });
      }
    } catch (ex) {
      setScanMsg({
        ok: false,
        text: ex instanceof ApiError && ex.status === 404 ? `No product or barcode found for "${raw}".` : 'Failed to look up barcode.',
      });
    } finally {
      setScanning(false);
      setScanInput('');
      scanRef.current?.focus();
    }
  }

  function updateQty(id: string, nextQty: number) {
    setCart((prev) => {
      const line = prev.find((c) => c.item.id === id);
      if (!line) return prev;
      if (nextQty <= 0) return prev.filter((c) => c.item.id !== id);
      // Do not allow qty below number of attached unique serials (remove chip first)
      if (nextQty < line.barcodes.length) return prev;
      return prev.map((c) => (c.item.id === id ? { ...c, qty: nextQty } : c));
    });
  }

  function removeSerial(id: string, code: string) {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.item.id !== id) return c;
          const nextBars = c.barcodes.filter((b) => b !== code);
          return { ...c, qty: Math.max(0, c.qty - 1), barcodes: nextBars };
        })
        .filter((c) => c.qty > 0),
    );
  }

  function updateRate(id: string, rate: string) {
    setCart((prev) => prev.map((c) => (c.item.id === id ? { ...c, rate } : c)));
  }

  function updateDiscount(id: string, discountPct: string) {
    const n = Number(discountPct);
    const safe = Number.isFinite(n) ? String(Math.max(0, Math.min(100, n))) : '0';
    setCart((prev) => prev.map((c) => (c.item.id === id ? { ...c, discountPct: discountPct === '' ? '' : safe } : c)));
  }

  async function saveSale() {
    if (!partyId) {
      setScanMsg({ ok: false, text: 'Please select a customer party.' });
      return;
    }
    if (cart.length === 0) {
      setScanMsg({ ok: false, text: 'Scan at least one product before saving.' });
      return;
    }
    setSaving(true);
    setScanMsg(null);
    try {
      const isSplit = payMode === 'SPLIT';
      const cNum = Number(payCash) || 0;
      const bNum = Number(payBank) || 0;
      const splitTotal = new Decimal(cNum).plus(bNum).toFixed(2);
      const recVal = isSplit
        ? splitTotal
        : received.trim() !== ''
          ? received
          : payMode === 'CASH'
            ? calc.total
            : '0';
      const creditCash = payMode === 'CREDIT' ? 'CREDIT' : 'CASH';
      const docType = company === 'BHAGAVATHI' ? 'SALE_HARDWARE' : 'SALE_GST';
      const res = await apiFetch<{ billNumber: string }>('/sales', {
        method: 'POST',
        body: JSON.stringify({
          docType,
          date: new Date().toISOString().slice(0, 10),
          partyId,
          counter: 'Scan POS',
          saleType: 'RETAIL',
          creditCash,
          freight: '0',
          otherCharges: '0',
          received: recVal,
          ...(isSplit
            ? {
                transport: {
                  payMode: 'SPLIT',
                  payCash: payCash || '0',
                  payBank: payBank || '0',
                  termsOfPayment: `Split: Cash ₹${formatINR(cNum.toFixed(0))} + Bank/UPI ₹${formatINR(bNum.toFixed(0))}`,
                },
              }
            : {}),
          lines: cart.map((c) => ({
            itemId: c.item.id,
            description: c.item.name,
            hsn: c.item.hsn || '0000',
            gstPercent: c.item.gstPercent || '0',
            qty: String(c.qty),
            unitId: c.item.unitId,
            rate: c.rate || '0',
            discountPct: c.discountPct || '0',
            ...(c.barcodes.length > 0 ? { barcodes: c.barcodes } : {}),
          })),
        }),
      });
      setLastSavedNo(res.billNumber);
      setCart([]);
      setReceived('');
      setPayCash('');
      setPayBank('');
      notifyDataChanged();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['bills'] }),
        qc.invalidateQueries({ queryKey: ['sales'] }),
        qc.invalidateQueries({ queryKey: ['product-barcodes'] }),
        qc.invalidateQueries({ queryKey: ['dashboard-tiles'] }),
      ]);
      scanRef.current?.focus();
    } catch (ex) {
      setScanMsg({ ok: false, text: ex instanceof Error ? ex.message : 'Failed to save sale.' });
    } finally {
      setSaving(false);
    }
  }

  const splitSum = new Decimal(Number(payCash) || 0).plus(Number(payBank) || 0);
  const receivedNum =
    payMode === 'SPLIT'
      ? Number(splitSum)
      : received.trim() !== ''
        ? Number(received) || 0
        : payMode === 'CASH'
          ? Number(calc.total)
          : 0;
  const balance = Decimal.max(0, new Decimal(calc.total).minus(receivedNum)).toFixed(2);

  return (
    <div className="flex min-h-[calc(100dvh-76px)] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-ink">
            <ScanBarcode className="h-5 w-5 text-primary" />
            {t('scanSales.title')}
          </h1>
          <p className="text-xs text-muted">{t('scanSales.subtitle')}</p>
        </div>
        <Button variant="secondary" onClick={() => nav('/barcodes')}>
          {t('scanSales.generateBarcodes')}
        </Button>
      </div>

      {lastSavedNo && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          Saved Sales Bill <span className="font-mono font-extrabold">{lastSavedNo}</span> — ready for next scan!
        </div>
      )}

      {/* Scanner Bar */}
      <Card>
        <form onSubmit={(e) => void handleScanSubmit(e)} className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[240px] flex-1">
            <ScanBarcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
            <input
              ref={scanRef}
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder={t('scanSales.scanPlaceholder')}
              className="w-full rounded-lg border-2 border-primary/40 bg-surface py-2.5 pl-10 pr-3 text-sm font-semibold outline-none focus:border-primary"
            />
          </div>
          <Button type="submit" disabled={scanning}>{scanning ? 'Checking…' : 'Add'}</Button>
        </form>
        {scanMsg && (
          <div className={`mt-2 text-xs font-semibold ${scanMsg.ok ? 'text-success' : 'text-danger'}`}>
            {scanMsg.text}
          </div>
        )}
      </Card>

      {/* Cart & Checkout */}
      <div className="grid flex-1 gap-4 lg:grid-cols-[1fr_340px] lg:items-stretch">
        <Card title={`${t('scanSales.scannedCart')} (${cart.reduce((s, c) => s + c.qty, 0)})`}>
          {cart.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted">{t('scanSales.emptyCart')}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-border bg-zebra/60 text-left text-xs uppercase text-muted">
                    <th className="px-2.5 py-2">Code</th>
                    <th className="px-2.5 py-2">Product</th>
                    <th className="px-2.5 py-2">Qty</th>
                    <th className="px-2.5 py-2">Rate (₹)</th>
                    <th className="px-2.5 py-2">Dis %</th>
                    <th className="px-2.5 py-2">GST</th>
                    <th className="px-2.5 py-2">Amount</th>
                    <th className="px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {cart.map((c) => {
                    const gross = new Decimal(c.rate || 0).times(c.qty);
                    const discPct = Math.max(0, Math.min(100, Number(c.discountPct) || 0));
                    const lineAmt = gross.times(new Decimal(100).minus(discPct).div(100)).toFixed(2);
                    return (
                      <tr key={c.item.id}>
                        <td className="px-2.5 py-2 font-mono text-xs font-bold">{c.item.code}</td>
                        <td className="px-2.5 py-2">
                          <div className="font-medium text-ink">{c.item.name}</div>
                          {c.barcodes.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {c.barcodes.map((bc) => (
                                <button
                                  key={bc}
                                  type="button"
                                  onClick={() => removeSerial(c.item.id, bc)}
                                  title="Click to remove this serial unit"
                                  className="inline-flex cursor-pointer items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-800 hover:bg-rose-100 hover:text-rose-700"
                                >
                                  {bc} ×
                                </button>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => updateQty(c.item.id, c.qty - 1)}
                              className="flex h-6 w-6 items-center justify-center rounded border border-border hover:bg-zebra cursor-pointer"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="w-8 text-center font-bold tabular-nums">{c.qty}</span>
                            <button
                              type="button"
                              onClick={() => updateQty(c.item.id, c.qty + 1)}
                              className="flex h-6 w-6 items-center justify-center rounded border border-border hover:bg-zebra cursor-pointer"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                        <td className="px-2.5 py-2">
                          <input
                            type="number"
                            step="0.01"
                            value={c.rate}
                            onChange={(e) => updateRate(c.item.id, e.target.value)}
                            className="w-24 rounded border border-border bg-surface px-2 py-1 text-right text-xs font-semibold tabular-nums"
                          />
                        </td>
                        <td className="px-2.5 py-2">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.1"
                            value={c.discountPct}
                            onChange={(e) => updateDiscount(c.item.id, e.target.value)}
                            className="w-16 rounded border border-border bg-surface px-2 py-1 text-right text-xs font-semibold tabular-nums"
                          />
                        </td>
                        <td className="px-2.5 py-2 text-xs tabular-nums">{c.item.gstPercent || '0'}%</td>
                        <td className="px-2.5 py-2 font-bold tabular-nums">₹ {formatINR(lineAmt)}</td>
                        <td className="px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => updateQty(c.item.id, 0)}
                            className="rounded p-1 text-danger hover:bg-danger/10 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title={t('scanSales.checkout')}>
          <div className="space-y-3">
            <PartySearchSelect
              label={t('scanSales.customerParty')}
              value={partyId}
              onChange={(id) => setPartyId(id)}
              options={customerLedgers.map((l) => ({ id: l.id, name: l.name, city: l.city }))}
              placeholder={t('common.search')}
            />

            <div>
              <label className="mb-1 block text-xs font-medium text-muted">{t('scanSales.paymentMode')}</label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['CASH', 'CREDIT', 'SPLIT'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setPayMode(m)}
                    className={`rounded-lg border py-1.5 text-xs font-bold cursor-pointer ${
                      payMode === m
                        ? 'border-primary bg-primary text-white'
                        : 'border-border bg-surface text-muted hover:bg-zebra'
                    }`}
                  >
                    {m === 'CASH' ? t('scanSales.cash') : m === 'CREDIT' ? t('scanSales.credit') : t('scanSales.split')}
                  </button>
                ))}
              </div>
            </div>

            {payMode === 'SPLIT' && (
              <div className="grid grid-cols-2 gap-2">
                <Input label="Cash (₹)" type="number" step="0.01" min="0" placeholder="0" value={payCash} onChange={(e) => setPayCash(e.target.value)} />
                <Input label="Bank / UPI (₹)" type="number" step="0.01" min="0" placeholder="0" value={payBank} onChange={(e) => setPayBank(e.target.value)} />
              </div>
            )}

            <div className="space-y-1 rounded-lg border border-border bg-zebra/50 p-3 text-xs">
              <div className="flex justify-between">
                <span className="text-muted">{t('scanSales.taxable')}</span>
                <span className="font-semibold tabular-nums">₹ {formatINR(calc.taxable)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">{t('scanSales.gst')}</span>
                <span className="font-semibold tabular-nums">
                  ₹ {formatINR(new Decimal(calc.cgst).plus(calc.sgst).plus(calc.igst).toFixed(2))}
                </span>
              </div>
              <div className="flex justify-between border-t border-border pt-1.5 text-base font-extrabold text-danger">
                <span>{t('scanSales.netTotal')}</span>
                <span className="tabular-nums">₹ {formatINR(calc.total)}</span>
              </div>
            </div>

            {payMode !== 'SPLIT' && (
              <Input
                label={t('scanSales.received')}
                type="number"
                step="0.01"
                placeholder={payMode === 'CASH' ? calc.total : '0'}
                value={received}
                onChange={(e) => setReceived(e.target.value)}
              />
            )}
            <div className="flex justify-between text-xs font-bold">
              <span className="text-muted">{t('scanSales.balance')}</span>
              <span className={`tabular-nums ${Number(balance) > 0 ? 'text-danger' : 'text-success'}`}>
                ₹ {formatINR(balance)}
              </span>
            </div>

            <Button className="w-full" disabled={saving || cart.length === 0} onClick={() => void saveSale()}>
              {saving ? t('common.saving') : t('scanSales.completeSale')}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
