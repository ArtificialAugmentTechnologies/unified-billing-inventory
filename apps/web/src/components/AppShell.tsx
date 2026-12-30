import React from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import {
  Archive,
  BarChart3,
  BellRing,
  BookOpen,
  Boxes,
  Building2,
  ChevronLeft,
  Factory,
  Home,
  LogOut,
  Menu,
  Package,
  QrCode,
  Receipt,
  ScanBarcode,
  Search,
  Settings,
  ShoppingCart,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { getCachedItems, getCachedLedgers, subscribeSnapshotRefresh, syncItemsCache, syncLedgersCache } from '../lib/cache';
import { setUiLanguage } from '../i18n';
import type { CompanyProfileDto, ItemDto, LedgerDto, MeDto } from '../lib/types';
import { A2FullLogo, A2LogoMark } from './A2Brand';

const sideLinkCls = (collapsed: boolean) => ({ isActive }: { isActive: boolean }) =>
  `group relative flex items-center ${collapsed ? 'justify-center px-2' : 'gap-2.5 px-3'} rounded-lg py-2 text-sm font-medium transition-all duration-200 ${
    isActive ? 'ubs-nav-link-active' : 'ubs-nav-link'
  }`;

export function AppShell({ me }: { me: MeDto }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [uiTheme, setUiTheme] = React.useState<'v1' | 'v2' | 'v3'>(() => {
    try {
      const saved = localStorage.getItem('ubi_ui_theme');
      if (saved === 'v1' || saved === 'v2' || saved === 'v3') return saved;
    } catch {
      // ignore storage errors
    }
    return 'v3';
  });
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(() => {
    try {
      return localStorage.getItem('ubi_sidebar_collapsed') === '1';
    } catch {
      return false;
    }
  });
  React.useEffect(() => {
    document.documentElement.style.setProperty('--sidebar-width', sidebarCollapsed ? '74px' : '240px');
  }, [sidebarCollapsed]);

  React.useEffect(() => {
    document.documentElement.setAttribute('data-theme', uiTheme);
    try {
      localStorage.setItem('ubi_ui_theme', uiTheme);
    } catch {
      // ignore storage errors
    }
    window.dispatchEvent(new CustomEvent('ubi-theme-change', { detail: uiTheme }));
  }, [uiTheme]);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      document.documentElement.style.setProperty('--sidebar-width', next ? '74px' : '240px');
      try {
        localStorage.setItem('ubi_sidebar_collapsed', next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [quickSearch, setQuickSearch] = React.useState('');
  const [searchFocused, setSearchFocused] = React.useState(false);
  const [cachedItems, setCachedItems] = React.useState<ItemDto[]>([]);
  const [cachedLedgers, setCachedLedgers] = React.useState<LedgerDto[]>([]);
  const searchContainerRef = React.useRef<HTMLDivElement>(null);

  const companyQuery = useQuery({
    queryKey: ['company', me.selectedCompany],
    queryFn: () => apiFetch<CompanyProfileDto>('/company'),
    enabled: !!me.selectedCompany,
  });

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ uiLanguage?: 'en' | 'ta' }>('/settings'),
    enabled: !!me.selectedCompany,
  });

  React.useEffect(() => {
    const lang = settingsQuery.data?.uiLanguage;
    if (lang === 'en' || lang === 'ta') {
      try {
        if (!localStorage.getItem('ubi_ui_language')) {
          setUiLanguage(lang);
        }
      } catch {
        setUiLanguage(lang);
      }
    }
  }, [settingsQuery.data?.uiLanguage]);

  React.useEffect(() => {
    if (!me.selectedCompany) return;
    const co = me.selectedCompany;
    void getCachedItems(co).then(setCachedItems);
    void getCachedLedgers(co).then(setCachedLedgers);
    void syncItemsCache(co).then(setCachedItems);
    void syncLedgersCache(co).then(setCachedLedgers);
    return subscribeSnapshotRefresh(() => {
      void syncItemsCache(co).then(setCachedItems).catch(() => null);
      void syncLedgersCache(co).then(setCachedLedgers).catch(() => null);
    });
  }, [me.selectedCompany]);

  React.useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
    };
    window.addEventListener('mousedown', onMouseDown);
    return () => window.removeEventListener('mousedown', onMouseDown);
  }, []);

  // Ctrl+K focuses global search; Alt+H / Alt+1..9 / Alt+0 / Alt+S / Alt+B / Alt+- navigate modules
  const searchRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        const routes: Record<string, string> = {
          h: '/',
          '1': '/sales',
          s: '/scan-sales',
          '2': '/purchases',
          '3': '/inventory',
          '4': '/production',
          '5': '/items',
          '6': '/ledgers',
          '7': '/vouchers',
          '8': '/reports',
          '9': '/past-bills',
          '0': '/reminders',
          b: '/barcodes',
          '-': '/more/company',
        };
        const target = routes[e.key.toLowerCase()];
        if (target) {
          e.preventDefault();
          nav(target);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav]);

  const chipColor = me.selectedCompany === 'ANGALAMMAN' ? 'bg-angalamman' : 'bg-bhagavathi';

  async function handleLogout() {
    await apiFetch('/auth/logout', { method: 'POST' });
    qc.clear();
    nav('/login', { replace: true });
  }

  const searchResults = React.useMemo(() => {
    const needle = quickSearch.trim().toLowerCase();
    if (!needle) return { items: [] as ItemDto[], ledgers: [] as LedgerDto[] };
    const matchedItems = cachedItems
      .filter(
        (it) =>
          it.code.toLowerCase().includes(needle) ||
          it.name.toLowerCase().includes(needle) ||
          (it.printName ?? '').toLowerCase().includes(needle) ||
          it.hsn.toLowerCase().includes(needle),
      )
      .sort((a, b) => {
        const aExact = a.code.toLowerCase() === needle ? 0 : a.code.toLowerCase().startsWith(needle) ? 1 : 2;
        const bExact = b.code.toLowerCase() === needle ? 0 : b.code.toLowerCase().startsWith(needle) ? 1 : 2;
        return aExact - bExact;
      })
      .slice(0, 6);
    const matchedLedgers = cachedLedgers
      .filter(
        (l) =>
          l.name.toLowerCase().includes(needle) ||
          (l.city ?? '').toLowerCase().includes(needle) ||
          (l.gstin ?? '').toLowerCase().includes(needle) ||
          (l.mobile ?? '').toLowerCase().includes(needle),
      )
      .slice(0, 6);
    return { items: matchedItems, ledgers: matchedLedgers };
  }, [quickSearch, cachedItems, cachedLedgers]);

  function openSearchItem(it: ItemDto) {
    nav(`/items?q=${encodeURIComponent(it.code)}&open=${encodeURIComponent(it.id)}`);
    setQuickSearch('');
    setSearchFocused(false);
  }

  function openSearchLedger(l: LedgerDto) {
    nav(`/ledgers/${l.id}`);
    setQuickSearch('');
    setSearchFocused(false);
  }

  function handleQuickSearch(e: React.FormEvent) {
    e.preventDefault();
    const v = quickSearch.trim();
    if (!v) return;
    const needle = v.toLowerCase();
    const exactItem = searchResults.items.find((it) => it.code.toLowerCase() === needle);
    if (exactItem) {
      openSearchItem(exactItem);
      return;
    }
    const firstLedger = searchResults.ledgers[0];
    const firstItem = searchResults.items[0];
    if (firstLedger && !firstItem) {
      openSearchLedger(firstLedger);
      return;
    }
    if (firstItem) {
      openSearchItem(firstItem);
      return;
    }
    nav(`/items?q=${encodeURIComponent(v)}`);
    setQuickSearch('');
    setSearchFocused(false);
  }

  return (
    <div className="h-dvh overflow-hidden flex bg-bg text-ink">
      {/* Left Sidebar (Multi-Theme V1 / V2 / V3, Collapsible) */}
      <aside
        className={`ubs-sidebar hidden lg:flex shrink-0 flex-col justify-between border-r transition-[width] duration-300 ease-in-out overflow-visible z-40 ${
          sidebarCollapsed ? 'w-[74px]' : 'w-60'
        }`}
      >
        <div className={`${sidebarCollapsed ? 'p-2' : 'p-3.5'} flex min-h-0 flex-1 flex-col space-y-3 overflow-visible transition-all duration-300`}>
          <div className={`flex shrink-0 items-center ${sidebarCollapsed ? 'flex-col gap-1.5' : 'justify-between gap-2 px-1'}`}>
            <button type="button" onClick={() => nav('/')} className="flex min-w-0 cursor-pointer items-center gap-2.5 text-left">
              <div className="sidebar-logo-flip flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-amber-400/50 bg-[#050a14] p-1 shadow-sm">
                <img
                  src="/sbf-logo.jpg"
                  alt="Company Logo"
                  className="h-full w-full object-contain mix-blend-lighten"
                />
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold leading-tight" style={{ color: 'var(--sidebar-brand-title)' }}>
                    {me.selectedCompany === 'ANGALAMMAN' ? 'Angalamman' : 'Bhagavathi'}
                  </div>
                  <div className="text-[11px] font-medium" style={{ color: 'var(--sidebar-brand-sub)' }}>
                    Billing &amp; Inventory
                  </div>
                </div>
              )}
            </button>
            <button
              type="button"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              style={{ backgroundColor: 'var(--sidebar-toggle-bg)', color: 'var(--sidebar-toggle-text)' }}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-black/10 transition-all duration-200 hover:brightness-110 cursor-pointer"
            >
              <ChevronLeft
                className={`h-4 w-4 transition-transform duration-300 ${sidebarCollapsed ? 'rotate-180' : ''}`}
              />
            </button>
          </div>

          <nav
            className={`space-y-0.5 ${sidebarCollapsed ? 'overflow-visible' : 'min-h-0 flex-1 overflow-y-auto overflow-x-hidden'}`}
            aria-label="Main"
          >
            {(
              [
                { to: '/', label: t('nav.home'), icon: Home, end: true, kbd: 'Alt+H' },
                { to: '/sales', label: t('nav.sales'), icon: Receipt, kbd: 'Alt+1' },
                { to: '/scan-sales', label: t('nav.scanSales'), icon: ScanBarcode, kbd: 'Alt+S' },
                { to: '/purchases', label: t('nav.purchases'), icon: ShoppingCart, kbd: 'Alt+2' },
                { to: '/inventory', label: t('nav.inventory'), icon: Boxes, kbd: 'Alt+3' },
                { to: '/production', label: t('nav.production'), icon: Factory, kbd: 'Alt+4' },
                { to: '/items', label: t('nav.items'), icon: Package, kbd: 'Alt+5' },
                { to: '/ledgers', label: t('nav.ledgers'), icon: Users, kbd: 'Alt+6' },
                { to: '/vouchers', label: t('nav.vouchers'), icon: BookOpen, kbd: 'Alt+7' },
                { to: '/reports', label: t('nav.reports'), icon: BarChart3, kbd: 'Alt+8' },
                { to: '/past-bills', label: t('nav.pastBills'), icon: Archive, kbd: 'Alt+9' },
                { to: '/reminders', label: t('nav.reminders'), icon: BellRing, kbd: 'Alt+0' },
                { to: '/barcodes', label: t('nav.barcodes'), icon: QrCode, kbd: 'Alt+B' },
                { to: '/more/company', label: t('nav.settings'), icon: Settings, kbd: 'Alt+-' },
              ] as const
            ).map((item) => {
              const isActive =
                'end' in item && item.end
                  ? location.pathname === item.to
                  : location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
              return (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => nav(item.to)}
                  title={sidebarCollapsed ? `${item.label} (${item.kbd})` : undefined}
                  className={`w-full cursor-pointer ${sideLinkCls(sidebarCollapsed)({ isActive }).replace('py-2', 'py-1.5')}`}
                >
                  <item.icon className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                  {!sidebarCollapsed && (
                    <span className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left">
                      <span className="truncate">{item.label}</span>
                      <kbd className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold opacity-70">
                        {item.kbd}
                      </kbd>
                    </span>
                  )}
                  {sidebarCollapsed && (
                    <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] px-3 py-1.5 text-xs font-semibold text-[#28104F] opacity-0 shadow-lg transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-100">
                      {item.label} <span className="ml-1.5 font-mono text-[10px] opacity-80">({item.kbd})</span>
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className={`shrink-0 ${sidebarCollapsed ? 'p-2' : 'p-3'}`}>
          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <a
                href="https://www.artificialaugmenttechnologies.com/about"
                target="_blank"
                rel="noopener noreferrer"
                title="Powered by A² Technologies"
                className="group relative flex h-10 w-full items-center justify-center transition-transform duration-200 hover:scale-105"
              >
                <A2LogoMark variant={uiTheme === 'v2' ? 'colour' : 'reversed'} className="h-8 w-8" />
                <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] px-3 py-1.5 text-xs font-semibold text-[#1B1934] opacity-0 shadow-lg transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-100">
                  Powered by A² Technologies
                </span>
              </a>
              <div
                title={`Two Companies · One Platform — ${me.selectedCompany === 'ANGALAMMAN' ? 'Angalamman Fittings' : 'Bhagavathi Fittings'}`}
                style={{
                  backgroundColor: 'var(--sidebar-footer-bg)',
                  borderColor: 'var(--sidebar-footer-border)',
                  color: 'var(--sidebar-footer-title)',
                }}
                className="flex h-10 w-full items-center justify-center rounded-xl border text-xs font-bold"
              >
                {me.selectedCompany === 'ANGALAMMAN' ? 'AF' : 'BF'}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <a
                href="https://www.artificialaugmenttechnologies.com/about"
                target="_blank"
                rel="noopener noreferrer"
                className="flex flex-col items-center py-1 transition-opacity duration-200 hover:opacity-85"
              >
                <div
                  className={`mb-0.5 font-mono text-[8px] font-semibold uppercase tracking-[0.28em] ${
                    uiTheme === 'v2' ? 'text-[#5F5C72]' : 'text-[#C9C6D8]/80'
                  }`}
                >
                  Powered by
                </div>
                <A2FullLogo variant={uiTheme === 'v2' ? 'colour' : 'reversed'} compact />
              </a>
              <div
                style={{
                  backgroundColor: 'var(--sidebar-footer-bg)',
                  borderColor: 'var(--sidebar-footer-border)',
                }}
                className="rounded-xl border p-3 text-center"
              >
                <div className="text-xs font-semibold" style={{ color: 'var(--sidebar-footer-title)' }}>
                  Two Companies · One Platform
                </div>
                <div className="mt-0.5 text-[11px]" style={{ color: 'var(--sidebar-footer-sub)' }}>
                  {me.selectedCompany === 'ANGALAMMAN' ? 'Angalamman Fittings' : 'Bhagavathi Fittings'}
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="theme-surface flex flex-1 flex-col min-w-0 h-dvh overflow-y-auto">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
          <div className="flex items-center justify-between gap-3 px-2.5 py-2.5 md:px-4">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-zebra text-ink lg:hidden cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              {me.selectedCompany && (
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold text-white ${chipColor}`}
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    {companyQuery.data?.name ?? me.selectedCompany}
                  </span>
                  <button
                    type="button"
                    onClick={() => nav('/select-company')}
                    className="rounded-md border border-border bg-zebra px-2.5 py-1 text-xs font-medium text-ink hover:bg-border/60 cursor-pointer"
                  >
                    {t('app.switchCompany')}
                  </button>
                </div>
              )}
            </div>

            <form onSubmit={handleQuickSearch} className="hidden md:flex flex-1 max-w-md items-center">
              <div ref={searchContainerRef} className="relative w-full">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                <input
                  ref={searchRef}
                  value={quickSearch}
                  onFocus={() => setSearchFocused(true)}
                  onChange={(e) => {
                    setQuickSearch(e.target.value);
                    setSearchFocused(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchFocused(false);
                      searchRef.current?.blur();
                    }
                  }}
                  placeholder={t('app.searchPlaceholder')}
                  className="w-full rounded-full border border-border bg-bg py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                />
                {searchFocused && quickSearch.trim().length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-96 overflow-y-auto rounded-lg border border-border bg-surface shadow-xl">
                    {searchResults.items.length > 0 && (
                      <div className="p-1.5">
                        <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                          Products ({searchResults.items.length})
                        </div>
                        {searchResults.items.map((it) => (
                          <button
                            key={it.id}
                            type="button"
                            onClick={() => openSearchItem(it)}
                            className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-zebra cursor-pointer"
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="shrink-0 rounded bg-zebra px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                                {it.code}
                              </span>
                              <span className="truncate font-medium text-ink">{it.name}</span>
                            </div>
                            <span className="shrink-0 tabular-nums text-[11px] font-semibold text-muted">
                              ₹ {it.saleRate}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.ledgers.length > 0 && (
                      <div className="border-t border-border p-1.5">
                        <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                          Parties / Companies ({searchResults.ledgers.length})
                        </div>
                        {searchResults.ledgers.map((l) => (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => openSearchLedger(l)}
                            className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-zebra cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="truncate font-semibold text-ink">{l.name}</div>
                              {(l.city || l.gstin) && (
                                <div className="truncate text-[11px] text-muted">
                                  {[l.city, l.gstin].filter(Boolean).join(' · ')}
                                </div>
                              )}
                            </div>
                            <span className="shrink-0 rounded bg-zebra px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted">
                              {l.category === 'BUYER' ? 'Customer' : l.category === 'SELLER' ? 'Seller' : 'Both'}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.items.length === 0 && searchResults.ledgers.length === 0 && (
                      <div className="px-3 py-4 text-center text-xs text-muted">
                        No matching products or parties found for &ldquo;{quickSearch.trim()}&rdquo;
                      </div>
                    )}
                  </div>
                )}
              </div>
            </form>

            <div className="flex items-center gap-2">
              <div
                className="inline-flex items-center rounded-full border border-border bg-zebra p-0.5 text-[11px] font-bold"
                role="group"
                aria-label="Theme Version"
              >
                {(
                  [
                    { id: 'v1', label: 'V1', title: 'Version 1: Plum & Champagne (Dark Sidebar)' },
                    { id: 'v2', label: 'V2', title: 'Version 2: Light Lavender & Plum' },
                    { id: 'v3', label: 'V3', title: 'Version 3: Royal Purple, Cream & Gold' },
                  ] as const
                ).map((tv) => (
                  <button
                    key={tv.id}
                    type="button"
                    title={tv.title}
                    onClick={() => setUiTheme(tv.id)}
                    className={`rounded-full px-2 py-0.5 transition-all cursor-pointer ${
                      uiTheme === tv.id
                        ? 'bg-primary text-white shadow-2xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {tv.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => nav('/mobile')}
                title="Open Mobile View"
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-semibold text-ink hover:bg-zebra"
              >
                <Smartphone className="h-3.5 w-3.5 text-primary" />
                <span className="hidden sm:inline">{t('nav.mobile')}</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-md border border-border bg-surface p-1.5 text-danger hover:bg-danger/10 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Mobile compact nav */}
          <div className="flex lg:hidden gap-1 overflow-x-auto border-t border-border px-3 py-1.5 text-xs">
            {[
              ['Home', '/'],
              ['Sales', '/sales'],
              ['Purchases', '/purchases'],
              ['Inventory', '/inventory'],
              ['Ledgers', '/ledgers'],
              ['Products', '/items'],
              ['Vouchers', '/vouchers'],
              ['Reports', '/reports'],
              ['Reminders', '/reminders'],
            ].map(([label, to]) => (
              <NavLink
                key={to}
                to={to!}
                end={to === '/'}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded px-2.5 py-1 font-medium ${
                    isActive ? 'bg-accent text-slate-950' : 'text-muted hover:bg-zebra'
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1600px] flex-1 p-2.5 md:px-4 md:pt-3 md:pb-2">
          <Outlet />
        </main>
      </div>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy/55 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="ubs-sidebar relative z-10 flex h-full w-64 flex-col justify-between p-4 shadow-2xl">
            <div className="space-y-4 overflow-y-auto">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-amber-400/50 bg-[#050a14] p-1">
                    <img src="/sbf-logo.jpg" alt="Company Logo" className="h-full w-full object-contain mix-blend-lighten" />
                  </div>
                  <div className="text-sm font-bold" style={{ color: 'var(--sidebar-brand-title)' }}>
                    {me.selectedCompany === 'ANGALAMMAN' ? 'Angalamman' : 'Bhagavathi'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10 text-white cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="space-y-1">
                {(
                  [
                    { to: '/', label: t('nav.home'), icon: Home, end: true },
                    { to: '/mobile', label: t('nav.mobile'), icon: Smartphone },
                    { to: '/sales', label: t('nav.sales'), icon: Receipt },
                    { to: '/scan-sales', label: t('nav.scanSales'), icon: ScanBarcode },
                    { to: '/purchases', label: t('nav.purchases'), icon: ShoppingCart },
                    { to: '/inventory', label: t('nav.inventory'), icon: Boxes },
                    { to: '/production', label: t('nav.production'), icon: Factory },
                    { to: '/items', label: t('nav.items'), icon: Package },
                    { to: '/ledgers', label: t('nav.ledgers'), icon: Users },
                    { to: '/vouchers', label: t('nav.vouchers'), icon: BookOpen },
                    { to: '/reports', label: t('nav.reports'), icon: BarChart3 },
                    { to: '/past-bills', label: t('nav.pastBills'), icon: Archive },
                    { to: '/reminders', label: t('nav.reminders'), icon: BellRing },
                    { to: '/barcodes', label: t('nav.barcodes'), icon: QrCode },
                    { to: '/more/company', label: t('nav.settings'), icon: Settings },
                  ] as const
                ).map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={'end' in item ? item.end : false}
                    onClick={() => setMobileMenuOpen(false)}
                    className={sideLinkCls(false)}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                ))}
              </nav>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
