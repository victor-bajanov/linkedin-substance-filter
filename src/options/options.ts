import { clearCorrections, exportCorrections, loadCorrections } from '../shared/corrections';
import { loadSettings, saveSettings } from '../shared/settings';
import { Category, Settings } from '../shared/types';

const FLAGGABLE: Category[] = ['restatement', 'generic-praise', 'engagement-bait'];

function input(id: string): HTMLInputElement {
  return document.getElementById(id) as HTMLInputElement;
}

export async function initOptionsPage(): Promise<void> {
  const s = await loadSettings();
  input('apiKey').value = s.apiKey;
  (document.getElementById('mode') as HTMLSelectElement).value = s.mode;
  input('threshold').value = String(s.threshold);
  for (const c of FLAGGABLE) input(`cat-${c}`).checked = s.flaggedCategories.includes(c);
  (document.getElementById('allowlist') as HTMLTextAreaElement).value = s.allowlist.join('\n');
  input('dailyBudgetTokens').value = String(s.dailyBudgetTokens);
  input('paused').checked = s.paused;
  input('collectCorrections').checked = s.collectCorrections;
  await refreshCorrectionCount();
  document.getElementById('exportCorrections')!.addEventListener('click', () => {
    void downloadExport();
  });
  document.getElementById('clearCorrections')!.addEventListener('click', () => {
    if (!confirm('Delete all stored corrections? This cannot be undone.')) return;
    void clearCorrections().then(refreshCorrectionCount);
  });

  document.getElementById('save')!.addEventListener('click', () => {
    void saveSettings(readForm()).then(() => {
      const status = document.getElementById('status')!;
      status.textContent = 'Saved';
      setTimeout(() => (status.textContent = ''), 1500);
    });
  });
}

export function readForm(): Partial<Settings> {
  return {
    apiKey: input('apiKey').value.trim(),
    mode: (document.getElementById('mode') as HTMLSelectElement).value as Settings['mode'],
    threshold: Math.min(100, Math.max(0, Number(input('threshold').value) || 0)),
    flaggedCategories: FLAGGABLE.filter((c) => input(`cat-${c}`).checked),
    allowlist: (document.getElementById('allowlist') as HTMLTextAreaElement).value
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean),
    dailyBudgetTokens: Math.max(0, Number(input('dailyBudgetTokens').value) || 0),
    paused: input('paused').checked,
    collectCorrections: input('collectCorrections').checked,
  };
}

export async function refreshCorrectionCount(): Promise<void> {
  const n = Object.keys(await loadCorrections()).length;
  document.getElementById('correctionCount')!.textContent = `${n} corrections stored`;
}

export async function buildExportFile(): Promise<{ filename: string; json: string }> {
  const data = await exportCorrections();
  return {
    filename: `lsf-corrections-${data.exportedAt.slice(0, 10)}.json`,
    json: JSON.stringify(data, null, 2),
  };
}

async function downloadExport(): Promise<void> {
  const { filename, json } = await buildExportFile();
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

if (typeof document !== 'undefined' && document.getElementById('save')) {
  void initOptionsPage();
}
