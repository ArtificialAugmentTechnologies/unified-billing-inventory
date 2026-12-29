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

async function syncSnapshot<T extends { id: string }>(
  key: string,
  endpoint: string,
): Promise<T[]> {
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

/** Re-run IndexedDB master sync whenever focus returns or another tab/device saves changes. */
export function subscribeSnapshotRefresh(cb: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const unsub = subscribeDataChanged((kind) => {
    if (kind === 'data') cb();
  });
  const onFocus = () => cb();
  const onVis = () => {
    if (document.visibilityState === 'visible') cb();
  };
  window.addEventListener('focus', onFocus);
  document.addEventListener('visibilitychange', onVis);
  return () => {
    unsub();
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('visibilitychange', onVis);
  };
}
