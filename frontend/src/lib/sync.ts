// # Cross-tab live sync helper (BroadcastChannel + localStorage fallback)
export type SyncKind = 'data' | 'session';

const CHANNEL_NAME = 'ubi-data-sync';
const STORAGE_KEY = 'ubi_sync_ping';

let channel: BroadcastChannel | null = null;
function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!channel) {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return channel;
}

export function notifyDataChanged(kind: SyncKind = 'data'): void {
  if (typeof window === 'undefined') return;
  const payload = { kind, ts: Date.now() };
  try {
    getChannel()?.postMessage(payload);
  } catch {
    /* ignore channel errors */
  }
  try {
    localStorage.setItem(STORAGE_KEY, `${kind}:${payload.ts}`);
  } catch {
    /* ignore storage errors */
  }
}

export function subscribeDataChanged(cb: (kind: SyncKind) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;

  const ch = getChannel();
  const onMsg = (e: MessageEvent<{ kind?: SyncKind }>) => {
    cb(e.data?.kind === 'session' ? 'session' : 'data');
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    cb(e.newValue.startsWith('session:') ? 'session' : 'data');
  };

  ch?.addEventListener('message', onMsg);
  window.addEventListener('storage', onStorage);
  return () => {
    ch?.removeEventListener('message', onMsg);
    window.removeEventListener('storage', onStorage);
  };
}
