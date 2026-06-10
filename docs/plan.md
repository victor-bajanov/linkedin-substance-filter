# LinkedIn Substance Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Chrome MV3 extension that scores LinkedIn comments for idea-level substance relative to their parent post (via the user's own Anthropic API key) and marks or suppresses low-substance comments.

**Architecture:** Content script (DOM adapter → viewport-lazy scheduler → renderer) messages an MV3 service worker that handles caching, daily token budget, a circuit breaker, and direct batched calls to the Anthropic API (BYOK — no server of ours in the data path). A standalone Node harness validates the rubric prompt against labelled fixtures before and after any prompt change.

**Tech Stack:** TypeScript (strict), esbuild for bundling, vitest + happy-dom for tests, tsx for the harness, `@types/chrome`. No runtime dependencies.

**Spec:** `linkedin-substance-filter/docs/design.md` (approved 2026-06-09, rev 2). Key resolved decisions: BYOK direct-to-Anthropic (Q2), Haiku model (Q3), mark mode default with threshold 40 (Q1/Q4), top-level comments + replies on feed and post pages (Q5), no author names sent to the LLM (Q7), fail open everywhere.

**Working directory:** everything below lives under `linkedin-substance-filter/` in the repo root. All file paths are relative to it; all commands assume `cd linkedin-substance-filter` first. Node ≥ 20 required (global `fetch`, WebCrypto).

---

## File structure

```
linkedin-substance-filter/
  package.json, tsconfig.json, vitest.config.ts, build.mjs
  public/manifest.json
  src/
    shared/types.ts        — categories, settings, message types (single source of truth)
    shared/settings.ts     — load/save/observe Settings in chrome.storage.local
    shared/hash.ts         — sha256Hex via WebCrypto
    prompt/rubric.ts       — SYSTEM_PROMPT, buildUserPrompt(), PROMPT_VERSION
    prompt/parse.ts        — tolerant parse + validation of LLM JSON output
    background/anthropic.ts— callClaude(): direct fetch to api.anthropic.com (no chrome APIs)
    background/cache.ts    — score cache in storage.local (TTL 14 d, cap 20 000)
    background/budget.ts   — per-day token budget counter
    background/circuit.ts  — in-memory circuit breaker (3 failures → open 10 min)
    background/scorer.ts   — orchestrates: cache → budget/circuit → LLM → cache
    background/index.ts    — onMessage wiring + toolbar badge
    content/dom-adapter.ts — SELECTORS table + extraction (only module knowing LinkedIn markup)
    content/batch-queue.ts — debounced batching primitive
    content/renderer.ts    — shouldFlag(), applyResult(), clearAll()
    content/styles.css     — .lsf-* classes (additive only)
    content/index.ts       — boot, observers, scoring loop
    options/options.html, options/options.ts
  harness/fixtures.json    — labelled post+comment fixtures
  harness/run.ts           — runs rubric against fixtures, prints accuracy + confusion
  test/setup.ts, test/chrome-mock.ts, test/fixtures/feed.html
```

Module dependency rules: `shared/*` depends on nothing; `prompt/*` and `background/anthropic.ts` depend only on `shared/types.ts` (so the harness can import them outside the extension); `content/*` never imports `background/*` and vice versa — they communicate only via the message types in `shared/types.ts`.

---

### Task 1: Project scaffold and build pipeline

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `build.mjs`, `public/manifest.json`, `src/content/styles.css`, `src/options/options.html`, `.gitignore`
- Create (placeholder entrypoints so the build runs): `src/background/index.ts`, `src/content/index.ts`, `src/options/options.ts`

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "linkedin-substance-filter",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "build": "node build.mjs",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "harness": "tsx harness/run.ts"
  },
  "devDependencies": {
    "@types/chrome": "^0.0.270",
    "esbuild": "^0.24.0",
    "happy-dom": "^15.11.0",
    "tsx": "^4.19.0",
    "typescript": "^5.6.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "types": ["chrome"],
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": ["src", "harness", "test", "build.mjs", "vitest.config.ts"]
}
```

- [ ] **Step 3: Create `vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'happy-dom',
    setupFiles: ['test/setup.ts'],
  },
});
```

- [ ] **Step 4: Create `build.mjs`**

```js
import { build } from 'esbuild';
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });

await build({
  entryPoints: {
    background: 'src/background/index.ts',
    content: 'src/content/index.ts',
    options: 'src/options/options.ts',
  },
  bundle: true,
  outdir: 'dist',
  format: 'iife',
  target: 'chrome120',
  logLevel: 'info',
});

cpSync('public/manifest.json', 'dist/manifest.json');
cpSync('src/options/options.html', 'dist/options.html');
cpSync('src/content/styles.css', 'dist/content.css');
```

- [ ] **Step 5: Create `public/manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "LinkedIn Substance Filter",
  "description": "Marks or hides LinkedIn comments that add no idea beyond the post they respond to.",
  "version": "0.1.0",
  "permissions": ["storage"],
  "host_permissions": ["https://api.anthropic.com/*"],
  "background": { "service_worker": "background.js" },
  "content_scripts": [
    {
      "matches": ["https://www.linkedin.com/*"],
      "js": ["content.js"],
      "css": ["content.css"],
      "run_at": "document_idle"
    }
  ],
  "options_page": "options.html",
  "action": {}
}
```

- [ ] **Step 6: Create placeholder entrypoints, empty stylesheet, minimal options page, `.gitignore`**

`src/background/index.ts`:
```ts
// Wired up in Task 9.
export {};
```

`src/content/index.ts`:
```ts
// Wired up in Task 13.
export {};
```

`src/options/options.ts`:
```ts
// Wired up in Task 14.
export {};
```

`src/content/styles.css`: empty file (filled in Task 12).

`src/options/options.html`:
```html
<!doctype html>
<html>
  <head><meta charset="utf-8" /><title>LinkedIn Substance Filter</title></head>
  <body>
    <h1>LinkedIn Substance Filter</h1>
    <script src="options.js"></script>
  </body>
</html>
```

`.gitignore`:
```
node_modules/
dist/
```

- [ ] **Step 7: Install and verify build + typecheck**

Run: `npm install && npm run build && npm run typecheck`
Expected: esbuild reports the three bundles written to `dist/`; tsc exits silently (status 0).

- [ ] **Step 8: Commit**

```bash
git add linkedin-substance-filter
git commit -m "feat(lsf): scaffold MV3 extension project with esbuild and vitest"
```

---

### Task 2: Shared types and settings module

**Files:**
- Create: `src/shared/types.ts`, `src/shared/settings.ts`
- Create: `test/chrome-mock.ts`, `test/setup.ts`
- Test: `src/shared/settings.test.ts`

- [ ] **Step 1: Create `src/shared/types.ts`** (no test — pure declarations; everything later depends on these names)

```ts
export const CATEGORIES = [
  'restatement',
  'generic-praise',
  'engagement-bait',
  'anecdote',
  'extension',
  'dissent',
  'question',
  'social',
  'unscorable',
] as const;

export type Category = (typeof CATEGORIES)[number];

export const FLAGGED_DEFAULT: Category[] = ['restatement', 'generic-praise', 'engagement-bait'];

export interface CommentInput {
  id: string;
  text: string;
  isReply: boolean;
  parentText?: string;
}

export interface ScoreResult {
  id: string;
  category: Category;
  score: number; // 0-100; higher = more substance
}

export interface Settings {
  apiKey: string;
  mode: 'mark' | 'suppress';
  threshold: number; // flag when category is flagged AND score < threshold
  flaggedCategories: Category[];
  allowlist: string[]; // author display names, case-insensitive match
  paused: boolean;
  dailyBudgetTokens: number; // input+output tokens per calendar day
}

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  mode: 'mark',
  threshold: 40,
  flaggedCategories: FLAGGED_DEFAULT,
  allowlist: [],
  paused: false,
  dailyBudgetTokens: 500_000,
};

export interface ScoreRequest {
  kind: 'score';
  postText: string;
  comments: CommentInput[];
}

export type ScoreError = 'no-key' | 'budget' | 'circuit-open' | 'api-error';

export type ScoreResponse =
  | { ok: true; results: ScoreResult[] }
  | { ok: false; error: ScoreError };
```

- [ ] **Step 2: Create the chrome mock used by all tests**

`test/chrome-mock.ts`:
```ts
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
```

`test/setup.ts`:
```ts
import { beforeEach } from 'vitest';
import { installChromeMock, resetChromeMock } from './chrome-mock';

installChromeMock();
beforeEach(() => resetChromeMock());
```

- [ ] **Step 3: Write the failing test**

`src/shared/settings.test.ts`:
```ts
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
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npx vitest run src/shared/settings.test.ts`
Expected: FAIL — `Cannot find module './settings'` (or equivalent resolution error).

- [ ] **Step 5: Write `src/shared/settings.ts`**

```ts
import { DEFAULT_SETTINGS, Settings } from './types';

const KEY = 'settings';

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get(KEY);
  return { ...DEFAULT_SETTINGS, ...((stored[KEY] as Partial<Settings> | undefined) ?? {}) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  const current = await loadSettings();
  await chrome.storage.local.set({ [KEY]: { ...current, ...patch } });
}

export function onSettingsChanged(cb: (settings: Settings) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]) {
      cb({ ...DEFAULT_SETTINGS, ...(changes[KEY].newValue as Partial<Settings>) });
    }
  });
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run src/shared/settings.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 7: Commit**

```bash
git add src/shared test/
git commit -m "feat(lsf): shared types, settings persistence, chrome test mock"
```

---

### Task 3: SHA-256 hash utility

**Files:**
- Create: `src/shared/hash.ts`
- Test: `src/shared/hash.test.ts`

- [ ] **Step 1: Write the failing test** (known NIST test vector for "abc")

`src/shared/hash.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { sha256Hex } from './hash';

describe('sha256Hex', () => {
  it('matches the known vector for "abc"', async () => {
    expect(await sha256Hex('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('differs for different inputs', async () => {
    expect(await sha256Hex('a')).not.toBe(await sha256Hex('b'));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/shared/hash.test.ts`
Expected: FAIL — cannot find module `./hash`.

- [ ] **Step 3: Write `src/shared/hash.ts`**

```ts
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/shared/hash.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/shared/hash.ts src/shared/hash.test.ts
git commit -m "feat(lsf): sha256 hash utility"
```

---

### Task 4: Rubric prompt builder

**Files:**
- Create: `src/prompt/rubric.ts`
- Test: `src/prompt/rubric.test.ts`

- [ ] **Step 1: Write the failing test**

`src/prompt/rubric.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { buildUserPrompt, PROMPT_VERSION, SYSTEM_PROMPT } from './rubric';

describe('rubric', () => {
  it('exposes a numeric prompt version for cache keying', () => {
    expect(typeof PROMPT_VERSION).toBe('number');
  });

  it('system prompt encodes the core principles', () => {
    expect(SYSTEM_PROMPT).toContain('DELTA OF IDEAS');
    expect(SYSTEM_PROMPT).toContain('restatement');
    expect(SYSTEM_PROMPT).toContain('JSON array');
  });

  it('user prompt contains post, comment ids, and texts', () => {
    const p = buildUserPrompt('Remote work boosts productivity.', [
      { id: 'c1', text: 'So true, remote work really does boost productivity!', isReply: false },
      { id: 'c2', text: 'Our team got slower; async killed mentoring.', isReply: true, parentText: 'So true!' },
    ]);
    expect(p).toContain('Remote work boosts productivity.');
    expect(p).toContain('id=c1');
    expect(p).toContain('id=c2');
    expect(p).toContain('reply to');
    expect(p).toContain('async killed mentoring');
  });

  it('truncates long post text to 1500 chars and long comments to 1200', () => {
    const p = buildUserPrompt('x'.repeat(5000), [{ id: 'c1', text: 'y'.repeat(5000), isReply: false }]);
    expect(p).not.toContain('x'.repeat(1501));
    expect(p).not.toContain('y'.repeat(1201));
  });

  it('substitutes a degraded instruction when post text is empty', () => {
    const p = buildUserPrompt('', [{ id: 'c1', text: 'hello', isReply: false }]);
    expect(p).toContain('post text unavailable');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/prompt/rubric.test.ts`
Expected: FAIL — cannot find module `./rubric`.

- [ ] **Step 3: Write `src/prompt/rubric.ts`**

```ts
import { CommentInput } from '../shared/types';

// Bump whenever SYSTEM_PROMPT or buildUserPrompt changes meaningfully:
// it keys every cache entry, client-side and (v2) shared pool.
export const PROMPT_VERSION = 1;

export const SYSTEM_PROMPT = `You judge LinkedIn comments for idea-level substance relative to the post they respond to.

Score the DELTA OF IDEAS, not the prose. Ignore fluency, vocabulary, length, formatting, and politeness entirely. A blunt two-line disagreement with a reason outranks four polished paragraphs of agreement. Well-written restatement is still restatement.

First decide what the post invites:
- An idea, opinion, or analysis post invites substantive engagement.
- A personal-news post (promotion, new job, award, loss) invites social responses; for these, brief congratulations or condolences are appropriate contributions, not empty ones.

Categories:
- restatement: paraphrases or summarises the post; agreement dressed as analysis; adds no new idea
- generic-praise: content-free praise or enthusiasm ("Great insights!", emoji padding) on a post that invites substance
- engagement-bait: self-promotion, "commenting for reach", follow/DM-me, link-dropping unrelated to the discussion
- anecdote: adds a concrete personal experience or specific example bearing on the post
- extension: builds on the post with a new claim, mechanism, implication, or evidence
- dissent: disagrees with or complicates the post, giving a reason
- question: asks something substantive the post does not answer
- social: appropriate brief social response to a personal-news post
- unscorable: too short to judge, not in English, or otherwise unjudgeable

score is 0-100: how much the comment adds beyond the post (0 = pure echo, 100 = major original contribution). social and unscorable default to 100 unless plainly hollow for the context.

For comments marked as replies, judge the delta relative to BOTH the post and the quoted parent comment.

Output ONLY a JSON array, no prose, one entry per comment:
[{"id":"<id>","category":"<category>","score":<0-100>}]`;

export function buildUserPrompt(postText: string, comments: CommentInput[]): string {
  const post =
    postText.trim().slice(0, 1500) ||
    '(post text unavailable — judge each comment on whether it says anything concrete at all)';
  const lines = comments.map((c) => {
    const reply = c.parentText
      ? ` (reply to: "${c.parentText.trim().slice(0, 200)}")`
      : c.isReply
        ? ' (reply)'
        : '';
    return `id=${c.id}${reply}: ${c.text.trim().slice(0, 1200)}`;
  });
  return `POST:\n${post}\n\nCOMMENTS:\n${lines.join('\n---\n')}`;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/prompt/rubric.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/prompt
git commit -m "feat(lsf): rubric system prompt and user prompt builder"
```

---

### Task 5: LLM output parser

**Files:**
- Create: `src/prompt/parse.ts`
- Test: `src/prompt/parse.test.ts`

- [ ] **Step 1: Write the failing test**

`src/prompt/parse.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { parseScores } from './parse';

describe('parseScores', () => {
  it('parses a clean JSON array', () => {
    const raw = '[{"id":"c1","category":"restatement","score":15}]';
    expect(parseScores(raw, ['c1'])).toEqual([{ id: 'c1', category: 'restatement', score: 15 }]);
  });

  it('extracts the array from surrounding prose or code fences', () => {
    const raw = 'Here you go:\n```json\n[{"id":"c1","category":"dissent","score":80}]\n```';
    expect(parseScores(raw, ['c1'])[0]).toEqual({ id: 'c1', category: 'dissent', score: 80 });
  });

  it('maps unknown categories to unscorable with score 100', () => {
    const raw = '[{"id":"c1","category":"sarcasm","score":10}]';
    expect(parseScores(raw, ['c1'])[0]).toEqual({ id: 'c1', category: 'unscorable', score: 100 });
  });

  it('clamps scores into 0-100 and rounds', () => {
    const raw =
      '[{"id":"c1","category":"anecdote","score":150},{"id":"c2","category":"extension","score":-3.7}]';
    const out = parseScores(raw, ['c1', 'c2']);
    expect(out[0].score).toBe(100);
    expect(out[1].score).toBe(0);
  });

  it('returns unscorable for ids the model omitted, and on garbage input', () => {
    expect(parseScores('total nonsense', ['c1'])).toEqual([
      { id: 'c1', category: 'unscorable', score: 100 },
    ]);
    const out = parseScores('[{"id":"c1","category":"question","score":60}]', ['c1', 'c2']);
    expect(out[1]).toEqual({ id: 'c2', category: 'unscorable', score: 100 });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/prompt/parse.test.ts`
Expected: FAIL — cannot find module `./parse`.

- [ ] **Step 3: Write `src/prompt/parse.ts`**

```ts
import { CATEGORIES, Category, ScoreResult } from '../shared/types';

// Fail-open parser: anything unparseable becomes unscorable/100 (never flagged).
export function parseScores(raw: string, expectedIds: string[]): ScoreResult[] {
  let entries: unknown = [];
  const match = raw.match(/\[[\s\S]*\]/);
  if (match) {
    try {
      entries = JSON.parse(match[0]);
    } catch {
      entries = [];
    }
  }

  const byId = new Map<string, ScoreResult>();
  if (Array.isArray(entries)) {
    for (const e of entries) {
      if (!e || typeof e !== 'object') continue;
      const { id, category, score } = e as Record<string, unknown>;
      if (typeof id !== 'string') continue;
      const known = CATEGORIES.includes(category as Category);
      const cat: Category = known ? (category as Category) : 'unscorable';
      const num =
        typeof score === 'number' && Number.isFinite(score)
          ? Math.min(100, Math.max(0, Math.round(score)))
          : 100;
      byId.set(id, { id, category: cat, score: cat === 'unscorable' ? 100 : num });
    }
  }

  return expectedIds.map((id) => byId.get(id) ?? { id, category: 'unscorable', score: 100 });
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/prompt/parse.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add src/prompt/parse.ts src/prompt/parse.test.ts
git commit -m "feat(lsf): tolerant fail-open parser for LLM score output"
```

---

### Task 6: Anthropic client

**Files:**
- Create: `src/background/anthropic.ts` (must not import any `chrome` API — the harness reuses it in Node)
- Test: `src/background/anthropic.test.ts`

- [ ] **Step 1: Write the failing test**

`src/background/anthropic.test.ts`:
```ts
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANTHROPIC_MODEL, ApiError, callClaude } from './anthropic';

function mockFetchOnce(status: number, body: unknown): ReturnType<typeof vi.fn> {
  const fn = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('callClaude', () => {
  it('sends key, version, browser-access header, model, system and user content', async () => {
    const fn = mockFetchOnce(200, {
      content: [{ type: 'text', text: '[]' }],
      usage: { input_tokens: 100, output_tokens: 20 },
    });
    await callClaude('sk-test', 'SYS', 'USER');
    const [url, init] = fn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const headers = init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('sk-test');
    expect(headers['anthropic-version']).toBe('2023-06-01');
    expect(headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe(ANTHROPIC_MODEL);
    expect(body.system).toBe('SYS');
    expect(body.messages).toEqual([{ role: 'user', content: 'USER' }]);
  });

  it('returns joined text blocks and token usage', async () => {
    mockFetchOnce(200, {
      content: [
        { type: 'text', text: '[{"id":' },
        { type: 'text', text: '"c1"}]' },
      ],
      usage: { input_tokens: 42, output_tokens: 7 },
    });
    const r = await callClaude('k', 's', 'u');
    expect(r.text).toBe('[{"id":"c1"}]');
    expect(r.inputTokens).toBe(42);
    expect(r.outputTokens).toBe(7);
  });

  it('throws ApiError with status on non-2xx', async () => {
    mockFetchOnce(401, { error: { message: 'invalid key' } });
    await expect(callClaude('bad', 's', 'u')).rejects.toMatchObject({ status: 401 });
    await expect(
      callClaude('bad', 's', 'u').catch((e) => Promise.reject(Object.getPrototypeOf(e).constructor.name)),
    ).rejects.toBe(ApiError.name);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/background/anthropic.test.ts`
Expected: FAIL — cannot find module `./anthropic`.

- [ ] **Step 3: Write `src/background/anthropic.ts`**

```ts
export const ANTHROPIC_MODEL = 'claude-haiku-4-5';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface LlmReply {
  text: string;
  inputTokens: number;
  outputTokens: number;
}

interface MessagesResponse {
  content?: { type: string; text?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number };
}

export async function callClaude(apiKey: string, system: string, user: string): Promise<LlmReply> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      // Required for direct calls from a browser context (BYOK design, spec §4/Q2).
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: ANTHROPIC_MODEL,
      max_tokens: 2000,
      system,
      messages: [{ role: 'user', content: user }],
    }),
  });
  if (!res.ok) throw new ApiError(res.status, await res.text());
  const data = (await res.json()) as MessagesResponse;
  const text = (data.content ?? [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('');
  return {
    text,
    inputTokens: data.usage?.input_tokens ?? 0,
    outputTokens: data.usage?.output_tokens ?? 0,
  };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/background/anthropic.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/background/anthropic.ts src/background/anthropic.test.ts
git commit -m "feat(lsf): direct Anthropic messages client (BYOK)"
```

---

### Task 7: Score cache

**Files:**
- Create: `src/background/cache.ts`
- Test: `src/background/cache.test.ts`

- [ ] **Step 1: Write the failing test**

`src/background/cache.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { CACHE_MAX_ENTRIES, CACHE_TTL_MS, cacheGetMany, cacheSetMany } from './cache';

describe('score cache', () => {
  it('round-trips entries', async () => {
    await cacheSetMany(new Map([['k1', { category: 'dissent', score: 80, at: 1000 }]]), 1000);
    const hits = await cacheGetMany(['k1', 'k2'], 1000);
    expect(hits.get('k1')).toEqual({ category: 'dissent', score: 80, at: 1000 });
    expect(hits.has('k2')).toBe(false);
  });

  it('expires entries past the TTL', async () => {
    await cacheSetMany(new Map([['k1', { category: 'anecdote', score: 70, at: 0 }]]), 0);
    expect((await cacheGetMany(['k1'], CACHE_TTL_MS - 1)).has('k1')).toBe(true);
    expect((await cacheGetMany(['k1'], CACHE_TTL_MS + 1)).has('k1')).toBe(false);
  });

  it('evicts oldest entries beyond the cap', async () => {
    const big = new Map(
      Array.from({ length: CACHE_MAX_ENTRIES }, (_, i) => [
        `k${i}`,
        { category: 'restatement' as const, score: 10, at: i },
      ]),
    );
    await cacheSetMany(big, 0);
    await cacheSetMany(new Map([['fresh', { category: 'question', score: 60, at: 999_999 }]]), 0);
    const hits = await cacheGetMany(['k0', 'fresh'], 1_000_000);
    expect(hits.has('k0')).toBe(false); // oldest evicted
    expect(hits.has('fresh')).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/background/cache.test.ts`
Expected: FAIL — cannot find module `./cache`.

- [ ] **Step 3: Write `src/background/cache.ts`**

```ts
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

export async function cacheSetMany(entries: Map<string, CachedScore>, now = Date.now()): Promise<void> {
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/background/cache.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/background/cache.ts src/background/cache.test.ts
git commit -m "feat(lsf): score cache with TTL and size cap"
```

---

### Task 8: Daily token budget

**Files:**
- Create: `src/background/budget.ts`
- Test: `src/background/budget.test.ts`

- [ ] **Step 1: Write the failing test**

`src/background/budget.test.ts`:
```ts
import { describe, expect, it } from 'vitest';
import { addUsage, budgetExceeded } from './budget';

const day1 = new Date('2026-06-09T10:00:00Z');
const day1Later = new Date('2026-06-09T22:00:00Z');
const day2 = new Date('2026-06-10T01:00:00Z');

describe('budget', () => {
  it('accumulates usage within a day', async () => {
    await addUsage(300, day1);
    await addUsage(300, day1Later);
    expect(await budgetExceeded(500, day1Later)).toBe(true);
    expect(await budgetExceeded(700, day1Later)).toBe(false);
  });

  it('resets on a new calendar day', async () => {
    await addUsage(1000, day1);
    expect(await budgetExceeded(500, day2)).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/background/budget.test.ts`
Expected: FAIL — cannot find module `./budget`.

- [ ] **Step 3: Write `src/background/budget.ts`**

```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/background/budget.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/background/budget.ts src/background/budget.test.ts
git commit -m "feat(lsf): per-day token budget tracking"
```

---

### Task 9: Circuit breaker, scorer orchestration, background wiring

**Files:**
- Create: `src/background/circuit.ts`, `src/background/scorer.ts`
- Modify: `src/background/index.ts` (replace placeholder)
- Test: `src/background/scorer.test.ts`

- [ ] **Step 1: Write `src/background/circuit.ts`** (trivial state machine; covered via scorer tests)

```ts
const OPEN_MS = 10 * 60 * 1000;
const FAILURE_THRESHOLD = 3;

let failures = 0;
let openUntil = 0;

export function circuitOpen(now = Date.now()): boolean {
  return now < openUntil;
}

export function recordSuccess(): void {
  failures = 0;
}

export function recordFailure(now = Date.now()): void {
  failures += 1;
  if (failures >= FAILURE_THRESHOLD) {
    openUntil = now + OPEN_MS;
    failures = 0;
  }
}

export function resetCircuit(): void {
  failures = 0;
  openUntil = 0;
}
```

- [ ] **Step 2: Write the failing scorer test**

`src/background/scorer.test.ts`:
```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveSettings } from '../shared/settings';
import { ScoreRequest } from '../shared/types';
import { resetCircuit } from './circuit';
import { handleScoreRequest } from './scorer';

function req(ids: string[]): ScoreRequest {
  return {
    kind: 'score',
    postText: 'Remote work boosts productivity.',
    comments: ids.map((id) => ({ id, text: `comment body ${id}`, isReply: false })),
  };
}

function mockClaude(entries: { id: string; category: string; score: number }[]): ReturnType<typeof vi.fn> {
  const fn = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        content: [{ type: 'text', text: JSON.stringify(entries) }],
        usage: { input_tokens: 500, output_tokens: 50 },
      }),
      { status: 200 },
    ),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}

beforeEach(async () => {
  resetCircuit();
  await saveSettings({ apiKey: 'sk-test' });
});
afterEach(() => vi.unstubAllGlobals());

describe('handleScoreRequest', () => {
  it('refuses without an API key', async () => {
    await saveSettings({ apiKey: '' });
    expect(await handleScoreRequest(req(['c1']))).toEqual({ ok: false, error: 'no-key' });
  });

  it('scores misses via the LLM and serves repeats from cache', async () => {
    const fn = mockClaude([{ id: 'c1', category: 'restatement', score: 12 }]);
    const first = await handleScoreRequest(req(['c1']));
    expect(first).toEqual({ ok: true, results: [{ id: 'c1', category: 'restatement', score: 12 }] });
    const second = await handleScoreRequest(req(['c1']));
    expect(second.ok).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1); // second answered from cache
  });

  it('returns budget error when the daily cap is hit', async () => {
    await saveSettings({ dailyBudgetTokens: 1 });
    mockClaude([{ id: 'c1', category: 'extension', score: 80 }]);
    await handleScoreRequest(req(['c1'])); // spends 550 tokens
    const out = await handleScoreRequest(req(['c2']));
    expect(out).toEqual({ ok: false, error: 'budget' });
  });

  it('opens the circuit after three consecutive failures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('boom', { status: 500 })));
    for (const id of ['c1', 'c2', 'c3']) {
      expect(await handleScoreRequest(req([id]))).toEqual({ ok: false, error: 'api-error' });
    }
    expect(await handleScoreRequest(req(['c4']))).toEqual({ ok: false, error: 'circuit-open' });
  });

  it('still returns cached results when the API is failing', async () => {
    mockClaude([{ id: 'c1', category: 'dissent', score: 75 }]);
    await handleScoreRequest(req(['c1']));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('boom', { status: 500 })));
    const out = await handleScoreRequest({
      ...req(['c1', 'cNew']),
    });
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.results).toEqual([{ id: 'c1', category: 'dissent', score: 75 }]);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/background/scorer.test.ts`
Expected: FAIL — cannot find module `./scorer`.

- [ ] **Step 4: Write `src/background/scorer.ts`**

```ts
import { sha256Hex } from '../shared/hash';
import { loadSettings } from '../shared/settings';
import { ScoreRequest, ScoreResponse, ScoreResult } from '../shared/types';
import { parseScores } from '../prompt/parse';
import { buildUserPrompt, PROMPT_VERSION, SYSTEM_PROMPT } from '../prompt/rubric';
import { callClaude } from './anthropic';
import { CachedScore, cacheGetMany, cacheSetMany } from './cache';
import { addUsage, budgetExceeded } from './budget';
import { circuitOpen, recordFailure, recordSuccess } from './circuit';

export async function handleScoreRequest(req: ScoreRequest): Promise<ScoreResponse> {
  const settings = await loadSettings();
  if (!settings.apiKey) return { ok: false, error: 'no-key' };

  const postHash = await sha256Hex(req.postText);
  const keyOf = new Map<string, string>();
  for (const c of req.comments) {
    keyOf.set(c.id, `${PROMPT_VERSION}:${postHash}:${await sha256Hex(c.text)}`);
  }

  const hits = await cacheGetMany([...keyOf.values()]);
  const cached: ScoreResult[] = [];
  const misses = req.comments.filter((c) => {
    const hit = hits.get(keyOf.get(c.id)!);
    if (hit) {
      cached.push({ id: c.id, category: hit.category, score: hit.score });
      return false;
    }
    return true;
  });

  if (misses.length === 0) return { ok: true, results: cached };

  // Fail open with whatever we have: cached subset beats nothing.
  if (circuitOpen()) {
    return cached.length ? { ok: true, results: cached } : { ok: false, error: 'circuit-open' };
  }
  if (await budgetExceeded(settings.dailyBudgetTokens)) {
    return cached.length ? { ok: true, results: cached } : { ok: false, error: 'budget' };
  }

  try {
    const reply = await callClaude(settings.apiKey, SYSTEM_PROMPT, buildUserPrompt(req.postText, misses));
    recordSuccess();
    await addUsage(reply.inputTokens + reply.outputTokens);
    const fresh = parseScores(reply.text, misses.map((c) => c.id));
    const toCache = new Map<string, CachedScore>();
    const now = Date.now();
    for (const r of fresh) {
      if (r.category !== 'unscorable') {
        toCache.set(keyOf.get(r.id)!, { category: r.category, score: r.score, at: now });
      }
    }
    await cacheSetMany(toCache);
    return { ok: true, results: [...cached, ...fresh] };
  } catch {
    recordFailure();
    return cached.length ? { ok: true, results: cached } : { ok: false, error: 'api-error' };
  }
}
```

- [ ] **Step 5: Replace `src/background/index.ts`**

```ts
import { ScoreRequest } from '../shared/types';
import { handleScoreRequest } from './scorer';

const BADGE: Record<string, string> = {
  'no-key': 'key',
  budget: '$',
  'circuit-open': '!',
  'api-error': '!',
};

chrome.runtime.onMessage.addListener((message: ScoreRequest, _sender, sendResponse) => {
  if (message?.kind !== 'score') return;
  void handleScoreRequest(message).then((res) => {
    void chrome.action.setBadgeText({ text: res.ok ? '' : BADGE[res.error] }).catch(() => {});
    sendResponse(res);
  });
  return true; // keep the message channel open for the async response
});
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `npx vitest run src/background && npm run typecheck`
Expected: PASS (all background tests); tsc clean.

- [ ] **Step 7: Commit**

```bash
git add src/background
git commit -m "feat(lsf): scorer orchestration with cache, budget, circuit breaker; background wiring"
```

---

### Task 10: DOM adapter

**Files:**
- Create: `src/content/dom-adapter.ts`, `test/fixtures/feed.html`
- Test: `src/content/dom-adapter.test.ts`

The fixture mirrors LinkedIn's current class names so extraction logic is testable; Task 16 verifies/refreshes the selector table against the live site (the selectors here are the single point of maintenance when LinkedIn changes markup).

- [ ] **Step 1: Create `test/fixtures/feed.html`**

```html
<div id="feed">
  <div class="feed-shared-update-v2" data-urn="urn:li:activity:1">
    <div class="update-components-text">Remote work boosts productivity. Here is why...</div>
    <article class="comments-comment-entity">
      <span class="comments-comment-meta__description-title">Alice Example</span>
      <div class="comments-comment-item__main-content">So true! Remote work really is the future of productivity.</div>
    </article>
    <article class="comments-comment-entity comments-comment-entity--reply">
      <span class="comments-comment-meta__description-title">Bob Sample</span>
      <div class="comments-comment-item__main-content">Disagree — our junior devs stalled without in-person mentoring.</div>
    </article>
  </div>
  <div class="feed-shared-update-v2" data-urn="urn:li:activity:2">
    <div class="update-components-text">Thrilled to announce my promotion to VP!</div>
    <article class="comments-comment-entity">
      <span class="comments-comment-meta__description-title">Carol Person</span>
      <div class="comments-comment-item__main-content">Congratulations, well deserved!</div>
    </article>
  </div>
</div>
```

- [ ] **Step 2: Write the failing test**

`src/content/dom-adapter.test.ts`:
```ts
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { extractComments, extractPostText, findPosts, sentinelOk } from './dom-adapter';

const html = readFileSync('test/fixtures/feed.html', 'utf8');

beforeEach(() => {
  document.body.innerHTML = html;
});

describe('dom-adapter', () => {
  it('finds both posts and the sentinel passes', () => {
    expect(findPosts(document)).toHaveLength(2);
    expect(sentinelOk(document)).toBe(true);
  });

  it('sentinel fails on unknown markup', () => {
    document.body.innerHTML = '<div class="totally-new-linkedin"></div>';
    expect(sentinelOk(document)).toBe(false);
  });

  it('extracts post text', () => {
    const [post] = findPosts(document);
    expect(extractPostText(post)).toContain('Remote work boosts productivity');
  });

  it('extracts comments with author, reply flag, parent text, and stable keys', () => {
    const [post] = findPosts(document);
    const comments = extractComments(post);
    expect(comments).toHaveLength(2);
    expect(comments[0].author).toBe('Alice Example');
    expect(comments[0].isReply).toBe(false);
    expect(comments[1].isReply).toBe(true);
    expect(comments[1].parentText).toContain('So true!');
    // keys are stable across repeated extraction
    expect(extractComments(post)[0].key).toBe(comments[0].key);
    // and unique across comments
    expect(comments[0].key).not.toBe(comments[1].key);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run src/content/dom-adapter.test.ts`
Expected: FAIL — cannot find module `./dom-adapter`.

- [ ] **Step 4: Write `src/content/dom-adapter.ts`**

```ts
// The ONLY module that knows LinkedIn's markup. When LinkedIn changes its
// DOM, fix this table, refresh test/fixtures/feed.html, and nothing else.
export const SELECTORS = {
  post: 'div.feed-shared-update-v2',
  postText: '.update-components-text',
  comment: 'article.comments-comment-entity',
  commentText: '.comments-comment-item__main-content',
  commentAuthor: '.comments-comment-meta__description-title',
  replyClass: 'comments-comment-entity--reply',
};

export interface ExtractedComment {
  key: string;
  text: string;
  author: string;
  isReply: boolean;
  parentText?: string;
  element: HTMLElement;
}

let nextKey = 0;

export function findPosts(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(SELECTORS.post)];
}

export function extractPostText(post: HTMLElement): string {
  // First match in document order is the post body (comments render below it).
  return post.querySelector(SELECTORS.postText)?.textContent?.trim() ?? '';
}

export function extractComments(post: HTMLElement): ExtractedComment[] {
  const out: ExtractedComment[] = [];
  let lastTopLevelText: string | undefined;
  for (const el of post.querySelectorAll<HTMLElement>(SELECTORS.comment)) {
    if (!el.dataset.lsfKey) el.dataset.lsfKey = `c${nextKey++}`;
    const isReply = el.classList.contains(SELECTORS.replyClass);
    const text = el.querySelector(SELECTORS.commentText)?.textContent?.trim() ?? '';
    if (!isReply) lastTopLevelText = text;
    out.push({
      key: el.dataset.lsfKey,
      text,
      author: el.querySelector(SELECTORS.commentAuthor)?.textContent?.trim() ?? '',
      isReply,
      parentText: isReply ? lastTopLevelText : undefined,
      element: el,
    });
  }
  return out;
}

export function sentinelOk(doc: Document): boolean {
  return doc.querySelector(SELECTORS.post) !== null;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/content/dom-adapter.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add src/content/dom-adapter.ts src/content/dom-adapter.test.ts test/fixtures/feed.html
git commit -m "feat(lsf): LinkedIn DOM adapter with isolated selector table"
```

---

### Task 11: Batch queue

**Files:**
- Create: `src/content/batch-queue.ts`
- Test: `src/content/batch-queue.test.ts`

- [ ] **Step 1: Write the failing test**

`src/content/batch-queue.test.ts`:
```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BatchQueue } from './batch-queue';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('BatchQueue', () => {
  it('flushes accumulated items once after the debounce delay', () => {
    const flushed: number[][] = [];
    const q = new BatchQueue<number>(700, (items) => flushed.push(items));
    q.add(1);
    vi.advanceTimersByTime(300);
    q.add(2); // resets the timer
    vi.advanceTimersByTime(699);
    expect(flushed).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(flushed).toEqual([[1, 2]]);
  });

  it('starts a new batch after flushing', () => {
    const flushed: number[][] = [];
    const q = new BatchQueue<number>(100, (items) => flushed.push(items));
    q.add(1);
    vi.advanceTimersByTime(100);
    q.add(2);
    vi.advanceTimersByTime(100);
    expect(flushed).toEqual([[1], [2]]);
  });

  it('does nothing when flushed empty', () => {
    const flush = vi.fn();
    new BatchQueue<number>(100, flush).flush();
    expect(flush).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/content/batch-queue.test.ts`
Expected: FAIL — cannot find module `./batch-queue`.

- [ ] **Step 3: Write `src/content/batch-queue.ts`**

```ts
export class BatchQueue<T> {
  private items: T[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly delayMs: number,
    private readonly onFlush: (items: T[]) => void,
  ) {}

  add(item: T): void {
    this.items.push(item);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), this.delayMs);
  }

  flush(): void {
    clearTimeout(this.timer);
    if (this.items.length === 0) return;
    const batch = this.items;
    this.items = [];
    this.onFlush(batch);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/content/batch-queue.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/content/batch-queue.ts src/content/batch-queue.test.ts
git commit -m "feat(lsf): debounced batch queue"
```

---

### Task 12: Renderer and stylesheet

**Files:**
- Create: `src/content/renderer.ts`
- Modify: `src/content/styles.css` (replace empty placeholder)
- Test: `src/content/renderer.test.ts`

- [ ] **Step 1: Write the failing test**

`src/content/renderer.test.ts`:
```ts
import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, ScoreResult, Settings } from '../shared/types';
import { ExtractedComment } from './dom-adapter';
import { applyResult, clearAll, shouldFlag } from './renderer';

function comment(author = 'Alice Example'): ExtractedComment {
  const element = document.createElement('article');
  document.body.appendChild(element);
  return { key: 'c1', text: 'body', author, isReply: false, element };
}

const flagged: ScoreResult = { id: 'c1', category: 'restatement', score: 10 };
const substantive: ScoreResult = { id: 'c1', category: 'dissent', score: 80 };

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('shouldFlag', () => {
  it('flags low-scoring flagged categories only', () => {
    expect(shouldFlag(flagged, DEFAULT_SETTINGS, 'Alice')).toBe(true);
    expect(shouldFlag(substantive, DEFAULT_SETTINGS, 'Alice')).toBe(false);
    expect(shouldFlag({ ...flagged, score: 50 }, DEFAULT_SETTINGS, 'Alice')).toBe(false); // above threshold 40
  });

  it('never flags allowlisted authors (case-insensitive)', () => {
    const s: Settings = { ...DEFAULT_SETTINGS, allowlist: ['alice example'] };
    expect(shouldFlag(flagged, s, 'Alice Example')).toBe(false);
  });
});

describe('applyResult', () => {
  it('mark mode dims and adds a reason badge', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS);
    expect(c.element.classList.contains('lsf-dim')).toBe(true);
    expect(c.element.querySelector('.lsf-badge')?.textContent).toContain('restates the post');
  });

  it('suppress mode hides the comment behind a stub button that reveals it', () => {
    const c = comment();
    applyResult(c, flagged, { ...DEFAULT_SETTINGS, mode: 'suppress' });
    expect(c.element.classList.contains('lsf-hidden')).toBe(true);
    const stub = document.querySelector<HTMLButtonElement>('.lsf-stub');
    expect(stub).not.toBeNull();
    stub!.click();
    expect(c.element.classList.contains('lsf-hidden')).toBe(false);
    expect(document.querySelector('.lsf-stub')).toBeNull();
  });

  it('does not touch unflagged comments and is idempotent on re-apply', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS);
    applyResult(c, substantive, DEFAULT_SETTINGS); // re-score clears old decoration
    expect(c.element.classList.contains('lsf-dim')).toBe(false);
    expect(c.element.querySelector('.lsf-badge')).toBeNull();
  });

  it('clearAll restores vanilla DOM', () => {
    const c = comment();
    applyResult(c, flagged, { ...DEFAULT_SETTINGS, mode: 'suppress' });
    clearAll(document);
    expect(document.querySelector('.lsf-stub')).toBeNull();
    expect(c.element.classList.contains('lsf-hidden')).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/content/renderer.test.ts`
Expected: FAIL — cannot find module `./renderer`.

- [ ] **Step 3: Write `src/content/renderer.ts`**

```ts
import { Category, ScoreResult, Settings } from '../shared/types';
import { ExtractedComment } from './dom-adapter';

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
  el.classList.remove('lsf-dim', 'lsf-hidden');
  el.querySelector(':scope > .lsf-badge')?.remove();
  const prev = el.previousElementSibling;
  if (prev?.classList.contains('lsf-stub')) prev.remove();
}

export function applyResult(comment: ExtractedComment, result: ScoreResult, settings: Settings): void {
  const el = comment.element;
  undecorate(el);
  if (!shouldFlag(result, settings, comment.author)) return;

  const label = BADGE_LABELS[result.category] ?? result.category;
  if (settings.mode === 'mark') {
    el.classList.add('lsf-dim');
    const badge = document.createElement('span');
    badge.className = 'lsf-badge';
    badge.textContent = `≈ ${label}`;
    badge.title = 'Flagged as low-substance. Click to toggle.';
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
  root.querySelectorAll('.lsf-dim, .lsf-hidden').forEach((n) => {
    n.classList.remove('lsf-dim', 'lsf-hidden');
  });
}
```

- [ ] **Step 4: Replace `src/content/styles.css`**

```css
/* All rendering is additive; removing this sheet restores vanilla LinkedIn. */
.lsf-dim > :not(.lsf-badge) {
  opacity: 0.55;
}

.lsf-hidden {
  display: none !important;
}

.lsf-badge {
  display: inline-block;
  font-size: 11px;
  line-height: 1.6;
  color: #5f5f5f;
  background: #f3f2ef;
  border: 1px solid #e0dfdc;
  border-radius: 10px;
  padding: 0 8px;
  margin: 4px 0;
  cursor: pointer;
  user-select: none;
}

.lsf-stub {
  display: block;
  font-size: 12px;
  color: #5f5f5f;
  background: none;
  border: none;
  padding: 4px 12px;
  cursor: pointer;
  text-align: left;
}

.lsf-stub:hover {
  text-decoration: underline;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/content/renderer.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 6: Commit**

```bash
git add src/content/renderer.ts src/content/renderer.test.ts src/content/styles.css
git commit -m "feat(lsf): renderer with mark/suppress modes and additive styles"
```

---

### Task 13: Content script wiring

**Files:**
- Modify: `src/content/index.ts` (replace placeholder)

This is integration glue around already-tested units (observers + message passing); it is exercised by the manual E2E in Task 16. happy-dom has no `IntersectionObserver`, so no unit test here — keep all logic that can be wrong in the tested modules.

- [ ] **Step 1: Replace `src/content/index.ts`**

```ts
import { loadSettings, onSettingsChanged } from '../shared/settings';
import { CommentInput, ScoreRequest, ScoreResponse, Settings } from '../shared/types';
import { BatchQueue } from './batch-queue';
import { ExtractedComment, extractComments, extractPostText, findPosts, SELECTORS, sentinelOk } from './dom-adapter';
import { applyResult, clearAll } from './renderer';

const PROCESSED_ATTR = 'lsfState'; // dataset flag: 'done' once sent for scoring

async function main(): Promise<void> {
  let settings: Settings = await loadSettings();
  onSettingsChanged((s) => {
    settings = s;
    if (s.paused) clearAll(document);
  });

  // Sentinel: if LinkedIn's markup changed, stay dormant rather than mis-render.
  setTimeout(() => {
    if (!sentinelOk(document)) {
      console.warn('[lsf] sentinel selectors matched nothing; staying dormant this session');
    }
  }, 10_000);

  const byKey = new Map<string, ExtractedComment>();

  async function scorePost(post: HTMLElement): Promise<void> {
    if (settings.paused || !settings.apiKey) return;
    const fresh = extractComments(post).filter(
      (c) =>
        c.text.length > 0 &&
        c.element.dataset[PROCESSED_ATTR] !== 'done' &&
        !settings.allowlist.some((a) => a.toLowerCase() === c.author.toLowerCase()),
    );
    if (fresh.length === 0) return;
    for (const c of fresh) {
      c.element.dataset[PROCESSED_ATTR] = 'done';
      byKey.set(c.key, c);
    }
    const req: ScoreRequest = {
      kind: 'score',
      postText: extractPostText(post),
      comments: fresh.map(
        (c): CommentInput => ({ id: c.key, text: c.text, isReply: c.isReply, parentText: c.parentText }),
      ),
    };
    let res: ScoreResponse | undefined;
    try {
      res = (await chrome.runtime.sendMessage(req)) as ScoreResponse;
    } catch {
      res = undefined; // service worker asleep/unreachable — fail open
    }
    if (!res?.ok) {
      for (const c of fresh) delete c.element.dataset[PROCESSED_ATTR]; // retry on a later pass
      return;
    }
    for (const r of res.results) {
      const c = byKey.get(r.id);
      if (c && c.element.isConnected) applyResult(c, r, settings);
    }
  }

  const queue = new BatchQueue<HTMLElement>(700, (posts) => {
    for (const post of new Set(posts)) void scorePost(post);
  });

  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) queue.add(e.target as HTMLElement);
    },
    { rootMargin: '200px' },
  );

  const seenPosts = new WeakSet<HTMLElement>();
  function observeNewPosts(): void {
    for (const post of findPosts(document)) {
      if (!seenPosts.has(post)) {
        seenPosts.add(post);
        io.observe(post);
      }
    }
  }

  observeNewPosts();
  new MutationObserver((mutations) => {
    observeNewPosts();
    // Comments lazy-load inside already-visible posts; re-queue their post.
    for (const m of mutations) {
      const target = m.target instanceof HTMLElement ? m.target : null;
      const post = target?.closest<HTMLElement>(SELECTORS.post);
      if (post && m.addedNodes.length > 0) queue.add(post);
    }
  }).observe(document.body, { childList: true, subtree: true });
}

void main();
```

- [ ] **Step 2: Verify build and full test suite**

Run: `npm run build && npm run typecheck && npm test`
Expected: three bundles built; tsc clean; all tests pass.

- [ ] **Step 3: Commit**

```bash
git add src/content/index.ts
git commit -m "feat(lsf): content script wiring with viewport-lazy scoring loop"
```

---

### Task 14: Options page

**Files:**
- Modify: `src/options/options.html`, `src/options/options.ts` (replace placeholders)
- Test: `src/options/options.test.ts`

- [ ] **Step 1: Write the failing test** (tests the load/save logic against the real DOM ids)

`src/options/options.test.ts`:
```ts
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/options/options.test.ts`
Expected: FAIL — `initOptionsPage` is not exported (placeholder module).

- [ ] **Step 3: Replace `src/options/options.html`**

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>LinkedIn Substance Filter — Options</title>
    <style>
      body { font: 14px system-ui, sans-serif; max-width: 560px; margin: 2rem auto; color: #222; }
      label { display: block; margin: 14px 0 4px; font-weight: 600; }
      input[type='text'], input[type='password'], input[type='number'], select, textarea {
        width: 100%; padding: 6px; box-sizing: border-box;
      }
      .hint { color: #666; font-size: 12px; margin-top: 2px; }
      .row { display: flex; gap: 8px; align-items: center; margin-top: 6px; }
      button { margin-top: 18px; padding: 8px 18px; }
      #status { margin-left: 10px; color: #0a7a28; }
    </style>
  </head>
  <body>
    <h1>LinkedIn Substance Filter</h1>

    <label for="apiKey">Anthropic API key</label>
    <input id="apiKey" type="password" autocomplete="off" placeholder="sk-ant-..." />
    <div class="hint">Stored only in this browser's extension storage; used to call the Anthropic API directly.</div>

    <label for="mode">Flagged comments</label>
    <select id="mode">
      <option value="mark">Mark (dim + reason badge)</option>
      <option value="suppress">Suppress (collapse behind a stub)</option>
    </select>

    <label for="threshold">Strictness threshold: flag flagged-category comments scoring below</label>
    <input id="threshold" type="number" min="0" max="100" step="5" />

    <label>Flagged categories</label>
    <div class="row"><input id="cat-restatement" type="checkbox" /> <span>restates the post</span></div>
    <div class="row"><input id="cat-generic-praise" type="checkbox" /> <span>generic praise</span></div>
    <div class="row"><input id="cat-engagement-bait" type="checkbox" /> <span>engagement bait</span></div>

    <label for="allowlist">Author allowlist (one display name per line — never flagged)</label>
    <textarea id="allowlist" rows="4"></textarea>

    <label for="dailyBudgetTokens">Daily token budget</label>
    <input id="dailyBudgetTokens" type="number" min="0" step="50000" />
    <div class="hint">Input+output tokens per day; ~500,000 ≈ US$0.50 on Haiku. Scoring pauses when hit.</div>

    <div class="row"><input id="paused" type="checkbox" /> <span>Pause the extension</span></div>

    <button id="save" type="button">Save</button><span id="status"></span>

    <script src="options.js"></script>
  </body>
</html>
```

- [ ] **Step 4: Replace `src/options/options.ts`**

```ts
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
  };
}

if (typeof document !== 'undefined' && document.getElementById('save')) {
  void initOptionsPage();
}
```

The auto-init never fires in tests: the test strips the `<script>` tag and calls `initOptionsPage()` explicitly, and module import happens before the fixture HTML is injected, so `#save` doesn't exist at import time.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run src/options/options.test.ts && npm run build && npm run typecheck`
Expected: PASS (3 tests); build and typecheck clean.

- [ ] **Step 6: Commit**

```bash
git add src/options
git commit -m "feat(lsf): options page with key, mode, threshold, categories, allowlist, budget"
```

---

### Task 15: Fixture harness

**Files:**
- Create: `harness/fixtures.json`, `harness/run.ts`

This is the regression suite for the rubric (spec §7): run it before and after every `SYSTEM_PROMPT` change. The seed set below is synthetic; growing it to ~60 real anonymised examples is ongoing manual work as you browse.

- [ ] **Step 1: Create `harness/fixtures.json`**

```json
[
  {
    "name": "idea-post-remote-work",
    "postText": "Hot take: remote work has made most teams MORE productive, not less. The data from our 200-person org: output up 14%, attrition halved. The office was never about productivity — it was about managerial comfort.",
    "comments": [
      { "id": "a1", "text": "Couldn't agree more. Remote work has really shown that productivity isn't about where you sit but about output. The office was indeed more about comfort for managers than results for teams. Great breakdown!", "expected": "restatement" },
      { "id": "a2", "text": "Great insights! Thanks for sharing 🙌", "expected": "generic-praise" },
      { "id": "a3", "text": "We saw the opposite with juniors: our grad cohort took ~8 months longer to reach independent delivery remotely. Output metrics hid it because seniors absorbed the slack.", "expected": "dissent" },
      { "id": "a4", "text": "I help founders 10x their LinkedIn reach — check the link in my profile for my free remote-team playbook!", "expected": "engagement-bait" }
    ]
  },
  {
    "name": "promotion-announcement",
    "postText": "Some personal news: thrilled to share that I've been promoted to VP of Engineering at Acme! Grateful to my amazing team and mentors.",
    "comments": [
      { "id": "b1", "text": "Congratulations Maria, so well deserved! 🎉", "expected": "social" },
      { "id": "b2", "text": "Congrats! BTW I run a executive coaching practice for new VPs — DM me for a free intro session.", "expected": "engagement-bait" }
    ]
  },
  {
    "name": "ai-hiring-claim",
    "postText": "Unpopular opinion: AI screening tools reject more qualified candidates than bad recruiters ever did. We A/B tested ours against a human panel for one quarter and the overlap in top-decile picks was just 31%.",
    "comments": [
      { "id": "c1", "text": "31% overlap doesn't tell us which list was better though — did you track on-the-job performance of hires from each pipeline? Without that, the human panel might be the miscalibrated one.", "expected": "question" },
      { "id": "c2", "text": "This matches the audit literature: tools trained on past hiring decisions inherit the screening errors AND add OCR/parsing failures on non-standard CV formats, which alone can knock out 10-15% of applicants.", "expected": "extension" },
      { "id": "c3", "text": "So true. AI screening tools really are rejecting qualified candidates at a worrying rate. The 31% overlap figure says it all.", "expected": "restatement" }
    ]
  },
  {
    "name": "career-advice-listicle",
    "postText": "5 things I wish I knew at 25: 1. Your network is your net worth. 2. Skills compound. 3. Job titles are rented, skills are owned. 4. Feedback is a gift. 5. Rest is productive.",
    "comments": [
      { "id": "d1", "text": "Number 5 took me a decade to learn — I burned out at 31, took a three-month break everyone said would kill my career, and came back to a better job within six weeks of searching.", "expected": "anecdote" },
      { "id": "d2", "text": "Love this! So much value in one post. Saving this one. 🔥", "expected": "generic-praise" }
    ]
  },
  {
    "name": "short-and-noise",
    "postText": "Shipped our new onboarding flow today. 40% drop in time-to-first-action. Write-up in comments.",
    "comments": [
      { "id": "e1", "text": "👏", "expected": "unscorable" },
      { "id": "e2", "text": "Did the 40% hold for enterprise users with SSO, or is that blended? We saw onboarding wins evaporate once IT-managed accounts hit the flow.", "expected": "question" }
    ]
  }
]
```

- [ ] **Step 2: Create `harness/run.ts`**

```ts
import { readFileSync } from 'node:fs';
import { callClaude } from '../src/background/anthropic';
import { parseScores } from '../src/prompt/parse';
import { buildUserPrompt, SYSTEM_PROMPT } from '../src/prompt/rubric';
import { CommentInput } from '../src/shared/types';

interface FixtureComment {
  id: string;
  text: string;
  isReply?: boolean;
  expected: string;
}

interface Fixture {
  name: string;
  postText: string;
  comments: FixtureComment[];
}

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error('Set ANTHROPIC_API_KEY');
  process.exit(1);
}

const fixtures: Fixture[] = JSON.parse(
  readFileSync(new URL('./fixtures.json', import.meta.url), 'utf8'),
);

let correct = 0;
let total = 0;
const confusion = new Map<string, number>();

for (const f of fixtures) {
  const comments: CommentInput[] = f.comments.map((c) => ({
    id: c.id,
    text: c.text,
    isReply: c.isReply ?? false,
  }));
  const reply = await callClaude(apiKey, SYSTEM_PROMPT, buildUserPrompt(f.postText, comments));
  const scores = parseScores(reply.text, comments.map((c) => c.id));
  for (const c of f.comments) {
    const got = scores.find((s) => s.id === c.id)!;
    total += 1;
    if (got.category === c.expected) {
      correct += 1;
      console.log(`PASS [${f.name}/${c.id}] ${c.expected} (score ${got.score})`);
    } else {
      const key = `${c.expected} -> ${got.category}`;
      confusion.set(key, (confusion.get(key) ?? 0) + 1);
      console.log(`FAIL [${f.name}/${c.id}] expected ${c.expected}, got ${got.category} (score ${got.score})`);
    }
  }
}

console.log(`\n${correct}/${total} correct (${Math.round((correct / total) * 100)}%)`);
if (confusion.size > 0) {
  console.log('Confusions:');
  for (const [k, v] of confusion) console.log(`  ${k}: ${v}`);
}
process.exit(correct === total ? 0 : 1);
```

- [ ] **Step 3: Run the harness against the live API** (needs a real key; skip in CI)

Run: `ANTHROPIC_API_KEY=sk-ant-... npm run harness`
Expected: per-comment PASS/FAIL lines and a final accuracy line. Target ≥ 80% on the seed set; if categories are systematically confused (e.g. `restatement -> extension`), tighten the category definitions in `SYSTEM_PROMPT`, bump `PROMPT_VERSION`, and re-run — that loop is the point of this harness.

- [ ] **Step 4: Verify typecheck still passes and commit**

Run: `npm run typecheck`
Expected: clean.

```bash
git add harness
git commit -m "feat(lsf): rubric fixture harness with labelled seed set"
```

---

### Task 16: Manual verification — live selectors and E2E checklist

No new files; this task validates the assumptions the automated tests cannot (LinkedIn's real markup, real extension runtime). Record outcomes by checking the boxes and committing fixes.

- [ ] **Step 1: Load the extension**

Run `npm run build`, open `chrome://extensions`, enable Developer mode, "Load unpacked" → select the `dist/` folder. Open the options page, paste a real Anthropic API key, Save.

- [ ] **Step 2: Verify the selector table against live LinkedIn**

On `https://www.linkedin.com/feed/`, open DevTools and check each entry in `SELECTORS` (`src/content/dom-adapter.ts`) matches real elements: posts, post text, comment articles, comment text, author, reply class. Where LinkedIn's markup has drifted, update `SELECTORS`, mirror the change in `test/fixtures/feed.html`, re-run `npm test`, rebuild, reload the extension. Commit any fix as `fix(lsf): refresh LinkedIn selectors`.

- [ ] **Step 3: E2E checklist (mark mode)**

- Scroll the feed to a post with comments expanded; within ~2 s of comments entering the viewport, low-substance comments dim with a `≈ reason` badge; substantive ones untouched.
- Click a badge → comment un-dims; click again → re-dims.
- Open a post detail page (`/feed/update/...`) — same behaviour.
- "Load more comments" → newly loaded comments get scored (MutationObserver path).
- Re-scroll the same post → no new API calls (check service worker network panel — cache hit).

- [ ] **Step 4: E2E checklist (settings)**

- Switch mode to Suppress → flagged comments collapse to a stub; clicking the stub reveals the comment.
- Raise threshold to 100 → more comments flagged; lower to 0 → none flagged (after re-scroll; cached scores re-evaluated against new threshold on next apply).
- Add a flagged comment's author to the allowlist → after reload, their comments are never flagged or sent.
- Tick Pause → all decoration disappears immediately; feed is vanilla; no further API calls.

- [ ] **Step 5: E2E checklist (failure modes)**

- Replace the API key with garbage → toolbar badge shows `key`; feed renders vanilla; no in-page errors.
- Set daily budget to 1 → after one call, badge shows `$`; feed renders vanilla.
- Restore a valid key and sane budget; confirm normal operation resumes.

- [ ] **Step 6: Commit any fixes and update the README**

Create `README.md` (project root) with: one-paragraph description, link to `docs/design.md`, build + load-unpacked instructions, harness usage, and the selector-maintenance note (fix `SELECTORS`, mirror in fixture, re-test).

```bash
git add README.md
git commit -m "docs(lsf): README with build, load, and maintenance instructions"
git push -u origin linkedin-substance-filter
```

---

## Self-review (performed at plan-writing time)

**Spec coverage:** rubric + categories + post-type awareness (Task 4); delta-not-prose principle (Task 4 prompt text); mark/suppress + badge + reveal (Task 12); threshold + category toggles + allowlist + pause (Tasks 12/14); viewport-lazy per-post batching (Tasks 11/13); BYOK direct Anthropic calls with browser-access header (Task 6); client cache with TTL/LRU and promptVersion keying (Tasks 7/9); daily budget (Task 8); circuit breaker + fail-open everywhere (Tasks 9/5/13); sentinel dormancy (Tasks 10/13); degraded rubric for missing post text (Task 4); replies scored with parent context (Tasks 4/10/13); toolbar badge states (Task 9); fixture harness (Task 15); manual E2E + selector verification (Task 16). v2 items (shared cache pool, clustering, drafts, Firefox) intentionally absent per spec §8.

**Known deferred items (by design, not gaps):** real-world fixture expansion to ~60 examples is ongoing manual work (Task 15 note); `SELECTORS` values are best-effort until Task 16 Step 2 verifies them against the live site.

**Type consistency:** message types (`ScoreRequest`/`ScoreResponse`/`CommentInput`/`ScoreResult`), `Settings`, and `Category` are defined once in Task 2 and only imported thereafter; cache (`CachedScore`), circuit, and budget signatures match between definition (Tasks 7–9) and use (Task 9); `ExtractedComment` defined in Task 10 matches uses in Tasks 12–13.
