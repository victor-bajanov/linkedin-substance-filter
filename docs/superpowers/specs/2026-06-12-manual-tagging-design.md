# Manual tag corrections ("mark wrong") with exportable dataset

Date: 2026-06-12
Status: approved

## Goal

Let the user correct the extension's verdict on any comment directly in the feed:
an untagged comment can be manually tagged, a tagged comment can be retagged —
including to "nothing" (not low-substance). Corrections are stored locally with
full post/comment context under a deterministic content-hash ID, override the
model on re-render, can be reverted (which deletes the record), and the whole
dataset is exportable as JSON from the options page. The entire feature is
gated behind an options toggle so data collection can be disabled.

## Decisions made during brainstorming

- **Interaction:** clicking a badge opens a picker popover (replaces the
  current dim-toggle click); unflagged comments get a faint hover-visible tag
  button opening the same picker. The dim toggle becomes a row in the picker.
- **Hash basis:** `id = sha256Hex(postText + '\n' + commentText)` — pure
  content hash; same context always maps to the same record, so consecutive
  manual actions overwrite. The LinkedIn URN is stored as metadata only.
- **Persistence:** corrections win over model verdicts on every render pass,
  across sessions. Corrected badges carry a small "manual" indicator.
- **Architecture:** content script and options page talk to
  `chrome.storage.local` directly through a shared corrections module (no
  service-worker round-trip), mirroring `src/shared/settings.ts`.
- **Gating:** new setting `collectCorrections` (default `false`). When off:
  no picker, no hover button, no writes — today's behavior exactly. Existing
  data is kept; only collection stops. Rendering of already-stored corrections
  is also suspended while off (the store is simply not consulted).

## Data model (`src/shared/types.ts`)

```ts
export interface Correction {
  id: string;                    // sha256Hex(postText + '\n' + commentText)
  postText: string;
  commentText: string;
  parentText?: string;           // reply context, when the comment is a reply
  author: string;
  urn: string;                   // LinkedIn comment URN, metadata only
  original: ScoreResult | null;  // model verdict at correction time; null if none existed
  corrected: Category | null;    // null = "nothing" (not low-substance)
  updatedAt: string;             // ISO timestamp of the last manual action
}
```

`Settings` gains `collectCorrections: boolean` (default `false`).

## Corrections store (`src/shared/corrections.ts`)

One `chrome.storage.local` key `corrections` holding `Record<id, Correction>`.

- `correctionId(postText, commentText): Promise<string>` — wraps `sha256Hex`
  with the `\n` join; the single definition of the hash recipe.
- `loadCorrections(): Promise<Record<string, Correction>>`
- `putCorrection(c: Correction): Promise<void>` — read-modify-write by id;
  overwriting is the "consecutive actions replace the previous" semantic.
- `removeCorrection(id: string): Promise<void>` — revert semantics.
- `exportCorrections(): Promise<{ version: 1; exportedAt: string; corrections: Correction[] }>`

## Content UI

- **Flagged comment** (has a badge): clicking the badge opens a picker
  popover anchored to the badge. Rows: all 9 categories (current one marked),
  "nothing — not low-substance", "revert to original" (only when a correction
  exists for this id), and "dim/undim" (the relocated current behavior).
- **Unflagged comment:** a faint tag button, visible on comment hover, opens
  the same picker (no "revert" row unless a correction exists; no dim row).
- Picking a row writes a `Correction` via `putCorrection` (or
  `removeCorrection` for revert) and re-renders the comment immediately.
- One picker open at a time; closes on outside click or Escape.
- In `suppress` mode the stub button gets the same picker via a small tag
  affordance next to the stub text; the stub's show/hide behavior is unchanged.

## Rendering precedence

`applyResult` (renderer) gains awareness of corrections: after scoring — and
on every re-render pass — the content script computes/looks up the comment's
correction id. If a correction exists and `collectCorrections` is on:

- `corrected: Category` → render that category's badge with a "manual"
  indicator dot. A manual tag renders regardless of the threshold and
  flagged-categories settings — the user explicitly chose it. The allowlist
  still wins (allowlisted authors are never decorated).
- `corrected: null` → render nothing (undecorate).
- No correction → model verdict, current behavior.

The content script loads the corrections map once at startup and refreshes it
on `chrome.storage.onChanged` for the `corrections` key, so lookups are
synchronous at render time (hash per comment computed lazily and memoized on
`dataset`).

To populate `original`, the content script retains the last `ScoreResult` per
comment key (extending the existing `byKey` bookkeeping in
`src/content/index.ts`); a comment tagged before any model verdict arrives
stores `original: null`.

## Options page

New "Data collection" section:

- Checkbox bound to `collectCorrections`.
- Live entry count ("N corrections stored").
- **Export JSON** — downloads `lsf-corrections-YYYY-MM-DD.json` built from
  `exportCorrections()` via a Blob object URL.
- **Clear dataset** — `confirm()`-guarded wipe of the `corrections` key.

## Error handling

- Storage writes are awaited; failures log a `[lsf]` console warning and leave
  the previous rendering in place (no partial UI state).
- Hash computation is async (WebCrypto); picker actions disable their row
  until the write resolves to avoid double-writes.
- Export with zero entries still downloads a valid file with an empty array.

## Testing (vitest + existing chrome mock / feed fixture)

- corrections store: round-trip, overwrite-by-id, remove, export envelope.
- `correctionId`: deterministic, distinct for distinct context.
- renderer: picker opens from badge and hover button; selection writes the
  expected record; revert removes it; manual indicator present.
- precedence: correction overrides model result; `corrected: null` clears
  decoration; gate off → store ignored and no affordances rendered.
- options: gate checkbox round-trips; export produces the envelope shape.

## Out of scope

- Syncing corrections anywhere off-device.
- Using corrections to influence scoring (prompt few-shots, fine-tuning) —
  the dataset export is the deliverable; downstream use is a later project.
- Import of a corrections JSON.
