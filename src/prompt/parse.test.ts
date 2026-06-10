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
