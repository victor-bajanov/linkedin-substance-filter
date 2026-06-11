# SVG Icon Badges Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the text badges on flagged LinkedIn comments with round SVG icon badges that expand to show their label on hover, with the same icons in suppress-mode stubs.

**Architecture:** A new `icons.ts` module exports one static SVG string per flaggable category. `renderer.ts` injects the icon (via `insertAdjacentHTML` — safe because the strings are compile-time constants) plus a hidden label span; `styles.css` does the expand-on-hover with a `max-width` transition. Categories without an icon fall back to the current text badge/stub.

**Tech Stack:** TypeScript Chrome extension (MV3 content script), esbuild, vitest + happy-dom.

**Spec:** `docs/superpowers/specs/2026-06-11-svg-icon-badges-design.md`

**Working directory for all commands:** `~/code/tools/linkedin-substance-filter` (the git repo root is one level up at `~/code/tools`; run `git` from the working directory and use relative paths — both work).

---

### Task 1: `icons.ts` module

**Files:**
- Create: `src/content/icons.test.ts`
- Create: `src/content/icons.ts`

- [ ] **Step 1: Write the failing test**

Create `src/content/icons.test.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { FLAGGED_DEFAULT } from '../shared/types';
import { CATEGORY_ICONS } from './icons';

describe('CATEGORY_ICONS', () => {
  it('covers every default-flagged category', () => {
    for (const c of FLAGGED_DEFAULT) {
      expect(CATEGORY_ICONS[c], `missing icon for ${c}`).toBeTruthy();
    }
  });

  it('each icon is a single decorative svg with no script content', () => {
    for (const [name, markup] of Object.entries(CATEGORY_ICONS)) {
      const host = document.createElement('div');
      host.innerHTML = markup;
      expect(host.children.length, name).toBe(1);
      const svg = host.firstElementChild!;
      expect(svg.tagName.toLowerCase(), name).toBe('svg');
      expect(svg.getAttribute('aria-hidden'), name).toBe('true');
      expect(host.querySelector('script'), name).toBeNull();
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/content/icons.test.ts`
Expected: FAIL — cannot resolve `./icons`.

- [ ] **Step 3: Write the implementation**

Create `src/content/icons.ts`:

```ts
import { Category } from '../shared/types';

// Static compile-time SVG strings. The renderer injects these with
// insertAdjacentHTML — safe only while no dynamic value is ever
// interpolated into them. Keep them as plain literals.
export const CATEGORY_ICONS: Partial<Record<Category, string>> = {
  // Speech bubble with echo waves radiating out: "saying it again".
  restatement: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 4.5A1.5 1.5 0 0 1 3 3h4.5A1.5 1.5 0 0 1 9 4.5V8a1.5 1.5 0 0 1-1.5 1.5h-2l-2 2v-2H3A1.5 1.5 0 0 1 1.5 8z"/><path d="M11 4a3.8 3.8 0 0 1 0 4.8"/><path d="M13.2 2.6a7 7 0 0 1 0 7.6"/></svg>`,
  // Sparkles: decorative fluff.
  'generic-praise': `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 2.5l1.1 2.9 2.9 1.1-2.9 1.1-1.1 2.9-1.1-2.9-2.9-1.1 2.9-1.1z"/><path d="M12 9l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor" stroke="none"/></svg>`,
  // Fishing hook with eyelet: bait.
  'engagement-bait': `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v6a3.5 3.5 0 0 0 7 .5"/><path d="M15 7l-1.5 2L12 7.5"/><circle cx="8" cy="2.5" r="1.2"/></svg>`,
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/content/icons.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/content/icons.ts src/content/icons.test.ts
git commit -m "feat(lsf): category icon SVG module"
```

---

### Task 2: Mark-mode icon badge in `renderer.ts`

**Files:**
- Modify: `src/content/renderer.test.ts` (append tests to the `applyResult` describe block)
- Modify: `src/content/renderer.ts`

- [ ] **Step 1: Write the failing tests**

In `src/content/renderer.test.ts`, add inside `describe('applyResult', ...)`:

```ts
it('mark mode renders an icon badge with hover label and accessibility text', () => {
  const c = comment();
  applyResult(c, flagged, DEFAULT_SETTINGS);
  const badge = c.element.querySelector('.lsf-badge')!;
  expect(badge.classList.contains('lsf-badge--icon')).toBe(true);
  expect(badge.querySelector('svg')).not.toBeNull();
  expect(badge.querySelector('.lsf-badge-label')?.textContent).toBe('restates the post');
  expect(badge.textContent).not.toContain('≈');
  expect(badge.getAttribute('aria-label')).toBe('restates the post');
});

it('mark mode falls back to a text badge for categories without an icon', () => {
  const c = comment();
  const s: Settings = { ...DEFAULT_SETTINGS, flaggedCategories: ['anecdote'] };
  applyResult(c, { id: 'c1', category: 'anecdote', score: 10 }, s);
  const badge = c.element.querySelector('.lsf-badge')!;
  expect(badge.classList.contains('lsf-badge--icon')).toBe(false);
  expect(badge.querySelector('svg')).toBeNull();
  expect(badge.textContent).toBe('≈ anecdote');
});
```

(`Settings` is already imported at the top of this test file.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/content/renderer.test.ts`
Expected: the two new tests FAIL (no `lsf-badge--icon`, no `svg`); the four existing tests still PASS.

- [ ] **Step 3: Implement the icon badge**

In `src/content/renderer.ts`, add the import and a `makeBadge` helper, and use it in the mark branch of `applyResult`. The full file after this step:

```ts
import { Category, ScoreResult, Settings } from '../shared/types';
import { ExtractedComment } from './dom-adapter';
import { CATEGORY_ICONS } from './icons';

export const BADGE_LABELS: Partial<Record<Category, string>> = {
  restatement: 'restates the post',
  'generic-praise': 'generic praise',
  'engagement-bait': 'engagement bait',
};

export function shouldFlag(result: ScoreResult, settings: Settings, author: string): boolean {
  if (settings.allowlist.some((a) => a.toLowerCase() === author.toLowerCase())) return false;
  return settings.flaggedCategories.includes(result.category) && result.score < settings.threshold;
}

function undecorate(el: HTMLElement): void {
  el.classList.remove('lsf-dim', 'lsf-hidden', 'lsf-marked');
  el.querySelector('.lsf-badge')?.remove();
  const prev = el.previousElementSibling;
  if (prev?.classList.contains('lsf-stub')) prev.remove();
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

export function applyResult(comment: ExtractedComment, result: ScoreResult, settings: Settings): void {
  const el = comment.element;
  undecorate(el);
  if (!shouldFlag(result, settings, comment.author)) return;

  const label = BADGE_LABELS[result.category] ?? result.category;
  if (settings.mode === 'mark') {
    el.classList.add('lsf-dim', 'lsf-marked');
    const badge = makeBadge(result.category, label);
    badge.addEventListener('click', () => el.classList.toggle('lsf-dim'));
    el.prepend(badge);
  } else {
    el.classList.add('lsf-hidden');
    const stub = document.createElement('button');
    stub.className = 'lsf-stub';
    stub.type = 'button';
    stub.textContent = `Low-substance comment hidden (${label}) — show`;
    stub.addEventListener('click', () => {
      el.classList.remove('lsf-hidden');
      stub.remove();
    });
    el.before(stub);
  }
}

export function clearAll(root: ParentNode): void {
  root.querySelectorAll('.lsf-badge, .lsf-stub').forEach((n) => n.remove());
  root.querySelectorAll('.lsf-dim, .lsf-hidden, .lsf-marked').forEach((n) => {
    n.classList.remove('lsf-dim', 'lsf-hidden', 'lsf-marked');
  });
}
```

(The suppress branch is intentionally untouched here — Task 3 changes it.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/content/renderer.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/content/renderer.ts src/content/renderer.test.ts
git commit -m "feat(lsf): icon badge with hover label in mark mode"
```

---

### Task 3: Suppress-mode icon stub in `renderer.ts`

**Files:**
- Modify: `src/content/renderer.test.ts` (append tests)
- Modify: `src/content/renderer.ts:` suppress branch of `applyResult`

- [ ] **Step 1: Write the failing tests**

Add inside `describe('applyResult', ...)`:

```ts
it('suppress stub shows the icon and carries the category in title/aria-label', () => {
  const c = comment();
  applyResult(c, flagged, { ...DEFAULT_SETTINGS, mode: 'suppress' });
  const stub = document.querySelector<HTMLButtonElement>('.lsf-stub')!;
  expect(stub.querySelector('svg')).not.toBeNull();
  expect(stub.textContent).toContain('comment hidden — show');
  expect(stub.textContent).not.toContain('restates the post');
  expect(stub.title).toBe('restates the post');
  expect(stub.getAttribute('aria-label')).toBe('restates the post comment hidden');
});

it('suppress stub falls back to full text for categories without an icon', () => {
  const c = comment();
  const s: Settings = { ...DEFAULT_SETTINGS, mode: 'suppress', flaggedCategories: ['anecdote'] };
  applyResult(c, { id: 'c1', category: 'anecdote', score: 10 }, s);
  const stub = document.querySelector<HTMLButtonElement>('.lsf-stub')!;
  expect(stub.querySelector('svg')).toBeNull();
  expect(stub.textContent).toBe('Low-substance comment hidden (anecdote) — show');
});

it('clearAll removes icon badges', () => {
  const c = comment();
  applyResult(c, flagged, DEFAULT_SETTINGS);
  clearAll(document);
  expect(document.querySelector('.lsf-badge')).toBeNull();
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/content/renderer.test.ts`
Expected: the first new test FAILS (no svg in stub); the fallback and clearAll tests PASS already (current code is the fallback, and `clearAll` selects `.lsf-badge` regardless of variant) — that is fine, they pin the behaviour before the refactor.

- [ ] **Step 3: Implement the icon stub**

In `src/content/renderer.ts`, replace the suppress branch (`else { ... }` in `applyResult`) with:

```ts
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
  }
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/content/renderer.test.ts`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add src/content/renderer.ts src/content/renderer.test.ts
git commit -m "feat(lsf): icon stub in suppress mode"
```

---

### Task 4: Badge styles in `styles.css`

No unit test covers CSS (happy-dom does not compute layout); verification is the build plus the manual check in Task 5.

**Files:**
- Modify: `src/content/styles.css`

- [ ] **Step 1: Add the icon-badge styles**

In `src/content/styles.css`, append after the existing `.lsf-badge` rule:

```css
/* Icon badge: round at rest, expands to icon + label on hover. */
.lsf-badge--icon {
  display: inline-flex;
  align-items: center;
  gap: 0;
  padding: 3px;
  border-radius: 9px;
}

.lsf-badge--icon svg {
  display: block;
}

.lsf-badge-label {
  max-width: 0;
  overflow: hidden;
  white-space: nowrap;
  transition: max-width 0.2s ease, margin 0.2s ease;
}

.lsf-badge--icon:hover .lsf-badge-label {
  max-width: 140px;
  margin: 0 3px;
}
```

And after the `.lsf-stub:hover` rule:

```css
.lsf-stub svg {
  display: inline-block;
  vertical-align: -2px;
  margin-right: 4px;
}
```

- [ ] **Step 2: Build to verify the bundle still produces**

Run: `npm run build`
Expected: exits 0, `dist/` regenerated.

- [ ] **Step 3: Commit**

```bash
git add src/content/styles.css
git commit -m "feat(lsf): expand-on-hover styles for icon badges"
```

---

### Task 5: Full verification

**Files:** none new.

- [ ] **Step 1: Run the full test suite, typecheck, and build**

Run: `npm test && npm run typecheck && npm run build`
Expected: all tests pass, no type errors, build exits 0.

- [ ] **Step 2: Manual smoke test in Chrome**

Per `README.md`: load the unpacked extension from `dist/` (`chrome://extensions` → reload), open a LinkedIn post with comments, and confirm:
- flagged comments show a small round badge on the avatar corner with the category icon;
- hovering the badge slides the text label out; clicking toggles the dim;
- in suppress mode (options page), the stub shows the icon plus "comment hidden — show", and hovering shows the category name as a tooltip;
- icons render in LinkedIn's grey (#5f5f5f), matching the old badge colour.

- [ ] **Step 3: Commit any dist or doc touch-ups, mark plan complete**

```bash
git add -A docs/superpowers/plans/2026-06-12-svg-icon-badges.md
git commit -m "docs(lsf): check off SVG icon badge plan"
```
