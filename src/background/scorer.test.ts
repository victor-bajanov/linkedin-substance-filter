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
