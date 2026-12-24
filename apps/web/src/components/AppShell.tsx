import React from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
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
  FileSpreadsheet,
  Home,
  KeyRound,
  LogOut,
  Package,
  Receipt,
  Search,
  Settings,
  ShoppingCart,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { getCachedItems, getCachedLedgers, syncItemsCache, syncLedgersCache } from '../lib/cache';
import { setUiLanguage } from '../i18n';
import type { CompanyProfileDto, ItemDto, LedgerDto, MeDto } from '../lib/types';
import { Button, ConnectionBadge, Input, Modal } from './ui';

const sideLinkCls = (collapsed: boolean) => ({ isActive }: { isActive: boolean }) =>
  `group relative flex items-center ${collapsed ? 'justify-center px-2' : 'gap-2.5 px-3'} rounded-lg py-2 text-sm font-medium transition-all duration-200 ${
    isActive ? 'ubs-nav-link-active' : 'ubs-nav-link'
  }`;

export function AppShell({ me }: { me: MeDto }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [pwOpen, setPwOpen] = React.useState(false);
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

  // Ctrl+K focuses global search
  const searchRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
        <div className={`${sidebarCollapsed ? 'p-2.5' : 'p-4'} space-y-4 transition-all duration-300`}>
          <div className={`flex items-center ${sidebarCollapsed ? 'flex-col gap-2' : 'justify-between gap-2 px-1'}`}>
            <Link to="/" className="flex min-w-0 items-center gap-2.5">
              <div className="sidebar-logo-flip h-9 w-9 shrink-0 overflow-hidden rounded-full border border-amber-400/50 bg-[#050a14] shadow-sm">
                <img
                  src="/sbf-logo.jpg"
                  alt="Company Logo"
                  className="h-full w-full scale-105 object-cover mix-blend-lighten"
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
            </Link>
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

          <nav className="space-y-1" aria-label="Main">
            {(
              [
                { to: '/', label: 'Home', icon: Home, end: true },
                { to: '/sales', label: t('nav.sales'), icon: Receipt },
                { to: '/purchases', label: t('nav.purchases'), icon: ShoppingCart },
                { to: '/inventory', label: t('nav.inventory'), icon: Boxes },
                { to: '/production', label: t('nav.production'), icon: Factory },
                { to: '/items', label: t('nav.items'), icon: Package },
                { to: '/ledgers', label: t('nav.ledgers'), icon: Users },
                { to: '/vouchers', label: t('nav.vouchers'), icon: BookOpen },
                { to: '/reports', label: t('nav.reports'), icon: BarChart3 },
                { to: '/past-bills', label: 'Past Bills', icon: Archive },
                { to: '/reminders', label: t('nav.reminders'), icon: BellRing },
                { to: '/more/company', label: t('nav.settings'), icon: Settings },
              ] as const
            ).map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={'end' in item ? item.end : false}
                className={sideLinkCls(sidebarCollapsed)}
              >
                <item.icon className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:scale-110" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                {sidebarCollapsed && (
                  <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-gradient-to-r from-[#E1C07B] to-[#F0D9A3] px-3 py-1.5 text-xs font-semibold text-[#28104F] opacity-0 shadow-lg transition-all duration-150 group-hover:translate-x-0.5 group-hover:opacity-100">
                    {item.label}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className={sidebarCollapsed ? 'p-2.5' : 'p-4'}>
          {sidebarCollapsed ? (
            <div
              title={`Two Companies · One Platform — ${me.selectedCompany === 'ANGALAMMAN' ? 'Angalamman Fittings' : 'Bhagavathi Fittings'}`}
              style={{
                backgroundColor: 'var(--sidebar-footer-bg)',
                borderColor: 'var(--sidebar-footer-border)',
                color: 'var(--sidebar-footer-title)',
              }}
              className="flex h-10 items-center justify-center rounded-xl border text-xs font-bold"
            >
              {me.selectedCompany === 'ANGALAMMAN' ? 'AF' : 'BF'}
            </div>
          ) : (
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
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="theme-surface flex flex-1 flex-col min-w-0 h-dvh overflow-y-auto">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 md:px-6">
            <div className="flex items-center gap-2.5">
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
                  placeholder="Search item code, item name, or party/company... (Ctrl + K)"
                  className="w-full rounded-full border border-border bg-bg py-1.5 pl-8 pr-3 text-xs text-ink placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-accent"
                />
                {searchFocused && quickSearch.trim().length > 0 && (
                  <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-96 overflow-y-auto rounded-lg border border-border bg-surface shadow-xl">
                    {searchResults.items.length > 0 && (
                      <div className="p-1.5">
                        <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted">
                          Items ({searchResults.items.length})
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
                              {l.category}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.items.length === 0 && searchResults.ledgers.length === 0 && (
                      <div className="px-3 py-4 text-center text-xs text-muted">
                        No matching items or parties found for &ldquo;{quickSearch.trim()}&rdquo;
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
              <ConnectionBadge />
              <Link
                to="/more/masters"
                title="More Masters & Tax Config"
                className="rounded-md border border-border bg-surface p-1.5 text-muted hover:bg-zebra hover:text-ink"
              >
                <FileSpreadsheet className="h-4 w-4" />
              </Link>
              <button
                type="button"
                onClick={() => setPwOpen(true)}
                title="Account & session settings"
                className="rounded-md border border-border bg-surface p-1.5 text-muted hover:bg-zebra hover:text-ink cursor-pointer"
                aria-label="Account settings"
              >
                <KeyRound className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger/10 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Logout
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
              ['Items', '/items'],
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

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:px-6 md:pt-5 md:pb-4">
          <Outlet />
        </main>
      </div>

      <AccountModal open={pwOpen} currentIdle={me.idleMinutes} onClose={() => setPwOpen(false)} />
    </div>
  );
}

function AccountModal({
  open,
  currentIdle,
  onClose,
}: {
  open: boolean;
  currentIdle: number;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [curPw, setCurPw] = React.useState('');
  const [newPw, setNewPw] = React.useState('');
  const [idle, setIdle] = React.useState(String(currentIdle));
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  React.useEffect(() => {
    setIdle(String(currentIdle));
    setMsg(null);
    setErr(null);
  }, [currentIdle, open]);

  async function saveTimeout(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/auth/session-timeout', {
        method: 'PUT',
        body: JSON.stringify({ minutes: Number(idle) }),
      });
      await qc.invalidateQueries({ queryKey: ['me'] });
      setMsg('Session timeout updated.');
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Failed');
    }
  }

  async function changePw(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: curPw, newPassword: newPw }),
      });
      setCurPw('');
      setNewPw('');
      setMsg('Password changed. Other sessions signed out.');
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : 'Failed');
    }
  }

  return (
    <Modal open={open} title="Account & Session Settings" onClose={onClose}>
      <div className="space-y-5">
        {msg && <div className="rounded bg-success/10 px-3 py-2 text-xs text-success">{msg}</div>}
        {err && <div className="rounded bg-danger/10 px-3 py-2 text-xs text-danger">{err}</div>}

        <form onSubmit={saveTimeout} className="space-y-2 border-b border-border pb-4">
          <h4 className="text-sm font-semibold">Idle Session Timeout</h4>
          <div className="flex items-end gap-2">
            <Input label="Minutes (5–1440)" type="number" min={5} max={1440} value={idle} onChange={(e) => setIdle(e.target.value)} />
            <Button type="submit" variant="secondary">Update</Button>
          </div>
        </form>

        <form onSubmit={changePw} className="space-y-3">
          <h4 className="text-sm font-semibold">Change Password</h4>
          <Input label="Current Password" type="password" value={curPw} onChange={(e) => setCurPw(e.target.value)} required />
          <Input label="New Password (min 10 chars)" type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} minLength={10} required />
          <div className="flex justify-end">
            <Button type="submit">Change Password</Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
