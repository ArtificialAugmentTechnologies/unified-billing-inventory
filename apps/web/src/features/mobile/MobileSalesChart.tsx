// # Luxury Interactive Mobile Revenue Pulse Chart (Area Spline + Gradient Bars, touch/pointer scrub)
import React from 'react';
import { formatINR } from '@ubi/shared';
import { BarChart3, TrendingUp } from 'lucide-react';

export interface MobileChartPoint {
  label: string;
  sales: number;
  purchases: number;
}

type UiTheme = 'v1' | 'v2' | 'v3';
type DashPeriod = '7d' | 'month' | 'year';
type ChartMode = 'area' | 'bars';

function formatCompactINR(v: number): string {
  const abs = Math.abs(v);
  if (abs === 0) return '₹0';
  if (abs >= 1e7) {
    const cr = v / 1e7;
    return `₹${Math.abs(cr) >= 10 ? cr.toFixed(0) : cr.toFixed(1)}Cr`;
  }
  if (abs >= 1e5) {
    const l = v / 1e5;
    return `₹${Math.abs(l) >= 10 ? l.toFixed(0) : l.toFixed(1)}L`;
  }
  if (abs >= 1e3) {
    const k = v / 1e3;
    return `₹${Math.abs(k) >= 10 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `₹${Math.round(v)}`;
}

/** Monotone-clamped smooth cubic Bezier path — zero overshoot below ₹0 or past peaks. */
function buildSmoothPath(pts: { x: number; y: number }[], minY: number, maxY: number): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0]!.x.toFixed(2)} ${pts[0]!.y.toFixed(2)}`;
  if (pts.length === 2) {
    return `M ${pts[0]!.x.toFixed(2)} ${pts[0]!.y.toFixed(2)} L ${pts[1]!.x.toFixed(2)} ${pts[1]!.y.toFixed(2)}`;
  }
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  let d = `M ${pts[0]!.x.toFixed(2)} ${pts[0]!.y.toFixed(2)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    const segLo = Math.max(minY, Math.min(p1.y, p2.y));
    const segHi = Math.min(maxY, Math.max(p1.y, p2.y));
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clamp(p1.y + (p2.y - p0.y) / 6, segLo, segHi);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clamp(p2.y - (p3.y - p1.y) / 6, segLo, segHi);
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

const CHART_W = 320;
const CHART_H = 148;
const PAD_L = 40;
const PAD_R = 10;
const PAD_T = 12;
const PAD_B = 24;
const PLOT_W = CHART_W - PAD_L - PAD_R;
const PLOT_H = CHART_H - PAD_T - PAD_B;
const BASE_Y = PAD_T + PLOT_H;

export function MobileSalesChart({
  chart,
  period,
  onPeriodChange,
  cashAmt,
  creditAmt,
  uiTheme,
  loading = false,
}: {
  chart: MobileChartPoint[];
  period: DashPeriod;
  onPeriodChange: (p: DashPeriod) => void;
  cashAmt: number;
  creditAmt: number;
  uiTheme: UiTheme;
  loading?: boolean;
}) {
  const [mode, setMode] = React.useState<ChartMode>('area');
  const [showSales, setShowSales] = React.useState(true);
  const [showPurchases, setShowPurchases] = React.useState(true);
  const [selectedIdx, setSelectedIdx] = React.useState<number | null>(null);
  const svgRef = React.useRef<SVGSVGElement | null>(null);
  const gradId = React.useId().replaceAll(':', '');

  // Reset manual selection when period or data shape changes
  React.useEffect(() => {
    setSelectedIdx(null);
  }, [period, chart.length]);

  const isLight = uiTheme === 'v2';

  const palette = isLight
    ? {
        bg: 'linear-gradient(155deg, #FFFFFF 0%, #F7F1FA 100%)',
        border: '#DFD1EC',
        title: 'text-[#23112B]',
        sub: 'text-[#6A5678]',
        grid: 'rgba(109, 40, 217, 0.14)',
        axis: '#6A5678',
        salesStroke: '#6D28D9',
        salesFillTop: 'rgba(109, 40, 217, 0.30)',
        salesFillBot: 'rgba(109, 40, 217, 0.02)',
        salesBarTop: '#7C3AED',
        salesBarBot: '#5B21B6',
        salesText: 'text-[#6D28D9]',
        salesDot: 'bg-[#6D28D9]',
        purchStroke: '#059669',
        purchFillTop: 'rgba(5, 150, 105, 0.25)',
        purchFillBot: 'rgba(5, 150, 105, 0.02)',
        purchBarTop: '#10B981',
        purchBarBot: '#047857',
        purchText: 'text-emerald-700',
        purchDot: 'bg-emerald-600',
        chipBg: 'bg-[#F0E8F7]',
        chipText: 'text-[#523F5C]',
        chipActive: 'bg-[#6D28D9] text-white shadow-sm',
        stripBg: 'bg-[#F4EEF9] border-[#E5D8F2]',
        colHighlight: 'rgba(109, 40, 217, 0.08)',
        crosshair: 'rgba(109, 40, 217, 0.35)',
        divider: 'border-[#E6D9F1]',
        haloFill: '#FFFFFF',
      }
    : uiTheme === 'v1'
      ? {
          bg: 'linear-gradient(155deg, rgba(35,17,43,0.96) 0%, rgba(56,28,70,0.94) 100%)',
          border: 'rgba(229,184,105,0.28)',
          title: 'text-white',
          sub: 'text-purple-200/70',
          grid: 'rgba(229, 184, 105, 0.14)',
          axis: 'rgba(233, 213, 255, 0.65)',
          salesStroke: '#F6E082',
          salesFillTop: 'rgba(246, 224, 130, 0.36)',
          salesFillBot: 'rgba(246, 224, 130, 0.02)',
          salesBarTop: '#F6E082',
          salesBarBot: '#C89B45',
          salesText: 'text-[#F6E082]',
          salesDot: 'bg-[#F6E082]',
          purchStroke: '#34D399',
          purchFillTop: 'rgba(52, 211, 153, 0.30)',
          purchFillBot: 'rgba(52, 211, 153, 0.02)',
          purchBarTop: '#34D399',
          purchBarBot: '#059669',
          purchText: 'text-emerald-300',
          purchDot: 'bg-emerald-400',
          chipBg: 'bg-white/10',
          chipText: 'text-purple-100/80',
          chipActive: 'bg-[#E5B869] text-[#23112B] shadow-sm',
          stripBg: 'bg-white/8 border-white/12',
          colHighlight: 'rgba(229, 184, 105, 0.11)',
          crosshair: 'rgba(246, 224, 130, 0.48)',
          divider: 'border-white/12',
          haloFill: '#23112B',
        }
      : {
          bg: 'linear-gradient(155deg, #28104F 0%, #3E1F63 55%, #1F234B 100%)',
          border: 'rgba(225,192,123,0.30)',
          title: 'text-white',
          sub: 'text-purple-200/75',
          grid: 'rgba(225, 192, 123, 0.15)',
          axis: 'rgba(233, 213, 255, 0.68)',
          salesStroke: '#F6E082',
          salesFillTop: 'rgba(246, 224, 130, 0.36)',
          salesFillBot: 'rgba(225, 192, 123, 0.02)',
          salesBarTop: '#F6E082',
          salesBarBot: '#B78D33',
          salesText: 'text-[#F6E082]',
          salesDot: 'bg-[#F6E082]',
          purchStroke: '#34D399',
          purchFillTop: 'rgba(52, 211, 153, 0.30)',
          purchFillBot: 'rgba(52, 211, 153, 0.02)',
          purchBarTop: '#34D399',
          purchBarBot: '#059669',
          purchText: 'text-emerald-300',
          purchDot: 'bg-emerald-400',
          chipBg: 'bg-white/10',
          chipText: 'text-purple-100/80',
          chipActive: 'bg-[#E1C07B] text-[#28104F] shadow-sm',
          stripBg: 'bg-white/8 border-white/14',
          colHighlight: 'rgba(225, 192, 123, 0.12)',
          crosshair: 'rgba(246, 224, 130, 0.50)',
          divider: 'border-white/12',
          haloFill: '#28104F',
        };

  // Safe default active point: latest non-zero bucket, otherwise last bucket
  const defaultIdx = React.useMemo(() => {
    if (!chart.length) return -1;
    for (let i = chart.length - 1; i >= 0; i--) {
      if ((chart[i]!.sales || 0) > 0 || (chart[i]!.purchases || 0) > 0) return i;
    }
    return chart.length - 1;
  }, [chart]);

  const activeIdx =
    selectedIdx !== null && selectedIdx >= 0 && selectedIdx < chart.length ? selectedIdx : defaultIdx;
  const activePoint = activeIdx >= 0 ? chart[activeIdx] : undefined;
  const netVal = activePoint ? activePoint.sales - activePoint.purchases : 0;

  // Compute safe max scale
  const maxVal = React.useMemo(() => {
    const vals: number[] = [];
    for (const pt of chart) {
      if (showSales) vals.push(Math.max(0, Number(pt.sales) || 0));
      if (showPurchases) vals.push(Math.max(0, Number(pt.purchases) || 0));
    }
    const raw = Math.max(0, ...vals);
    if (raw <= 0) return 1000;
    return raw * 1.16;
  }, [chart, showSales, showPurchases]);

  const stepX = chart.length > 1 ? PLOT_W / (chart.length - 1) : 0;
  const getX = (i: number) => {
    if (chart.length <= 1) return PAD_L + PLOT_W / 2;
    return PAD_L + i * stepX;
  };
  const getBarCenterX = (i: number) => {
    if (chart.length === 0) return PAD_L + PLOT_W / 2;
    const slotW = PLOT_W / chart.length;
    return PAD_L + slotW * i + slotW / 2;
  };
  const getY = (val: number) => {
    const safe = Number.isFinite(val) ? Math.max(0, val) : 0;
    return BASE_Y - (safe / maxVal) * PLOT_H;
  };

  const salesPts = chart.map((pt, i) => ({ x: getX(i), y: getY(pt.sales) }));
  const purchPts = chart.map((pt, i) => ({ x: getX(i), y: getY(pt.purchases) }));

  const salesLinePath = buildSmoothPath(salesPts, PAD_T, BASE_Y);
  const purchLinePath = buildSmoothPath(purchPts, PAD_T, BASE_Y);
  const buildAreaPath = (pts: { x: number; y: number }[], line: string) => {
    if (pts.length < 2) return '';
    return `${line} L ${pts[pts.length - 1]!.x.toFixed(2)} ${BASE_Y.toFixed(2)} L ${pts[0]!.x.toFixed(2)} ${BASE_Y.toFixed(2)} Z`;
  };
  const salesAreaPath = buildAreaPath(salesPts, salesLinePath);
  const purchAreaPath = buildAreaPath(purchPts, purchLinePath);

  const ticks = [0, 0.33, 0.66, 1].map((t) => ({
    y: BASE_Y - t * PLOT_H,
    label: formatCompactINR(maxVal * t),
  }));

  function selectFromClientX(clientX: number) {
    if (!svgRef.current || chart.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((clientX - rect.left) / rect.width) * CHART_W;
    const clamped = Math.max(PAD_L, Math.min(PAD_L + PLOT_W, relX));
    const idx =
      mode === 'bars'
        ? Math.floor(((clamped - PAD_L) / PLOT_W) * chart.length)
        : chart.length <= 1
          ? 0
          : Math.round((clamped - PAD_L) / stepX);
    setSelectedIdx(Math.max(0, Math.min(chart.length - 1, idx)));
  }

  function toggleSeries(kind: 'sales' | 'purchases') {
    if (kind === 'sales') {
      if (showSales && !showPurchases) return;
      setShowSales((v) => !v);
    } else {
      if (showPurchases && !showSales) return;
      setShowPurchases((v) => !v);
    }
  }

  const slotW = chart.length > 0 ? PLOT_W / chart.length : PLOT_W;
  const barW = Math.min(14, Math.max(4, slotW * (showSales && showPurchases ? 0.34 : 0.52)));
  const cashSum = cashAmt + creditAmt;
  const cashPct = cashSum > 0 ? Math.round((cashAmt / cashSum) * 100) : 0;
  const creditPct = cashSum > 0 ? 100 - cashPct : 0;

  const periodLabel = period === '7d' ? 'Last 7 days' : period === 'month' ? 'This month' : 'This year';

  return (
    <div
      className="rounded-2xl border p-2.5 shadow-lg backdrop-blur-xl"
      style={{ backgroundImage: palette.bg, borderColor: palette.border }}
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className={`flex items-center gap-1.5 text-[12px] font-extrabold leading-tight ${palette.title}`}>
            <span>Revenue Pulse</span>
          </div>
          <div className={`text-[9.5px] font-medium ${palette.sub}`}>
            {periodLabel} · Tap or drag chart
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {/* Area / Bars Switch */}
          <div className={`flex rounded-full p-0.5 ${palette.chipBg}`}>
            <button
              type="button"
              onClick={() => setMode('area')}
              aria-label="Area chart"
              className={`rounded-full p-1 transition cursor-pointer ${mode === 'area' ? palette.chipActive : palette.chipText}`}
            >
              <TrendingUp className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setMode('bars')}
              aria-label="Bar chart"
              className={`rounded-full p-1 transition cursor-pointer ${mode === 'bars' ? palette.chipActive : palette.chipText}`}
            >
              <BarChart3 className="h-3 w-3" />
            </button>
          </div>

          {/* 7D | Month | Year Switch */}
          <div className={`flex rounded-full p-0.5 text-[9px] font-bold ${palette.chipBg}`}>
            {(['7d', 'month', 'year'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onPeriodChange(p)}
                className={`rounded-full px-1.5 py-0.5 uppercase transition cursor-pointer ${
                  period === p ? palette.chipActive : palette.chipText
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Selected Bucket Live Stat Strip */}
      <div className={`mt-2 flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 ${palette.stripBg}`}>
        <div className="min-w-0">
          <div className={`font-mono text-[8.5px] font-bold uppercase tracking-wider ${palette.sub}`}>
            Selected
          </div>
          <div className={`truncate font-mono text-[10.5px] font-extrabold ${palette.title}`}>
            {activePoint?.label ?? '—'}
          </div>
        </div>
        <div className="text-right">
          <div className={`text-[8px] font-bold uppercase ${palette.sub}`}>Sales</div>
          <div className={`text-[10.5px] font-extrabold tabular-nums ${palette.salesText}`}>
            ₹{formatINR(String(activePoint?.sales ?? 0), 0)}
          </div>
        </div>
        <div className="text-right">
          <div className={`text-[8px] font-bold uppercase ${palette.sub}`}>Purch</div>
          <div className={`text-[10.5px] font-extrabold tabular-nums ${palette.purchText}`}>
            ₹{formatINR(String(activePoint?.purchases ?? 0), 0)}
          </div>
        </div>
        <div className="text-right">
          <div className={`text-[8px] font-bold uppercase ${palette.sub}`}>Net</div>
          <div
            className={`text-[10.5px] font-extrabold tabular-nums ${
              netVal >= 0 ? (isLight ? 'text-emerald-700' : 'text-emerald-300') : isLight ? 'text-rose-700' : 'text-rose-300'
            }`}
          >
            {netVal >= 0 ? '+' : '-'}₹{formatINR(String(Math.abs(netVal)), 0)}
          </div>
        </div>
      </div>

      {/* Interactive SVG Chart */}
      <div className="relative mt-2">
        {loading && chart.length === 0 ? (
          <div className={`flex h-[152px] items-center justify-center text-[11px] font-medium ${palette.sub}`}>
            Loading chart…
          </div>
        ) : chart.length === 0 ? (
          <div className={`flex h-[152px] items-center justify-center text-[11px] font-medium ${palette.sub}`}>
            No sales or purchases in this period.
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            className="h-[152px] w-full touch-pan-y select-none overflow-visible"
            onPointerDown={(e) => selectFromClientX(e.clientX)}
            onPointerMove={(e) => {
              if (e.buttons === 1 || e.pointerType === 'mouse') selectFromClientX(e.clientX);
            }}
          >
            <defs>
              <linearGradient id={`sg-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={palette.salesFillTop} />
                <stop offset="100%" stopColor={palette.salesFillBot} />
              </linearGradient>
              <linearGradient id={`pg-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={palette.purchFillTop} />
                <stop offset="100%" stopColor={palette.purchFillBot} />
              </linearGradient>
              <linearGradient id={`sb-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={palette.salesBarTop} />
                <stop offset="100%" stopColor={palette.salesBarBot} />
              </linearGradient>
              <linearGradient id={`pb-${gradId}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={palette.purchBarTop} />
                <stop offset="100%" stopColor={palette.purchBarBot} />
              </linearGradient>
            </defs>

            {/* Horizontal dashed gridlines & Y-axis ticks */}
            {ticks.map((tk) => (
              <g key={tk.y}>
                <line
                  x1={PAD_L}
                  x2={PAD_L + PLOT_W}
                  y1={tk.y}
                  y2={tk.y}
                  stroke={palette.grid}
                  strokeDasharray={tk.y === BASE_Y ? undefined : '3 3'}
                  strokeWidth="1"
                />
                <text
                  x={PAD_L - 5}
                  y={tk.y + 3}
                  textAnchor="end"
                  fill={palette.axis}
                  fontSize="8.5"
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {tk.label}
                </text>
              </g>
            ))}

            {/* Area Spline Mode */}
            {mode === 'area' && (
              <>
                {showPurchases && purchAreaPath && (
                  <path d={purchAreaPath} fill={`url(#pg-${gradId})`} />
                )}
                {showSales && salesAreaPath && (
                  <path d={salesAreaPath} fill={`url(#sg-${gradId})`} />
                )}
                {showPurchases && purchLinePath && (
                  <path
                    d={purchLinePath}
                    fill="none"
                    stroke={palette.purchStroke}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                {showSales && salesLinePath && (
                  <path
                    d={salesLinePath}
                    fill="none"
                    stroke={palette.salesStroke}
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Subtle dots on non-zero points */}
                {showPurchases &&
                  purchPts.map((pt, i) =>
                    (chart[i]?.purchases ?? 0) > 0 && i !== activeIdx ? (
                      <circle key={`pd-${i}`} cx={pt.x} cy={pt.y} r="2.2" fill={palette.purchStroke} opacity="0.85" />
                    ) : null,
                  )}
                {showSales &&
                  salesPts.map((pt, i) =>
                    (chart[i]?.sales ?? 0) > 0 && i !== activeIdx ? (
                      <circle key={`sd-${i}`} cx={pt.x} cy={pt.y} r="2.3" fill={palette.salesStroke} opacity="0.9" />
                    ) : null,
                  )}

                {/* Vertical crosshair + active glowing dots */}
                {activeIdx >= 0 && (
                  <g>
                    <line
                      x1={getX(activeIdx)}
                      x2={getX(activeIdx)}
                      y1={PAD_T}
                      y2={BASE_Y}
                      stroke={palette.crosshair}
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    {showPurchases && purchPts[activeIdx] && (
                      <>
                        <circle
                          cx={purchPts[activeIdx]!.x}
                          cy={purchPts[activeIdx]!.y}
                          r="6"
                          fill={palette.purchStroke}
                          opacity="0.26"
                        />
                        <circle
                          cx={purchPts[activeIdx]!.x}
                          cy={purchPts[activeIdx]!.y}
                          r="3.2"
                          fill={palette.purchStroke}
                          stroke={palette.haloFill}
                          strokeWidth="1.5"
                        />
                      </>
                    )}
                    {showSales && salesPts[activeIdx] && (
                      <>
                        <circle
                          cx={salesPts[activeIdx]!.x}
                          cy={salesPts[activeIdx]!.y}
                          r="6.5"
                          fill={palette.salesStroke}
                          opacity="0.28"
                        />
                        <circle
                          cx={salesPts[activeIdx]!.x}
                          cy={salesPts[activeIdx]!.y}
                          r="3.5"
                          fill={palette.salesStroke}
                          stroke={palette.haloFill}
                          strokeWidth="1.6"
                        />
                      </>
                    )}
                  </g>
                )}
              </>
            )}

            {/* Sleek Gradient Bars Mode */}
            {mode === 'bars' &&
              chart.map((pt, i) => {
                const cx = getBarCenterX(i);
                const isAct = i === activeIdx;
                const sH = Math.max(pt.sales > 0 ? 3 : 0, BASE_Y - getY(pt.sales));
                const pH = Math.max(pt.purchases > 0 ? 3 : 0, BASE_Y - getY(pt.purchases));
                const both = showSales && showPurchases;
                return (
                  <g key={`${pt.label}-${i}`}>
                    {isAct && (
                      <rect
                        x={cx - slotW / 2 + 1}
                        y={PAD_T - 2}
                        width={Math.max(4, slotW - 2)}
                        height={PLOT_H + 4}
                        rx="6"
                        fill={palette.colHighlight}
                      />
                    )}
                    {showSales && sH > 0 && (
                      <rect
                        x={both ? cx - barW - 1 : cx - barW / 2}
                        y={BASE_Y - sH}
                        width={barW}
                        height={sH}
                        rx="3"
                        fill={`url(#sb-${gradId})`}
                        opacity={isAct ? 1 : 0.78}
                      />
                    )}
                    {showPurchases && pH > 0 && (
                      <rect
                        x={both ? cx + 1 : cx - barW / 2}
                        y={BASE_Y - pH}
                        width={barW}
                        height={pH}
                        rx="3"
                        fill={`url(#pb-${gradId})`}
                        opacity={isAct ? 1 : 0.78}
                      />
                    )}
                  </g>
                );
              })}

            {/* Smart X-axis Labels (zero overlap on 12-month Year view) */}
            {chart.map((pt, i) => {
              const showTick =
                period !== 'year' || i === 0 || i === chart.length - 1 || i % 2 === 0 || i === activeIdx;
              if (!showTick) return null;
              const x = mode === 'bars' ? getBarCenterX(i) : getX(i);
              const isAct = i === activeIdx;
              return (
                <text
                  key={`xl-${pt.label}-${i}`}
                  x={x}
                  y={CHART_H - 6}
                  textAnchor="middle"
                  fill={isAct ? (isLight ? '#23112B' : '#F6E082') : palette.axis}
                  fontWeight={isAct ? '700' : '500'}
                  fontSize={period === 'year' ? '8' : '8.5'}
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                >
                  {pt.label}
                </text>
              );
            })}
          </svg>
        )}
      </div>

      {/* Interactive Series Legend Pills */}
      <div className="mt-1 flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => toggleSeries('sales')}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[9.5px] font-bold transition cursor-pointer ${
            showSales
              ? isLight
                ? 'border-[#6D28D9]/30 bg-[#6D28D9]/10 text-[#6D28D9]'
                : 'border-[#F6E082]/40 bg-[#F6E082]/12 text-[#F6E082]'
              : `border-transparent opacity-45 ${palette.sub}`
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${palette.salesDot}`} />
          Sales
        </button>
        <button
          type="button"
          onClick={() => toggleSeries('purchases')}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[9.5px] font-bold transition cursor-pointer ${
            showPurchases
              ? isLight
                ? 'border-emerald-600/30 bg-emerald-500/10 text-emerald-700'
                : 'border-emerald-400/40 bg-emerald-400/12 text-emerald-300'
              : `border-transparent opacity-45 ${palette.sub}`
          }`}
        >
          <span className={`h-2 w-2 rounded-full ${palette.purchDot}`} />
          Purchases
        </button>
      </div>

      {/* Integrated Cash vs Credit Split Ratio Bar */}
      <div className={`mt-2.5 border-t pt-2 ${palette.divider}`}>
        <div className="mb-1 flex justify-between text-[9.5px] font-bold tabular-nums">
          <span className={palette.purchText}>
            Cash {cashPct}% (₹{formatINR(String(cashAmt), 0)})
          </span>
          <span className={palette.salesText}>
            Credit {creditPct}% (₹{formatINR(String(creditAmt), 0)})
          </span>
        </div>
        <div className={`flex h-2 overflow-hidden rounded-full ${isLight ? 'bg-[#E9DDF5]' : 'bg-white/12'}`}>
          {cashSum > 0 ? (
            <>
              <div className="h-full bg-gradient-to-r from-emerald-500 to-emerald-400 transition-all duration-300" style={{ width: `${cashPct}%` }} />
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${creditPct}%`,
                  background: isLight
                    ? 'linear-gradient(90deg, #7C3AED 0%, #5B21B6 100%)'
                    : 'linear-gradient(90deg, #E5B869 0%, #F6E082 100%)',
                }}
              />
            </>
          ) : (
            <div className="h-full w-full opacity-25" />
          )}
        </div>
      </div>
    </div>
  );
}
