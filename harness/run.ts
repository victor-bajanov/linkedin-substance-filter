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
