import { get, set } from 'idb-keyval';
import type { CompanyCode } from '@ubi/shared';
import { apiFetch } from './api';
import { subscribeDataChanged } from './sync';
import type { ItemDto, LedgerDto } from './types';

interface CacheEnvelope<T> {
  serverTime: string;
  items: T[];
}

const itemKey = (co: CompanyCode) => `ubi_items_cache_v2_${co}`;
const ledgerKey = (co: CompanyCode) => `ubi_ledgers_cache_v2_${co}`;

const inFlightSync = new Map<string, Promise<unknown[]>>();

async function syncSnapshot<T extends { id: string }>(
  key: string,
  endpoint: string,
): Promise<T[]> {
  // Share any in-flight sync for the same key so multiple components never flood the API
  const pending = inFlightSync.get(key);
  if (pending) return pending as Promise<T[]>;

  const run = (async (): Promise<T[]> => {
    const existing = await get<CacheEnvelope<T>>(key);
    const parsedMs = existing?.items?.length ? Date.parse(existing.serverTime) : Number.NaN;
    const since = Number.isFinite(parsedMs) ? new Date(Math.max(0, parsedMs - 5000)).toISOString() : undefined;
    const qs = since ? `?since=${encodeURIComponent(since)}` : '';
    const res = await apiFetch<{ items: T[]; serverTime: string; full: boolean }>(`${endpoint}${qs}`);

    let merged: T[];
    if (res.full || !existing) {
      merged = res.items;
    } else if (res.items.length === 0) {
      merged = existing.items;
    } else {
      const map = new Map(existing.items.map((x) => [x.id, x]));
      for (const x of res.items) map.set(x.id, x);
      merged = [...map.values()];
    }

    await set(key, { serverTime: res.serverTime, items: merged });
    return merged;
  })();

  inFlightSync.set(key, run);
  try {
    return await run;
  } finally {
    inFlightSync.delete(key);
  }
}

export async function syncItemsCache(co: CompanyCode): Promise<ItemDto[]> {
  return syncSnapshot<ItemDto>(itemKey(co), '/items/snapshot');
}

export async function getCachedItems(co: CompanyCode): Promise<ItemDto[]> {
  const env = await get<CacheEnvelope<ItemDto>>(itemKey(co));
  return env?.items ?? [];
}

export async function syncLedgersCache(co: CompanyCode): Promise<LedgerDto[]> {
  return syncSnapshot<LedgerDto>(ledgerKey(co), '/ledgers/snapshot');
}

export async function getCachedLedgers(co: CompanyCode): Promise<LedgerDto[]> {
  const env = await get<CacheEnvelope<LedgerDto>>(ledgerKey(co));
  return env?.items ?? [];
}

/** Re-run IndexedDB master sync whenever data changes or tab becomes visible (debounced, no bursts). */
export function subscribeSnapshotRefresh(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  let lastRun = 0;
  const throttled = () => {
    const now = Date.now();
    if (now - lastRun < 5000) return;
    lastRun = now;
    cb();
  };
  const unsub = subscribeDataChanged((kind) => {
    if (kind === 'data') cb();
  });
  const onVis = () => {
    if (document.visibilityState === 'visible') throttled();
  };
  document.addEventListener('visibilitychange', onVis);
  return () => {
    unsub();
    document.removeEventListener('visibilitychange', onVis);
  };
}
