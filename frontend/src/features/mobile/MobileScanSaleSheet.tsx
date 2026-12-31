// # Mobile Camera Barcode Scanner POS Sheet (native BarcodeDetector + manual fallback, zero extra deps)
import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { calculateBill, formatINR } from '@ubi/shared';
import type { TaxMode } from '@ubi/shared';
import { Camera, CameraOff, CheckCircle2, Minus, Plus, ScanBarcode, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { notifyDataChanged } from '../../lib/sync';
import type { ItemDto, LedgerDto, RegionTaxRuleDto } from '../../lib/types';
import type { MobileSheetTheme } from './MobileSheets';

interface NativeBarcodeDetector {
  detect(source: HTMLVideoElement): Promise<{ rawValue?: string }[]>;
}
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => NativeBarcodeDetector;

interface CartLine {
  item: ItemDto;
  qty: number;
  rate: string;
  discountPct: string;
  barcodes: string[];
}

export function MobileScanSaleSheet({
  company,
  theme,
  onClose,
  onSaved,
}: {
  company: string;
  theme: MobileSheetTheme;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const qc = useQueryClient();
  const itemsQ = useQuery({
    queryKey: ['items-mobile-scan'],
    queryFn: () => apiFetch<{ items: ItemDto[] }>('/items?limit=2000'),
  });
  const ledgersQ = useQuery({
    queryKey: ['ledgers-mobile-scan'],
    queryFn: () => apiFetch<{ items: LedgerDto[] }>('/ledgers?limit=2000'),
  });
  const rulesQ = useQuery({
    queryKey: ['region-rules'],
    queryFn: () => apiFetch<{ rules: RegionTaxRuleDto[] }>('/tax-config/region-rules'),
  });

  const items = React.useMemo(
    () => (itemsQ.data?.items ?? []).filter((it) => it.isActive !== false),
    [itemsQ.data],
  );
  const customerLedgers = React.useMemo(
    () => (ledgersQ.data?.items ?? []).filter((l) => l.isActive !== false && (l.category === 'BUYER' || l.category === 'BOTH')),
    [ledgersQ.data],
  );
  const rules = React.useMemo(() => {
    const m: Record<string, TaxMode> = {};
    for (const r of rulesQ.data?.rules ?? []) m[r.region] = r.taxMode;
    return m;
  }, [rulesQ.data]);

  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const streamRef = React.useRef<MediaStream | null>(null);
  const lastScanRef = React.useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const itemsRef = React.useRef<ItemDto[]>(items);
  itemsRef.current = items;

  const [camActive, setCamActive] = React.useState(false);
  const [camErr, setCamErr] = React.useState<string | null>(null);
  const [manualCode, setManualCode] = React.useState('');
  const [msg, setMsg] = React.useState<{ ok: boolean; text: string } | null>(null);
  const [partyId, setPartyId] = React.useState('');
  const [creditCash, setCreditCash] = React.useState<'CASH' | 'CREDIT'>('CASH');
  const [received, setReceived] = React.useState('');
  const [cart, setCart] = React.useState<CartLine[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [savedBillNo, setSavedBillNo] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!partyId && customerLedgers.length > 0) setPartyId(customerLedgers[0]!.id);
  }, [customerLedgers, partyId]);

  const stopCamera = React.useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    setCamActive(false);
  }, []);

  React.useEffect(() => () => stopCamera(), [stopCamera]);

  const addCode = React.useCallback(async (raw: string, fromCamera = false) => {
    const clean = raw.trim();
    if (!clean) return;
    const upper = clean.toUpperCase();
    if (fromCamera) {
      const now = Date.now();
      if (lastScanRef.current.code === upper && now - lastScanRef.current.at < 1400) {
        return;
      }
      lastScanRef.current = { code: upper, at: now };
    }
    try {
      const res = await apiFetch<{
        kind: 'UNIQUE' | 'LEGACY';
        barcode: { barcode: string; status: 'AVAILABLE' | 'SOLD' | 'VOID'; billNumber: string | null } | null;
        item: ItemDto;
      }>(`/barcodes/lookup?code=${encodeURIComponent(clean)}`);
      if (res.kind === 'UNIQUE' && res.barcode && res.barcode.status !== 'AVAILABLE') {
        setMsg({
          ok: false,
          text: `Blocked: "${res.barcode.barcode}" already ${res.barcode.status}${res.barcode.billNumber ? ` (Bill ${res.barcode.billNumber})` : ''}`,
        });
        return;
      }
      const serial = res.kind === 'UNIQUE' && res.barcode ? res.barcode.barcode : undefined;
      try {
        navigator.vibrate?.(55);
      } catch {
        // ignore vibration unsupported
      }
      let wasDup = false;
      setCart((prev) => {
        if (serial && prev.some((c) => c.barcodes.includes(serial))) {
          wasDup = true;
          return prev;
        }
        const idx = prev.findIndex((c) => c.item.id === res.item.id);
        if (idx >= 0) {
          const cur = prev[idx]!;
          const next = [...prev];
          next[idx] = {
            ...cur,
            qty: cur.qty + 1,
            barcodes: serial ? [...cur.barcodes, serial] : cur.barcodes,
          };
          return next;
        }
        return [
          ...prev,
          {
            item: res.item,
            qty: 1,
            rate: String(res.item.saleRate || res.item.mrp || '0'),
            discountPct: '0',
            barcodes: serial ? [serial] : [],
          },
        ];
      });
      if (wasDup) {
        setMsg({ ok: false, text: `Duplicate scan blocked: "${serial}" is already in cart` });
      } else {
        setSavedBillNo(null);
        setMsg({
          ok: true,
          text: serial ? `Scanned ${serial} — ${res.item.name}` : `Scanned ${res.item.code} (legacy) — ${res.item.name}`,
        });
      }
    } catch {
      setMsg({ ok: false, text: `No barcode or product found for "${clean}"` });
    }
  }, []);

  // Attach stream whenever <video> mounts after camActive turns true
  React.useEffect(() => {
    if (camActive && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => null);
    }
  }, [camActive]);

  async function handlePhotoScan(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
    if (!Ctor) {
      setCamErr('Barcode auto-detection needs Chrome on Android. Please type the code below.');
      return;
    }
    try {
      const bitmap = await createImageBitmap(file);
      const detector = new Ctor({
        formats: ['code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'qr_code'],
      });
      const found = await detector.detect(bitmap as unknown as HTMLVideoElement);
      bitmap.close?.();
      if (found[0]?.rawValue) {
        void addCode(found[0].rawValue, false);
        setCamErr(null);
      } else {
        setMsg({ ok: false, text: 'No barcode detected in photo — try holding closer and steady.' });
      }
    } catch {
      setMsg({ ok: false, text: 'Could not read barcode from photo.' });
    }
  }

  async function startCamera() {
    setCamErr(null);
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCamErr('Live camera requires HTTPS. Open the HTTPS mobile link (not http://192.168...) or tap Scan Photo below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCamActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => null);
      }
      const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;
      if (!Ctor) {
        setCamErr('Auto-scan is supported on Chrome/Android. On this browser, type the code below.');
        return;
      }
      const detector = new Ctor({
        formats: ['code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'qr_code'],
      });
      const loop = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          if (videoRef.current.readyState >= 2) {
            const found = await detector.detect(videoRef.current);
            if (found[0]?.rawValue) {
              void addCode(found[0].rawValue, true);
            }
          }
        } catch {
          // ignore transient frame errors
        }
        if (streamRef.current) {
          window.setTimeout(() => {
            void loop();
          }, 260);
        }
      };
      window.setTimeout(() => {
        void loop();
      }, 450);
    } catch (e) {
      stopCamera();
      setCamErr(e instanceof Error ? e.message : 'Camera permission denied.');
    }
  }

  const party = customerLedgers.find((l) => l.id === partyId);
  const taxMode: TaxMode = party ? (rules[party.region] ?? 'CGST_SGST') : 'CGST_SGST';

  const calc = React.useMemo(() => {
    if (cart.length === 0) return calculateBill({ lines: [], taxMode });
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

  async function saveSale() {
    if (!partyId || cart.length === 0) return;
    setSaving(true);
    setMsg(null);
    try {
      const recVal = received.trim() !== '' ? received : creditCash === 'CASH' ? calc.total : '0';
      const docType = company === 'BHAGAVATHI' ? 'SALE_HARDWARE' : 'SALE_GST';
      const res = await apiFetch<{ billNumber: string }>('/sales', {
        method: 'POST',
        body: JSON.stringify({
          docType,
          date: new Date().toISOString().slice(0, 10),
          partyId,
          counter: 'Mobile Scan',
          saleType: 'RETAIL',
          creditCash,
          freight: '0',
          otherCharges: '0',
          received: recVal,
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
      setSavedBillNo(res.billNumber);
      setCart([]);
      setReceived('');
      notifyDataChanged();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['bills'] }),
        qc.invalidateQueries({ queryKey: ['dashboard-tiles'] }),
        qc.invalidateQueries({ queryKey: ['stock-summary'] }),
      ]);
      onSaved?.();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Failed to save bill' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="absolute inset-0 z-40 flex flex-col justify-end bg-black/55 backdrop-blur-[4px]" onClick={onClose}>
      <div
        className={`flex max-h-[94%] flex-col overflow-hidden rounded-t-[28px] border-t shadow-2xl ${theme.sheetText}`}
        style={{ background: theme.sheetBg, borderColor: theme.sheetBorder }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-current opacity-25" />
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-sm font-extrabold">
              <ScanBarcode className="h-4 w-4 text-[#F6E082]" /> Scan Barcode Sale
            </h3>
            <p className="font-mono text-[10px] opacity-70">Point camera at a barcode label to add to bill</p>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-white/12 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 pb-6">
          {/* Camera Preview */}
          <div className="relative overflow-hidden rounded-2xl border border-white/20 bg-black/70">
            {camActive ? (
              <>
                <video ref={videoRef} playsInline muted className="h-40 w-full object-cover" />
                <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-[#F6E082]/90 shadow-[0_0_12px_#F6E082]" />
                <button
                  type="button"
                  onClick={stopCamera}
                  className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[10px] font-bold text-white cursor-pointer"
                >
                  <CameraOff className="h-3 w-3" /> Stop
                </button>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 py-5">
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] px-4 py-2 text-xs font-extrabold text-[#28104F] cursor-pointer"
                  >
                    <Camera className="h-4 w-4" /> Open Camera Scanner
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-bold text-white">
                    <ScanBarcode className="h-3.5 w-3.5 text-[#F6E082]" /> Scan Photo
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => void handlePhotoScan(e)}
                      className="hidden"
                    />
                  </label>
                </div>
                <span className="text-[10px] opacity-65">Live camera works on HTTPS Chrome / Android</span>
              </div>
            )}
          </div>

          {camErr && (
            <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-[10.5px] font-medium text-amber-200">
              {camErr}
            </div>
          )}

          {/* Manual Code Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void addCode(manualCode, false);
              setManualCode('');
            }}
            className="flex gap-2"
          >
            <input
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Or type code (e.g. CG-HERO-002)"
              className="min-w-0 flex-1 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs text-white placeholder:text-white/45 outline-none focus:border-[#E1C07B]"
            />
            <button
              type="submit"
              className="rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-[#F6E082] cursor-pointer"
            >
              Add
            </button>
          </form>

          {savedBillNo && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0" /> Saved bill {savedBillNo}!
            </div>
          )}
          {msg && (
            <div className={`text-[11px] font-bold ${msg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{msg.text}</div>
          )}

          {/* Scanned Cart */}
          {cart.length > 0 && (
            <div className="divide-y divide-white/10 rounded-2xl border border-white/15 bg-white/8">
              {cart.map((c) => (
                <div key={c.item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold">{c.item.name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[9.5px] opacity-80">
                      <span>{c.item.code} · ₹{formatINR(c.rate, 0)}</span>
                      <label className="inline-flex items-center gap-1">
                        <span>Dis%</span>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={c.discountPct}
                          onChange={(e) => {
                            const val = e.target.value;
                            const n = Number(val);
                            const safe = val === '' ? '' : Number.isFinite(n) ? String(Math.max(0, Math.min(100, n))) : '0';
                            setCart((p) => p.map((x) => (x.item.id === c.item.id ? { ...x, discountPct: safe } : x)));
                          }}
                          className="w-11 rounded border border-white/25 bg-white/10 px-1 py-0.5 text-right text-[9.5px] font-bold text-white outline-none tabular-nums"
                        />
                      </label>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setCart((p) =>
                          c.qty <= 1 ? p.filter((x) => x.item.id !== c.item.id) : p.map((x) => (x.item.id === c.item.id ? { ...x, qty: x.qty - 1 } : x)),
                        )
                      }
                      className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/12 cursor-pointer"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-6 text-center font-extrabold tabular-nums">{c.qty}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setCart((p) => p.map((x) => (x.item.id === c.item.id ? { ...x, qty: x.qty + 1 } : x)))
                      }
                      className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/12 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCart((p) => p.filter((x) => x.item.id !== c.item.id))}
                      className="ml-1 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Checkout */}
          <div className="space-y-2 rounded-2xl border border-white/15 bg-white/8 p-3">
            <select
              value={partyId}
              onChange={(e) => setPartyId(e.target.value)}
              className="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs text-white outline-none [color-scheme:dark] [&>option]:bg-[#1B1230] [&>option]:text-white"
            >
              {customerLedgers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              {(['CASH', 'CREDIT'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setCreditCash(m)}
                  className={`rounded-xl py-1.5 text-[11px] font-bold cursor-pointer ${
                    creditCash === m ? 'bg-[#E1C07B] text-[#28104F]' : 'bg-white/10 opacity-75'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between text-xs font-extrabold">
              <span className="opacity-75">Net Total</span>
              <span className="text-base text-[#F6E082] tabular-nums">₹ {formatINR(calc.total)}</span>
            </div>
            <input
              type="number"
              step="0.01"
              value={received}
              onChange={(e) => setReceived(e.target.value)}
              placeholder={`Received (₹) — default ${creditCash === 'CASH' ? calc.total : '0'}`}
              className="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs text-white placeholder:text-white/45 outline-none tabular-nums"
            />
            <button
              type="button"
              disabled={saving || cart.length === 0}
              onClick={() => void saveSale()}
              className="w-full rounded-2xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] py-2.5 text-xs font-extrabold text-[#28104F] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving…' : 'Save Scanned Sale'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
