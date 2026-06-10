import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { loadSettings, saveSettings } from '../shared/settings';
import { initOptionsPage, readForm } from './options';

const html = readFileSync('src/options/options.html', 'utf8');

beforeEach(() => {
  document.body.innerHTML = html.replace(/<script[\s\S]*?<\/script>/, '');
});

describe('options page', () => {
  it('populates the form from stored settings', async () => {
    await saveSettings({ apiKey: 'sk-abc', threshold: 65, mode: 'suppress', allowlist: ['Jane Doe'] });
    await initOptionsPage();
    expect((document.getElementById('apiKey') as HTMLInputElement).value).toBe('sk-abc');
    expect((document.getElementById('threshold') as HTMLInputElement).value).toBe('65');
    expect((document.getElementById('mode') as HTMLSelectElement).value).toBe('suppress');
    expect((document.getElementById('allowlist') as HTMLTextAreaElement).value).toBe('Jane Doe');
  });

  it('readForm builds a settings patch, dropping blank allowlist lines', async () => {
    await initOptionsPage();
    (document.getElementById('apiKey') as HTMLInputElement).value = 'sk-new';
    (document.getElementById('allowlist') as HTMLTextAreaElement).value = 'A\n\n B \n';
    (document.getElementById('cat-restatement') as HTMLInputElement).checked = false;
    const patch = readForm();
    expect(patch.apiKey).toBe('sk-new');
    expect(patch.allowlist).toEqual(['A', 'B']);
    expect(patch.flaggedCategories).toEqual(['generic-praise', 'engagement-bait']);
  });

  it('save button persists the form', async () => {
    await initOptionsPage();
    (document.getElementById('threshold') as HTMLInputElement).value = '25';
    (document.getElementById('save') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    expect((await loadSettings()).threshold).toBe(25);
  });
});
