# SVG Icon Badges — Design

**Date:** 2026-06-11
**Status:** Approved pending user review
**Scope:** `linkedin-substance-filter` content-script rendering only.

## Overview

Replace the text badge on flagged comments (`≈ restates the post`) with a small
round SVG icon badge that expands to show its text label on hover. The same
icons appear in the suppress-mode stub. Decided during a visual brainstorming
session with mockups (`.superpowers/brainstorm/`).

## Decisions made

| Question | Decision |
|---|---|
| Badge format | Icon-only at rest, expands to icon + label on hover (CSS-only) |
| Suppress-mode stub | Gets the icon too; category name moves to tooltip |
| Restatement icon | Speech bubble with echo waves radiating out |
| Generic-praise icon | Sparkles |
| Engagement-bait icon | Fishing hook |
| SVG delivery | Inline strings in a new `icons.ts` module |

## Icon assets

All icons: `viewBox="0 0 16 16"`, rendered at 14×14, `fill="none"`,
`stroke="currentColor"`, `stroke-width="1.5"`, round caps and joins, except
where a sub-shape is explicitly filled. They inherit the badge's grey
(`#5f5f5f`) via `currentColor`.

**restatement** — speech bubble, echo waves radiating right:

```svg
<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M1.5 4.5A1.5 1.5 0 0 1 3 3h4.5A1.5 1.5 0 0 1 9 4.5V8a1.5 1.5 0 0 1-1.5 1.5h-2l-2 2v-2H3A1.5 1.5 0 0 1 1.5 8z"/>
  <path d="M11 4a3.8 3.8 0 0 1 0 4.8"/>
  <path d="M13.2 2.6a7 7 0 0 1 0 7.6"/>
</svg>
```

**generic-praise** — sparkles (large outline star, small filled star):

```svg
<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M6.5 2.5l1.1 2.9 2.9 1.1-2.9 1.1-1.1 2.9-1.1-2.9-2.9-1.1 2.9-1.1z"/>
  <path d="M12 9l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor" stroke="none"/>
</svg>
```

**engagement-bait** — fishing hook with eyelet:

```svg
<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M8 2v6a3.5 3.5 0 0 0 7 .5"/>
  <path d="M15 7l-1.5 2L12 7.5"/>
  <circle cx="8" cy="2.5" r="1.2"/>
</svg>
```

## Components

### `src/content/icons.ts` (new)

Exports `CATEGORY_ICONS: Partial<Record<Category, string>>` containing the
three SVG strings above. These are static compile-time constants with no user
data interpolated, which is what makes `insertAdjacentHTML` injection safe.
Any future change that interpolates dynamic values into these strings breaks
that guarantee and must not happen.

### `src/content/renderer.ts`

**Mark mode.** Badge structure changes from a text node to:

```
<span class="lsf-badge" title="restates the post — flagged as low-substance. Click to toggle." aria-label="restates the post">
  [svg]<span class="lsf-badge-label">restates the post</span>
</span>
```

- The `≈ ` prefix is dropped.
- Labels come from the existing `BADGE_LABELS` map, unchanged.
- Click-to-toggle-dim behaviour, `undecorate()`, and `clearAll()` are
  unchanged — same class names, same selectors.
- **Fallback:** if `CATEGORY_ICONS[result.category]` is undefined, render the
  current text-only badge (`≈ {label}`) without the icon or expand behaviour.
  Only the three default categories are flaggable today, so this path is
  future-proofing, but it must be tested.

**Suppress mode.** Stub structure changes from
`Low-substance comment hidden (engagement bait) — show` to:

```
<button class="lsf-stub" type="button" title="engagement bait" aria-label="engagement bait comment hidden">
  [svg] comment hidden — show
</button>
```

The category name moves into `title`/`aria-label`; the icon carries it
visually. Fallback when no icon exists: keep the current full-text stub.
Click-to-reveal behaviour unchanged.

### `src/content/styles.css`

- Icon badges carry an additional `lsf-badge--icon` class that scopes the
  round geometry: `display: inline-flex; align-items: center; gap: 0;
  padding: 3px; border-radius: 9px;`. Base `.lsf-badge` properties —
  position, colors, border, z-index, text padding — are unchanged, so
  fallback text badges render exactly as today.
- `.lsf-badge svg { display: block; }`
- `.lsf-badge-label { max-width: 0; overflow: hidden; white-space: nowrap;
  transition: max-width 0.2s ease, margin 0.2s ease; }`
- `.lsf-badge:hover .lsf-badge-label { max-width: 140px; margin: 0 3px; }`
- Vanilla-restore-on-removal still holds (see the comment at the top of the
  sheet): all rendering remains additive.
- `.lsf-stub svg { display: inline-block; vertical-align: -2px; margin-right: 4px; }`

## Accessibility

- SVGs are decorative: `aria-hidden="true"` on every icon.
- The words always exist in `title` and `aria-label` on the interactive
  element, so screen readers and tooltip users lose nothing relative to the
  text badges.

## Error handling

No new failure modes: rendering is pure DOM construction from static strings.
The unknown-category fallback (text badge / text stub) is the only branch.

## Testing (TDD, vitest + happy-dom as per repo)

- `icons.test.ts` (new): every category in `FLAGGED_DEFAULT` has an entry in
  `CATEGORY_ICONS`; each string parses to a single `<svg>` root with
  `aria-hidden="true"` and no `script` content.
- `renderer.test.ts` (updated):
  - mark mode: badge contains an `svg` and a `.lsf-badge-label` with the
    label text; no `≈` prefix; toggle-dim click still works.
  - suppress mode: stub contains an `svg`, `title`/`aria-label` carry the
    category label, reveal click still works.
  - fallback: a result with a category lacking an icon renders the legacy
    text badge / text stub.
  - `clearAll` removes icon badges and stubs.

## Out of scope

- No new icons for the six non-flaggable categories (anecdote, extension,
  dissent, question, social, unscorable).
- No options-page changes.
- No changes to scoring, caching, or the background worker.
