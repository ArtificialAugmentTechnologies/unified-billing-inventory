import React from 'react';
import { createPortal } from 'react-dom';
import { Search, Wifi, WifiOff } from 'lucide-react';
import { isServerReachable, subscribeConnection } from '../lib/api';

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}) {
  const base =
    'inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
  const sizes = size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-2 text-sm';
  const variants = {
    primary: 'bg-primary text-white hover:bg-primary-hover shadow-xs',
    secondary: 'bg-surface text-ink border border-border hover:bg-zebra',
    danger: 'bg-danger text-white hover:opacity-90',
    ghost: 'text-ink hover:bg-zebra',
  }[variant];
  return (
    <button className={`${base} ${sizes} ${variants} ${className}`} {...props}>
      {children}
    </button>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string }
>(function Input({ label, error, className = '', id, ...props }, ref) {
  const inputId = id ?? (label ? `inp-${label.toLowerCase().replace(/\W+/g, '-')}` : undefined);
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label htmlFor={inputId} className="text-xs font-medium text-muted">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        className={`rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm text-ink placeholder:text-muted/60 ${
          error ? 'border-danger' : ''
        } ${className}`}
        {...props}
      />
      {error && <span className="text-xs text-danger">{error}</span>}
    </div>
  );
});

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string }
>(function Select({ label, error, className = '', id, children, ...props }, ref) {
  const selectId = id ?? (label ? `sel-${label.toLowerCase().replace(/\W+/g, '-')}` : undefined);
  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label htmlFor={selectId} className="text-xs font-medium text-muted">
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={selectId}
        className={`rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm text-ink ${
          error ? 'border-danger' : ''
        } ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <span className="text-xs text-danger">{error}</span>}
    </div>
  );
});

export function ShortcutBadge({ keys, label }: { keys: string; label?: string }) {
  return (
    <span className="no-print inline-flex items-center gap-1.5 rounded-md border border-border bg-zebra/80 px-2 py-0.5 text-[11px] text-muted">
      {label && <span>{label}</span>}
      <kbd className="font-mono text-[10px] font-bold text-ink">{keys}</kbd>
    </span>
  );
}

export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  children: React.ReactNode;
}) {
  const cls = {
    neutral: 'bg-zebra text-ink border-border',
    success: 'bg-success/10 text-success border-success/30',
    warning: 'bg-warning/15 text-warning border-warning/30',
    danger: 'bg-danger/10 text-danger border-danger/30',
    info: 'bg-info/10 text-info border-info/30',
  }[tone];
  return (
    <span className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium ${cls}`}>
      {children}
    </span>
  );
}

export function Card({
  title,
  actions,
  children,
  className = '',
}: {
  title?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`rounded-lg border border-border bg-surface shadow-xs ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
          {title && <h2 className="text-sm font-semibold text-ink">{title}</h2>}
          {actions && <div className="flex items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className="p-4">{children}</div>
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  wide = false,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex bg-navy/50 backdrop-blur-[2px] lg:pl-[var(--sidebar-width,240px)] transition-[padding] duration-300 ease-in-out"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex h-full w-full items-center justify-center p-4">
        <div
          className={`max-h-[90vh] w-full overflow-y-auto rounded-xl border border-border bg-surface shadow-2xl ${
            wide ? 'max-w-4xl' : 'max-w-lg'
          }`}
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <h3 className="text-base font-semibold text-ink">{title}</h3>
            <button
              type="button"
              onClick={onClose}
              className="rounded px-2 py-0.5 text-sm text-muted hover:bg-zebra"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
          <div className="p-4">{children}</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function ConnectionBadge() {
  const [online, setOnline] = React.useState(isServerReachable);
  React.useEffect(() => subscribeConnection(setOnline), []);
  return (
    <span
      title={online ? 'Connected to shop server' : 'Offline — drafts saved locally'}
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${
        online ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger'
      }`}
    >
      {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
      {online ? 'Online' : 'Offline'}
    </span>
  );
}

export interface PartyOption {
  id: string;
  name: string;
  city?: string | null;
  mobile?: string | null;
  category?: string;
}

export function PartySearchSelect({
  label,
  value,
  onChange,
  options,
  allLabel = 'All Parties',
  placeholder = 'Search party...',
  className = '',
}: {
  label?: string;
  value: string;
  onChange: (id: string, option?: PartyOption) => void;
  options: PartyOption[];
  allLabel?: string;
  placeholder?: string;
  className?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [hi, setHi] = React.useState(0);
  const wrapRef = React.useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.id === value);

  React.useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 60);
    const starts: PartyOption[] = [];
    const contains: PartyOption[] = [];
    for (const o of options) {
      const n = o.name.toLowerCase();
      const c = (o.city ?? '').toLowerCase();
      const m = (o.mobile ?? '').toLowerCase();
      if (n.startsWith(q)) starts.push(o);
      else if (n.includes(q) || c.includes(q) || m.includes(q)) contains.push(o);
    }
    return [...starts, ...contains].slice(0, 60);
  }, [options, query]);

  return (
    <div ref={wrapRef} className={`relative flex flex-col gap-1 ${className}`}>
      {label && <span className="text-xs font-medium text-ink">{label}</span>}
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
        <input
          type="text"
          value={open ? query : (selected?.name ?? '')}
          placeholder={selected ? selected.name : allLabel || placeholder}
          onFocus={() => {
            setOpen(true);
            setQuery('');
            setHi(0);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setHi(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              setQuery('');
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setHi((h) => Math.min(h + 1, Math.max(0, filtered.length - 1)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHi((h) => Math.max(0, h - 1));
            } else if (e.key === 'Enter' && open) {
              e.preventDefault();
              const chosen = filtered[hi];
              if (chosen) {
                onChange(chosen.id, chosen);
                setOpen(false);
                setQuery('');
              }
            }
          }}
          className="h-[34px] w-full rounded-md border border-border bg-surface pl-7 pr-6 text-sm text-ink placeholder:text-muted outline-none focus:border-accent focus:ring-2 focus:ring-accent/30"
        />
        {(value || query) && (
          <button
            type="button"
            aria-label="Clear party filter"
            onMouseDown={(e) => {
              e.preventDefault();
              onChange('', undefined);
              setQuery('');
              setOpen(false);
            }}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded px-1 text-xs text-muted hover:text-ink cursor-pointer"
          >
            ✕
          </button>
        )}
      </div>
      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-60 min-w-[220px] overflow-y-auto rounded-lg border border-border bg-surface shadow-xl">
          {allLabel && !query.trim() && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange('', undefined);
                setOpen(false);
                setQuery('');
              }}
              className={`flex w-full items-center justify-between border-b border-border px-3 py-1.5 text-left text-xs font-semibold cursor-pointer ${
                !value ? 'bg-accent/15 text-ink' : 'text-muted hover:bg-zebra'
              }`}
            >
              <span>{allLabel}</span>
            </button>
          )}
          {filtered.map((o, idx) => (
            <button
              key={o.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(o.id, o);
                setOpen(false);
                setQuery('');
              }}
              className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-xs cursor-pointer ${
                idx === hi || o.id === value ? 'bg-accent/15 font-semibold text-ink' : 'hover:bg-zebra'
              }`}
            >
              <span className="truncate">{o.name}</span>
              {(o.city || o.category === 'BOTH') && (
                <span className="shrink-0 text-[10px] text-muted">
                  {o.category === 'BOTH' ? 'Both' : o.city}
                </span>
              )}
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="px-3 py-3 text-center text-xs text-muted">No matching party</div>
          )}
        </div>
      )}
    </div>
  );
}
