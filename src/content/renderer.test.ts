import { beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, ScoreResult, Settings } from '../shared/types';
import { ExtractedComment } from './dom-adapter';
import { applyResult, clearAll, shouldFlag } from './renderer';

function comment(author = 'Alice Example'): ExtractedComment {
  const element = document.createElement('article');
  document.body.appendChild(element);
  return { key: 'c1', text: 'body', author, isReply: false, element };
}

const flagged: ScoreResult = { id: 'c1', category: 'restatement', score: 10 };
const substantive: ScoreResult = { id: 'c1', category: 'dissent', score: 80 };

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('shouldFlag', () => {
  it('flags low-scoring flagged categories only', () => {
    expect(shouldFlag(flagged, DEFAULT_SETTINGS, 'Alice')).toBe(true);
    expect(shouldFlag(substantive, DEFAULT_SETTINGS, 'Alice')).toBe(false);
    expect(shouldFlag({ ...flagged, score: 50 }, DEFAULT_SETTINGS, 'Alice')).toBe(false); // above threshold 40
  });

  it('never flags allowlisted authors (case-insensitive)', () => {
    const s: Settings = { ...DEFAULT_SETTINGS, allowlist: ['alice example'] };
    expect(shouldFlag(flagged, s, 'Alice Example')).toBe(false);
  });
});

describe('applyResult', () => {
  it('mark mode dims and adds a reason badge', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS);
    expect(c.element.classList.contains('lsf-dim')).toBe(true);
    expect(c.element.querySelector('.lsf-badge')?.textContent).toContain('restates the post');
  });

  it('suppress mode hides the comment behind a stub button that reveals it', () => {
    const c = comment();
    applyResult(c, flagged, { ...DEFAULT_SETTINGS, mode: 'suppress' });
    expect(c.element.classList.contains('lsf-hidden')).toBe(true);
    const stub = document.querySelector<HTMLButtonElement>('.lsf-stub');
    expect(stub).not.toBeNull();
    stub!.click();
    expect(c.element.classList.contains('lsf-hidden')).toBe(false);
    expect(document.querySelector('.lsf-stub')).toBeNull();
  });

  it('does not touch unflagged comments and is idempotent on re-apply', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS);
    applyResult(c, substantive, DEFAULT_SETTINGS); // re-score clears old decoration
    expect(c.element.classList.contains('lsf-dim')).toBe(false);
    expect(c.element.querySelector('.lsf-badge')).toBeNull();
  });

  it('mark mode renders an icon badge with hover label and accessibility text', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS);
    const badge = c.element.querySelector('.lsf-badge')!;
    expect(badge.classList.contains('lsf-badge--icon')).toBe(true);
    expect(badge.querySelector('svg')).not.toBeNull();
    expect(badge.querySelector('.lsf-badge-label')?.textContent).toBe('restates the post');
    expect(badge.textContent).not.toContain('≈');
    expect(badge.getAttribute('aria-label')).toBe('restates the post');
  });

  it('mark mode falls back to a text badge for categories without an icon', () => {
    const c = comment();
    const s: Settings = { ...DEFAULT_SETTINGS, flaggedCategories: ['anecdote'] };
    applyResult(c, { id: 'c1', category: 'anecdote', score: 10 }, s);
    const badge = c.element.querySelector('.lsf-badge')!;
    expect(badge.classList.contains('lsf-badge--icon')).toBe(false);
    expect(badge.querySelector('svg')).toBeNull();
    expect(badge.textContent).toBe('≈ anecdote');
  });

  it('suppress stub shows the icon and carries the category in title/aria-label', () => {
    const c = comment();
    applyResult(c, flagged, { ...DEFAULT_SETTINGS, mode: 'suppress' });
    const stub = document.querySelector<HTMLButtonElement>('.lsf-stub')!;
    expect(stub.querySelector('svg')).not.toBeNull();
    expect(stub.textContent).toContain('comment hidden — show');
    expect(stub.textContent).not.toContain('restates the post');
    expect(stub.title).toBe('restates the post');
    expect(stub.getAttribute('aria-label')).toBe('restates the post comment hidden');
  });

  it('suppress stub falls back to full text for categories without an icon', () => {
    const c = comment();
    const s: Settings = { ...DEFAULT_SETTINGS, mode: 'suppress', flaggedCategories: ['anecdote'] };
    applyResult(c, { id: 'c1', category: 'anecdote', score: 10 }, s);
    const stub = document.querySelector<HTMLButtonElement>('.lsf-stub')!;
    expect(stub.querySelector('svg')).toBeNull();
    expect(stub.textContent).toBe('Low-substance comment hidden (anecdote) — show');
  });

  it('clearAll removes icon badges', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS);
    clearAll(document);
    expect(document.querySelector('.lsf-badge')).toBeNull();
  });

  it('clearAll restores vanilla DOM', () => {
    const c = comment();
    applyResult(c, flagged, { ...DEFAULT_SETTINGS, mode: 'suppress' });
    clearAll(document);
    expect(document.querySelector('.lsf-stub')).toBeNull();
    expect(c.element.classList.contains('lsf-hidden')).toBe(false);
  });
});
