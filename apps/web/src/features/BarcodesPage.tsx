// # Bulk Barcode Label Generator (Pure client-side Code 128B — zero DB impact, crash-proof for 500–5,000+ labels)
import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Printer, QrCode } from 'lucide-react';
import { formatINR } from '@ubi/shared';
import { apiFetch } from '../lib/api';
import { buildCode128Svg, escHtml } from '../lib/barcode';
import type { CompanyProfileDto, ItemDto, MeDto } from '../lib/types';
import { Button, Card, Input, PartySearchSelect } from '../components/ui';

type NamePosition = 'above' | 'below';
type LabelLayout = 'a4-24' | 'a4-40' | 'thermal-50x25';

const PREVIEW_PAGE_SIZE = 48;
const MAX_QTY = 5000;

export function BarcodesPage() {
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

  const [selectedId, setSelectedId] = React.useState('');
  const [qtyInput, setQtyInput] = React.useState('24');
  const [showName, setShowName] = React.useState(true);
  const [namePos, setNamePos] = React.useState<NamePosition>('above');
  const [showPrice, setShowPrice] = React.useState(true);
  const [showCompany, setShowCompany] = React.useState(false);
  const [layout, setLayout] = React.useState<LabelLayout>('a4-24');
  const [page, setPage] = React.useState(1);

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

  const totalPages = Math.max(1, Math.ceil(qty / PREVIEW_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * PREVIEW_PAGE_SIZE;
  const pageCount = Math.min(PREVIEW_PAGE_SIZE, qty - pageStart);

  React.useEffect(() => {
    setPage(1);
  }, [selectedId, qty]);

  const codeValue = selectedItem?.code?.trim() || 'ITEM';
  const barcode = React.useMemo(() => buildCode128Svg(codeValue, 42), [codeValue]);

  const displayRate = React.useMemo(() => {
    if (!selectedItem) return '';
    const r = Number(selectedItem.saleRate || selectedItem.mrp || 0);
    return r > 0 ? `₹ ${formatINR(r.toFixed(2))}` : '';
  }, [selectedItem]);

  function openPrintLabels() {
    if (!selectedItem) return;
    const win = window.open('', '_blank', 'width=980,height=720');
    if (!win) {
      window.alert('Popup blocked. Please allow popups for this site to print barcode labels.');
      return;
    }

    const coName = showCompany ? escHtml((companyQ.data?.name ?? '').toUpperCase()) : '';
    const prodName = escHtml(selectedItem.name);
    const prodCode = escHtml(codeValue);
    const priceHtml = showPrice && displayRate ? `<div class="rate">${escHtml(displayRate)}</div>` : '';
    const nameHtml = showName ? `<div class="pname">${prodName}</div>` : '';

    const singleLabelHtml =
      `<div class="lbl">` +
      (coName ? `<div class="co">${coName}</div>` : '') +
      (showName && namePos === 'above' ? nameHtml : '') +
      `<div class="bar">${barcode.svg}</div>` +
      `<div class="code">${prodCode}</div>` +
      (showName && namePos === 'below' ? nameHtml : '') +
      priceHtml +
      `</div>`;

    const isThermal = layout === 'thermal-50x25';
    const is40 = layout === 'a4-40';
    const gridCols = isThermal ? '1fr' : is40 ? 'repeat(4, 1fr)' : 'repeat(3, 1fr)';
    const pageCss = isThermal
      ? '@page { size: 50mm 25mm; margin: 1mm; }'
      : '@page { size: A4 portrait; margin: 6mm; }';
    const lblCss = isThermal
      ? 'width:48mm;height:23mm;page-break-after:always;padding:1mm;display:flex;flex-direction:column;align-items:center;justify-content:center;border:none;'
      : is40
        ? 'border:0.5px dashed #cbd5e1;padding:2.5mm 2mm;display:flex;flex-direction:column;align-items:center;justify-content:center;break-inside:avoid;height:27mm;'
        : 'border:0.5px dashed #cbd5e1;padding:3.5mm 2.5mm;display:flex;flex-direction:column;align-items:center;justify-content:center;break-inside:avoid;height:34mm;';

    // Build chunks efficiently in an array (safe & instant for 500–5,000 labels)
    const parts: string[] = [];
    for (let i = 0; i < qty; i++) parts.push(singleLabelHtml);

    win.document.open();
    win.document.write(
      `<!doctype html><html><head><meta charset="utf-8"><title>Barcodes - ${prodCode} (${qty})</title><style>
        ${pageCss}
        * { box-sizing: border-box; }
        body { margin: 0; font-family: Arial, sans-serif; color: #000; background: #fff; }
        .no-print { position: sticky; top: 0; z-index: 10; background: #1e1b3a; color: #fff; padding: 10px 14px; display: flex; align-items: center; justify-content: space-between; font-size: 13px; }
        .no-print button { background: #e1c07b; color: #1e1b3a; border: none; border-radius: 6px; padding: 6px 14px; font-weight: 700; cursor: pointer; }
        .grid { display: grid; grid-template-columns: ${gridCols}; gap: ${isThermal ? '0' : '2mm'}; padding: ${isThermal ? '0' : '2mm'}; }
        .lbl { ${lblCss} text-align: center; overflow: hidden; background: #fff; }
        .co { font-size: 7px; font-weight: 700; letter-spacing: 0.4px; margin-bottom: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
        .pname { font-size: ${isThermal ? '7.5px' : is40 ? '8px' : '9px'}; font-weight: 700; line-height: 1.15; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin: 1px 0; }
        .bar { width: 100%; max-width: ${isThermal ? '42mm' : is40 ? '38mm' : '54mm'}; margin: 1px auto; }
        .bar svg { height: ${isThermal ? '11mm' : is40 ? '10mm' : '13mm'} !important; }
        .code { font-family: ui-monospace, monospace; font-size: ${isThermal ? '7.5px' : '8.5px'}; font-weight: 700; letter-spacing: 0.6px; }
        .rate { font-size: ${isThermal ? '7.5px' : '8.5px'}; font-weight: 700; margin-top: 1px; }
        @media print { .no-print { display: none !important; } .grid { padding: 0; } }
      </style></head><body>
      <div class="no-print">
        <span><b>${prodName}</b> (${prodCode}) — <b>${qty}</b> label${qty === 1 ? '' : 's'} ready</span>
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
            Barcode Generator
          </h1>
          <p className="text-xs text-muted">
            Generate print-ready Code 128 barcodes for any product — supports bulk batches up to {MAX_QTY.toLocaleString()} labels with zero database load.
          </p>
        </div>
        <Button onClick={openPrintLabels} disabled={!selectedItem}>
          <Printer className="h-4 w-4" /> Print ({qty.toLocaleString()})
        </Button>
      </div>

      <div className="grid flex-1 gap-4 lg:grid-cols-[360px_1fr] lg:items-stretch">
        {/* Controls Card */}
        <Card title="Label Settings">
          <div className="space-y-3">
            <PartySearchSelect
              label={`Product (${items.length})`}
              value={selectedId}
              onChange={(id) => {
                if (id) setSelectedId(id);
              }}
              options={productOptions}
              placeholder="Search product code or name..."
            />

            <div>
              <Input
                label={`Quantity (1 – ${MAX_QTY.toLocaleString()})`}
                type="number"
                min="1"
                max={MAX_QTY}
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {[10, 24, 50, 100, 500, 1000].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setQtyInput(String(preset))}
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

            {showName && (
              <div>
                <label className="mb-1 block text-xs font-medium text-muted">Product Name Position</label>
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
                      {pos} Barcode
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-muted">Print Sheet Layout</label>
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
                Show product name on label
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={showPrice}
                  onChange={(e) => setShowPrice(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                Show product rate on label
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink">
                <input
                  type="checkbox"
                  checked={showCompany}
                  onChange={(e) => setShowCompany(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-primary"
                />
                Show company name on label
              </label>
            </div>
          </div>
        </Card>

        {/* Paginated Preview Grid (max 48 DOM nodes so 500–5,000 labels never crash) */}
        <Card
          title={`Preview (${qty.toLocaleString()} total · showing ${pageStart + 1}–${pageStart + pageCount})`}
        >
          {!selectedItem ? (
            <div className="py-10 text-center text-sm text-muted">Select a product to generate barcodes.</div>
          ) : (
            <div className="space-y-3">
              {totalPages > 1 && (
                <div className="flex items-center justify-between rounded-lg border border-border bg-zebra/50 px-3 py-1.5 text-xs">
                  <span className="text-muted">
                    Paginated for smooth performance ({PREVIEW_PAGE_SIZE} labels per preview page). Print exports all <b>{qty.toLocaleString()}</b> labels.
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

              <div className="grid max-h-[calc(100dvh-230px)] grid-cols-2 gap-2.5 overflow-y-auto p-1 sm:grid-cols-3 xl:grid-cols-4">
                {Array.from({ length: pageCount }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white p-2.5 text-center text-black shadow-2xs"
                  >
                    {showCompany && companyQ.data?.name && (
                      <div className="max-w-full truncate text-[9px] font-bold uppercase tracking-wide text-slate-700">
                        {companyQ.data.name}
                      </div>
                    )}
                    {showName && namePos === 'above' && (
                      <div className="mb-1 max-w-full truncate text-[10px] font-bold text-slate-900">
                        {selectedItem.name}
                      </div>
                    )}
                    <div
                      className="w-full max-w-[170px]"
                      dangerouslySetInnerHTML={{ __html: barcode.svg }}
                    />
                    <div className="mt-0.5 font-mono text-[10px] font-bold tracking-wider text-slate-900">
                      {codeValue}
                    </div>
                    {showName && namePos === 'below' && (
                      <div className="mt-0.5 max-w-full truncate text-[10px] font-bold text-slate-900">
                        {selectedItem.name}
                      </div>
                    )}
                    {showPrice && displayRate && (
                      <div className="mt-0.5 text-[10px] font-bold text-slate-800">{displayRate}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
