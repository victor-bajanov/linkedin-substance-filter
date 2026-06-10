const PREFIX = 'budget:';

function dayKey(now: Date): string {
  return PREFIX + now.toISOString().slice(0, 10);
}

export async function addUsage(tokens: number, now = new Date()): Promise<void> {
  const key = dayKey(now);
  const stored = await chrome.storage.local.get(key);
  await chrome.storage.local.set({ [key]: ((stored[key] as number | undefined) ?? 0) + tokens });
}

export async function budgetExceeded(limitTokens: number, now = new Date()): Promise<boolean> {
  const key = dayKey(now);
  const stored = await chrome.storage.local.get(key);
  return ((stored[key] as number | undefined) ?? 0) >= limitTokens;
}
