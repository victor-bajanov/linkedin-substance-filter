# Manual Tag Corrections Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Clickable "mark wrong" on comment overlays — manual tagging/retagging (including to "nothing"), stored locally under deterministic content-hash IDs, overriding the model on re-render, exportable as JSON from the options page, all gated behind a `collectCorrections` setting.

**Architecture:** A new `src/shared/corrections.ts` store wraps one `chrome.storage.local` key (mirroring `settings.ts`); the content script and options page both use it directly. A dumb `src/content/picker.ts` popover takes rows + a callback (no store knowledge). `renderer.ts` gains an optional `CorrectionContext` argument: corrections win over model verdicts, manual badges always render, unflagged comments get a hover tag button. `content/index.ts` wires hashes, callbacks, and re-renders.

**Tech Stack:** TypeScript, Chrome MV3 extension, esbuild (`npm run build`), vitest + happy-dom + chrome mock (`npm test`), `tsc --noEmit` (`npm run typecheck`).

**Spec:** `docs/superpowers/specs/2026-06-12-manual-tagging-design.md`

All paths below are relative to `linkedin-substance-filter/`. Run all commands from that directory.

---

### Task 1: Data model — `Correction` type and `collectCorrections` setting

**Files:**
- Modify: `src/shared/types.ts`
- Test: `src/shared/settings.test.ts`

- [ ] **Step 1: Write the failing test**

Append to the `describe('settings', ...)` block in `src/shared/settings.test.ts`:

```ts
  it('defaults collectCorrections to false and round-trips it', async () => {
    expect((await loadSettings()).collectCorrections).toBe(false);
    await saveSettings({ collectCorrections: true });
    expect((await loadSettings()).collectCorrections).toBe(true);
  });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/shared/settings.test.ts`
Expected: FAIL — `collectCorrections` does not exist on type `Settings` (TS error surfaces as test failure) and/or `undefined` !== `false`.

- [ ] **Step 3: Add the type and setting**

In `src/shared/types.ts`, add to the `Settings` interface (after `dailyBudgetTokens`):

```ts
  collectCorrections: boolean; // gate for manual tagging & dataset collection
```

Add to `DEFAULT_SETTINGS` (after `dailyBudgetTokens: 500_000,`):

```ts
  collectCorrections: false,
```

Append at the end of the file:

```ts
export interface Correction {
  id: string; // sha256Hex(postText + '\n' + commentText)
  postText: string;
  commentText: string;
  parentText?: string; // reply context, when the comment is a reply
  author: string;
  urn: string; // LinkedIn comment URN, metadata only
  original: ScoreResult | null; // model verdict when first corrected; null if none existed
  corrected: Category | null; // null = "nothing" (not low-substance)
  updatedAt: string; // ISO timestamp of the last manual action
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/shared/settings.test.ts && npm run typecheck`
Expected: PASS, no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/shared/types.ts src/shared/settings.test.ts
git commit -m "feat(lsf): Correction type and collectCorrections setting"
```

---

### Task 2: Corrections store

**Files:**
- Create: `src/shared/corrections.ts`
- Test: `src/shared/corrections.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/shared/corrections.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  clearCorrections,
  correctionId,
  exportCorrections,
  loadCorrections,
  onCorrectionsChanged,
  putCorrection,
  removeCorrection,
} from './corrections';
import { Correction } from './types';
import { sha256Hex } from './hash';

function make(id: string, overrides: Partial<Correction> = {}): Correction {
  return {
    id,
    postText: 'post body',
    commentText: 'comment body',
    author: 'Alice Example',
    urn: 'replaceableComment_urn:li:comment:1',
    original: { id: 'k1', category: 'restatement', score: 10 },
    corrected: 'question',
    updatedAt: '2026-06-12T00:00:00.000Z',
    ...overrides,
  };
}

describe('correctionId', () => {
  it('is the sha256 of postText + newline + commentText', async () => {
    expect(await correctionId('post', 'comment')).toBe(await sha256Hex('post\ncomment'));
  });

  it('is deterministic and context-sensitive', async () => {
    expect(await correctionId('p', 'c')).toBe(await correctionId('p', 'c'));
    expect(await correctionId('p', 'c')).not.toBe(await correctionId('p2', 'c'));
    expect(await correctionId('p', 'c')).not.toBe(await correctionId('p', 'c2'));
  });
});

describe('corrections store', () => {
  it('starts empty', async () => {
    expect(await loadCorrections()).toEqual({});
  });

  it('round-trips a correction', async () => {
    const c = make('id1');
    await putCorrection(c);
    expect(await loadCorrections()).toEqual({ id1: c });
  });

  it('overwrites by id — consecutive actions replace the previous', async () => {
    await putCorrection(make('id1', { corrected: 'question' }));
    await putCorrection(make('id1', { corrected: null }));
    const all = await loadCorrections();
    expect(Object.keys(all)).toEqual(['id1']);
    expect(all.id1.corrected).toBeNull();
  });

  it('removeCorrection deletes one entry and tolerates unknown ids', async () => {
    await putCorrection(make('id1'));
    await putCorrection(make('id2'));
    await removeCorrection('id1');
    await removeCorrection('missing');
    expect(Object.keys(await loadCorrections())).toEqual(['id2']);
  });

  it('clearCorrections wipes the store', async () => {
    await putCorrection(make('id1'));
    await clearCorrections();
    expect(await loadCorrections()).toEqual({});
  });

  it('notifies listeners with the new map', async () => {
    let seen: Record<string, Correction> | undefined;
    onCorrectionsChanged((c) => {
      seen = c;
    });
    await putCorrection(make('id1'));
    expect(seen && Object.keys(seen)).toEqual(['id1']);
  });

  it('exportCorrections wraps entries in a versioned envelope', async () => {
    const c = make('id1');
    await putCorrection(c);
    const out = await exportCorrections();
    expect(out.version).toBe(1);
    expect(typeof out.exportedAt).toBe('string');
    expect(out.corrections).toEqual([c]);
  });

  it('exports an empty array when nothing is stored', async () => {
    expect((await exportCorrections()).corrections).toEqual([]);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/shared/corrections.test.ts`
Expected: FAIL — cannot resolve `./corrections`.

- [ ] **Step 3: Implement the store**

Create `src/shared/corrections.ts`:

```ts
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

export async function putCorrection(c: Correction): Promise<void> {
  const all = await loadCorrections();
  all[c.id] = c;
  await chrome.storage.local.set({ [KEY]: all });
}

export async function removeCorrection(id: string): Promise<void> {
  const all = await loadCorrections();
  if (!(id in all)) return;
  delete all[id];
  await chrome.storage.local.set({ [KEY]: all });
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
```

Note: `clearCorrections` uses `set({ [KEY]: {} })` rather than `remove` so `onCorrectionsChanged` listeners fire (the chrome mock's `remove` doesn't emit change events, and real Chrome's `onChanged` semantics for the options "Clear" button should refresh open feeds either way).

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/shared/corrections.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/shared/corrections.ts src/shared/corrections.test.ts
git commit -m "feat(lsf): corrections store with deterministic content-hash ids"
```

---

### Task 3: Picker popover component

**Files:**
- Create: `src/content/picker.ts`
- Modify: `src/content/styles.css`
- Test: `src/content/picker.test.ts`

The picker is deliberately dumb: it renders rows and reports the picked key. It knows nothing about categories or storage, which keeps it cycle-free and trivially testable.

- [ ] **Step 1: Write the failing tests**

Create `src/content/picker.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { closePicker, openPicker, PickerRow } from './picker';

const rows: PickerRow[] = [
  { key: 'restatement', label: 'restates the post', current: true },
  { key: 'nothing', label: 'nothing — not low-substance' },
  { key: 'revert', label: 'revert to original' },
];

function anchor(): HTMLElement {
  const el = document.createElement('span');
  document.body.appendChild(el);
  return el;
}

beforeEach(() => {
  closePicker();
  document.body.innerHTML = '';
});

describe('picker', () => {
  it('renders one button per row and marks the current one', () => {
    openPicker(anchor(), rows, () => {});
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('.lsf-picker-row')];
    expect(buttons.map((b) => b.textContent)).toEqual([
      '✓ restates the post',
      'nothing — not low-substance',
      'revert to original',
    ]);
    expect(buttons[0].classList.contains('lsf-picker-row--current')).toBe(true);
  });

  it('reports the picked key and closes', () => {
    const onPick = vi.fn();
    openPicker(anchor(), rows, onPick);
    [...document.querySelectorAll<HTMLButtonElement>('.lsf-picker-row')][1].click();
    expect(onPick).toHaveBeenCalledWith('nothing');
    expect(document.querySelector('.lsf-picker')).toBeNull();
  });

  it('only one picker is open at a time', () => {
    openPicker(anchor(), rows, () => {});
    openPicker(anchor(), rows, () => {});
    expect(document.querySelectorAll('.lsf-picker').length).toBe(1);
  });

  it('closes on Escape', async () => {
    openPicker(anchor(), rows, () => {});
    await new Promise((r) => setTimeout(r, 0)); // listeners attach on a timeout
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.lsf-picker')).toBeNull();
  });

  it('closes on outside click without reporting a pick', async () => {
    const onPick = vi.fn();
    openPicker(anchor(), rows, onPick);
    await new Promise((r) => setTimeout(r, 0));
    document.body.click();
    expect(document.querySelector('.lsf-picker')).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/content/picker.test.ts`
Expected: FAIL — cannot resolve `./picker`.

- [ ] **Step 3: Implement the picker**

Create `src/content/picker.ts`:

```ts
// Singleton popover menu. Dumb on purpose: rows in, picked key out.
export interface PickerRow {
  key: string;
  label: string;
  current?: boolean;
}

let openMenu: HTMLElement | null = null;
let teardown: (() => void) | null = null;

export function closePicker(): void {
  openMenu?.remove();
  openMenu = null;
  teardown?.();
  teardown = null;
}

export function openPicker(anchor: HTMLElement, rows: PickerRow[], onPick: (key: string) => void): void {
  closePicker();
  const menu = document.createElement('div');
  menu.className = 'lsf-picker';
  menu.setAttribute('role', 'menu');
  for (const row of rows) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lsf-picker-row';
    btn.setAttribute('role', 'menuitem');
    if (row.current) btn.classList.add('lsf-picker-row--current');
    btn.textContent = row.current ? `✓ ${row.label}` : row.label;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closePicker();
      onPick(row.key);
    });
    menu.append(btn);
  }
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  menu.style.top = `${r.bottom + window.scrollY + 4}px`;
  menu.style.left = `${r.left + window.scrollX}px`;

  const onDocClick = (e: MouseEvent): void => {
    if (!menu.contains(e.target as Node)) closePicker();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') closePicker();
  };
  // Defer so the click that opened the menu doesn't immediately close it.
  const timer = setTimeout(() => {
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
  }, 0);
  teardown = () => {
    clearTimeout(timer);
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onKey);
  };
  openMenu = menu;
}
```

- [ ] **Step 4: Add picker styles**

Append to `src/content/styles.css`:

```css
.lsf-picker {
  position: absolute;
  z-index: 9999;
  min-width: 180px;
  padding: 4px 0;
  font-size: 12px;
  color: #333;
  background: #fff;
  border: 1px solid #e0dfdc;
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}

.lsf-picker-row {
  display: block;
  width: 100%;
  padding: 5px 12px;
  font-size: 12px;
  text-align: left;
  background: none;
  border: none;
  cursor: pointer;
}

.lsf-picker-row:hover {
  background: #f3f2ef;
}

.lsf-picker-row--current {
  font-weight: 600;
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/content/picker.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/content/picker.ts src/content/picker.test.ts src/content/styles.css
git commit -m "feat(lsf): picker popover component"
```

---

### Task 4: Renderer — corrections win, badge opens picker, hover tag button

**Files:**
- Modify: `src/content/renderer.ts`
- Modify: `src/content/styles.css`
- Test: `src/content/renderer.test.ts`

Behavior matrix for `applyResult(comment, result, settings, ctx?)` (after `undecorate`; allowlisted authors always get nothing):

| ctx.collect | correction        | result flagged? | rendering |
|-------------|-------------------|-----------------|-----------|
| off / no ctx| —                 | yes             | current behavior (badge click = dim toggle / stub) |
| off / no ctx| —                 | no              | nothing |
| on          | corrected: Cat    | any             | dim + manual badge (category icon/text + `lsf-badge--manual`), click opens picker |
| on          | corrected: null   | any             | no decoration, hover tag button |
| on          | none              | yes             | badge/stub as today, but badge click opens picker; stub gets a tag affordance |
| on          | none              | no              | hover tag button |

A manual category badge renders regardless of threshold/flaggedCategories and in both modes (mark and suppress) — the user explicitly chose it.

- [ ] **Step 1: Write the failing tests**

Append to `src/content/renderer.test.ts` (also extend the imports at the top of the file):

```ts
import { Correction } from '../shared/types';
import { CorrectionContext } from './renderer';
import { closePicker } from './picker';
```

Note: keep the existing imports; add `Correction` to the `../shared/types` import list, and `CorrectionContext` to the `./renderer` import list rather than duplicating import statements. Add `vi` to the vitest import.

```ts
function correction(corrected: Correction['corrected']): Correction {
  return {
    id: 'hash1',
    postText: 'post',
    commentText: 'body',
    author: 'Alice Example',
    urn: 'c1',
    original: flagged,
    corrected,
    updatedAt: '2026-06-12T00:00:00.000Z',
  };
}

function ctx(over: Partial<CorrectionContext> = {}): CorrectionContext {
  return { collect: true, correction: null, onTag: vi.fn(), onRevert: vi.fn(), ...over };
}

describe('corrections rendering', () => {
  afterEach(() => closePicker());

  it('a manual category renders a badge with the manual marker, ignoring threshold', () => {
    const c = comment();
    // 'question' is not in flaggedCategories and has no icon — still badges.
    applyResult(c, null, DEFAULT_SETTINGS, ctx({ correction: correction('question') }));
    const badge = c.element.querySelector('.lsf-badge')!;
    expect(badge.classList.contains('lsf-badge--manual')).toBe(true);
    expect(badge.textContent).toContain('question');
    expect(c.element.classList.contains('lsf-dim')).toBe(true);
  });

  it('corrected to nothing clears decoration and offers the tag button', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS, ctx({ correction: correction(null) }));
    expect(c.element.querySelector('.lsf-badge')).toBeNull();
    expect(c.element.classList.contains('lsf-dim')).toBe(false);
    expect(c.element.querySelector('.lsf-tagbtn')).not.toBeNull();
  });

  it('with no correction the model verdict renders and unflagged comments get a tag button', () => {
    const c = comment();
    applyResult(c, substantive, DEFAULT_SETTINGS, ctx());
    expect(c.element.querySelector('.lsf-badge')).toBeNull();
    expect(c.element.querySelector('.lsf-tagbtn')).not.toBeNull();
  });

  it('collect off means no tag button anywhere', () => {
    const c = comment();
    applyResult(c, substantive, DEFAULT_SETTINGS);
    expect(c.element.querySelector('.lsf-tagbtn')).toBeNull();
  });

  it('badge click opens the picker instead of dim-toggling when collecting', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS, ctx());
    (c.element.querySelector('.lsf-badge') as HTMLElement).click();
    expect(document.querySelector('.lsf-picker')).not.toBeNull();
    expect(c.element.classList.contains('lsf-dim')).toBe(true); // not toggled
  });

  it('picker rows: categories, nothing; revert only when a correction exists; dim only on flagged badge', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS, ctx());
    (c.element.querySelector('.lsf-badge') as HTMLElement).click();
    let texts = [...document.querySelectorAll('.lsf-picker-row')].map((b) => b.textContent ?? '');
    expect(texts.some((t) => t.includes('restates the post'))).toBe(true);
    expect(texts.some((t) => t.includes('nothing'))).toBe(true);
    expect(texts.some((t) => t.includes('revert'))).toBe(false);
    expect(texts.some((t) => t.includes('dim'))).toBe(true);
    closePicker();

    applyResult(c, flagged, DEFAULT_SETTINGS, ctx({ correction: correction('question') }));
    (c.element.querySelector('.lsf-badge') as HTMLElement).click();
    texts = [...document.querySelectorAll('.lsf-picker-row')].map((b) => b.textContent ?? '');
    expect(texts.some((t) => t.includes('revert to original'))).toBe(true);
  });

  it('picking a category calls onTag; nothing maps to null; revert calls onRevert', () => {
    const c = comment();
    const context = ctx({ correction: correction('question') });
    applyResult(c, flagged, DEFAULT_SETTINGS, context);
    const open = (): HTMLElement[] => {
      (c.element.querySelector('.lsf-badge') as HTMLElement).click();
      return [...document.querySelectorAll<HTMLElement>('.lsf-picker-row')];
    };
    open().find((b) => b.textContent?.includes('engagement bait'))!.click();
    expect(context.onTag).toHaveBeenCalledWith('engagement-bait');
    open().find((b) => b.textContent?.includes('nothing'))!.click();
    expect(context.onTag).toHaveBeenCalledWith(null);
    open().find((b) => b.textContent?.includes('revert'))!.click();
    expect(context.onRevert).toHaveBeenCalled();
  });

  it('the dim row still toggles dimming', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS, ctx());
    (c.element.querySelector('.lsf-badge') as HTMLElement).click();
    [...document.querySelectorAll<HTMLElement>('.lsf-picker-row')]
      .find((b) => b.textContent?.includes('dim'))!
      .click();
    expect(c.element.classList.contains('lsf-dim')).toBe(false);
  });

  it('tag button opens the picker for an untagged comment', () => {
    const c = comment();
    const context = ctx();
    applyResult(c, substantive, DEFAULT_SETTINGS, context);
    (c.element.querySelector('.lsf-tagbtn') as HTMLElement).click();
    expect(document.querySelector('.lsf-picker')).not.toBeNull();
    [...document.querySelectorAll<HTMLElement>('.lsf-picker-row')]
      .find((b) => b.textContent?.includes('generic praise'))!
      .click();
    expect(context.onTag).toHaveBeenCalledWith('generic-praise');
  });

  it('suppress mode adds a tag affordance next to the stub when collecting', () => {
    const c = comment();
    applyResult(c, flagged, { ...DEFAULT_SETTINGS, mode: 'suppress' }, ctx());
    expect(document.querySelector('.lsf-tagbtn--stub')).not.toBeNull();
    (document.querySelector('.lsf-tagbtn--stub') as HTMLElement).click();
    expect(document.querySelector('.lsf-picker')).not.toBeNull();
  });

  it('allowlisted authors get no decoration and no tag button even with a correction', () => {
    const c = comment();
    const s: Settings = { ...DEFAULT_SETTINGS, allowlist: ['alice example'] };
    applyResult(c, flagged, s, ctx({ correction: correction('question') }));
    expect(c.element.querySelector('.lsf-badge')).toBeNull();
    expect(c.element.querySelector('.lsf-tagbtn')).toBeNull();
  });

  it('undecorate removes tag buttons on re-apply', () => {
    const c = comment();
    applyResult(c, substantive, DEFAULT_SETTINGS, ctx());
    applyResult(c, substantive, DEFAULT_SETTINGS); // collect now off
    expect(c.element.querySelectorAll('.lsf-tagbtn').length).toBe(0);
  });
});
```

Also add `afterEach` to the vitest import in that file.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/content/renderer.test.ts`
Expected: FAIL — `CorrectionContext` not exported; `applyResult` rejects 4th argument / null result.

- [ ] **Step 3: Implement renderer changes**

Replace `src/content/renderer.ts` with:

```ts
import { CATEGORIES, Category, Correction, ScoreResult, Settings } from '../shared/types';
import { ExtractedComment } from './dom-adapter';
import { CATEGORY_ICONS } from './icons';
import { openPicker, PickerRow } from './picker';

export const BADGE_LABELS: Partial<Record<Category, string>> = {
  restatement: 'restates the post',
  'generic-praise': 'generic praise',
  'engagement-bait': 'engagement bait',
};

export interface CorrectionContext {
  collect: boolean; // collectCorrections setting
  correction: Correction | null; // existing correction for this comment's hash
  onTag: (category: Category | null) => void; // null = "nothing"
  onRevert: () => void;
}

export function shouldFlag(result: ScoreResult, settings: Settings, author: string): boolean {
  if (isAllowlisted(settings, author)) return false;
  return settings.flaggedCategories.includes(result.category) && result.score < settings.threshold;
}

function isAllowlisted(settings: Settings, author: string): boolean {
  return settings.allowlist.some((a) => a.toLowerCase() === author.toLowerCase());
}

function undecorate(el: HTMLElement): void {
  el.classList.remove('lsf-dim', 'lsf-hidden', 'lsf-marked', 'lsf-taggable');
  el.querySelectorAll('.lsf-badge, .lsf-tagbtn').forEach((n) => n.remove());
  // Suppress mode leaves up to two preceding siblings: the stub and its tag button.
  let prev = el.previousElementSibling;
  while (prev && (prev.classList.contains('lsf-stub') || prev.classList.contains('lsf-tagbtn--stub'))) {
    const gone = prev;
    prev = prev.previousElementSibling;
    gone.remove();
  }
}

function makeBadge(category: Category, label: string): HTMLSpanElement {
  const badge = document.createElement('span');
  badge.className = 'lsf-badge';
  const icon = CATEGORY_ICONS[category];
  if (icon) {
    badge.classList.add('lsf-badge--icon');
    badge.title = `${label} — flagged as low-substance. Click to toggle.`;
    badge.setAttribute('aria-label', label);
    badge.insertAdjacentHTML('beforeend', icon); // static string from icons.ts
    const labelSpan = document.createElement('span');
    labelSpan.className = 'lsf-badge-label';
    labelSpan.textContent = label;
    badge.append(labelSpan);
  } else {
    badge.textContent = `≈ ${label}`;
    badge.title = 'Flagged as low-substance. Click to toggle.';
  }
  return badge;
}

function pickerRows(current: Category | null, hasCorrection: boolean, withDim: boolean, dimmed: boolean): PickerRow[] {
  const rows: PickerRow[] = CATEGORIES.map((c) => ({
    key: c,
    label: BADGE_LABELS[c] ?? c,
    current: current === c,
  }));
  rows.push({ key: 'nothing', label: 'nothing — not low-substance', current: current === null });
  if (hasCorrection) rows.push({ key: 'revert', label: 'revert to original' });
  if (withDim) rows.push({ key: 'dim', label: dimmed ? 'undim' : 'dim' });
  return rows;
}

function handlePick(ctx: CorrectionContext, el: HTMLElement): (key: string) => void {
  return (key) => {
    if (key === 'revert') ctx.onRevert();
    else if (key === 'dim') el.classList.toggle('lsf-dim');
    else if (key === 'nothing') ctx.onTag(null);
    else ctx.onTag(key as Category);
  };
}

function attachPicker(
  anchor: HTMLElement,
  el: HTMLElement,
  ctx: CorrectionContext,
  current: Category | null,
  withDim: boolean,
): void {
  anchor.addEventListener('click', (e) => {
    e.stopPropagation();
    openPicker(anchor, pickerRows(current, ctx.correction !== null, withDim, el.classList.contains('lsf-dim')), handlePick(ctx, el));
  });
}

// Faint pencil button on undecorated comments; visible on hover (CSS).
function attachTagButton(el: HTMLElement, ctx: CorrectionContext, current: Category | null): void {
  el.classList.add('lsf-taggable');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'lsf-tagbtn';
  btn.title = 'Tag this comment';
  btn.setAttribute('aria-label', 'Tag this comment');
  btn.textContent = '✎';
  attachPicker(btn, el, ctx, current, false);
  el.prepend(btn);
}

// Manual corrections render a marked badge in both modes, regardless of
// threshold and flagged categories — the user explicitly chose the tag.
function renderManual(el: HTMLElement, ctx: CorrectionContext, category: Category): void {
  el.classList.add('lsf-dim', 'lsf-marked');
  const badge = makeBadge(category, BADGE_LABELS[category] ?? category);
  badge.classList.add('lsf-badge--manual');
  attachPicker(badge, el, ctx, category, false);
  el.prepend(badge);
}

function renderFlagged(el: HTMLElement, result: ScoreResult, settings: Settings, ctx: CorrectionContext | undefined): void {
  const label = BADGE_LABELS[result.category] ?? result.category;
  if (settings.mode === 'mark') {
    el.classList.add('lsf-dim', 'lsf-marked');
    const badge = makeBadge(result.category, label);
    if (ctx?.collect) attachPicker(badge, el, ctx, result.category, true);
    else badge.addEventListener('click', () => el.classList.toggle('lsf-dim'));
    el.prepend(badge);
  } else {
    el.classList.add('lsf-hidden');
    const stub = document.createElement('button');
    stub.className = 'lsf-stub';
    stub.type = 'button';
    const icon = CATEGORY_ICONS[result.category];
    if (icon) {
      stub.title = label;
      stub.setAttribute('aria-label', `${label} comment hidden`);
      stub.insertAdjacentHTML('beforeend', icon); // static string from icons.ts
      stub.append(' comment hidden — show');
    } else {
      stub.textContent = `Low-substance comment hidden (${label}) — show`;
    }
    stub.addEventListener('click', () => {
      el.classList.remove('lsf-hidden');
      stub.remove();
    });
    el.before(stub);
    if (ctx?.collect) {
      const tag = document.createElement('button');
      tag.type = 'button';
      tag.className = 'lsf-tagbtn lsf-tagbtn--stub';
      tag.title = 'Tag this comment';
      tag.setAttribute('aria-label', 'Tag this comment');
      tag.textContent = '✎';
      attachPicker(tag, el, ctx, result.category, false);
      el.before(tag);
    }
  }
}

export function applyResult(
  comment: ExtractedComment,
  result: ScoreResult | null,
  settings: Settings,
  ctx?: CorrectionContext,
): void {
  const el = comment.element;
  undecorate(el);
  if (isAllowlisted(settings, comment.author)) return;

  if (ctx?.collect && ctx.correction) {
    if (ctx.correction.corrected !== null) renderManual(el, ctx, ctx.correction.corrected);
    else attachTagButton(el, ctx, null);
    return;
  }
  if (result && shouldFlag(result, settings, comment.author)) {
    renderFlagged(el, result, settings, ctx);
    return;
  }
  if (ctx?.collect) attachTagButton(el, ctx, result?.category ?? null);
}

export function clearAll(root: ParentNode): void {
  root.querySelectorAll('.lsf-badge, .lsf-stub, .lsf-tagbtn, .lsf-picker').forEach((n) => n.remove());
  root.querySelectorAll('.lsf-dim, .lsf-hidden, .lsf-marked, .lsf-taggable').forEach((n) => {
    n.classList.remove('lsf-dim', 'lsf-hidden', 'lsf-marked', 'lsf-taggable');
  });
}
```

Notes for the implementer:
- The original 3-argument calls (`applyResult(c, r, settings)`) still type-check; `result` is now nullable but existing callers pass a real result.
- The stub-adjacent tag button is inserted with `el.before(tag)` AFTER the stub is inserted, so the DOM order is `stub, tag, comment`; `undecorate` walks preceding siblings and removes both regardless of order.
- `pickerRows` marks 'nothing' as current when `current === null` — for an untagged comment that reads naturally ("nothing" is indeed its current state).

- [ ] **Step 4: Add styles for the tag button and manual marker**

Append to `src/content/styles.css`:

```css
/* Hover-revealed tag affordance on undecorated comments. */
.lsf-taggable {
  position: relative;
}

.lsf-tagbtn {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 5;
  padding: 1px 5px;
  font-size: 11px;
  line-height: 1.4;
  color: #5f5f5f;
  background: rgba(243, 242, 239, 0.95);
  border: 1px solid #e0dfdc;
  border-radius: 8px;
  cursor: pointer;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.lsf-taggable:hover > .lsf-tagbtn,
.lsf-tagbtn:focus,
.lsf-tagbtn--stub {
  opacity: 1;
}

/* Next to a suppress-mode stub, the button participates in normal flow. */
.lsf-tagbtn--stub {
  position: static;
  display: inline-block;
  margin-left: 4px;
}

/* Blue dot marking a manually-assigned tag. */
.lsf-badge--manual::after {
  content: '';
  display: inline-block;
  width: 5px;
  height: 5px;
  margin-left: 3px;
  border-radius: 50%;
  background: #0a66c2;
}
```

- [ ] **Step 5: Run the full renderer + picker suites**

Run: `npx vitest run src/content/renderer.test.ts src/content/picker.test.ts && npm run typecheck`
Expected: PASS — including all pre-existing renderer tests (old behavior unchanged when no ctx is passed).

- [ ] **Step 6: Commit**

```bash
git add src/content/renderer.ts src/content/renderer.test.ts src/content/styles.css
git commit -m "feat(lsf): corrections-aware rendering with picker and hover tag button"
```

---

### Task 5: Content script wiring

**Files:**
- Modify: `src/content/index.ts`

No unit tests for this file exist today (it is integration glue verified by build + live use); the logic added here is deliberately thin — all decision-making lives in the tested renderer and store modules.

- [ ] **Step 1: Wire corrections into `src/content/index.ts`**

Apply these changes:

1. Extend imports:

```ts
import { correctionId, loadCorrections, onCorrectionsChanged, putCorrection, removeCorrection } from '../shared/corrections';
import { CommentInput, Correction, ScoreRequest, ScoreResponse, ScoreResult, Settings } from '../shared/types';
import { applyResult, clearAll, CorrectionContext } from './renderer';
```

2. After `let settings: Settings = await loadSettings();` add:

```ts
  let corrections = await loadCorrections();
  onCorrectionsChanged((c) => {
    corrections = c;
    // External changes (e.g. options-page Clear) re-render visible posts.
    for (const post of findPosts(document)) queue.add(post);
  });
```

(`queue` is declared with `const` below; the listener only fires after `main` finishes, so the reference is safe — same pattern as the existing `onSettingsChanged` usage of `queue`.)

3. Next to `const byKey = new Map<...>()` add:

```ts
  // Last model verdict per comment key — feeds Correction.original and re-renders.
  const resultByKey = new Map<string, ScoreResult>();
```

4. Add the correction helpers (below `byKey`/`resultByKey`, above `scorePost`):

```ts
  async function hashOf(post: HTMLElement, c: ExtractedComment): Promise<string> {
    if (!c.element.dataset.lsfHash) {
      c.element.dataset.lsfHash = await correctionId(extractPostText(post), c.text);
    }
    return c.element.dataset.lsfHash;
  }

  function ctxFor(post: HTMLElement, c: ExtractedComment, hash: string): CorrectionContext {
    return {
      collect: settings.collectCorrections,
      correction: corrections[hash] ?? null,
      onTag: (category) => void tagComment(post, c, hash, category),
      onRevert: () => void revertComment(post, c, hash),
    };
  }

  function rerender(post: HTMLElement, c: ExtractedComment, hash: string): void {
    applyResult(c, resultByKey.get(c.key) ?? null, settings, ctxFor(post, c, hash));
  }

  async function tagComment(
    post: HTMLElement,
    c: ExtractedComment,
    hash: string,
    category: Correction['corrected'],
  ): Promise<void> {
    const existing = corrections[hash];
    const correction: Correction = {
      id: hash,
      postText: extractPostText(post),
      commentText: c.text,
      parentText: c.parentText,
      author: c.author,
      urn: c.key,
      // First manual action captures the model verdict; retags keep it.
      original: existing ? existing.original : (resultByKey.get(c.key) ?? null),
      corrected: category,
      updatedAt: new Date().toISOString(),
    };
    try {
      await putCorrection(correction);
    } catch (err) {
      console.warn('[lsf] failed to store correction', err);
      return;
    }
    corrections[hash] = correction;
    rerender(post, c, hash);
  }

  async function revertComment(post: HTMLElement, c: ExtractedComment, hash: string): Promise<void> {
    try {
      await removeCorrection(hash);
    } catch (err) {
      console.warn('[lsf] failed to remove correction', err);
      return;
    }
    delete corrections[hash];
    rerender(post, c, hash);
  }

  // Collection-mode pass: corrections override, undecorated comments get the
  // hover tag button. Idempotent; safe to run on every queue tick.
  async function decorateCorrections(post: HTMLElement): Promise<void> {
    if (!settings.collectCorrections || settings.paused) return;
    for (const c of extractComments(post)) {
      if (!c.text) continue;
      byKey.set(c.key, c);
      rerender(post, c, await hashOf(post, c));
    }
  }
```

5. In `scorePost`, inside the result loop, record results and pass the context. Replace:

```ts
    for (const r of res.results) {
      const c = byKey.get(r.id);
      if (c && c.element.isConnected) {
        try {
          applyResult(c, r, settings);
        } catch (err) {
          console.warn('[lsf] failed to decorate a comment; leaving it untouched', err);
        }
      }
    }
```

with:

```ts
    for (const r of res.results) {
      resultByKey.set(r.id, r);
      const c = byKey.get(r.id);
      if (c && c.element.isConnected) {
        try {
          if (settings.collectCorrections) {
            applyResult(c, r, settings, ctxFor(post, c, await hashOf(post, c)));
          } else {
            applyResult(c, r, settings);
          }
        } catch (err) {
          console.warn('[lsf] failed to decorate a comment; leaving it untouched', err);
        }
      }
    }
```

6. In the `BatchQueue` handler, add the collection pass:

```ts
  const queue = new BatchQueue<HTMLElement>(700, (posts) => {
    for (const post of new Set(posts)) {
      void scorePost(post);
      void decorateCorrections(post);
    }
  });
```

7. In `onSettingsChanged`, include the gate in `renderingChanged`:

```ts
    const renderingChanged =
      prev.paused !== s.paused ||
      prev.mode !== s.mode ||
      prev.threshold !== s.threshold ||
      prev.flaggedCategories.join() !== s.flaggedCategories.join() ||
      prev.allowlist.join() !== s.allowlist.join() ||
      prev.collectCorrections !== s.collectCorrections;
```

- [ ] **Step 2: Typecheck, full test suite, build**

Run: `npm run typecheck && npm test && npm run build`
Expected: all pass; `dist/content.js` rebuilt without errors.

- [ ] **Step 3: Commit**

```bash
git add src/content/index.ts
git commit -m "feat(lsf): wire manual corrections into the content script"
```

---

### Task 6: Options page — gate toggle, count, export, clear

**Files:**
- Modify: `src/options/options.html`
- Modify: `src/options/options.ts`
- Test: `src/options/options.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `src/options/options.test.ts` (add the new imports next to the existing ones, and `vi` to the vitest import):

```ts
import { loadCorrections, putCorrection } from '../shared/corrections';
import { Correction } from '../shared/types';
import { buildExportFile } from './options';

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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/options/options.test.ts`
Expected: FAIL — no `collectCorrections` element, `buildExportFile` not exported.

- [ ] **Step 3: Add the HTML section**

In `src/options/options.html`, insert between the `paused` row and the Save button:

```html
    <h2 style="font-size: 16px; margin-top: 28px">Data collection</h2>
    <div class="row"><input id="collectCorrections" type="checkbox" /> <span>Enable manual tagging (collects a local corrections dataset)</span></div>
    <div class="hint">Adds tag widgets to feed comments. Corrections are stored only in this browser.</div>
    <div class="row"><span id="correctionCount"></span></div>
    <div class="row">
      <button id="exportCorrections" type="button">Export JSON</button>
      <button id="clearCorrections" type="button">Clear dataset</button>
    </div>
```

- [ ] **Step 4: Implement the options logic**

In `src/options/options.ts`:

1. Extend imports:

```ts
import { clearCorrections, exportCorrections, loadCorrections } from '../shared/corrections';
```

2. In `initOptionsPage()`, after `input('paused').checked = s.paused;` add:

```ts
  input('collectCorrections').checked = s.collectCorrections;
  await refreshCorrectionCount();
  document.getElementById('exportCorrections')!.addEventListener('click', () => {
    void downloadExport();
  });
  document.getElementById('clearCorrections')!.addEventListener('click', () => {
    if (!confirm('Delete all stored corrections? This cannot be undone.')) return;
    void clearCorrections().then(refreshCorrectionCount);
  });
```

3. In `readForm()`, add to the returned object:

```ts
    collectCorrections: input('collectCorrections').checked,
```

4. Append the helpers at module level (above the trailing auto-init `if`):

```ts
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
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/options/options.test.ts && npm run typecheck`
Expected: PASS — including the three pre-existing options tests.

- [ ] **Step 6: Commit**

```bash
git add src/options/options.html src/options/options.ts src/options/options.test.ts
git commit -m "feat(lsf): options gate, correction count, JSON export and clear"
```

---

### Task 7: Full verification and live check

**Files:** none new.

- [ ] **Step 1: Full suite + build**

Run: `npm run typecheck && npm test && npm run build`
Expected: every suite green; `dist/` rebuilt.

- [ ] **Step 2: Live smoke test (manual)**

1. Load/refresh the unpacked extension from `dist/` at `chrome://extensions`.
2. In options: enable "Enable manual tagging", Save. Count shows "0 corrections stored".
3. On linkedin.com/feed: hover an unflagged comment → pencil button appears top-left; click → picker lists 9 categories + "nothing"; pick one → badge with blue dot appears.
4. Click a model-flagged badge → picker (with "dim" row); pick a different category → badge changes, dot appears; reopen → "revert to original" present; revert → model badge returns (no dot).
5. Options page: count incremented; Export JSON downloads `lsf-corrections-<date>.json` with the entries (each carrying `postText`, `commentText`, `original`, `corrected`); Clear empties it after confirm.
6. Disable the toggle in options → tag buttons disappear from the feed, flagged badges revert to plain dim-toggle clicks.

- [ ] **Step 3: Commit any fixes found live, then finish**

```bash
git status   # should be clean apart from dist/ if it is committed in this repo
```

dist/ files are committed in this repo (they exist in git already), so include the rebuilt `dist/` in the final commit:

```bash
git add dist/
git commit -m "build(lsf): rebuild dist with manual tagging feature"
```

---

## Self-review notes

- Spec coverage: data model (Task 1), store + hash recipe (Task 2), picker UI (Task 3), correction-precedence rendering, manual indicator, hover button, suppress-stub affordance, allowlist-wins (Task 4), content wiring incl. `original` capture, storage-change re-render, gate in renderingChanged (Task 5), options gate/count/export/clear (Task 6), live verification (Task 7).
- "Error handling" spec section: storage failures log `[lsf]` warnings and leave rendering unchanged (Task 5 `tagComment`/`revertComment`); empty export stays valid (Task 6 test).
- Type names used across tasks: `Correction`, `CorrectionContext`, `PickerRow`, `correctionId`, `loadCorrections`, `putCorrection`, `removeCorrection`, `clearCorrections`, `onCorrectionsChanged`, `exportCorrections`, `buildExportFile`, `refreshCorrectionCount` — consistent.
- Spec's "picker disables rows until write resolves" was simplified: the picker closes immediately on pick and the write is awaited before re-render; a double-click reopens the picker rather than double-writing (idempotent overwrite by id makes double-writes harmless anyway).
