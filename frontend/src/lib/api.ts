import { notifyDataChanged } from './sync';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

type ConnListener = (online: boolean) => void;
const listeners = new Set<ConnListener>();
let serverReachable = typeof navigator !== 'undefined' ? navigator.onLine : true;

export function isServerReachable(): boolean {
  return serverReachable && (typeof navigator === 'undefined' || navigator.onLine);
}

export function subscribeConnection(fn: ConnListener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function setReachable(next: boolean): void {
  if (serverReachable !== next) {
    serverReachable = next;
    listeners.forEach((fn) => fn(isServerReachable()));
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => setReachable(true));
  window.addEventListener('offline', () => setReachable(false));
}

const STAFF_KEY = 'ubi_staff_name';
export function getStaffName(): string {
  return sessionStorage.getItem(STAFF_KEY) ?? '';
}
export function setStaffName(name: string): void {
  const v = name.trim();
  if (v) sessionStorage.setItem(STAFF_KEY, v);
  else sessionStorage.removeItem(STAFF_KEY);
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  const staff = getStaffName();
  if (staff) headers.set('X-Staff-Name', encodeURIComponent(staff));

  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      ...init,
      headers,
      credentials: 'include',
    });
    setReachable(true);
  } catch {
    setReachable(false);
    throw new ApiError(0, 'NETWORK_ERROR', 'Connection lost. Check shop network / internet.');
  }

  if (!res.ok) {
    let payload: { error?: { code?: string; message?: string; details?: unknown } } = {};
    try {
      payload = (await res.json()) as typeof payload;
    } catch {
      /* non-json */
    }
    throw new ApiError(
      res.status,
      payload.error?.code ?? 'HTTP_ERROR',
      payload.error?.message ?? `Request failed (${res.status})`,
      payload.error?.details,
    );
  }

  const method = (init.method ?? 'GET').toUpperCase();
  const isMutation = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
  const isReadOnlyPost =
    path.startsWith('/print/preview') ||
    path.startsWith('/print/pdf') ||
    path.startsWith('/past-bills/pdf') ||
    path.startsWith('/past-bills/excel');
  if (isMutation && !isReadOnlyPost) {
    if (path.startsWith('/auth/') || path.startsWith('/companies/')) {
      notifyDataChanged('session');
    } else {
      notifyDataChanged('data');
    }
  }

  const ct = res.headers.get('content-type') ?? '';
  if (ct.includes('application/json')) return (await res.json()) as T;
  return undefined as unknown as T;
}

export async function apiDownload(path: string, filename: string): Promise<void> {
  const res = await fetch(`/api/v1${path}`, { credentials: 'include' });
  if (!res.ok) throw new ApiError(res.status, 'DOWNLOAD_FAILED', 'Download failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
