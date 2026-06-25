// Eval the live prompt against the manually-corrected dataset.
//   ANTHROPIC_API_KEY=sk-... npm run eval [path/to/corrections.json]
//
// The human label is `corrected`: a Category (this comment IS that), or null
// ("keep" — not low-substance). We measure two things:
//   1. category accuracy, where a human category exists
//   2. hide/show agreement — the outcome the user actually sees — and compare it
//      to the baseline from the model verdicts stored at correction time.
import { readFileSync } from 'node:fs';
import { callClaude } from '../src/background/anthropic';
import { parseScores } from '../src/prompt/parse';
import { buildUserPrompt, SYSTEM_PROMPT } from '../src/prompt/rubric';
import { CommentInput, Category, FLAGGED_DEFAULT, ScoreResult } from '../src/shared/types';

const THRESHOLD = 40; // DEFAULT_SETTINGS.threshold

interface Correction {
  id: string;
  postText: string;
  commentText: string;
  parentText?: string;
  original: ScoreResult | null;
  corrected: Category | null;
}

const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error('Set ANTHROPIC_API_KEY');
  process.exit(1);
}

const path = process.argv[2] ?? new URL('../data/lsf-corrections-2026-06-24.json', import.meta.url);
const corrections: Correction[] = JSON.parse(readFileSync(path, 'utf8')).corrections;

// A comment is hidden iff its category is flagged AND it scores below threshold.
const hides = (r: { category: Category; score: number }) =>
  FLAGGED_DEFAULT.includes(r.category) && r.score < THRESHOLD;

// Human intent: hide iff the corrected category is a flagged one; null/other = keep.
const humanHides = (c: Correction) => c.corrected != null && FLAGGED_DEFAULT.includes(c.corrected);

// Batch by post, mirroring real usage (one call scores all of a post's comments).
const byPost = new Map<string, Correction[]>();
for (const c of corrections) {
  const arr = byPost.get(c.postText) ?? [];
  arr.push(c);
  byPost.set(c.postText, arr);
}

let catTotal = 0,
  catCorrect = 0;
let outcomeAgree = 0,
  newFalseNeg = 0,
  newFalsePos = 0;
let baseAgree = 0,
  baseFalseNeg = 0,
  baseFalsePos = 0;
const confusion = new Map<string, number>();

for (const [postText, group] of byPost) {
  const comments: CommentInput[] = group.map((c, i) => ({
    id: String(i),
    text: c.commentText,
    isReply: c.parentText != null,
    parentText: c.parentText,
  }));
  const reply = await callClaude(apiKey, SYSTEM_PROMPT, buildUserPrompt(postText, comments));
  const scores = parseScores(reply.text, comments.map((c) => c.id));

  group.forEach((c, i) => {
    const got = scores.find((s) => s.id === String(i))!;

    // 1. category accuracy (only where a human category exists)
    if (c.corrected != null) {
      catTotal += 1;
      if (got.category === c.corrected) catCorrect += 1;
      else confusion.set(`${c.corrected} <- ${got.category}`, (confusion.get(`${c.corrected} <- ${got.category}`) ?? 0) + 1);
    }

    // 2. hide/show outcome vs human intent (new prompt)
    const want = humanHides(c);
    const newHide = hides(got);
    if (newHide === want) outcomeAgree += 1;
    else if (want && !newHide) newFalseNeg += 1; // should hide, kept
    else newFalsePos += 1; // should keep, hid

    // baseline: the model verdict captured when the user corrected it
    if (c.original) {
      const baseHide = hides(c.original);
      if (baseHide === want) baseAgree += 1;
      else if (want && !baseHide) baseFalseNeg += 1;
      else baseFalsePos += 1;
    }
  });
}

const n = corrections.length;
const pct = (x: number) => `${Math.round((x / n) * 100)}%`;
console.log(`\nDataset: ${n} corrections across ${byPost.size} posts\n`);
console.log(`Category accuracy (where human category exists): ${catCorrect}/${catTotal} (${Math.round((catCorrect / catTotal) * 100)}%)`);
if (confusion.size) {
  console.log('Category misses (human <- model):');
  for (const [k, v] of [...confusion].sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${v}`);
}
console.log(`\nHide/show outcome agreement with human intent:`);
console.log(`  BASELINE (verdict at correction time): ${baseAgree}/${n} (${pct(baseAgree)})  [missed ${baseFalseNeg}, over-hid ${baseFalsePos}]`);
console.log(`  NEW PROMPT:                            ${outcomeAgree}/${n} (${pct(outcomeAgree)})  [missed ${newFalseNeg}, over-hid ${newFalsePos}]`);
console.log(`\nNet change: ${outcomeAgree - baseAgree >= 0 ? '+' : ''}${outcomeAgree - baseAgree} comments now matching your intent`);
