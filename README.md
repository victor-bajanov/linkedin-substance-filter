# LinkedIn Substance Filter

A Chrome (MV3) extension that scores LinkedIn comments for **idea-level substance relative to the post they respond to** and dims or hides the empty ones — the well-written paragraphs that restate the post and add nothing. It deliberately does *not* detect AI authorship or judge writing style: a polished restatement is flagged, a blunt two-line disagreement is not.

Scoring runs through the Anthropic API with **your own API key** (BYOK); no server of ours sits in the data path. Results are cached locally, evaluation is viewport-lazy (only comments you actually scroll past), and a daily token budget caps spend. The extension fails open everywhere: if the API is down, the budget is hit, or LinkedIn changes its markup, you get vanilla LinkedIn.

Design rationale, decision log, and the ToS/legal analysis: [`docs/design.md`](docs/design.md). Implementation plan: [`docs/plan.md`](docs/plan.md).

## Build and install

```bash
npm install
npm run build        # bundles to dist/
npm test             # vitest unit suite
npm run typecheck
```

Then in Chrome: `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the `dist/` folder. Open the extension's options page, paste your Anthropic API key, and save. Settings: mark vs suppress mode, strictness threshold, flagged categories, author allowlist, daily token budget, pause switch.

## Rubric harness

The classifier rubric lives in `src/prompt/rubric.ts`. Any change to it must bump `PROMPT_VERSION` (it keys the cache) and be validated against the labelled fixtures:

```bash
ANTHROPIC_API_KEY=sk-ant-... npm run harness
```

The harness replays `harness/fixtures.json` through the real prompt and reports per-comment pass/fail plus a confusion summary. Grow the fixture set with real (anonymised) examples as you encounter misclassifications — it is the regression suite for prompt changes.

## When LinkedIn changes its markup

All knowledge of LinkedIn's DOM lives in one place: the `SELECTORS` table in `src/content/dom-adapter.ts`. If the extension goes dormant (sentinel warning in the console) or stops finding comments:

1. Inspect the live feed and update the entries in `SELECTORS`.
2. Mirror the change in `test/fixtures/feed.html`.
3. `npm test`, rebuild, reload the extension.

Nothing else needs to change.

## Known issues

- **Console noise: `GET chrome-extension://invalid/ net::ERR_FAILED`.** LinkedIn's page code repeatedly fetches this canary URL; the failures only surface in DevTools when *any* extension has a content script injected (verified against a do-nothing one-line content script). It is not caused by, or fixable from, this extension, and the requests carry no data. Hide it with a `-invalid` console filter.
- After reloading the extension at `chrome://extensions`, refresh open LinkedIn tabs. The orphaned content script goes dormant by design, but its decorations are frozen until refresh.

## Status

Unit-tested and building; the live-site selector verification and end-to-end checklist (plan Task 16) require a logged-in LinkedIn session and a real API key. Personal-use tool; see `docs/design.md` §5 before considering any public distribution.
