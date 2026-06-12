import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from './types';
import { loadSettings, onSettingsChanged, saveSettings } from './settings';

describe('settings', () => {
  it('returns defaults when nothing is stored', async () => {
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('merges a partial patch over current settings', async () => {
    await saveSettings({ threshold: 70, apiKey: 'sk-test' });
    const s = await loadSettings();
    expect(s.threshold).toBe(70);
    expect(s.apiKey).toBe('sk-test');
    expect(s.mode).toBe('mark'); // untouched default survives
  });

  it('fills missing fields from defaults when stored shape is older', async () => {
    await chrome.storage.local.set({ settings: { threshold: 10 } });
    const s = await loadSettings();
    expect(s.threshold).toBe(10);
    expect(s.dailyBudgetTokens).toBe(DEFAULT_SETTINGS.dailyBudgetTokens);
  });

  it('notifies listeners with the merged new value', async () => {
    let seen: number | undefined;
    onSettingsChanged((s) => {
      seen = s.threshold;
    });
    await saveSettings({ threshold: 90 });
    expect(seen).toBe(90);
  });

  it('defaults collectCorrections to false and round-trips it', async () => {
    expect((await loadSettings()).collectCorrections).toBe(false);
    await saveSettings({ collectCorrections: true });
    expect((await loadSettings()).collectCorrections).toBe(true);
  });
});
