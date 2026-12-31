// # Unique Serialized Barcode Generator & Reprint Hub (Code 128B, zero auto-allocation on preview)
import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Printer, QrCode, RefreshCw } from 'lucide-react';
import { formatINR } from '@ubi/shared';
import { apiFetch } from '../lib/api';
import { buildCode128Svg, escHtml } from '../lib/barcode';
import type { CompanyProfileDto, ItemDto, MeDto } from '../lib/types';
import { Badge, Button, Card, Input, PartySearchSelect } from '../components/ui';

type NamePosition = 'above' | 'below';
type LabelLayout = 'a4-24' | 'a4-40' | 'thermal-50x25';
type Mode = 'generate' | 'reprint';

interface SavedBarcodeRow {
  id: string;
  itemId: string;
  itemCode?: string;
  itemName?: string;
  saleRate?: string;
  mrp?: string;
  serialNumber: number;
  barcode: string;
  status: 'AVAILABLE' | 'SOLD' | 'VOID';
  billId: string | null;
  billNumber: string | null;
  soldAt: string | null;
  createdAt: string;
}

const PREVIEW_PAGE_SIZE = 48;
const MAX_QTY = 5000;

function formatSerial(code: string, serial: number): string {
  return `${code.trim().toUpperCase()}-${String(serial).padStart(6, '0')}`;
}

export function BarcodesPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const me = qc.getQueryData<MeDto>(['me']);

  const itemsQ = useQuery({
    queryKey: ['items-barcodes'],
    queryFn: () => apiFetch<{ items: ItemDto[] }>('/items?limit=2000'),
  });
  const companyQ = useQuery({
    queryKey: ['company', me?.selectedCompany],
    queryFn: () => apiFetch<CompanyProfileDto>('/company'),
  });

  const items = React.useMemo(
    () => (itemsQ.data?.items ?? []).filter((it) => it.isActive !== false),
    [itemsQ.data],
  );

  const [mode, setMode] = React.useState<Mode>('generate');
  const [selectedId, setSelectedId] = React.useState('');
  const [qtyInput, setQtyInput] = React.useState('24');
  const [showName, setShowName] = React.useState(true);
  const [namePos, setNamePos] = React.useState<NamePosition>('above');
  const [showPrice, setShowPrice] = React.useState(true);
  const [showCompany, setShowCompany] = React.useState(false);
  const [layout, setLayout] = React.useState<LabelLayout>('a4-24');
  const [page, setPage] = React.useState(1);

  // Saved batch from explicit Generate click
  const [generating, setGenerating] = React.useState(false);
  const [genErr, setGenErr] = React.useState<string | null>(null);
  const [genMsg, setGenMsg] = React.useState<string | null>(null);
  const [generatedBatch, setGeneratedBatch] = React.useState<SavedBarcodeRow[] | null>(null);

  // Reprint filters (read-only!)
  const [statusFilter, setStatusFilter] = React.useState<'ALL' | 'AVAILABLE' | 'SOLD'>('ALL');
  const [fromSerial, setFromSerial] = React.useState('');
  const [toSerial, setToSerial] = React.useState('');

  React.useEffect(() => {
    if (!selectedId && items.length > 0) {
      setSelectedId(items[0]!.id);
    }
  }, [items, selectedId]);

  const productOptions = React.useMemo(
    () => items.map((it) => ({ id: it.id, name: `${it.code} — ${it.name}` })),
    [items],
  );

  const selectedItem = items.find((it) => it.id === selectedId) ?? null;

  const qty = React.useMemo(() => {
    const n = Math.floor(Number(qtyInput) || 0);
    return Math.max(1, Math.min(MAX_QTY, n));
  }, [qtyInput]);

  // Read-only query to show lastBarcodeSerial & reprint saved barcodes (never allocates new numbers!)
  const savedQ = useQuery({
    queryKey: ['product-barcodes', selectedId, statusFilter, fromSerial, toSerial, mode],
    enabled: !!selectedId,
    queryFn: () => {
      const p = new URLSearchParams({ itemId: selectedId, page: '1', pageSize: '5000' });
      if (mode === 'reprint') {
        if (statusFilter !== 'ALL') p.set('status', statusFilter);
        if (fromSerial.trim()) p.set('fromSerial', fromSerial.trim());
        if (toSerial.trim()) p.set('toSerial', toSerial.trim());
      } else {
        p.set('pageSize', '1');
      }
      return apiFetch<{
        total: number;
        lastBarcodeSerial: number | null;
        items: SavedBarcodeRow[];
      }>(`/barcodes?${p}`);
    },
  });

  const lastSerial = savedQ.data?.lastBarcodeSerial ?? 0;

  React.useEffect(() => {
    setPage(1);
    setGeneratedBatch(null);
    setGenErr(null);
    setGenMsg(null);
  }, [selectedId, mode]);

  const codeValue = selectedItem?.code?.trim().toUpperCase() || 'ITEM';
  const displayRate = React.useMemo(() => {
    if (!selectedItem) return '';
    const r = Number(selectedItem.saleRate || selectedItem.mrp || 0);
    return r > 0 ? `₹ ${formatINR(r.toFixed(2))}` : '';
  }, [selectedItem]);

  // Decide which labels are shown in Preview & Print:
  // - In Generate mode after explicit click: the exact newly generated saved batch
  // - In Generate mode before click: read-only preview starting at lastSerial + 1 (does NOT save!)
  // - In Reprint mode: the exact existing saved rows from DB
  const previewIsUnsaved = mode === 'generate' && !generatedBatch;
  const labelsToUse = React.useMemo(() => {
    if (mode === 'reprint') {
      return (savedQ.data?.items ?? []).map((r) => ({
        barcode: r.barcode,
        serialNumber: r.serialNumber,
        status: r.status,
      }));
    }
    if (generatedBatch) {
      return generatedBatch.map((r) => ({
        barcode: r.barcode,
        serialNumber: r.serialNumber,
        status: r.status,
      }));
    }
    return Array.from({ length: qty }, (_, i) => {
      const s = lastSerial + 1 + i;
      return { barcode: formatSerial(codeValue, s), serialNumber: s, status: 'AVAILABLE' as const };
    });
  }, [mode, savedQ.data, generatedBatch, qty, lastSerial, codeValue]);

  const totalLabels = labelsToUse.length;
  const totalPages = Math.max(1, Math.ceil(totalLabels / PREVIEW_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PREVIEW_PAGE_SIZE;
  const pageSlice = labelsToUse.slice(pageStart, pageStart + PREVIEW_PAGE_SIZE);

  async function handleGenerate() {
    if (!selectedItem) return;
    setGenerating(true);
    setGenErr(null);
    setGenMsg(null);
    try {
      const res = await apiFetch<{
        startSerial: number;
        endSerial: number;
        count: number;
        items: SavedBarcodeRow[];
      }>('/barcodes/generate', {
        method: 'POST',
        body: JSON.stringify({ itemId: selectedItem.id, quantity: qty }),
      });
      setGeneratedBatch(res.items);
      setPage(1);
      setGenMsg(
        `Saved ${res.count.toLocaleString()} unique barcodes: ${formatSerial(codeValue, res.startSerial)} → ${formatSerial(codeValue, res.endSerial)}`,
      );
      await qc.invalidateQueries({ queryKey: ['product-barcodes', selectedItem.id] });
    } catch (ex) {
      setGenErr(ex instanceof Error ? ex.message : 'Failed to generate barcodes');
    } finally {
      setGenerating(false);
    }
  }

  function openPrintLabels() {
    if (!selectedItem || labelsToUse.length === 0) return;
    if (previewIsUnsaved) {
      setGenErr('Click "Generate & Save" first so these unique serial numbers are saved in the database before printing.');
      return;
    }

    const win = window.open('', '_blank', 'width=980,height=720');
    if (!win) {
      window.alert('Popup blocked. Please allow popups for this site to print barcode labels.');
      return;
    }

    const coName = showCompany ? escHtml((companyQ.data?.name ?? '').toUpperCase()) : '';
    const prodName = escHtml(selectedItem.name);
    const priceHtml = showPrice && displayRate ? `<div class="rate">${escHtml(displayRate)}</div>` : '';
    const nameHtml = showName ? `<div class="pname">${prodName}</div>` : '';

    const isThermal = layout === 'thermal-50x25';
    const is40 = layout === 'a4-40';
    const barHeight = isThermal ? 34 : is40 ? 34 : 42;
    const gridCols = isThermal ? '1fr' : is40 ? 'repeat(4, 1fr)' : 'repeat(3, 1fr)';
    const pageCss = isThermal
      ? '@page { size: 50mm 25mm; margin: 1mm; }'
      : '@page { size: A4 portrait; margin: 6mm; }';
    const lblCss = isThermal
      ? 'width:48mm;height:23mm;page-break-after:always;padding:1mm 1.5mm;display:flex;flex-direction:column;align-items:center;justify-content:center;border:none;'
      : is40
        ? 'border:0.5px dashed #cbd5e1;padding:2.5mm 2mm;display:flex;flex-direction:column;align-items:center;justify-content:center;break-inside:avoid;height:27mm;'
        : 'border:0.5px dashed #cbd5e1;padding:3.5mm 2.5mm;display:flex;flex-direction:column;align-items:center;justify-content:center;break-inside:avoid;height:34mm;';

    const parts = labelsToUse.map((row) => {
      const { svg } = buildCode128Svg(row.barcode, barHeight);
      const codeEsc = escHtml(row.barcode);
      return (
        `<div class="lbl">` +
        (coName ? `<div class="co">${coName}</div>` : '') +
        (showName && namePos === 'above' ? nameHtml : '') +
        `<div class="bar">${svg}</div>` +
        `<div class="code">${codeEsc}</div>` +
        (showName && namePos === 'below' ? nameHtml : '') +
        priceHtml +
        `</div>`
      );
    });

    win.document.open();
    win.document.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>Barcodes - ${escHtml(codeValue)} (${labelsToUse.length})</title><style>
        ${pageCss}
        * { box-sizing: border-box; }
        body { margin: 0; font-family: Arial, sans-serif; color: #000; background: #fff; }
        .no-print { position: sticky; top: 0; z-index: 10; background: #1e1b3a; color: #fff; padding: 10px 14px; display: flex; align-items: center; justify-content: space-between; font-size: 13px; }
        .no-print button { background: #e1c07b; color: #1e1b3a; border: none; border-radius: 6px; padding: 6px 14px; font-weight: 700; cursor: pointer; }
        .grid { display: grid; grid-template-columns: ${gridCols}; gap: ${isThermal ? '0' : '2mm'}; padding: ${isThermal ? '0' : '2mm'}; }
        .lbl { ${lblCss} text-align: center; overflow: hidden; background: #fff; }
        .co { font-size: 6.5px; font-weight: 700; letter-spacing: 0.4px; margin-bottom: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
        .pname { font-size: ${isThermal ? '7px' : is40 ? '7.5px' : '8.5px'}; font-weight: 700; line-height: 1.1; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin: 0.5px 0; }
        .bar { width: 100%; max-width: ${isThermal ? '44mm' : is40 ? '40mm' : '56mm'}; margin: 1px auto; }
        .bar svg { height: ${isThermal ? '10.5mm' : is40 ? '10mm' : '12.5mm'} !important; }
        .code { font-family: ui-monospace, monospace; font-size: ${isThermal ? '7px' : '8px'}; font-weight: 700; letter-spacing: 0.4px; white-space: nowrap; }
        .rate { font-size: ${isThermal ? '7px' : '8px'}; font-weight: 700; margin-top: 0.5px; }
        @media print { .no-print { display: none !important; } .grid { padding: 0; } }
      </style></head><body>
      <div class="no-print">
        <span><b>${prodName}</b> (${escHtml(codeValue)}) — <b>${labelsToUse.length}</b> unique label${labelsToUse.length === 1 ? '' : 's'} ready</span>
        <button onclick="window.print()">Print Labels</button>
      </div>
      <div class="grid">${parts.join('')}</div>
      </body></html>`,
    );
    win.document.close();
  }

  return (
    <div className="flex min-h-[calc(100dvh-76px)] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-ink">
            <QrCode className="h-5 w-5 text-primary" />
            {t('barcodes.title')}
          </h1>
          <p className="text-xs text-muted">
            Every unit gets its own unique serial barcode (e.g. <code>{formatSerial(codeValue, 1)}</code>). Preview never creates serials — only clicking <b>Generate &amp; Save</b> does.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setMode('generate')}
              className={`rounded-md px-3 py-1.5 cursor-pointer ${mode === 'generate' ? 'bg-primary text-white' : 'text-muted hover:text-ink'}`}
            >
              Generate New
            </button>
            <button
              type="button"
              onClick={() => setMode('reprint')}
              className={`rounded-md px-3 py-1.5 cursor-pointer ${mode === 'reprint' ? 'bg-primary text-white' : 'text-muted hover:text-ink'}`}
            >
              Reprint Saved
            </button>
          </div>
          <Button onClick={openPrintLabels} disabled={!selectedItem || totalLabels === 0 || previewIsUnsaved}>
            <Printer className="h-4 w-4" /> {t('barcodes.print')} ({totalLabels.toLocaleString()})
          </Button>
        </div>
      </div>

      {genErr && <div className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs font-semibold text-danger">{genErr}</div>}
      {genMsg && <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">{genMsg}</div>}

      <div className="grid flex-1 gap-4 lg:grid-cols-[360px_1fr] lg:items-stretch">
        {/* Controls Card */}
        <Card title={t('barcodes.labelSettings')}>
          <div className="space-y-3">
            <PartySearchSelect
              label={`${t('barcodes.product')} (${items.length})`}
              value={selectedId}
              onChange={(id) => {
                if (id) setSelectedId(id);
              }}
              options={productOptions}
              placeholder="Search product code or name..."
            />

            {selectedItem && (
              <div className="rounded-lg border border-border bg-zebra/50 px-3 py-2 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-muted">Last Saved Serial</span>
                  <span className="font-mono font-bold text-primary">#{String(lastSerial).padStart(6, '0')}</span>
                </div>
                <div className="mt-0.5 flex items-center justify-between">
                  <span className="text-muted">Next New Serial</span>
                  <span className="font-mono font-bold text-ink">{formatSerial(codeValue, lastSerial + 1)}</span>
                </div>
              </div>
            )}

            {mode === 'generate' ? (
              <>
                <div>
                  <Input
                    label={t('barcodes.quantity')}
                    type="number"
                    min="1"
                    max={MAX_QTY}
                    value={qtyInput}
                    onChange={(e) => {
                      setQtyInput(e.target.value);
                      setGeneratedBatch(null);
                    }}
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[10, 24, 50, 100, 500, 1000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setQtyInput(String(preset));
                          setGeneratedBatch(null);
                        }}
                        className={`rounded-md border px-2 py-0.5 text-xs font-semibold transition cursor-pointer ${
                          qty === preset
                            ? 'border-primary bg-primary text-white'
                            : 'border-border bg-surface text-muted hover:bg-zebra hover:text-ink'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <Button className="w-full" disabled={!selectedItem || generating} onClick={() => void handleGenerate()}>
                  <RefreshCw className={`h-4 w-4 ${generating ? 'animate-spin' : ''}`} />
                  {generating ? 'Saving Unique Serials…' : `Generate & Save (${qty.toLocaleString()})`}
                </Button>
              </>
            ) : (
              <div className="space-y-2.5 rounded-lg border border-border bg-zebra/40 p-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted">Status</label>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'AVAILABLE' | 'SOLD')}
                    className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold outline-none focus:border-primary"
                  >
                    <option value="ALL">All Saved Barcodes</option>
                    <option value="AVAILABLE">Available Only</option>
                    <option value="SOLD">Sold Only</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    label="From Serial #"
                    type="number"
                    min="1"
                    placeholder="e.g. 1"
                    value={fromSerial}
                    onChange={(e) => setFromSerial(e.target.value)}
                  />
                  <Input
                    label="To Serial #"
                    type="number"
                    min="1"
                    placeholder="e.g. 24"
                    value={toSerial}
                    onChange={(e) => setToSerial(e.target.value)}
                  />
                </div>
              </div>
            )}

            {showName && (
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">{t('barcodes.namePosition')}</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['above', 'below'] as const).map((pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setNamePos(pos)}
                      className={`rounded-lg border py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                        namePos === pos
                          ? 'border-primary bg-primary text-white'
                          : 'border-border bg-surface text-muted hover:bg-zebra'
                      }`}
                    >
                      {pos === 'above' ? t('barcodes.aboveBarcode') : t('barcodes.belowBarcode')}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-muted">{t('barcodes.sheetLayout')}</label>
              <select
                value={layout}
                onChange={(e) => setLayout(e.target.value as LabelLayout)}
                className="w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-sm outline-none focus:border-primary"
              >
                <option value="a4-24">A4 Sheet — 3 × 8 (24 labels / page)</option>
                <option value="a4-40">A4 Compact — 4 × 10 (40 labels / page)</option>
                <option value="thermal-50x25">Thermal Roll — 50mm × 25mm (1 per label)</option>
              </select>
            </div>

            <div className="space-y-2 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={showName}
                  onChange={(e) => setShowName(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                {t('barcodes.showName')}
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={showPrice}
                  onChange={(e) => setShowPrice(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                {t('barcodes.showRate')}
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={showCompany}
                  onChange={(e) => setShowCompany(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                {t('barcodes.showCompany')}
              </label>
            </div>
          </div>
        </Card>

        {/* Paginated Preview Grid */}
        <Card
          title={`${t('barcodes.preview')} (${totalLabels.toLocaleString()} total${totalLabels > 0 ? ` · showing ${pageStart + 1}–${pageStart + pageSlice.length}` : ''})`}
        >
          {!selectedItem ? (
            <div className="py-10 text-center text-sm text-muted">Select a product to generate barcodes.</div>
          ) : (
            <div className="space-y-3">
              {previewIsUnsaved && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                  <b>Preview only — no serial numbers have been created yet.</b> Changing quantity, layout, or toggles will never reserve numbers. Click <b>Generate &amp; Save ({qty.toLocaleString()})</b> to save them in the database.
                </div>
              )}

              {mode === 'reprint' && totalLabels === 0 && !savedQ.isLoading && (
                <div className="py-12 text-center text-sm text-muted">
                  No saved barcodes match these filters yet. Switch to <b>Generate New</b> to create unique serials.
                </div>
              )}

              {totalPages > 1 && (
                <div className="flex items-center justify-between rounded-lg border border-border bg-zebra/50 px-3 py-1.5 text-xs">
                  <span className="text-muted">
                    Paginated ({PREVIEW_PAGE_SIZE} labels/page). Print exports all <b>{totalLabels.toLocaleString()}</b> unique labels.
                  </span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={safePage <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </Button>
                    <span className="font-mono font-semibold">
                      {safePage} / {totalPages}
                    </span>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={safePage >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              )}

              <div className="grid max-h-[calc(100dvh-250px)] grid-cols-2 gap-2.5 overflow-y-auto p-1 sm:grid-cols-3 xl:grid-cols-4">
                {pageSlice.map((row) => {
                  const { svg } = buildCode128Svg(row.barcode, 40);
                  return (
                    <div
                      key={row.barcode}
                      className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-2 text-center text-black shadow-2xs"
                    >
                      {showCompany && companyQ.data?.name && (
                        <div className="max-w-full truncate text-[8.5px] font-bold uppercase tracking-wide text-slate-700">
                          {companyQ.data.name}
                        </div>
                      )}
                      {showName && namePos === 'above' && (
                        <div className="mb-1 max-w-full truncate text-[9.5px] font-bold text-slate-900">
                          {selectedItem.name}
                        </div>
                      )}
                      <div className="w-full max-w-[175px]" dangerouslySetInnerHTML={{ __html: svg }} />
                      <div className="mt-0.5 font-mono text-[9.5px] font-bold tracking-wide text-slate-900">
                        {row.barcode}
                      </div>
                      {showName && namePos === 'below' && (
                        <div className="mt-0.5 max-w-full truncate text-[9.5px] font-bold text-slate-900">
                          {selectedItem.name}
                        </div>
                      )}
                      {showPrice && displayRate && (
                        <div className="mt-0.5 text-[9.5px] font-bold text-slate-800">{displayRate}</div>
                      )}
                      {mode === 'reprint' && (
                        <div className="mt-1">
                          <Badge tone={row.status === 'SOLD' ? 'danger' : row.status === 'VOID' ? 'neutral' : 'success'}>
                            {row.status}
                          </Badge>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
