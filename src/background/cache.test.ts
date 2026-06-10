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

  it('does not lose writes under concurrent setMany', async () => {
    await Promise.all([
      cacheSetMany(new Map([['a', { category: 'dissent', score: 80, at: 1 }]]), 1),
      cacheSetMany(new Map([['b', { category: 'question', score: 60, at: 1 }]]), 1),
    ]);
    const hits = await cacheGetMany(['a', 'b'], 2);
    expect(hits.has('a')).toBe(true);
    expect(hits.has('b')).toBe(true);
  });
});
