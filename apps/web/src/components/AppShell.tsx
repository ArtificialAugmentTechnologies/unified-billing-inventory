import React from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, ChevronDown, KeyRound, LogOut, UserCheck } from 'lucide-react';
import { apiFetch, getStaffName, setStaffName } from '../lib/api';
import { syncItemsCache, syncLedgersCache } from '../lib/cache';
import type { CompanyProfileDto, MeDto } from '../lib/types';
import { Button, ConnectionBadge, Input, Modal } from './ui';

const navCls = ({ isActive }: { isActive: boolean }) =>
  `px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
    isActive ? 'bg-accent text-white' : 'text-white/85 hover:bg-white/10 hover:text-white'
  }`;

export function AppShell({ me }: { me: MeDto }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [moreOpen, setMoreOpen] = React.useState(false);
  const [pwOpen, setPwOpen] = React.useState(false);
  const [staffOpen, setStaffOpen] = React.useState(false);
  const [staff, setStaff] = React.useState(getStaffName);

  const companyQuery = useQuery({
    queryKey: ['company', me.selectedCompany],
    queryFn: () => apiFetch<CompanyProfileDto>('/company'),
    enabled: !!me.selectedCompany,
  });

  // Keep browser caches warm (~2,500 items + ledgers) on company load (FR-D5, BR-12).
  React.useEffect(() => {
    if (!me.selectedCompany) return;
    void syncItemsCache(me.selectedCompany);
    void syncLedgersCache(me.selectedCompany);
  }, [me.selectedCompany]);

  const chipColor =
    me.selectedCompany === 'ANGALAMMAN' ? 'bg-angalamman' : 'bg-bhagavathi';

  async function handleLogout() {
    await apiFetch('/auth/logout', { method: 'POST' });
    qc.clear();
    nav('/login', { replace: true });
  }

  return (
    <div className="min-h-screen flex flex-col bg-bg text-ink">
      <header className="sticky top-0 z-30 bg-navy text-white shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2.5">
          <div className="flex items-center gap-4">
            <Link to="/" className="text-base font-semibold tracking-tight text-white">
              UBI
            </Link>

            {me.selectedCompany && (
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-semibold text-white ${chipColor}`}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  {companyQuery.data?.name ?? me.selectedCompany}
                </span>
                <button
                  type="button"
                  onClick={() => nav('/select-company')}
                  className="rounded border border-white/25 px-2 py-0.5 text-xs text-white/90 hover:bg-white/10 cursor-pointer"
                >
                  Switch Company
                </button>
              </div>
            )}

            <nav className="hidden md:flex items-center gap-1" aria-label="Main">
              <NavLink to="/" end className={navCls}>
                Dashboard
              </NavLink>
              <NavLink to="/ledgers" className={navCls}>
                Ledgers
              </NavLink>
              <NavLink to="/items" className={navCls}>
                Items
              </NavLink>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setMoreOpen((o) => !o)}
                  onBlur={() => setTimeout(() => setMoreOpen(false), 150)}
                  className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white cursor-pointer"
                >
                  More <ChevronDown className="h-3.5 w-3.5" />
                </button>
                {moreOpen && (
                  <div className="absolute left-0 mt-1 w-52 rounded-md border border-border bg-surface py-1 text-ink shadow-lg">
                    {[
                      ['Units / Groups / Areas', '/more/masters'],
                      ['Tax Rates & Region Rules', '/more/tax'],
                      ['Number Series', '/more/series'],
                      ['Company Details & Settings', '/more/company'],
                      ['Audit Log', '/more/audit'],
                    ].map(([label, to]) => (
                      <Link
                        key={to}
                        to={to!}
                        onClick={() => setMoreOpen(false)}
                        className="block px-3 py-1.5 text-sm hover:bg-zebra"
                      >
                        {label}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <ConnectionBadge />
            <button
              type="button"
              onClick={() => setStaffOpen(true)}
              title="Set staff name for audit log (BR-13)"
              className="inline-flex items-center gap-1 rounded border border-white/20 px-2.5 py-1 text-xs text-white/90 hover:bg-white/10 cursor-pointer"
            >
              <UserCheck className="h-3.5 w-3.5" />
              {staff || 'Staff name'}
            </button>
            <button
              type="button"
              onClick={() => setPwOpen(true)}
              title="Account & session settings"
              className="rounded p-1.5 text-white/80 hover:bg-white/10 cursor-pointer"
              aria-label="Account settings"
            >
              <KeyRound className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs text-white/80 hover:bg-white/10 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 p-4 md:p-6">
        <Outlet />
      </main>

      <StaffModal
        open={staffOpen}
        current={staff}
        onClose={() => setStaffOpen(false)}
        onSave={(v) => {
          setStaffName(v);
          setStaff(v);
          setStaffOpen(false);
        }}
      />
      <AccountModal open={pwOpen} currentIdle={me.idleMinutes} onClose={() => setPwOpen(false)} />
    </div>
  );
}

function StaffModal({
  open,
  current,
  onClose,
  onSave,
}: {
  open: boolean;
  current: string;
  onClose: () => void;
  onSave: (v: string) => void;
}) {
  const [val, setVal] = React.useState(current);
  React.useEffect(() => setVal(current), [current, open]);
  return (
    <Modal open={open} title="Staff Name (Audit Log)" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave(val.trim());
        }}
        className="space-y-3"
      >
        <p className="text-xs text-muted">
          Because all staff share one login, your name is recorded in the audit log when creating, editing, or cancelling records (BR-13).
        </p>
        <Input label="Your Name (optional)" value={val} onChange={(e) => setVal(e.target.value)} autoFocus />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Save</Button>
        </div>
      </form>
    </Modal>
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
            <Button type="submit" variant="secondary">
              Update
            </Button>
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
