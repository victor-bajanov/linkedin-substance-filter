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

  it('does not lose usage under concurrent addUsage', async () => {
    await Promise.all([addUsage(100, day1), addUsage(200, day1)]);
    expect(await budgetExceeded(300, day1)).toBe(true);
    expect(await budgetExceeded(301, day1)).toBe(false);
  });
});
