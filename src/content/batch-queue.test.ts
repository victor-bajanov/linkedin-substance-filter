import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BatchQueue } from './batch-queue';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('BatchQueue', () => {
  it('flushes accumulated items once after the debounce delay', () => {
    const flushed: number[][] = [];
    const q = new BatchQueue<number>(700, (items) => flushed.push(items));
    q.add(1);
    vi.advanceTimersByTime(300);
    q.add(2); // resets the timer
    vi.advanceTimersByTime(699);
    expect(flushed).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(flushed).toEqual([[1, 2]]);
  });

  it('starts a new batch after flushing', () => {
    const flushed: number[][] = [];
    const q = new BatchQueue<number>(100, (items) => flushed.push(items));
    q.add(1);
    vi.advanceTimersByTime(100);
    q.add(2);
    vi.advanceTimersByTime(100);
    expect(flushed).toEqual([[1], [2]]);
  });

  it('does nothing when flushed empty', () => {
    const flush = vi.fn();
    new BatchQueue<number>(100, flush).flush();
    expect(flush).not.toHaveBeenCalled();
  });
});
