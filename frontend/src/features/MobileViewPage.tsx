// # Standalone Fixed-Viewport Executive Mobile App (/mobile)
// # Zero outer scroll on desktop, zero desktop redirects, Apple Liquid Glass UI, live Dashboard analytics.
import React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { setUiLanguage } from '../i18n';
import { formatDate, formatINR, PURCHASE_DOC_TYPES, SALES_DOC_TYPES, type CompanyCode } from '@ubi/shared';
import {
  Archive,
  ArrowRight,
  BarChart3,
  BookOpen,
  Boxes,
  Building2,
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Home,
  LogOut,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Receipt,
  RefreshCw,
  ScanBarcode,
  Search,
  Share2,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import { ApiError, apiFetch } from '../lib/api';
import { subscribeSnapshotRefresh } from '../lib/cache';
import type { CompanyProfileDto, CompanySummaryDto, LedgerDto, MeDto } from '../lib/types';
import { A2FullLogo } from '../components/A2Brand';
import { MobileSalesChart } from './mobile/MobileSalesChart';
import { MobileScanSaleSheet } from './mobile/MobileScanSaleSheet';
import {
  MobileArchiveSummaryCard,
  MobileBillDetailSheet,
  MobilePartyActivitySheet,
  MobilePartyFormSheet,
  MobileProductSheet,
  MobileQuickPurchaseSheet,
  MobileQuickSaleSheet,
  MobileReportsSheet,
  MobileSpotlightSheet,
  MobileStockLedgerSheet,
  MobileVouchersSheet,
  type MobileBillSummary,
  type MobileSheetTheme,
  type MobileStockRow,
} from './mobile/MobileSheets';

type MobileTab = 'overview' | 'stock' | 'bills' | 'parties';
type UiTheme = 'v1' | 'v2' | 'v3';
type DashPeriod = '7d' | 'month' | 'year';
type StockFilter = 'ALL' | 'IN' | 'LOW' | 'OUT';
type BillsSubTab = 'SALES' | 'PURCHASES' | 'QUOTES' | 'ARCHIVE';

interface DashboardTilesDto {
  totalSales: string;
  totalPurchases: string;
  periodCashSales: string;
  periodCreditSales: string;
  receivables: string;
  inventoryValue: string;
  todayTransactions: number;
  stockOverview: { inStock: number; lowStock: number; outOfStock: number; total: number };
  topCustomers: { name: string; total: string }[];
  recentTransactions: {
    id: string;
    docType?: string;
    type: string;
    billNumber: string;
    partyName: string;
    amount: string;
    date: string;
    status: string;
  }[];
  chart: { label: string; sales: number; purchases: number }[];
}

const THEME_META: Record<
  UiTheme,
  {
    label: string;
    desc: string;
    swatch: string;
    shellBg: string;
    isDarkShell: boolean;
    heroOverlay: string;
    heroText: string;
    heroSub: string;
    kpiGradients: [string, string, string, string];
    quickGradients: [string, string, string, string];
    dockBg: string;
    dockBorder: string;
    dockActivePill: string;
    dockActiveText: string;
    dockInactiveText: string;
    sheet: MobileSheetTheme;
  }
> = {
  v1: {
    label: 'V1',
    desc: 'Plum & Champagne',
    swatch: 'linear-gradient(135deg, #23112B 0%, #6D28D9 65%, #E5B869 100%)',
    shellBg: 'radial-gradient(circle at 18% 8%, rgba(229,184,105,0.22), transparent 46%), linear-gradient(180deg, #1E0F26 0%, #2D1638 42%, #F3EEF6 100%)',
    isDarkShell: true,
    heroOverlay: 'linear-gradient(110deg, rgba(35,17,43,0.96) 0%, rgba(51,26,63,0.88) 54%, rgba(35,17,43,0.42) 100%)',
    heroText: 'text-white',
    heroSub: 'text-purple-100/85',
    kpiGradients: [
      'radial-gradient(circle at 92% 14%, rgba(229,184,105,0.34), transparent 60%), linear-gradient(135deg, #23112B 0%, #331A3F 100%)',
      'radial-gradient(circle at 92% 14%, rgba(16,185,129,0.28), transparent 60%), linear-gradient(135deg, #23112B 0%, #16302B 100%)',
      'radial-gradient(circle at 92% 14%, rgba(244,63,94,0.30), transparent 60%), linear-gradient(135deg, #23112B 0%, #3F162B 100%)',
      'radial-gradient(circle at 92% 14%, rgba(168,85,247,0.32), transparent 60%), linear-gradient(135deg, #23112B 0%, #4C1D95 100%)',
    ],
    quickGradients: [
      'linear-gradient(135deg, #23112B 0%, #4C1D95 100%)',
      'linear-gradient(135deg, #23112B 0%, #1F2937 100%)',
      'linear-gradient(135deg, #23112B 0%, #3B2314 100%)',
      'linear-gradient(135deg, #23112B 0%, #331A3F 100%)',
    ],
    dockBg: 'rgba(35, 17, 43, 0.8)',
    dockBorder: 'rgba(229, 184, 105, 0.34)',
    dockActivePill: 'linear-gradient(90deg, #E5B869 0%, #F3D28F 100%)',
    dockActiveText: '#23112B',
    dockInactiveText: 'rgba(243, 232, 255, 0.8)',
    sheet: {
      isDark: true,
      sheetBg: 'linear-gradient(180deg, rgba(42,20,52,0.94) 0%, rgba(25,11,32,0.97) 100%)',
      sheetBorder: 'rgba(229, 184, 105, 0.32)',
      sheetText: 'text-white',
      accentText: 'text-[#F3D28F]',
    },
  },
  v2: {
    label: 'V2',
    desc: 'Light Lavender',
    swatch: 'linear-gradient(135deg, #FBF8FC 0%, #86198F 65%, #6D28D9 100%)',
    shellBg: 'radial-gradient(circle at 12% 10%, rgba(134,25,143,0.14), transparent 45%), radial-gradient(circle at 90% 14%, rgba(109,40,217,0.14), transparent 48%), linear-gradient(180deg, #F8F3FA 0%, #F2EDF7 100%)',
    isDarkShell: false,
    heroOverlay: 'linear-gradient(110deg, rgba(255,255,255,0.96) 0%, rgba(244,236,248,0.88) 54%, rgba(109,40,217,0.18) 100%)',
    heroText: 'text-[#23112B]',
    heroSub: 'text-[#523F5C]',
    kpiGradients: [
      'radial-gradient(circle at 92% 14%, rgba(134,25,143,0.18), transparent 60%), linear-gradient(135deg, #FFFFFF 0%, #F5EFF8 100%)',
      'radial-gradient(circle at 92% 14%, rgba(5,150,105,0.16), transparent 60%), linear-gradient(135deg, #FFFFFF 0%, #ECFDF5 100%)',
      'radial-gradient(circle at 92% 14%, rgba(225,29,72,0.16), transparent 60%), linear-gradient(135deg, #FFFFFF 0%, #FFF1F2 100%)',
      'radial-gradient(circle at 92% 14%, rgba(109,40,217,0.16), transparent 60%), linear-gradient(135deg, #FFFFFF 0%, #F3E8FF 100%)',
    ],
    quickGradients: [
      'linear-gradient(135deg, #6D28D9 0%, #86198F 100%)',
      'linear-gradient(135deg, #059669 0%, #047857 100%)',
      'linear-gradient(135deg, #B45309 0%, #92400E 100%)',
      'linear-gradient(135deg, #3B1D4E 0%, #6D28D9 100%)',
    ],
    dockBg: 'rgba(255, 255, 255, 0.82)',
    dockBorder: 'rgba(134, 25, 143, 0.24)',
    dockActivePill: 'linear-gradient(90deg, #6D28D9 0%, #86198F 100%)',
    dockActiveText: '#FFFFFF',
    dockInactiveText: '#523F5C',
    sheet: {
      isDark: false,
      sheetBg: 'linear-gradient(180deg, rgba(255,255,255,0.95) 0%, rgba(244,236,248,0.98) 100%)',
      sheetBorder: 'rgba(134, 25, 143, 0.22)',
      sheetText: 'text-[#23112B]',
      accentText: 'text-[#86198F]',
    },
  },
  v3: {
    label: 'V3',
    desc: 'Royal Cream & Gold',
    swatch: 'linear-gradient(135deg, #28104F 0%, #572F95 62%, #E1C07B 100%)',
    shellBg: 'radial-gradient(circle at 14% 8%, rgba(225,192,123,0.28), transparent 48%), radial-gradient(circle at 86% 18%, rgba(132,96,184,0.18), transparent 50%), linear-gradient(180deg, #28104F 0%, #3E216C 32%, #EFECE5 100%)',
    isDarkShell: true,
    heroOverlay: 'linear-gradient(110deg, rgba(40,16,79,0.94) 0%, rgba(56,27,104,0.84) 54%, rgba(225,192,123,0.24) 100%)',
    heroText: 'text-white',
    heroSub: 'text-purple-100/85',
    kpiGradients: [
      'radial-gradient(circle at 92% 14%, rgba(225,192,123,0.34), transparent 60%), linear-gradient(135deg, #381B68 0%, #3E1F63 100%)',
      'radial-gradient(circle at 92% 14%, rgba(5,150,105,0.30), transparent 60%), linear-gradient(135deg, #28104F 0%, #1F234B 100%)',
      'radial-gradient(circle at 92% 14%, rgba(225,29,72,0.30), transparent 60%), linear-gradient(135deg, #28104F 0%, #4A1936 100%)',
      'radial-gradient(circle at 92% 14%, rgba(132,96,184,0.36), transparent 60%), linear-gradient(135deg, #381B68 0%, #572F95 100%)',
    ],
    quickGradients: [
      'linear-gradient(135deg, #381B68 0%, #572F95 100%)',
      'linear-gradient(135deg, #28104F 0%, #1F234B 100%)',
      'linear-gradient(135deg, #381B68 0%, #4A3528 100%)',
      'linear-gradient(135deg, #28104F 0%, #381B68 100%)',
    ],
    dockBg: 'rgba(40, 16, 79, 0.82)',
    dockBorder: 'rgba(225, 192, 123, 0.36)',
    dockActivePill: 'linear-gradient(90deg, #E1C07B 0%, #F0D9A3 100%)',
    dockActiveText: '#28104F',
    dockInactiveText: 'rgba(243, 232, 255, 0.82)',
    sheet: {
      isDark: true,
      sheetBg: 'linear-gradient(180deg, rgba(40,16,79,0.94) 0%, rgba(27,10,56,0.97) 100%)',
      sheetBorder: 'rgba(225, 192, 123, 0.32)',
      sheetText: 'text-white',
      accentText: 'text-[#F0D9A3]',
    },
  },
};

const TABS: { id: MobileTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: Home },
  { id: 'stock', label: 'Stock', icon: Boxes },
  { id: 'bills', label: 'Bills', icon: Receipt },
  { id: 'parties', label: 'Parties', icon: Users },
];

export function MobileViewPage() {
  const qc = useQueryClient();
  const [uiTheme, setUiTheme] = React.useState<UiTheme>(() => {
    try {
      const saved = localStorage.getItem('ubi_ui_theme');
      if (saved === 'v1' || saved === 'v2' || saved === 'v3') return saved;
    } catch {
      // ignore storage errors
    }
    return 'v3';
  });
  const [modeOverride, setModeOverride] = React.useState<'auto' | 'switch'>('auto');

  React.useEffect(() => {
    document.documentElement.setAttribute('data-theme', uiTheme);
    try {
      localStorage.setItem('ubi_ui_theme', uiTheme);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new CustomEvent('ubi-theme-change', { detail: uiTheme }));
  }, [uiTheme]);

  const meQ = useQuery({
    queryKey: ['me'],
    queryFn: () => apiFetch<MeDto>('/auth/me'),
    retry: (count, err) => !(err instanceof ApiError && err.status === 401) && count < 1,
  });

  const isUnauth = meQ.error instanceof ApiError && meQ.error.status === 401;
  const me = isUnauth ? null : meQ.data ?? null;

  return (
    <div
      className="fixed inset-0 flex items-center justify-center overflow-hidden sm:p-3"
      style={{
        background:
          'radial-gradient(circle at 18% 12%, rgba(225,192,123,0.18), transparent 44%), radial-gradient(circle at 82% 84%, rgba(109,40,217,0.28), transparent 48%), #0B0814',
      }}
    >
      {/* Subtle fixed stage label (no link to desktop — mobile app stays separate) */}
      <div className="pointer-events-none fixed left-6 top-5 hidden items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 font-mono text-[10.5px] font-medium text-white/80 backdrop-blur-md lg:inline-flex">
        <span className="h-2 w-2 rounded-full bg-emerald-400" />
        Mobile App · Standalone
      </div>

      {/* Zero-scroll auto-fitted phone bezel frame on sm+; edge-to-edge on real phones */}
      <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-[#0A0812] sm:h-[min(calc(100dvh-24px),804px)] sm:w-[min(calc((100dvh-24px)*0.485),392px)] sm:min-w-[348px] sm:rounded-[44px] sm:border-[6px] sm:border-[#241E33] sm:shadow-[0_32px_90px_rgba(0,0,0,0.72),0_0_0_1px_rgba(255,255,255,0.16),inset_0_0_0_2px_rgba(255,255,255,0.08)]">
        {/* Hardware side buttons on desktop preview */}
        <span className="pointer-events-none hidden sm:block absolute -left-[9px] top-[132px] h-7 w-[3px] rounded-l bg-[#39304E]" />
        <span className="pointer-events-none hidden sm:block absolute -left-[9px] top-[174px] h-12 w-[3px] rounded-l bg-[#39304E]" />
        <span className="pointer-events-none hidden sm:block absolute -left-[9px] top-[234px] h-12 w-[3px] rounded-l bg-[#39304E]" />
        <span className="pointer-events-none hidden sm:block absolute -right-[9px] top-[168px] h-16 w-[3px] rounded-r bg-[#39304E]" />

        {/* Main Screen Area */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {meQ.isLoading && !isUnauth ? (
            <div className="flex flex-1 flex-col items-center justify-center bg-[#0C0918] text-white">
              <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#E1C07B]/25 border-t-[#E1C07B]" />
              <div className="mt-3 font-mono text-[10px] uppercase tracking-widest text-[#E1C07B]">
                Loading Mobile…
              </div>
            </div>
          ) : !me ? (
            <MobileSignIn
              onSignedIn={async () => {
                setModeOverride('auto');
                await qc.invalidateQueries({ queryKey: ['me'] });
              }}
            />
          ) : !me.selectedCompany || modeOverride === 'switch' ? (
            <MobileSwitchCompany
              currentCompany={me.selectedCompany}
              onBack={me.selectedCompany ? () => setModeOverride('auto') : undefined}
              onSelected={async () => {
                setModeOverride('auto');
                await qc.invalidateQueries();
              }}
              onLogout={async () => {
                await apiFetch('/auth/logout', { method: 'POST' }).catch(() => null);
                setModeOverride('auto');
                qc.clear();
                await qc.invalidateQueries({ queryKey: ['me'] });
              }}
            />
          ) : (
            <MobileWorkspace
              me={me}
              uiTheme={uiTheme}
              setUiTheme={setUiTheme}
              onOpenSwitchCompany={() => setModeOverride('switch')}
              onLogout={async () => {
                await apiFetch('/auth/logout', { method: 'POST' }).catch(() => null);
                setModeOverride('auto');
                qc.clear();
                await qc.invalidateQueries({ queryKey: ['me'] });
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   IN-MOBILE LIQUID GLASS SIGN IN
   ========================================================= */
function MobileSignIn({ onSignedIn }: { onSignedIn: () => Promise<void> }) {
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPw, setShowPw] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      await onSignedIn();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Invalid email or password');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="relative flex flex-1 flex-col justify-center overflow-x-hidden overflow-y-auto mobile-scroll px-5 py-5 text-white"
      style={{
        background:
          'radial-gradient(circle at 20% 14%, rgba(229,184,105,0.28), transparent 46%), radial-gradient(circle at 86% 78%, rgba(109,40,217,0.34), transparent 52%), linear-gradient(180deg, #0D091A 0%, #170F2E 52%, #090612 100%)',
      }}
    >
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -left-16 top-14 h-44 w-44 rounded-full bg-[#E1C07B]/20 blur-3xl" />
        <div className="absolute -right-12 bottom-20 h-52 w-52 rounded-full bg-[#7C3AED]/25 blur-3xl" />
      </div>

      <div className="relative z-10 flex flex-col items-center">
        <div className="mb-3.5 flex h-20 w-20 items-center justify-center overflow-hidden rounded-full border border-[#E1C07B]/50 bg-[#050a14] p-1.5 shadow-[0_0_24px_rgba(225,192,123,0.28)]">
          <img
            src="/sbf-logo.jpg"
            alt="SBF"
            className="h-full w-full scale-105 object-contain mix-blend-lighten"
          />
        </div>
        <div className="mb-1 inline-flex items-center gap-1 rounded-full border border-[#E1C07B]/35 bg-white/10 px-2.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-widest text-[#F6E082] backdrop-blur-md">
          <ShieldCheck className="h-3 w-3" /> Mobile App
        </div>
        <h1 className="text-center text-xl font-extrabold tracking-tight text-white">Welcome Back</h1>
        <p className="mt-1 text-center text-[11px] text-purple-100/75">
          Sign in to SBF &amp; SAF Mobile Billing
        </p>

        <form onSubmit={submit} className="liquid-glass-card mt-5 w-full space-y-3 rounded-[24px] p-4">
          {err && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-950/70 px-3 py-2 text-[11px] font-medium text-rose-100">
              {err}
            </div>
          )}
          <div>
            <label className="mb-1 block font-mono text-[9.5px] font-semibold uppercase tracking-wider text-purple-100/80">
              Email Address
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@gmail.com"
              className="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs text-white placeholder:text-white/40 backdrop-blur-md focus:border-[#E1C07B] focus:outline-none focus:ring-2 focus:ring-[#E1C07B]/35"
            />
          </div>
          <div>
            <label className="mb-1 block font-mono text-[9.5px] font-semibold uppercase tracking-wider text-purple-100/80">
              Password
            </label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-xl border border-white/20 bg-white/10 py-2 pl-3 pr-9 text-xs text-white placeholder:text-white/40 backdrop-blur-md focus:border-[#E1C07B] focus:outline-none focus:ring-2 focus:ring-[#E1C07B]/35"
              />
              <button
                type="button"
                onClick={() => setShowPw((s) => !s)}
                aria-label={showPw ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-[#F6E082] hover:bg-white/10 cursor-pointer"
              >
                {showPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="liquid-glass-btn mt-1 flex w-full items-center justify-center gap-2 rounded-2xl py-2.5 text-sm font-bold text-white transition active:scale-[0.98] disabled:opacity-60 cursor-pointer"
          >
            <span>{busy ? 'Signing in…' : 'Sign In'}</span>
            {!busy && <ArrowRight className="h-4 w-4 text-[#F6E082]" />}
          </button>
        </form>

        <div className="mt-5 flex flex-col items-center">
          <div className="mb-0.5 text-center font-mono text-[7px] uppercase tracking-[0.26em] text-[#C9C6D8]/75">
            Powered by
          </div>
          <A2FullLogo variant="reversed" compact />
        </div>
      </div>
    </div>
  );
}

/* =========================================================
   IN-MOBILE LIQUID GLASS SWITCH COMPANY
   ========================================================= */
function MobileSwitchCompany({
  currentCompany,
  onBack,
  onSelected,
  onLogout,
}: {
  currentCompany: CompanyCode | null;
  onBack?: () => void;
  onSelected: () => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  const [selected, setSelected] = React.useState<CompanyCode>(currentCompany ?? 'ANGALAMMAN');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);

  const q = useQuery({
    queryKey: ['companies'],
    queryFn: () =>
      apiFetch<{ companies: CompanySummaryDto[]; lastCompany: CompanyCode | null; selected: CompanyCode | null }>(
        '/companies',
      ),
  });

  const angalamman = q.data?.companies.find((c) => c.code === 'ANGALAMMAN');
  const bhagavathi = q.data?.companies.find((c) => c.code === 'BHAGAVATHI');

  async function enter(code: CompanyCode) {
    setBusy(true);
    setErr(null);
    try {
      await apiFetch(`/companies/${code}/select`, { method: 'POST' });
      await onSelected();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to switch company');
      setBusy(false);
    }
  }

  return (
    <div className="relative flex flex-1 flex-col justify-between overflow-x-hidden overflow-y-auto mobile-scroll px-4 py-3 text-white">
      <div
        className="pointer-events-none absolute inset-0 z-0 bg-cover bg-center"
        style={{ backgroundImage: "url('/select-company-bg.jpg')" }}
      />
      <div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            'linear-gradient(180deg, rgba(10,8,20,0.72) 0%, rgba(12,9,24,0.68) 50%, rgba(10,8,20,0.88) 100%)',
        }}
      />

      <div className="relative z-10 flex items-center justify-between">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="liquid-glass-card rounded-full px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
          >
            Back
          </button>
        ) : (
          <span className="font-mono text-[9.5px] uppercase tracking-widest text-[#F6E082]">
            Workspace
          </span>
        )}
        <button
          type="button"
          onClick={onLogout}
          className="liquid-glass-card inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-semibold text-rose-200 cursor-pointer"
        >
          <LogOut className="h-3 w-3" /> Sign Out
        </button>
      </div>

      <div className="relative z-10 my-auto flex flex-col items-center py-3">
        <div className="mb-3 flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-[#E1C07B]/50 bg-[#050a14] p-1.5 shadow-[0_0_24px_rgba(225,192,123,0.28)]">
          <img src="/sbf-logo.jpg" alt="SBF" className="h-full w-full scale-105 object-contain mix-blend-lighten" />
        </div>
        <h1 className="text-center text-lg font-extrabold tracking-tight text-white drop-shadow">
          Switch Company
        </h1>
        <p className="mt-0.5 mb-4 text-center text-[11px] text-slate-200/85">
          Choose which company workspace to open
        </p>

        {err && (
          <div className="mb-3 w-full rounded-xl border border-rose-400/40 bg-rose-950/75 px-3 py-2 text-[11px] text-rose-100">
            {err}
          </div>
        )}

        <div className="w-full space-y-2.5">
          {(
            [
              {
                code: 'ANGALAMMAN' as CompanyCode,
                name: angalamman?.name ?? 'Sri Angalamman Fittings',
                sub: 'Two-Wheeler Spares & Manufacturing',
                iconBg: 'from-[#8B5CF6]/80 via-[#6D28D9]/60 to-[#3B0764]/70',
              },
              {
                code: 'BHAGAVATHI' as CompanyCode,
                name: bhagavathi?.name ?? 'Sri Bhagavathi Fittings',
                sub: 'Hardware & Welding Fittings',
                iconBg: 'from-[#34D399]/80 via-[#059669]/60 to-[#064E3B]/70',
              },
            ] as const
          ).map((c) => {
            const active = selected === c.code;
            return (
              <button
                key={c.code}
                type="button"
                onClick={() => setSelected(c.code)}
                className={`liquid-glass-card flex w-full items-center gap-3 rounded-[20px] p-3.5 text-left transition cursor-pointer ${
                  active ? 'liquid-glass-card-active scale-[1.01]' : 'opacity-90'
                }`}
              >
                <div
                  className={`liquid-glass-icon flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br text-white ${c.iconBg}`}
                >
                  <Building2 className="relative z-10 h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-white">{c.name}</div>
                  <div className="truncate text-[10.5px] text-purple-100/80">{c.sub}</div>
                </div>
                <div
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                    active
                      ? 'border-[#F6E082] bg-[#E1C07B]/30 text-[#F6E082]'
                      : 'border-white/25 bg-white/5 text-transparent'
                  }`}
                >
                  <Check className="h-3.5 w-3.5 stroke-[3]" />
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => enter(selected)}
          className="liquid-glass-btn mt-4 flex w-full items-center justify-center gap-2 rounded-2xl py-3 text-sm font-bold text-white transition active:scale-[0.98] disabled:opacity-60 cursor-pointer"
        >
          <span>{busy ? 'Opening…' : 'Enter Workspace'}</span>
          {!busy && <ArrowRight className="h-4 w-4 text-[#F6E082]" />}
        </button>
      </div>

      <div className="relative z-10 h-2" />
    </div>
  );
}

/* =========================================================
   IN-MOBILE EXECUTIVE WORKSPACE (Zero desktop redirects!)
   ========================================================= */
function MobileWorkspace({
  me,
  uiTheme,
  setUiTheme,
  onOpenSwitchCompany,
  onLogout,
}: {
  me: MeDto;
  uiTheme: UiTheme;
  setUiTheme: (t: UiTheme) => void;
  onOpenSwitchCompany: () => void;
  onLogout: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [tab, setTab] = React.useState<MobileTab>('overview');
  const [dashPeriod, setDashPeriod] = React.useState<DashPeriod>('7d');
  const [stockFilter, setStockFilter] = React.useState<StockFilter>('ALL');
  const [stockSearch, setStockSearch] = React.useState('');
  const [billsSubTab, setBillsSubTab] = React.useState<BillsSubTab>('SALES');
  const [billsSearch, setBillsSearch] = React.useState('');
  const [billsFilterOpen, setBillsFilterOpen] = React.useState(false);
  const [billsPartyId, setBillsPartyId] = React.useState('');
  const [filterPartySearch, setFilterPartySearch] = React.useState('');
  const [billsDocType, setBillsDocType] = React.useState('');
  const [billsStatusFilter, setBillsStatusFilter] = React.useState<'ALL' | 'OUTSTANDING' | 'PAID' | 'ORDERS'>('ALL');
  const [billsModeFilter, setBillsModeFilter] = React.useState<'ALL' | 'CASH' | 'CREDIT'>('ALL');
  const [billsQuoteStatus, setBillsQuoteStatus] = React.useState<'ALL' | 'PENDING' | 'CONVERTED' | 'LOST'>('ALL');
  const [billsSort, setBillsSort] = React.useState<'NEWEST' | 'OLDEST' | 'HIGHEST' | 'DUE'>('NEWEST');
  const [billsFrom, setBillsFrom] = React.useState('');
  const [billsTo, setBillsTo] = React.useState('');
  const [partySearch, setPartySearch] = React.useState('');
  const [partyCategoryFilter, setPartyCategoryFilter] = React.useState<'ALL' | 'BUYER' | 'SELLER' | 'BOTH'>('ALL');

  // Native in-mobile sheets (strictly inside phone frame)
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [spotlightOpen, setSpotlightOpen] = React.useState(false);
  const [quickSaleOpen, setQuickSaleOpen] = React.useState(false);
  const [editingSaleBillId, setEditingSaleBillId] = React.useState<string | null>(null);
  const [quickPurchaseOpen, setQuickPurchaseOpen] = React.useState(false);
  const [editingPurchaseBillId, setEditingPurchaseBillId] = React.useState<string | null>(null);
  const [productSheet, setProductSheet] = React.useState<{ open: boolean; itemId?: string | null }>({ open: false });
  const [partySheet, setPartySheet] = React.useState<{ open: boolean; ledger?: LedgerDto | null }>({ open: false });
  const [vouchersOpen, setVouchersOpen] = React.useState(false);
  const [scanSaleOpen, setScanSaleOpen] = React.useState(false);
  const [reportsOpen, setReportsOpen] = React.useState(false);
  const [activeBill, setActiveBill] = React.useState<{ id: string; docType: string } | null>(null);
  const [activeStockItem, setActiveStockItem] = React.useState<MobileStockRow | null>(null);
  const [activePartyId, setActivePartyId] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const [syncedFlash, setSyncedFlash] = React.useState(false);
  const [lastSyncedAt, setLastSyncedAt] = React.useState<string | null>(null);
  const [copiedLink, setCopiedLink] = React.useState(false);

  React.useEffect(() => subscribeSnapshotRefresh(() => void qc.invalidateQueries()), [qc]);

  const mobileLinkQ = useQuery({
    queryKey: ['mobile-link'],
    queryFn: () => apiFetch<{ port: number; urls: string[] }>('/auth/mobile-link'),
    enabled: !!me,
  });
  const shareMobileUrl = mobileLinkQ.data?.urls?.[0] ?? `${window.location.origin}/mobile`;

  function copyShareLink() {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(shareMobileUrl);
    } else {
      const ta = document.createElement('textarea');
      ta.value = shareMobileUrl;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  }

  function shareMobileAppLink() {
    if (typeof navigator.share === 'function') {
      void navigator
        .share({
          title: `${companyName} Mobile App`,
          text: `Open ${companyName} mobile app on Wi-Fi:`,
          url: shareMobileUrl,
        })
        .catch(() => null);
    } else {
      window.open(
        `https://wa.me/?text=${encodeURIComponent(`${companyName} Mobile App Link (open on same Wi-Fi):\n${shareMobileUrl}`)}`,
        '_blank',
      );
    }
  }

  const company = me.selectedCompany;
  const isBhagavathi = company === 'BHAGAVATHI';
  const tm = THEME_META[uiTheme];
  const heroImg = isBhagavathi ? '/banner-bhagavathi.jpg' : '/home-angalamman.jpg';
  const tabIndex = Math.max(0, TABS.findIndex((t) => t.id === tab));
  const isLightKpi = uiTheme === 'v2';

  const companyQ = useQuery({
    queryKey: ['company', company],
    queryFn: () => apiFetch<CompanyProfileDto>('/company'),
    enabled: !!company,
  });

  const tilesQ = useQuery({
    queryKey: ['dashboard-tiles', 'mobile', company, dashPeriod],
    queryFn: () => apiFetch<DashboardTilesDto>(`/dashboard/tiles?period=${dashPeriod}`),
    enabled: !!company && tab === 'overview',
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const stockQ = useQuery({
    queryKey: ['stock-summary', 'mobile', company],
    queryFn: () => apiFetch<{ items: MobileStockRow[] }>('/stock/summary'),
    enabled: !!company && (tab === 'stock' || spotlightOpen),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const billsQs = React.useMemo(() => {
    const p = new URLSearchParams({ pageSize: '200' });
    if (billsSubTab === 'QUOTES') p.set('docGroup', 'QUOTES');
    else if (billsStatusFilter === 'ORDERS') p.set('docGroup', 'ORDERS');
    if (billsSearch.trim()) p.set('q', billsSearch.trim());
    if (billsPartyId) p.set('partyId', billsPartyId);
    if ((billsSubTab === 'SALES' || billsSubTab === 'PURCHASES') && billsDocType) p.set('docType', billsDocType);
    if (billsSubTab !== 'QUOTES' && (billsStatusFilter === 'OUTSTANDING' || billsStatusFilter === 'PAID')) {
      p.set('paymentStatus', billsStatusFilter);
    }
    if (billsSubTab !== 'QUOTES' && billsModeFilter !== 'ALL') p.set('creditCash', billsModeFilter);
    if (billsFrom) p.set('from', billsFrom);
    if (billsTo) p.set('to', billsTo);
    return p.toString();
  }, [billsSearch, billsPartyId, billsSubTab, billsDocType, billsStatusFilter, billsModeFilter, billsFrom, billsTo]);

  const activeFilterCount =
    (billsPartyId ? 1 : 0) +
    ((billsSubTab === 'SALES' || billsSubTab === 'PURCHASES') && billsDocType ? 1 : 0) +
    (billsSubTab !== 'QUOTES' && billsStatusFilter !== 'ALL' ? 1 : 0) +
    (billsSubTab !== 'QUOTES' && billsModeFilter !== 'ALL' ? 1 : 0) +
    (billsSubTab === 'QUOTES' && billsQuoteStatus !== 'ALL' ? 1 : 0) +
    (billsSort !== 'NEWEST' ? 1 : 0) +
    (billsFrom || billsTo ? 1 : 0);

  const salesQ = useQuery({
    queryKey: ['sales', 'mobile', company, billsSubTab, billsQs],
    queryFn: () =>
      apiFetch<{
        items: MobileBillSummary[];
        total?: number;
        summary?: { totalNet: string; totalOutstanding: string; totalCredit: string; totalCash: string };
        quoteSummary?: { count: number; pendingCount: number; convertedCount: number; lostCount: number; totalValue: string };
      }>(`/sales?${billsQs}`),
    enabled: !!company && tab === 'bills' && (billsSubTab === 'SALES' || billsSubTab === 'QUOTES'),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const purchasesQ = useQuery({
    queryKey: ['purchases', 'mobile', company, billsQs],
    queryFn: () =>
      apiFetch<{
        items: MobileBillSummary[];
        total?: number;
        summary?: { totalNet: string; totalOutstanding: string; totalCredit: string; totalCash: string };
      }>(`/purchases?${billsQs}`),
    enabled: !!company && tab === 'bills' && billsSubTab === 'PURCHASES',
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const partiesQ = useQuery({
    queryKey: ['ledgers', 'mobile-all', company],
    queryFn: () => apiFetch<{ items: LedgerDto[] }>('/ledgers?pageSize=500'),
    enabled: !!company && (tab === 'parties' || tab === 'bills' || spotlightOpen),
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  async function doRefresh() {
    setRefreshing(true);
    try {
      await qc.refetchQueries({ queryKey: ['me'] });
      await qc.invalidateQueries();
      await qc.refetchQueries({ type: 'active' });
      const now = new Date();
      setLastSyncedAt(
        now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      );
      setSyncedFlash(true);
      setTimeout(() => setSyncedFlash(false), 1800);
    } finally {
      setTimeout(() => setRefreshing(false), 260);
    }
  }

  function resetAllBillFilters() {
    setBillsPartyId('');
    setFilterPartySearch('');
    setBillsDocType('');
    setBillsStatusFilter('ALL');
    setBillsModeFilter('ALL');
    setBillsQuoteStatus('ALL');
    setBillsSort('NEWEST');
    setBillsFrom('');
    setBillsTo('');
  }

  const nowForPreset = new Date();
  const toIsoStr = (dt: Date) => dt.toISOString().slice(0, 10);
  const presetToday = toIsoStr(nowForPreset);
  const preset7d = toIsoStr(new Date(Date.now() - 6 * 86_400_000));
  const presetMonth = `${nowForPreset.getFullYear()}-${String(nowForPreset.getMonth() + 1).padStart(2, '0')}-01`;
  const presetFyYear = nowForPreset.getMonth() >= 3 ? nowForPreset.getFullYear() : nowForPreset.getFullYear() - 1;
  const presetFyStart = `${presetFyYear}-04-01`;
  const presetFyEnd = `${presetFyYear + 1}-03-31`;
  const activeBillsDatePreset =
    !billsFrom && !billsTo
      ? 'ALL'
      : billsFrom === presetToday && billsTo === presetToday
        ? 'TODAY'
        : billsFrom === preset7d && billsTo === presetToday
          ? '7D'
          : billsFrom === presetMonth && billsTo === presetToday
            ? 'MONTH'
            : billsFrom === presetFyStart && billsTo === presetFyEnd
              ? 'FY'
              : 'CUSTOM';

  function applyDatePreset(preset: 'ALL' | 'TODAY' | '7D' | 'MONTH' | 'FY') {
    if (preset === 'ALL') {
      setBillsFrom('');
      setBillsTo('');
    } else if (preset === 'TODAY') {
      setBillsFrom(presetToday);
      setBillsTo(presetToday);
    } else if (preset === '7D') {
      setBillsFrom(preset7d);
      setBillsTo(presetToday);
    } else if (preset === 'MONTH') {
      setBillsFrom(presetMonth);
      setBillsTo(presetToday);
    } else {
      setBillsFrom(presetFyStart);
      setBillsTo(presetFyEnd);
    }
  }

  const companyName =
    companyQ.data?.name ?? (isBhagavathi ? 'Sri Bhagavathi Fittings' : 'Sri Angalamman Fittings');

  const d = tilesQ.data;
  const chart = d?.chart ?? [];
  const stockOv = d?.stockOverview ?? { inStock: 0, lowStock: 0, outOfStock: 0, total: 0 };
  const inPct = stockOv.total ? Math.round((stockOv.inStock / stockOv.total) * 100) : 0;
  const lowPct = stockOv.total ? Math.round((stockOv.lowStock / stockOv.total) * 100) : 0;
  const outPct = stockOv.total ? Math.max(0, 100 - inPct - lowPct) : 0;

  const cashAmt = Number(d?.periodCashSales ?? 0);
  const creditAmt = Number(d?.periodCreditSales ?? 0);

  const filteredStock = React.useMemo(() => {
    const needle = stockSearch.trim().toLowerCase();
    return (stockQ.data?.items ?? []).filter((it) => {
      const qty = Math.round(Number(it.qty));
      const min = Math.round(Number(it.minStock));
      if (stockFilter === 'OUT' && qty > 0) return false;
      if (stockFilter === 'LOW' && (qty <= 0 || qty > min)) return false;
      if (stockFilter === 'IN' && qty <= min) return false;
      if (needle && !it.name.toLowerCase().includes(needle) && !it.code.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [stockQ.data, stockSearch, stockFilter]);

  const billsList = React.useMemo(() => {
    let base: MobileBillSummary[];
    if (billsSubTab === 'PURCHASES') {
      base = purchasesQ.data?.items ?? [];
    } else if (billsSubTab === 'QUOTES') {
      base = (salesQ.data?.items ?? []).filter((b) => {
        if (billsQuoteStatus === 'ALL') return true;
        const st = b.quotationStatus ?? 'PENDING';
        return st === billsQuoteStatus;
      });
    } else {
      // Exact parity with Website Billing & Sales: do NOT strip quotes client-side
      base = salesQ.data?.items ?? [];
    }
    if (billsSubTab !== 'QUOTES' && billsStatusFilter === 'ORDERS') {
      base = base.filter(
        (b) => b.docType === 'SALES_ORDER' || b.docType === 'PURCHASE_ORDER' || b.docType === 'DELIVERY_CHALLAN',
      );
    }
    const copy = [...base];
    if (billsSort === 'OLDEST') {
      copy.sort((a, b) => a.date.localeCompare(b.date) || a.billNumber.localeCompare(b.billNumber));
    } else if (billsSort === 'HIGHEST') {
      copy.sort((a, b) => Number(b.total) - Number(a.total));
    } else if (billsSort === 'DUE') {
      copy.sort((a, b) => Number(b.pendingAmount ?? 0) - Number(a.pendingAmount ?? 0));
    }
    return copy;
  }, [billsSubTab, billsQuoteStatus, billsStatusFilter, billsSort, salesQ.data, purchasesQ.data]);

  const billsSummary = billsSubTab === 'PURCHASES' ? purchasesQ.data?.summary : salesQ.data?.summary;
  const billsTotalCount =
    (billsSubTab === 'PURCHASES' ? purchasesQ.data?.total : salesQ.data?.total) ?? billsList.length;
  const quoteSummary = salesQ.data?.quoteSummary;
  const activePartyName = billsPartyId
    ? (partiesQ.data?.items ?? []).find((p) => p.id === billsPartyId)?.name ?? 'Selected Party'
    : '';
  const filterModalParties = React.useMemo(() => {
    const needle = filterPartySearch.trim().toLowerCase();
    return (partiesQ.data?.items ?? [])
      .filter((l) => l.isActive)
      .filter((l) => !needle || l.name.toLowerCase().includes(needle) || l.mobile.includes(needle))
      .slice(0, 24);
  }, [partiesQ.data, filterPartySearch]);

  const filteredParties = React.useMemo(() => {
    const needle = partySearch.trim().toLowerCase();
    return (partiesQ.data?.items ?? []).filter((p) => {
      if (partyCategoryFilter !== 'ALL' && p.category !== partyCategoryFilter) return false;
      if (
        needle &&
        !p.name.toLowerCase().includes(needle) &&
        !(p.city ?? '').toLowerCase().includes(needle) &&
        !p.mobile.includes(needle)
      ) {
        return false;
      }
      return true;
    });
  }, [partiesQ.data, partySearch, partyCategoryFilter]);

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
      style={{ background: tm.shellBg }}
    >
      {/* Top Bar: Company Pill + Spotlight + Live Refresh + Settings */}
      <div className="z-20 flex shrink-0 items-center justify-between gap-1.5 px-3 pb-2 pt-2.5">
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className={`flex min-w-0 flex-1 items-center gap-2 rounded-full border px-2 py-1 text-left backdrop-blur-xl transition active:scale-[0.98] cursor-pointer ${
            tm.isDarkShell
              ? 'border-white/20 bg-white/12 text-white'
              : 'border-[#86198F]/20 bg-white/75 text-[#23112B]'
          }`}
        >
          <img
            src="/sbf-logo.jpg"
            alt="SBF"
            className="h-6.5 w-6.5 shrink-0 rounded-full object-cover ring-1 ring-[#E1C07B]/70"
          />
          <div className="min-w-0 pr-1">
            <div className="truncate text-[11px] font-bold leading-tight">{companyName}</div>
            <div className="font-mono text-[8px] uppercase tracking-wider opacity-75">
              {tm.label} · {isBhagavathi ? 'Hardware' : '2-Wheeler'}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setScanSaleOpen(true)}
          aria-label="Scan barcode sale"
          title="Scan Barcode Sale"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border backdrop-blur-xl cursor-pointer ${
            tm.isDarkShell
              ? 'border-[#E1C07B]/40 bg-[#E1C07B]/15 text-[#F6E082]'
              : 'border-[#86198F]/25 bg-white/85 text-[#6D28D9]'
          }`}
        >
          <ScanBarcode className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => setSpotlightOpen(true)}
          aria-label="Quick search"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border backdrop-blur-xl cursor-pointer ${
            tm.isDarkShell
              ? 'border-white/20 bg-white/12 text-white'
              : 'border-[#86198F]/20 bg-white/75 text-[#23112B]'
          }`}
        >
          <Search className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={doRefresh}
          aria-label="Refresh data"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border backdrop-blur-xl cursor-pointer ${
            tm.isDarkShell
              ? 'border-white/20 bg-white/12 text-white'
              : 'border-[#86198F]/20 bg-white/75 text-[#23112B]'
          }`}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {syncedFlash && lastSyncedAt && (
        <div className="pointer-events-none absolute left-1/2 top-10 z-30 -translate-x-1/2 rounded-full border border-emerald-400/45 bg-emerald-950/90 px-2.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300 shadow-lg backdrop-blur-md animate-fade-up">
          Synced · {lastSyncedAt}
        </div>
      )}

      {/* Scrollable Screen Body (scrolls strictly INSIDE the phone bezel!) */}
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto mobile-scroll px-2.5 pb-18 pt-0.5">
        {tab === 'overview' && (
          <div className="space-y-2">
            {/* Hero Welcome Card */}
            <div className="mobile-card-in relative overflow-hidden rounded-[18px] border border-white/25 shadow-lg" style={{ animationDelay: '0ms' }}>
              <img src={heroImg} alt={companyName} className="absolute inset-0 h-full w-full object-cover object-right" />
              <div className="pointer-events-none absolute inset-0" style={{ background: tm.heroOverlay }} />
              <div className="relative z-10 p-3.5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[8.5px] font-semibold ${
                    uiTheme === 'v2'
                      ? 'border-[#86198F]/25 bg-white/80 text-[#3B1D4E]'
                      : 'border-[#E1C07B]/45 bg-white/10 text-[#F6E082]'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  WELCOME · {formatDate(new Date())}
                </span>
                <h2 className={`mt-1.5 text-base font-extrabold leading-tight ${tm.heroText}`}>{companyName}</h2>
                <p className={`mt-0.5 text-[10.5px] leading-snug ${tm.heroSub}`}>
                  {isBhagavathi
                    ? 'Hardware, welding consumables & agricultural fittings.'
                    : 'Two-wheeler bumpers, guards & dealer spares.'}
                </p>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setQuickSaleOpen(true)}
                    className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] px-3 py-1.5 text-[10.5px] font-extrabold text-[#28104F] shadow-sm cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Quick Sale
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSwitchCompany}
                    className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[10.5px] font-semibold backdrop-blur-md cursor-pointer ${
                      uiTheme === 'v2'
                        ? 'border-[#86198F]/25 bg-white/85 text-[#3B1D4E]'
                        : 'border-white/25 bg-white/12 text-white'
                    }`}
                  >
                    <RefreshCw className="h-3 w-3" /> Switch
                  </button>
                </div>
              </div>
            </div>

            {/* 2x2 Theme-Matched KPI Grid */}
            <div className="grid grid-cols-2 gap-1.5">
              {[
                {
                  label: t('mobile.totalSales'),
                  value: `₹ ${formatINR(d?.totalSales ?? '0', 0)}`,
                  valueColor: isLightKpi ? 'text-[#23112B]' : 'text-[#F6E082]',
                },
                {
                  label: t('mobile.purchases'),
                  value: `₹ ${formatINR(d?.totalPurchases ?? '0', 0)}`,
                  valueColor: isLightKpi ? 'text-emerald-700' : 'text-emerald-300',
                },
                {
                  label: t('mobile.pendingDue'),
                  value: `₹ ${formatINR(d?.receivables ?? '0', 0)}`,
                  valueColor: isLightKpi ? 'text-rose-700' : 'text-rose-300',
                },
                {
                  label: t('mobile.inventoryValue'),
                  value: `₹ ${formatINR(d?.inventoryValue ?? '0', 0)}`,
                  sub: `Today: ${d?.todayTransactions ?? 0} txns`,
                  valueColor: isLightKpi ? 'text-[#6D28D9]' : 'text-white',
                },
              ].map((kpi, idx) => (
                <div
                  key={kpi.label}
                  style={{ backgroundImage: tm.kpiGradients[idx % 4], animationDelay: `${(idx + 1) * 40}ms` }}
                  className={`mobile-card-in mobile-tap-feel rounded-2xl border px-2.5 py-2 shadow-md ${
                    isLightKpi ? 'border-[#D8CBE5]' : 'border-white/15'
                  }`}
                >
                  <div className={`text-[9px] font-bold uppercase tracking-wider ${isLightKpi ? 'text-[#523F5C]' : 'text-purple-100/75'}`}>
                    {kpi.label}
                  </div>
                  <div className={`mt-0.5 text-[14px] font-extrabold tabular-nums ${kpi.valueColor}`}>{kpi.value}</div>
                  {kpi.sub && (
                    <div className={`mt-0.5 text-[9px] font-semibold ${isLightKpi ? 'text-[#6D28D9]' : 'text-[#F6E082]/90'}`}>
                      {kpi.sub}
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Interactive Luxury Revenue Pulse Chart (Area Spline + Gradient Bars + Cash/Credit) */}
            <MobileSalesChart
              chart={chart}
              period={dashPeriod}
              onPeriodChange={setDashPeriod}
              cashAmt={cashAmt}
              creditAmt={creditAmt}
              uiTheme={uiTheme}
              loading={tilesQ.isLoading}
            />

            {/* Interactive Stock Health Card (tap chips to jump to filtered Stock tab) */}
            <div
              className="mobile-card-in rounded-2xl border border-white/40 bg-white/95 p-2.5 text-[#23112B] shadow-md backdrop-blur-xl"
              style={{ animationDelay: '180ms' }}
            >
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-extrabold">{t('mobile.stockHealth')}</span>
                <span className="font-mono text-[9.5px] font-semibold text-[#5E4B75]">{stockOv.total} SKUs</span>
              </div>
              <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-200">
                <div className="bg-emerald-500" style={{ width: `${inPct}%` }} />
                <div className="bg-amber-400" style={{ width: `${lowPct}%` }} />
                <div className="bg-rose-500" style={{ width: `${outPct}%` }} />
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {(
                  [
                    { f: 'IN' as StockFilter, label: t('mobile.inStock'), count: stockOv.inStock, cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                    { f: 'LOW' as StockFilter, label: t('mobile.low'), count: stockOv.lowStock, cls: 'bg-amber-50 text-amber-700 border-amber-200' },
                    { f: 'OUT' as StockFilter, label: t('mobile.out'), count: stockOv.outOfStock, cls: 'bg-rose-50 text-rose-700 border-rose-200' },
                  ] as const
                ).map((b) => (
                  <button
                    key={b.f}
                    type="button"
                    onClick={() => {
                      setStockFilter(b.f);
                      setTab('stock');
                    }}
                    className={`rounded-xl border px-2 py-1 text-center transition active:scale-95 cursor-pointer ${b.cls}`}
                  >
                    <div className="text-xs font-extrabold tabular-nums">{b.count}</div>
                    <div className="text-[9px] font-semibold">{b.label}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* 3x2 Native Quick Actions (ALL stay inside /mobile!) */}
            <div className="grid grid-cols-2 gap-1.5">
              {[
                {
                  label: t('mobile.newSale'),
                  sub: 'GST / Order',
                  action: () => {
                    setEditingSaleBillId(null);
                    setQuickSaleOpen(true);
                  },
                  icon: Plus,
                },
                {
                  label: t('mobile.purchase'),
                  sub: 'Bills & PO',
                  action: () => {
                    setEditingPurchaseBillId(null);
                    setQuickPurchaseOpen(true);
                  },
                  icon: ShoppingCart,
                },
                {
                  label: t('mobile.addProduct'),
                  sub: 'Catalog & SKU',
                  action: () => setProductSheet({ open: true, itemId: null }),
                  icon: Boxes,
                },
                {
                  label: t('mobile.vouchers'),
                  sub: 'Ageing & Pay',
                  action: () => setVouchersOpen(true),
                  icon: Receipt,
                },
                { label: t('mobile.reports'), sub: 'PDF & Excel', action: () => setReportsOpen(true), icon: BarChart3 },
                {
                  label: t('mobile.fyArchive'),
                  sub: 'Past Bills',
                  action: () => {
                    setBillsSubTab('ARCHIVE');
                    setTab('bills');
                  },
                  icon: Archive,
                },
              ].map((qa, idx) => (
                <button
                  key={qa.label}
                  type="button"
                  onClick={qa.action}
                  style={{ backgroundImage: tm.quickGradients[idx % 4], animationDelay: `${220 + idx * 35}ms` }}
                  className="mobile-card-in mobile-tap-feel flex items-center gap-2 rounded-2xl border border-white/15 px-2.5 py-2 text-left text-white shadow-md cursor-pointer"
                >
                  <span className="liquid-glass-icon flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-white/15 text-[#F6E082]">
                    <qa.icon className="relative z-10 h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[11px] font-bold">{qa.label}</div>
                    <div className="truncate text-[9px] text-white/80">{qa.sub}</div>
                  </div>
                </button>
              ))}
            </div>

            {/* Top Customers & Recent Activity */}
            {(d?.topCustomers?.length ?? 0) > 0 && (
              <div className="mobile-card-in rounded-2xl border border-white/40 bg-white/95 p-2.5 text-[#23112B] shadow-md" style={{ animationDelay: '340ms' }}>
                <div className="mb-1.5 text-[11px] font-extrabold">{t('mobile.topCustomers')}</div>
                <div className="space-y-1.5">
                  {d!.topCustomers.slice(0, 4).map((c, idx) => (
                    <div key={c.name} className="flex items-center justify-between gap-2 text-[10.5px]">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[8.5px] font-bold text-primary">
                          {idx + 1}
                        </span>
                        <span className="truncate font-semibold">{c.name}</span>
                      </div>
                      <span className="shrink-0 font-extrabold tabular-nums">₹ {formatINR(c.total, 0)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(d?.recentTransactions?.length ?? 0) > 0 && (
              <div className="rounded-2xl border border-white/40 bg-white/90 p-3 text-[#23112B] shadow-md">
                <div className="mb-2 text-[11px] font-extrabold">{t('mobile.recentActivity')}</div>
                <div className="divide-y divide-[#E8DDF2]">
                  {d!.recentTransactions.slice(0, 5).map((tx) => (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() =>
                        setActiveBill({
                          id: tx.id,
                          docType: tx.docType ?? (tx.type === 'Purchase' ? 'PURCHASE' : 'SALE_GST'),
                        })
                      }
                      className="flex w-full items-center justify-between gap-2 py-1.5 text-left cursor-pointer hover:bg-[#F5F1FC]/60"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[10.5px] font-bold">{tx.partyName}</div>
                        <div className="font-mono text-[9px] text-[#5E4B75]">
                          {tx.billNumber} · {tx.type}
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="text-[11px] font-extrabold tabular-nums">₹ {formatINR(tx.amount, 0)}</div>
                        <div className={`text-[9px] font-bold ${tx.status === 'Paid' ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {tx.status}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'stock' && (
          <div className="space-y-2.5 animate-fade-up">
            <div className="flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5E4B75]" />
                <input
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Search product..."
                  className="w-full rounded-2xl border border-white/40 bg-white/90 py-2 pl-9 pr-7 text-xs text-[#23112B] shadow-sm focus:outline-none focus:ring-2 focus:ring-[#E1C07B]"
                />
                {stockSearch && (
                  <button
                    type="button"
                    aria-label="Clear product search"
                    onClick={() => setStockSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#5E4B75] hover:text-[#23112B] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setProductSheet({ open: true, itemId: null })}
                className="inline-flex shrink-0 items-center gap-1 rounded-2xl bg-primary px-3 py-2 text-[11px] font-bold text-white shadow-sm cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> New
              </button>
            </div>
            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'IN', label: 'In Stock' },
                  { id: 'LOW', label: 'Low Stock' },
                  { id: 'OUT', label: 'Out of Stock' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStockFilter(f.id)}
                  className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-bold cursor-pointer ${
                    stockFilter === f.id
                      ? 'bg-[#E1C07B] text-[#28104F]'
                      : 'border border-white/35 bg-white/80 text-[#23112B]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            {stockQ.isLoading && (
              <div className={`py-8 text-center text-xs ${tm.isDarkShell ? 'text-white/80' : 'text-[#523F5C]'}`}>
                Loading stock…
              </div>
            )}
            {filteredStock.map((it) => {
              const qty = Math.round(Number(it.qty));
              const min = Math.round(Number(it.minStock));
              const isLow = qty <= min;
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => setActiveStockItem(it)}
                  className="flex w-full items-center justify-between gap-2 rounded-2xl border border-white/40 bg-white/90 px-3 py-2.5 text-left text-[#23112B] shadow-sm transition active:scale-[0.99] cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[9.5px] font-bold text-primary">{it.code}</div>
                    <div className="truncate text-[11.5px] font-semibold">{it.name}</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className={`text-sm font-extrabold tabular-nums ${qty <= 0 ? 'text-rose-600' : isLow ? 'text-amber-600' : 'text-emerald-700'}`}>
                      {qty} <span className="text-[9.5px] font-semibold">{it.unit}</span>
                    </div>
                    <div className="text-[9.5px] text-[#5E4B75]">Tap to adjust</div>
                  </div>
                </button>
              );
            })}
            {!stockQ.isLoading && !filteredStock.length && (
              <div className="rounded-2xl border border-white/30 bg-white/80 py-8 text-center text-xs text-[#5E4B75]">
                No products match this filter.
              </div>
            )}
          </div>
        )}

        {tab === 'bills' && (
          <div className="space-y-1.5 animate-fade-up">
            {/* Search + Filter + Reports + New */}
            <div className="flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5E4B75]" />
                <input
                  value={billsSearch}
                  onChange={(e) => setBillsSearch(e.target.value)}
                  placeholder="Search bill..."
                  className="w-full rounded-xl border border-white/40 bg-white/90 py-1.5 pl-8 pr-7 text-[11.5px] text-[#23112B] shadow-sm focus:outline-none focus:ring-2 focus:ring-[#E1C07B]"
                />
                {billsSearch && (
                  <button
                    type="button"
                    aria-label="Clear bill search"
                    onClick={() => setBillsSearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#5E4B75] hover:text-[#23112B] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {billsSubTab !== 'ARCHIVE' && (
                <button
                  type="button"
                  onClick={() => setBillsFilterOpen((o) => !o)}
                  className={`relative inline-flex shrink-0 items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[10.5px] font-bold shadow-sm cursor-pointer ${
                    billsFilterOpen || activeFilterCount > 0
                      ? 'border-[#E1C07B] bg-[#28104F] text-[#E1C07B]'
                      : 'border-white/40 bg-white/90 text-[#23112B]'
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Filter</span>
                  {activeFilterCount > 0 && (
                    <span className="ml-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#E1C07B] text-[9px] font-extrabold text-[#28104F]">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                aria-label="Open reports"
                title="Reports & GST Summaries"
                onClick={() => setReportsOpen(true)}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/40 bg-white/90 text-[#28104F] shadow-sm cursor-pointer"
              >
                <BarChart3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (billsSubTab === 'PURCHASES') {
                    setEditingPurchaseBillId(null);
                    setQuickPurchaseOpen(true);
                  } else {
                    setEditingSaleBillId(null);
                    setQuickSaleOpen(true);
                  }
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-primary px-2.5 py-1.5 text-[10.5px] font-bold text-white shadow-sm cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> New
              </button>
            </div>

            {/* Segment Pills: Sales / Purchases / Quotes / Archive */}
            <div className="grid grid-cols-4 gap-1 rounded-full border border-white/25 bg-white/20 p-0.5 backdrop-blur-md">
              {(
                [
                  { id: 'SALES', label: 'Sales' },
                  { id: 'PURCHASES', label: 'Purchases' },
                  { id: 'QUOTES', label: 'Quotes' },
                  { id: 'ARCHIVE', label: 'Archive' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setBillsSubTab(s.id);
                    setBillsDocType('');
                    if (s.id === 'QUOTES') {
                      setBillsStatusFilter('ALL');
                      setBillsModeFilter('ALL');
                    } else {
                      setBillsQuoteStatus('ALL');
                    }
                  }}
                  className={`rounded-full py-1 text-[10px] font-bold transition cursor-pointer ${
                    billsSubTab === s.id
                      ? 'bg-[#E1C07B] text-[#28104F] shadow-2xs'
                      : tm.isDarkShell
                        ? 'text-white/85'
                        : 'text-[#23112B]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            {/* Clean Single-Line Segmented Status Track + Live Count */}
            {billsSubTab !== 'ARCHIVE' && (
              <div className="flex items-center gap-2">
                <div className="flex min-w-0 flex-1 rounded-xl border border-white/25 bg-white/80 p-0.5 shadow-2xs">
                  {billsSubTab === 'QUOTES'
                    ? (
                        [
                          { id: 'ALL', label: 'All' },
                          { id: 'PENDING', label: 'Pending' },
                          { id: 'CONVERTED', label: 'Converted' },
                          { id: 'LOST', label: 'Lost' },
                        ] as const
                      ).map((chip) => {
                        const act = billsQuoteStatus === chip.id;
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => setBillsQuoteStatus(chip.id)}
                            className={`flex-1 rounded-lg py-1 text-[9.5px] font-bold transition cursor-pointer ${
                              act ? 'bg-[#28104F] text-[#F6E082] shadow-2xs' : 'text-[#523F5C]'
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })
                    : (
                        [
                          { id: 'ALL', label: 'All' },
                          { id: 'OUTSTANDING', label: 'Pending' },
                          { id: 'PAID', label: 'Paid' },
                          { id: 'ORDERS', label: 'Orders' },
                        ] as const
                      ).map((chip) => {
                        const act = billsStatusFilter === chip.id;
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => setBillsStatusFilter(chip.id)}
                            className={`flex-1 rounded-lg py-1 text-[10px] font-bold transition cursor-pointer ${
                              act ? 'bg-[#28104F] text-[#F6E082] shadow-2xs' : 'text-[#523F5C]'
                            }`}
                          >
                            {chip.label}
                          </button>
                        );
                      })}
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold ${
                    tm.isDarkShell
                      ? 'border-white/20 bg-white/12 text-[#F6E082]'
                      : 'border-[#D8CBE5] bg-white/85 text-[#28104F]'
                  }`}
                >
                  {billsTotalCount} docs
                </span>
              </div>
            )}

            {/* Conditional Active Advanced Filter Pills */}
            {billsSubTab !== 'ARCHIVE' &&
              (billsPartyId || billsModeFilter !== 'ALL' || billsDocType || billsFrom || billsTo || billsSort !== 'NEWEST') && (
                <div className="flex flex-wrap items-center gap-1">
                  {billsModeFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setBillsModeFilter('ALL')}
                      className="inline-flex items-center gap-1 rounded-full bg-[#28104F] px-2 py-0.5 text-[9px] font-bold text-[#F6E082] cursor-pointer"
                    >
                      Mode: {billsModeFilter === 'CASH' ? 'Cash' : 'Credit'} <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                  {billsPartyId && (
                    <button
                      type="button"
                      onClick={() => setBillsPartyId('')}
                      className="inline-flex items-center gap-1 rounded-full bg-[#28104F] px-2 py-0.5 text-[9px] font-bold text-[#F6E082] cursor-pointer"
                    >
                      Party: {activePartyName.slice(0, 14)}{activePartyName.length > 14 ? '…' : ''} <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                  {billsDocType && (
                    <button
                      type="button"
                      onClick={() => setBillsDocType('')}
                      className="inline-flex items-center gap-1 rounded-full bg-[#28104F] px-2 py-0.5 text-[9px] font-bold text-[#F6E082] cursor-pointer"
                    >
                      {billsDocType.replaceAll('_', ' ')} <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                  {(billsFrom || billsTo) && (
                    <button
                      type="button"
                      onClick={() => { setBillsFrom(''); setBillsTo(''); }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#28104F] px-2 py-0.5 text-[9px] font-bold text-[#F6E082] cursor-pointer"
                    >
                      {billsFrom ? formatDate(billsFrom) : 'Start'}–{billsTo ? formatDate(billsTo) : 'Now'} <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                  {billsSort !== 'NEWEST' && (
                    <button
                      type="button"
                      onClick={() => setBillsSort('NEWEST')}
                      className="inline-flex items-center gap-1 rounded-full bg-[#28104F] px-2 py-0.5 text-[9px] font-bold text-[#F6E082] cursor-pointer"
                    >
                      Sort: {billsSort === 'OLDEST' ? 'Oldest' : billsSort === 'HIGHEST' ? 'Highest ₹' : 'Due First'} <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={resetAllBillFilters}
                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold underline cursor-pointer ${
                      tm.isDarkShell ? 'text-[#F6E082]' : 'text-primary'
                    }`}
                  >
                    Clear All
                  </button>
                </div>
              )}

            {billsSubTab === 'ARCHIVE' ? (
              <MobileArchiveSummaryCard
                company={company ?? undefined}
                companyName={companyName}
                onOpenBill={(id, docType) => setActiveBill({ id, docType })}
              />
            ) : (
              <>
                {billsSubTab === 'QUOTES' && quoteSummary ? (
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      {
                        label: 'Total Quotes',
                        value: String(quoteSummary.count),
                        dot: 'bg-[#E1C07B]',
                        valCls: isLightKpi ? 'text-[#23112B]' : 'text-[#F6E082]',
                      },
                      {
                        label: 'Pending',
                        value: String(quoteSummary.pendingCount),
                        dot: 'bg-rose-400',
                        valCls: isLightKpi ? 'text-rose-700' : 'text-rose-300',
                      },
                      {
                        label: 'Converted',
                        value: String(quoteSummary.convertedCount),
                        dot: 'bg-emerald-400',
                        valCls: isLightKpi ? 'text-emerald-700' : 'text-emerald-300',
                      },
                      {
                        label: 'Quote Value',
                        value: `₹ ${formatINR(quoteSummary.totalValue, 0)}`,
                        dot: 'bg-violet-400',
                        valCls: isLightKpi ? 'text-[#6D28D9]' : 'text-white',
                      },
                    ].map((card, idx) => (
                      <div
                        key={card.label}
                        style={{ backgroundImage: tm.kpiGradients[idx % 4] }}
                        className={`rounded-2xl border p-2.5 shadow-md ${
                          isLightKpi ? 'border-[#D8CBE5]' : 'border-white/15'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`text-[9px] font-bold uppercase tracking-wider ${
                              isLightKpi ? 'text-[#523F5C]' : 'text-purple-100/80'
                            }`}
                          >
                            {card.label}
                          </span>
                          <span className={`h-1.5 w-1.5 rounded-full ${card.dot}`} />
                        </div>
                        <div className={`mt-1 text-[14.5px] font-extrabold tabular-nums tracking-tight ${card.valCls}`}>
                          {card.value}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  billsSummary && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {[
                        {
                          label:
                            billsStatusFilter === 'ORDERS'
                              ? 'Net Orders'
                              : billsSubTab === 'PURCHASES'
                                ? 'Net Purchases'
                                : 'Net Sales',
                          value: `₹ ${formatINR(billsSummary.totalNet, 0)}`,
                          dot: 'bg-[#E1C07B]',
                          valCls: isLightKpi ? 'text-[#23112B]' : 'text-[#F6E082]',
                        },
                        {
                          label: 'Outstanding',
                          value: `₹ ${formatINR(billsSummary.totalOutstanding, 0)}`,
                          dot: 'bg-rose-400',
                          valCls: isLightKpi ? 'text-rose-700' : 'text-rose-300',
                        },
                        {
                          label: 'Credit',
                          value: `₹ ${formatINR(billsSummary.totalCredit, 0)}`,
                          dot: 'bg-violet-400',
                          valCls: isLightKpi ? 'text-[#6D28D9]' : 'text-[#DDD6FE]',
                        },
                        {
                          label: 'Cash',
                          value: `₹ ${formatINR(billsSummary.totalCash, 0)}`,
                          dot: 'bg-emerald-400',
                          valCls: isLightKpi ? 'text-emerald-700' : 'text-emerald-300',
                        },
                      ].map((card, idx) => (
                        <div
                          key={card.label}
                          style={{ backgroundImage: tm.kpiGradients[idx % 4] }}
                          className={`rounded-xl border px-2.5 py-1.5 shadow-sm ${
                            isLightKpi ? 'border-[#D8CBE5]' : 'border-white/15'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span
                              className={`text-[8.5px] font-bold uppercase tracking-wider ${
                                isLightKpi ? 'text-[#523F5C]' : 'text-purple-100/80'
                              }`}
                            >
                              {card.label}
                            </span>
                            <span className={`h-1.5 w-1.5 rounded-full ${card.dot}`} />
                          </div>
                          <div className={`mt-0.5 text-[14px] font-extrabold tabular-nums tracking-tight ${card.valCls}`}>
                            {card.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )
                )}

                {(salesQ.isLoading || purchasesQ.isLoading) && (
                  <div className={`py-8 text-center text-xs ${tm.isDarkShell ? 'text-white/80' : 'text-[#523F5C]'}`}>
                    Loading bills…
                  </div>
                )}
                {billsList.length > 0 && (
                  <div className="overflow-hidden rounded-xl border border-[#D8CBE5]/80 bg-white/95 shadow-md">
                    <table className="w-full border-collapse text-left text-[10.5px]">
                      <thead>
                        <tr className="bg-gradient-to-r from-[#28104F] to-[#4C1D95] text-[9px] font-bold uppercase tracking-wider text-[#F6E082]">
                          <th className="px-2.5 py-2">Bill / Party</th>
                          <th className="px-2 py-2">Type</th>
                          <th className="px-2.5 py-2 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6D9F1]">
                        {billsList.map((b, idx) => {
                          const isQuote = b.docType === 'QUOTATION' || b.docType === 'ESTIMATE';
                          const isPending = b.quotationStatus === 'PENDING' || b.paymentStatus === 'OUTSTANDING';
                          return (
                            <tr
                              key={b.id}
                              onClick={() => setActiveBill({ id: b.id, docType: b.docType })}
                              className={`cursor-pointer transition active:bg-[#E9DDF5] ${
                                idx % 2 === 0 ? 'bg-white' : 'bg-[#F6F0FA]'
                              }`}
                            >
                              <td className="max-w-[145px] px-2.5 py-2 align-middle">
                                <div className="font-mono text-[10px] font-extrabold text-[#28104F]">
                                  {b.billNumber}
                                  <span className="ml-1.5 font-sans text-[8.5px] font-medium text-[#6B5B7B]">
                                    {formatDate(b.date)}
                                  </span>
                                </div>
                                <div className="truncate text-[10.5px] font-semibold text-[#23112B]">
                                  {b.partyName}
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-2 py-2 align-middle">
                                <span className="rounded bg-[#EDE4F7] px-1.5 py-0.5 text-[8px] font-bold text-[#572F95]">
                                  {b.docType.replaceAll('_', ' ')}
                                </span>
                              </td>
                              <td className="whitespace-nowrap px-2.5 py-2 text-right align-middle">
                                <div className="text-[11.5px] font-extrabold tabular-nums text-[#23112B]">
                                  ₹ {formatINR(b.total, 0)}
                                </div>
                                <div className={`text-[9px] font-bold ${isPending ? 'text-rose-600' : 'text-emerald-700'}`}>
                                  {isQuote
                                    ? b.quotationStatus === 'CONVERTED'
                                      ? 'Converted'
                                      : b.quotationStatus === 'LOST'
                                        ? 'Lost'
                                        : 'Pending'
                                    : b.paymentStatus === 'OUTSTANDING'
                                      ? `Due ₹${formatINR(b.pendingAmount ?? '0', 0)}`
                                      : 'Paid'}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                {!billsList.length && !(salesQ.isLoading || purchasesQ.isLoading) && (
                  <div className="rounded-2xl border border-white/30 bg-white/80 py-8 text-center text-xs text-[#5E4B75]">
                    No bills match the current filters.
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === 'parties' && (
          <div className="space-y-2.5 animate-fade-up">
            <div className="flex items-center gap-1.5">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5E4B75]" />
                <input
                  value={partySearch}
                  onChange={(e) => setPartySearch(e.target.value)}
                  placeholder="Search party..."
                  className="w-full rounded-2xl border border-white/40 bg-white/90 py-2 pl-9 pr-7 text-xs text-[#23112B] shadow-sm focus:outline-none focus:ring-2 focus:ring-[#E1C07B]"
                />
                {partySearch && (
                  <button
                    type="button"
                    aria-label="Clear party search"
                    onClick={() => setPartySearch('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-[#5E4B75] hover:text-[#23112B] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPartySheet({ open: true, ledger: null })}
                className="inline-flex shrink-0 items-center gap-1 rounded-2xl bg-primary px-3 py-2 text-[11px] font-bold text-white shadow-sm cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> New
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="no-scrollbar flex min-w-0 flex-1 gap-1 overflow-x-auto pb-0.5">
                {(
                  [
                    { id: 'ALL', label: 'All' },
                    { id: 'BUYER', label: 'Customers' },
                    { id: 'SELLER', label: 'Suppliers' },
                    { id: 'BOTH', label: 'Both' },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setPartyCategoryFilter(c.id)}
                    className={`shrink-0 rounded-full px-2.5 py-1 text-[9.5px] font-bold cursor-pointer ${
                      partyCategoryFilter === c.id
                        ? 'bg-[#E1C07B] text-[#28104F]'
                        : 'border border-white/35 bg-white/85 text-[#23112B]'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
              <span
                className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[9.5px] font-bold ${
                  tm.isDarkShell
                    ? 'border-white/20 bg-white/12 text-[#F6E082]'
                    : 'border-[#D8CBE5] bg-white/85 text-[#28104F]'
                }`}
              >
                {filteredParties.length} ledgers
              </span>
            </div>
            {partiesQ.isLoading && (
              <div className={`py-8 text-center text-xs ${tm.isDarkShell ? 'text-white/80' : 'text-[#523F5C]'}`}>
                Loading parties…
              </div>
            )}
            {filteredParties.map((p) => {
              const digits = p.mobile.replace(/\D/g, '');
              const wa = digits.length === 10 ? `91${digits}` : digits;
              return (
                <div key={p.id} className="rounded-2xl border border-white/40 bg-white/90 p-2.5 text-[#23112B] shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-[11.5px] font-bold">{p.name}</div>
                      <div className="text-[10px] text-[#5E4B75]">
                        {p.city ?? '—'} · {p.mobile}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[8.5px] font-bold uppercase ${
                        p.category === 'BOTH'
                          ? 'bg-amber-100 text-amber-800'
                          : p.category === 'BUYER'
                            ? 'bg-sky-50 text-sky-700'
                            : 'bg-[#F5F1FC] text-primary'
                      }`}
                    >
                      {p.category === 'BUYER' ? 'Customer' : p.category === 'SELLER' ? 'Supplier' : 'Both'}
                    </span>
                  </div>
                  <div className="mt-2 flex gap-1.5 border-t border-[#E8DDF2] pt-2">
                    <a
                      href={`tel:${p.mobile}`}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-[#F5F1FC] py-1.5 text-[10.5px] font-semibold text-[#28104F]"
                    >
                      <Phone className="h-3 w-3" /> Call
                    </a>
                    <a
                      href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hello ${p.name}, greeting from ${companyName}.`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-50 py-1.5 text-[10.5px] font-semibold text-emerald-700"
                    >
                      <MessageSquare className="h-3 w-3" /> Remind
                    </a>
                    <button
                      type="button"
                      onClick={() => setActivePartyId(p.id)}
                      className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-primary py-1.5 text-[10.5px] font-semibold text-white cursor-pointer"
                    >
                      <BookOpen className="h-3 w-3" /> Ledger
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit ${p.name}`}
                      onClick={() => setPartySheet({ open: true, ledger: p })}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#D8CBE5] bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-[#23112B] cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Apple Liquid Glass Bottom Dock */}
      <nav className="pointer-events-none absolute inset-x-3 bottom-1.5 z-20">
        <div
          className="pointer-events-auto relative grid grid-cols-4 rounded-full border p-1 shadow-[0_14px_38px_rgba(0,0,0,0.38)]"
          style={{
            background: tm.dockBg,
            borderColor: tm.dockBorder,
            backdropFilter: 'blur(26px) saturate(190%)',
            WebkitBackdropFilter: 'blur(26px) saturate(190%)',
          }}
        >
          <div
            className="pointer-events-none absolute bottom-1 top-1 rounded-full shadow-sm transition-transform duration-300 ease-[cubic-bezier(0.34,1.36,0.64,1)]"
            style={{
              width: 'calc((100% - 8px) / 4)',
              left: '4px',
              transform: `translateX(${tabIndex * 100}%)`,
              backgroundImage: tm.dockActivePill,
            }}
          />
          {TABS.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className="relative z-10 flex flex-col items-center gap-0.5 rounded-full py-1.5 text-[9.5px] font-bold transition-colors cursor-pointer"
                style={{ color: active ? tm.dockActiveText : tm.dockInactiveText }}
              >
                <item.icon className="h-3.5 w-3.5" />
                {t(`mobile.${item.id}`)}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Native In-Mobile Sheets (all contained strictly inside phone bezel!) */}
      {spotlightOpen && (
        <MobileSpotlightSheet
          theme={tm.sheet}
          onClose={() => setSpotlightOpen(false)}
          onSelectItem={(it) => {
            setSpotlightOpen(false);
            setActiveStockItem(it);
          }}
          onSelectParty={(pid) => {
            setSpotlightOpen(false);
            setActivePartyId(pid);
          }}
          onSelectBill={(bid, docType) => {
            setSpotlightOpen(false);
            setActiveBill({ id: bid, docType });
          }}
        />
      )}

      {quickSaleOpen && (
        <MobileQuickSaleSheet
          company={me.selectedCompany ?? 'ANGALAMMAN'}
          companyName={companyName}
          editingBillId={editingSaleBillId}
          theme={tm.sheet}
          onClose={() => {
            setQuickSaleOpen(false);
            setEditingSaleBillId(null);
          }}
          onSaved={() => {
            void qc.invalidateQueries({ queryKey: ['dashboard-tiles'] });
          }}
        />
      )}

      {quickPurchaseOpen && (
        <MobileQuickPurchaseSheet
          companyName={companyName}
          editingBillId={editingPurchaseBillId}
          theme={tm.sheet}
          onClose={() => {
            setQuickPurchaseOpen(false);
            setEditingPurchaseBillId(null);
          }}
          onSaved={() => {
            void qc.invalidateQueries({ queryKey: ['dashboard-tiles'] });
          }}
        />
      )}

      {reportsOpen && (
        <MobileReportsSheet
          company={company ?? undefined}
          theme={tm.sheet}
          onClose={() => setReportsOpen(false)}
          onOpenBill={(bid, dt) => {
            setReportsOpen(false);
            setActiveBill({ id: bid, docType: dt });
          }}
        />
      )}

      {vouchersOpen && (
        <MobileVouchersSheet
          company={me.selectedCompany ?? 'ANGALAMMAN'}
          companyName={companyName}
          theme={tm.sheet}
          onClose={() => setVouchersOpen(false)}
          onOpenBill={(bid, dt) => {
            setVouchersOpen(false);
            setActiveBill({ id: bid, docType: dt });
          }}
        />
      )}

      {scanSaleOpen && (
        <MobileScanSaleSheet
          company={me.selectedCompany ?? 'ANGALAMMAN'}
          theme={tm.sheet}
          onClose={() => setScanSaleOpen(false)}
        />
      )}

      {productSheet.open && (
        <MobileProductSheet
          company={me.selectedCompany ?? 'ANGALAMMAN'}
          itemId={productSheet.itemId}
          theme={tm.sheet}
          onClose={() => setProductSheet({ open: false })}
        />
      )}

      {partySheet.open && (
        <MobilePartyFormSheet
          company={me.selectedCompany ?? 'ANGALAMMAN'}
          ledger={partySheet.ledger}
          theme={tm.sheet}
          onClose={() => setPartySheet({ open: false })}
        />
      )}

      {activeBill && (
        <MobileBillDetailSheet
          billId={activeBill.id}
          docType={activeBill.docType}
          companyName={companyName}
          theme={tm.sheet}
          onClose={() => setActiveBill(null)}
          onEdit={(bid, dt) => {
            setActiveBill(null);
            if ((PURCHASE_DOC_TYPES as readonly string[]).includes(dt)) {
              setEditingPurchaseBillId(bid);
              setQuickPurchaseOpen(true);
            } else {
              setEditingSaleBillId(bid);
              setQuickSaleOpen(true);
            }
          }}
        />
      )}

      {activeStockItem && (
        <MobileStockLedgerSheet
          item={activeStockItem}
          theme={tm.sheet}
          onClose={() => setActiveStockItem(null)}
          onEditProduct={(id) => {
            setActiveStockItem(null);
            setProductSheet({ open: true, itemId: id });
          }}
        />
      )}

      {activePartyId && (
        <MobilePartyActivitySheet
          partyId={activePartyId}
          companyName={companyName}
          theme={tm.sheet}
          onClose={() => setActivePartyId(null)}
          onOpenBill={(bid, docType) => {
            setActivePartyId(null);
            setActiveBill({ id: bid, docType });
          }}
          onEditParty={(ledger) => {
            setActivePartyId(null);
            setPartySheet({ open: true, ledger });
          }}
        />
      )}

      {/* Slide-Up Liquid Glass Filter Sheet for Bills */}
      {billsFilterOpen && billsSubTab !== 'ARCHIVE' && (
        <div
          className="absolute inset-0 z-40 flex flex-col justify-end bg-black/50 backdrop-blur-[4px]"
          onClick={() => setBillsFilterOpen(false)}
        >
          <div
            className={`flex max-h-[84%] flex-col rounded-t-[28px] border-t shadow-[0_-20px_60px_rgba(0,0,0,0.45)] animate-fade-up ${tm.sheet.sheetText}`}
            style={{
              background: tm.sheet.sheetBg,
              borderColor: tm.sheet.sheetBorder,
              backdropFilter: 'blur(30px) saturate(190%)',
              WebkitBackdropFilter: 'blur(30px) saturate(190%)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-current opacity-25" />
            <div className="flex shrink-0 items-center justify-between px-4 pb-2.5 pt-2">
              <div>
                <div className="text-sm font-extrabold">Filter {billsSubTab === 'PURCHASES' ? 'Purchases' : billsSubTab === 'QUOTES' ? 'Quotes' : 'Sales Bills'}</div>
                <div className="font-mono text-[9.5px] opacity-70">Quick presets, searchable party &amp; sorting</div>
              </div>
              <button
                type="button"
                onClick={() => setBillsFilterOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
                aria-label="Close filters"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto mobile-scroll px-4 pb-3">
              {/* Date Range Quick Presets */}
              <div>
                <div className="mb-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-70">
                  Date Range
                </div>
                <div className="mb-2 grid grid-cols-5 gap-1">
                  {(
                    [
                      { id: 'ALL', label: 'All' },
                      { id: 'TODAY', label: 'Today' },
                      { id: '7D', label: '7D' },
                      { id: 'MONTH', label: 'Month' },
                      { id: 'FY', label: 'FY' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyDatePreset(p.id)}
                      className={`rounded-xl border py-1 text-[10px] font-bold transition cursor-pointer ${
                        activeBillsDatePreset === p.id
                          ? 'border-[#E1C07B] bg-[#E1C07B] text-[#28104F] shadow-2xs'
                          : uiTheme === 'v2'
                            ? 'border-[#D8CBE5] bg-white/80 text-[#23112B] hover:bg-[#F4ECF8]'
                            : 'border-white/15 bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-0.5 block text-[9px] font-semibold opacity-70">From</label>
                    <input
                      type="date"
                      value={billsFrom}
                      onChange={(e) => setBillsFrom(e.target.value)}
                      className={`w-full rounded-xl border px-2.5 py-1.5 text-[11px] ${
                        uiTheme === 'v2'
                          ? 'border-[#D8CBE5] bg-white text-[#23112B]'
                          : 'border-white/20 bg-white/10 text-white [color-scheme:dark]'
                      }`}
                    />
                  </div>
                  <div>
                    <label className="mb-0.5 block text-[9px] font-semibold opacity-70">To</label>
                    <input
                      type="date"
                      value={billsTo}
                      onChange={(e) => setBillsTo(e.target.value)}
                      className={`w-full rounded-xl border px-2.5 py-1.5 text-[11px] ${
                        uiTheme === 'v2'
                          ? 'border-[#D8CBE5] bg-white text-[#23112B]'
                          : 'border-white/20 bg-white/10 text-white [color-scheme:dark]'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Status & Mode Segmented Pills */}
              {billsSubTab === 'QUOTES' ? (
                <div>
                  <div className="mb-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-70">
                    Quote Status
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(
                      [
                        { id: 'ALL', label: 'All' },
                        { id: 'PENDING', label: 'Pending' },
                        { id: 'CONVERTED', label: 'Converted' },
                        { id: 'LOST', label: 'Lost' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setBillsQuoteStatus(s.id)}
                        className={`rounded-xl border py-1.5 text-[10px] font-bold cursor-pointer ${
                          billsQuoteStatus === s.id
                            ? 'border-[#E1C07B] bg-[#E1C07B] text-[#28104F]'
                            : uiTheme === 'v2'
                              ? 'border-[#D8CBE5] bg-white/80 text-[#23112B]'
                              : 'border-white/15 bg-white/8 text-white/85'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <div className="mb-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-70">
                      Status
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'ALL', label: 'All' },
                          { id: 'OUTSTANDING', label: 'Due' },
                          { id: 'PAID', label: 'Paid' },
                        ] as const
                      ).map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setBillsStatusFilter(s.id)}
                          className={`rounded-xl border py-1.5 text-[10px] font-bold cursor-pointer ${
                            billsStatusFilter === s.id
                              ? 'border-[#E1C07B] bg-[#E1C07B] text-[#28104F]'
                              : uiTheme === 'v2'
                                ? 'border-[#D8CBE5] bg-white/80 text-[#23112B]'
                                : 'border-white/15 bg-white/8 text-white/85'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-70">
                      Mode
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'ALL', label: 'All' },
                          { id: 'CASH', label: 'Cash' },
                          { id: 'CREDIT', label: 'Credit' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setBillsModeFilter(m.id)}
                          className={`rounded-xl border py-1.5 text-[10px] font-bold cursor-pointer ${
                            billsModeFilter === m.id
                              ? 'border-[#E1C07B] bg-[#E1C07B] text-[#28104F]'
                              : uiTheme === 'v2'
                                ? 'border-[#D8CBE5] bg-white/80 text-[#23112B]'
                                : 'border-white/15 bg-white/8 text-white/85'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Document Type Neat 2-Column Grid */}
              {(billsSubTab === 'SALES' || billsSubTab === 'PURCHASES') && (
                <div>
                  <div className="mb-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-70">
                    Document Type
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBillsDocType('')}
                      className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-left text-[10px] font-bold cursor-pointer ${
                        !billsDocType
                          ? 'border-[#E1C07B] bg-[#E1C07B] text-[#28104F]'
                          : uiTheme === 'v2'
                            ? 'border-[#D8CBE5] bg-white/80 text-[#23112B]'
                            : 'border-white/15 bg-white/8 text-white/85'
                      }`}
                    >
                      <span className="truncate">All Docs</span>
                      {!billsDocType && <Check className="h-3 w-3 shrink-0" />}
                    </button>
                    {(billsSubTab === 'SALES' ? SALES_DOC_TYPES : PURCHASE_DOC_TYPES).map((dt) => (
                      <button
                        key={dt}
                        type="button"
                        onClick={() => setBillsDocType(dt)}
                        className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-left text-[10px] font-bold cursor-pointer ${
                          billsDocType === dt
                            ? 'border-[#E1C07B] bg-[#E1C07B] text-[#28104F]'
                            : uiTheme === 'v2'
                              ? 'border-[#D8CBE5] bg-white/80 text-[#23112B]'
                              : 'border-white/15 bg-white/8 text-white/85'
                        }`}
                      >
                        <span className="truncate">{dt.replaceAll('_', ' ')}</span>
                        {billsDocType === dt && <Check className="h-3 w-3 shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Sort By */}
              <div>
                <div className="mb-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-70">
                  Sort By
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'NEWEST', label: 'Newest' },
                      { id: 'OLDEST', label: 'Oldest' },
                      { id: 'HIGHEST', label: 'High ₹' },
                      { id: 'DUE', label: 'Due First' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setBillsSort(s.id)}
                      className={`rounded-xl border py-1.5 text-[10px] font-bold cursor-pointer ${
                        billsSort === s.id
                          ? 'border-[#E1C07B] bg-[#E1C07B] text-[#28104F]'
                          : uiTheme === 'v2'
                            ? 'border-[#D8CBE5] bg-white/80 text-[#23112B]'
                            : 'border-white/15 bg-white/8 text-white/85'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clean Searchable Vertical Party Radio List */}
              <div>
                <div className="mb-1.5 font-mono text-[9.5px] font-bold uppercase tracking-wider opacity-70">
                  Party ({activePartyName || 'All Parties'})
                </div>
                <div className="relative mb-2">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 opacity-60" />
                  <input
                    value={filterPartySearch}
                    onChange={(e) => setFilterPartySearch(e.target.value)}
                    placeholder="Type party name or mobile..."
                    className={`w-full rounded-xl border py-1.5 pl-8 pr-7 text-[11px] ${
                      uiTheme === 'v2'
                        ? 'border-[#D8CBE5] bg-white text-[#23112B]'
                        : 'border-white/20 bg-white/10 text-white placeholder:text-white/45'
                    }`}
                  />
                  {filterPartySearch && (
                    <button
                      type="button"
                      aria-label="Clear party search"
                      onClick={() => setFilterPartySearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 opacity-65 hover:opacity-100 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div
                  className={`max-h-40 divide-y overflow-y-auto mobile-scroll rounded-xl border ${
                    uiTheme === 'v2'
                      ? 'divide-[#E6D9F1] border-[#D8CBE5] bg-white/90'
                      : 'divide-white/10 border-white/15 bg-white/5'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setBillsPartyId('')}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-[11px] font-semibold cursor-pointer hover:bg-current/5"
                  >
                    <span>All Parties</span>
                    {!billsPartyId && <Check className={`h-3.5 w-3.5 ${uiTheme === 'v2' ? 'text-[#6D28D9]' : 'text-[#F6E082]'}`} />}
                  </button>
                  {filterModalParties.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => setBillsPartyId(l.id)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11px] cursor-pointer hover:bg-current/5"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{l.name}</div>
                        <div className="text-[9px] opacity-65">
                          {l.category === 'BUYER' ? 'Customer' : l.category === 'SELLER' ? 'Supplier' : 'Customer & Seller'}
                          {l.city ? ` · ${l.city}` : ''}
                          {l.mobile ? ` · ${l.mobile}` : ''}
                        </div>
                      </div>
                      {billsPartyId === l.id && (
                        <Check className={`h-3.5 w-3.5 shrink-0 ${uiTheme === 'v2' ? 'text-[#6D28D9]' : 'text-[#F6E082]'}`} />
                      )}
                    </button>
                  ))}
                  {filterModalParties.length === 0 && (
                    <div className="px-3 py-3 text-center text-[10.5px] opacity-65">
                      No matching parties.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Sticky Bottom Apply Bar */}
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-current/15 px-4 pb-5 pt-2.5">
              <div className="text-[10.5px] font-bold opacity-85">
                {billsList.length} matching bill{billsList.length === 1 ? '' : 's'}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetAllBillFilters}
                  className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold cursor-pointer ${
                    uiTheme === 'v2'
                      ? 'border-[#D8CBE5] bg-white text-[#23112B]'
                      : 'border-white/20 bg-white/10 text-white'
                  }`}
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => setBillsFilterOpen(false)}
                  className="rounded-xl bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] px-4 py-1.5 text-[11px] font-extrabold text-[#28104F] shadow-sm cursor-pointer"
                >
                  Show Results
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Liquid Glass Settings & Theme Sheet */}
      {settingsOpen && (
        <div
          className="absolute inset-0 z-40 flex flex-col justify-end bg-black/45 backdrop-blur-[4px]"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className={`rounded-t-[28px] border-t px-4 pb-5 pt-2.5 shadow-[0_-20px_60px_rgba(0,0,0,0.45)] animate-fade-up ${tm.sheet.sheetText}`}
            style={{
              background: tm.sheet.sheetBg,
              borderColor: tm.sheet.sheetBorder,
              backdropFilter: 'blur(30px) saturate(190%)',
              WebkitBackdropFilter: 'blur(30px) saturate(190%)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-current opacity-25" />
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img src="/sbf-logo.jpg" alt="SBF" className="h-9 w-9 rounded-full object-cover ring-1 ring-[#E1C07B]/70" />
                <div>
                  <div className="text-sm font-extrabold leading-tight">{companyName}</div>
                  <div className="font-mono text-[9.5px] opacity-70">Theme &amp; Workspace Settings</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
                aria-label="Close settings"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Language Switcher (English / Tamil — UI only, DB stays English!) */}
            <div className="mb-4">
              <div className="mb-2 font-mono text-[9.5px] font-bold uppercase tracking-widest opacity-70">
                {t('mobile.language')}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { code: 'en' as const, label: 'English' },
                    { code: 'ta' as const, label: 'தமிழ் (Tamil)' },
                  ] as const
                ).map((lng) => {
                  const active = (i18n.language === 'ta' ? 'ta' : 'en') === lng.code;
                  return (
                    <button
                      key={lng.code}
                      type="button"
                      onClick={() => {
                        setUiLanguage(lng.code);
                        void apiFetch('/settings', {
                          method: 'PUT',
                          body: JSON.stringify({ uiLanguage: lng.code }),
                        }).catch(() => null);
                      }}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition cursor-pointer ${
                        active
                          ? uiTheme === 'v2'
                            ? 'border-[#86198F] bg-[#6D28D9] text-white'
                            : 'border-[#E1C07B] bg-[#E1C07B] text-[#28104F]'
                          : uiTheme === 'v2'
                            ? 'border-[#D8CBE5] bg-white/80 text-[#23112B]'
                            : 'border-white/15 bg-white/8 text-white'
                      }`}
                    >
                      {active && <Check className="h-3.5 w-3.5" />}
                      <span>{lng.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mb-4">
              <div className="mb-2 font-mono text-[9.5px] font-bold uppercase tracking-widest opacity-70">
                Color Theme
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(['v1', 'v2', 'v3'] as const).map((tId) => {
                  const meta = THEME_META[tId];
                  const active = uiTheme === tId;
                  return (
                    <button
                      key={tId}
                      type="button"
                      onClick={() => setUiTheme(tId)}
                      className={`rounded-2xl border p-2 text-left transition cursor-pointer ${
                        active
                          ? uiTheme === 'v2'
                            ? 'border-[#86198F] bg-[#F4ECF8] ring-1 ring-[#86198F]/45'
                            : 'border-[#E1C07B] bg-white/15 ring-1 ring-[#E1C07B]/60'
                          : uiTheme === 'v2'
                            ? 'border-[#D8CBE5] bg-white/80 hover:bg-[#F4ECF8]'
                            : 'border-white/15 bg-white/5 hover:bg-white/10'
                      }`}
                    >
                      <div className="mb-1.5 h-4.5 w-full rounded-lg border border-black/10" style={{ background: meta.swatch }} />
                      <div className="flex items-center justify-between text-xs font-extrabold">
                        <span>{meta.label}</span>
                        {active && <Check className={`h-3.5 w-3.5 ${uiTheme === 'v2' ? 'text-[#86198F]' : 'text-[#E1C07B]'}`} />}
                      </div>
                      <div className="truncate text-[9px] opacity-75">{meta.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="mb-3 rounded-2xl border border-current/15 bg-current/5 p-3">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-widest opacity-70">
                  Phone Link (Same Wi-Fi)
                </span>
                <button
                  type="button"
                  onClick={copyShareLink}
                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                    uiTheme === 'v2' ? 'bg-[#6D28D9] text-white' : 'bg-[#E1C07B] text-[#28104F]'
                  }`}
                >
                  {copiedLink ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedLink ? 'Copied' : 'Copy'}
                </button>
              </div>
              <div className="truncate font-mono text-[11px] font-semibold opacity-95">
                {shareMobileUrl}
              </div>
              <button
                type="button"
                onClick={shareMobileAppLink}
                className={`mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border py-1.5 text-[11px] font-bold cursor-pointer ${
                  uiTheme === 'v2'
                    ? 'border-[#D8CBE5] bg-white text-[#23112B] hover:bg-[#F4ECF8]'
                    : 'border-white/20 bg-white/10 text-white hover:bg-white/15'
                }`}
              >
                <Share2 className="h-3.5 w-3.5" /> Share Mobile Link
              </button>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => {
                  setSettingsOpen(false);
                  onOpenSwitchCompany();
                }}
                className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-bold cursor-pointer ${
                  uiTheme === 'v2'
                    ? 'border-[#D8CBE5] bg-white/85 text-[#23112B] hover:bg-[#F4ECF8]'
                    : 'border-white/15 bg-white/10 hover:bg-white/15'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <RefreshCw className={`h-4 w-4 ${uiTheme === 'v2' ? 'text-[#86198F]' : 'text-[#E1C07B]'}`} /> {t('mobile.switchCompany')}
                </span>
                <ChevronRight className="h-4 w-4 opacity-60" />
              </button>

              <button
                type="button"
                onClick={async () => {
                  setSettingsOpen(false);
                  await onLogout();
                }}
                className={`flex w-full items-center justify-between rounded-2xl border px-3.5 py-2.5 text-xs font-bold cursor-pointer ${
                  uiTheme === 'v2'
                    ? 'border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100'
                    : 'border-rose-400/35 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <LogOut className="h-4 w-4" /> {t('mobile.signOut')}
                </span>
                <ChevronRight className="h-4 w-4 opacity-60" />
              </button>
            </div>

            <div className="mt-4 flex flex-col items-center">
              <span
                className={`mb-0.5 font-mono text-[7px] uppercase tracking-[0.26em] ${
                  uiTheme === 'v2' ? 'text-[#5F5C72]' : 'text-[#C9C6D8]/75'
                }`}
              >
                Powered by
              </span>
              <A2FullLogo variant={uiTheme === 'v2' ? 'colour' : 'reversed'} compact />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
