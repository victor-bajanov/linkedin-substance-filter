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
    const reply = await callClaude(settings.apiKey, SYSTEM_PROMPT, buildUserPrompt(req.postText, misses), Math.min(8000, 500 + misses.length * 100));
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
