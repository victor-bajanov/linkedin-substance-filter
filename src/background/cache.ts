import { Category } from '../shared/types';

export interface CachedScore {
  category: Category;
  score: number;
  at: number; // epoch ms when stored
}

const STORAGE_KEY = 'scoreCache';
export const CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const CACHE_MAX_ENTRIES = 20_000;

type CacheMap = Record<string, CachedScore>;

async function read(): Promise<CacheMap> {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  return (stored[STORAGE_KEY] as CacheMap | undefined) ?? {};
}

export async function cacheGetMany(keys: string[], now = Date.now()): Promise<Map<string, CachedScore>> {
  const map = await read();
  const hits = new Map<string, CachedScore>();
  for (const k of keys) {
    const v = map[k];
    if (v && now - v.at < CACHE_TTL_MS) hits.set(k, v);
  }
  return hits;
}

async function doSetMany(entries: Map<string, CachedScore>, now: number): Promise<void> {
  const map = await read();
  for (const [k, v] of entries) map[k] = v;
  const live = Object.keys(map).filter((k) => {
    if (now - map[k].at >= CACHE_TTL_MS) {
      delete map[k];
      return false;
    }
    return true;
  });
  if (live.length > CACHE_MAX_ENTRIES) {
    live.sort((a, b) => map[a].at - map[b].at);
    for (const k of live.slice(0, live.length - CACHE_MAX_ENTRIES)) delete map[k];
  }
  await chrome.storage.local.set({ [STORAGE_KEY]: map });
}

let writeLock: Promise<void> = Promise.resolve();

export function cacheSetMany(entries: Map<string, CachedScore>, now = Date.now()): Promise<void> {
  const task = writeLock.then(() => doSetMany(entries, now));
  writeLock = task.catch(() => {});
  return task;
}
