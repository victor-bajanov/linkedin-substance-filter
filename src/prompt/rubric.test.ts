import { describe, expect, it } from 'vitest';
import { buildUserPrompt, PROMPT_VERSION, SYSTEM_PROMPT } from './rubric';

describe('rubric', () => {
  it('exposes a numeric prompt version for cache keying', () => {
    expect(typeof PROMPT_VERSION).toBe('number');
  });

  it('system prompt encodes the core principles', () => {
    expect(SYSTEM_PROMPT).toContain('DELTA OF IDEAS');
    expect(SYSTEM_PROMPT).toContain('restatement');
    expect(SYSTEM_PROMPT).toContain('JSON array');
  });

  it('user prompt contains post, comment ids, and texts', () => {
    const p = buildUserPrompt('Remote work boosts productivity.', [
      { id: 'c1', text: 'So true, remote work really does boost productivity!', isReply: false },
      { id: 'c2', text: 'Our team got slower; async killed mentoring.', isReply: true, parentText: 'So true!' },
    ]);
    expect(p).toContain('Remote work boosts productivity.');
    expect(p).toContain('id=c1');
    expect(p).toContain('id=c2');
    expect(p).toContain('reply to');
    expect(p).toContain('async killed mentoring');
  });

  it('truncates long post text to 1500 chars and long comments to 1200', () => {
    const p = buildUserPrompt('x'.repeat(5000), [{ id: 'c1', text: 'y'.repeat(5000), isReply: false }]);
    expect(p).not.toContain('x'.repeat(1501));
    expect(p).not.toContain('y'.repeat(1201));
  });

  it('substitutes a degraded instruction when post text is empty', () => {
    const p = buildUserPrompt('', [{ id: 'c1', text: 'hello', isReply: false }]);
    expect(p).toContain('post text unavailable');
  });
});
