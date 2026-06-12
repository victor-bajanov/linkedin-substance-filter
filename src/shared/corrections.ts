import { sha256Hex } from './hash';
import { Correction } from './types';

const KEY = 'corrections';

// The single definition of the hash recipe: same context => same id.
export async function correctionId(postText: string, commentText: string): Promise<string> {
  return sha256Hex(`${postText}\n${commentText}`);
}

export async function loadCorrections(): Promise<Record<string, Correction>> {
  const stored = await chrome.storage.local.get(KEY);
  return (stored[KEY] as Record<string, Correction> | undefined) ?? {};
}

// Mutations are read-modify-write over the whole map, so serialize them within
// this JS context to keep concurrent picker actions from clobbering each other.
// (Cross-context races — content script vs options page — remain possible but
// need simultaneous writes from both pages to lose anything.)
let writeLock: Promise<unknown> = Promise.resolve();

function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = writeLock.then(fn);
  writeLock = next.catch(() => undefined);
  return next;
}

export function putCorrection(c: Correction): Promise<void> {
  return serialized(async () => {
    const all = await loadCorrections();
    all[c.id] = c;
    await chrome.storage.local.set({ [KEY]: all });
  });
}

export function removeCorrection(id: string): Promise<void> {
  return serialized(async () => {
    const all = await loadCorrections();
    if (!(id in all)) return;
    delete all[id];
    await chrome.storage.local.set({ [KEY]: all });
  });
}

export async function clearCorrections(): Promise<void> {
  await chrome.storage.local.set({ [KEY]: {} });
}

export function onCorrectionsChanged(cb: (corrections: Record<string, Correction>) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]) {
      cb((changes[KEY].newValue as Record<string, Correction> | undefined) ?? {});
    }
  });
}

export interface CorrectionsExport {
  version: 1;
  exportedAt: string;
  corrections: Correction[];
}

export async function exportCorrections(): Promise<CorrectionsExport> {
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    corrections: Object.values(await loadCorrections()),
  };
}
