type StorageChanges = Record<string, { oldValue?: unknown; newValue?: unknown }>;
type ChangeListener = (changes: StorageChanges, area: string) => void;

let store: Record<string, unknown> = {};
let changeListeners: ChangeListener[] = [];

export function installChromeMock(): void {
  (globalThis as { chrome?: unknown }).chrome = {
    storage: {
      local: {
        async get(keys?: string | string[]): Promise<Record<string, unknown>> {
          if (keys == null) return { ...store };
          const arr = Array.isArray(keys) ? keys : [keys];
          return Object.fromEntries(arr.filter((k) => k in store).map((k) => [k, store[k]]));
        },
        async set(items: Record<string, unknown>): Promise<void> {
          const changes: StorageChanges = {};
          for (const [k, v] of Object.entries(items)) {
            changes[k] = { oldValue: store[k], newValue: v };
            store[k] = v;
          }
          for (const l of changeListeners) l(changes, 'local');
        },
        async remove(keys: string | string[]): Promise<void> {
          for (const k of Array.isArray(keys) ? keys : [keys]) delete store[k];
        },
      },
      onChanged: {
        addListener(l: ChangeListener): void {
          changeListeners.push(l);
        },
      },
    },
    runtime: {
      id: 'test-extension',
      onMessage: { addListener(): void {} },
      sendMessage: async (): Promise<unknown> => undefined,
    },
    action: { setBadgeText: async (): Promise<void> => {} },
  };
}

export function resetChromeMock(): void {
  store = {};
  changeListeners = [];
}
