import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadSettings, saveSettings } from '../shared/settings';
import { loadCorrections, putCorrection } from '../shared/corrections';
import { Correction } from '../shared/types';
import { initOptionsPage, readForm, buildExportFile } from './options';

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

function sampleCorrection(id: string): Correction {
  return {
    id,
    postText: 'post',
    commentText: 'comment',
    author: 'Alice',
    urn: 'urn1',
    original: { id: 'k1', category: 'restatement', score: 10 },
    corrected: null,
    updatedAt: '2026-06-12T00:00:00.000Z',
  };
}

describe('data collection section', () => {
  it('round-trips the collectCorrections checkbox', async () => {
    await saveSettings({ collectCorrections: true });
    await initOptionsPage();
    expect((document.getElementById('collectCorrections') as HTMLInputElement).checked).toBe(true);
    (document.getElementById('collectCorrections') as HTMLInputElement).checked = false;
    expect(readForm().collectCorrections).toBe(false);
  });

  it('shows the stored correction count', async () => {
    await putCorrection(sampleCorrection('a'));
    await putCorrection(sampleCorrection('b'));
    await initOptionsPage();
    expect(document.getElementById('correctionCount')!.textContent).toBe('2 corrections stored');
  });

  it('buildExportFile produces a dated filename and the versioned envelope', async () => {
    await putCorrection(sampleCorrection('a'));
    const { filename, json } = await buildExportFile();
    expect(filename).toMatch(/^lsf-corrections-\d{4}-\d{2}-\d{2}\.json$/);
    const parsed = JSON.parse(json);
    expect(parsed.version).toBe(1);
    expect(parsed.corrections).toHaveLength(1);
    expect(parsed.corrections[0].id).toBe('a');
  });

  it('buildExportFile with an empty store still yields a valid envelope', async () => {
    const parsed = JSON.parse((await buildExportFile()).json);
    expect(parsed.corrections).toEqual([]);
  });

  it('clear button wipes the dataset after confirm and refreshes the count', async () => {
    vi.stubGlobal('confirm', () => true);
    await putCorrection(sampleCorrection('a'));
    await initOptionsPage();
    (document.getElementById('clearCorrections') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(await loadCorrections()).toEqual({});
    expect(document.getElementById('correctionCount')!.textContent).toBe('0 corrections stored');
    vi.unstubAllGlobals();
  });

  it('clear button does nothing when confirm is declined', async () => {
    vi.stubGlobal('confirm', () => false);
    await putCorrection(sampleCorrection('a'));
    await initOptionsPage();
    (document.getElementById('clearCorrections') as HTMLButtonElement).click();
    await new Promise((r) => setTimeout(r, 0));
    expect(Object.keys(await loadCorrections())).toEqual(['a']);
    vi.unstubAllGlobals();
  });
});
