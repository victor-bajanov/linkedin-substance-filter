import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Correction, DEFAULT_SETTINGS, ScoreResult, Settings } from '../shared/types';
import { ExtractedComment } from './dom-adapter';
import { closePicker } from './picker';
import { applyResult, clearAll, CorrectionContext, shouldFlag } from './renderer';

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

function correction(corrected: Correction['corrected']): Correction {
  return {
    id: 'hash1',
    postText: 'post',
    commentText: 'body',
    author: 'Alice Example',
    urn: 'c1',
    original: flagged,
    corrected,
    updatedAt: '2026-06-12T00:00:00.000Z',
  };
}

function ctx(over: Partial<CorrectionContext> = {}): CorrectionContext {
  return { collect: true, correction: null, onTag: vi.fn(), onRevert: vi.fn(), ...over };
}

describe('corrections rendering', () => {
  afterEach(() => closePicker());

  it('a manual category renders a badge with the manual marker, ignoring threshold', () => {
    const c = comment();
    // 'question' is not in flaggedCategories and has no icon — still badges.
    applyResult(c, null, DEFAULT_SETTINGS, ctx({ correction: correction('question') }));
    const badge = c.element.querySelector('.lsf-badge')!;
    expect(badge.classList.contains('lsf-badge--manual')).toBe(true);
    expect(badge.textContent).toContain('question');
    expect(c.element.classList.contains('lsf-dim')).toBe(true);
  });

  it('corrected to nothing clears decoration and offers the tag button', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS, ctx({ correction: correction(null) }));
    expect(c.element.querySelector('.lsf-badge')).toBeNull();
    expect(c.element.classList.contains('lsf-dim')).toBe(false);
    expect(c.element.querySelector('.lsf-tagbtn')).not.toBeNull();
  });

  it('with no correction the model verdict renders and unflagged comments get a tag button', () => {
    const c = comment();
    applyResult(c, substantive, DEFAULT_SETTINGS, ctx());
    expect(c.element.querySelector('.lsf-badge')).toBeNull();
    expect(c.element.querySelector('.lsf-tagbtn')).not.toBeNull();
  });

  it('collect off means no tag button anywhere', () => {
    const c = comment();
    applyResult(c, substantive, DEFAULT_SETTINGS);
    expect(c.element.querySelector('.lsf-tagbtn')).toBeNull();
  });

  it('badge click opens the picker instead of dim-toggling when collecting', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS, ctx());
    (c.element.querySelector('.lsf-badge') as HTMLElement).click();
    expect(document.querySelector('.lsf-picker')).not.toBeNull();
    expect(c.element.classList.contains('lsf-dim')).toBe(true); // not toggled
  });

  it('picker rows: categories, nothing; revert only when a correction exists; dim only on flagged badge', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS, ctx());
    (c.element.querySelector('.lsf-badge') as HTMLElement).click();
    let texts = [...document.querySelectorAll('.lsf-picker-row')].map((b) => b.textContent ?? '');
    expect(texts.some((t) => t.includes('restates the post'))).toBe(true);
    expect(texts.some((t) => t.includes('nothing'))).toBe(true);
    expect(texts.some((t) => t.includes('revert'))).toBe(false);
    expect(texts.some((t) => t.includes('dim'))).toBe(true);
    closePicker();

    applyResult(c, flagged, DEFAULT_SETTINGS, ctx({ correction: correction('question') }));
    (c.element.querySelector('.lsf-badge') as HTMLElement).click();
    texts = [...document.querySelectorAll('.lsf-picker-row')].map((b) => b.textContent ?? '');
    expect(texts.some((t) => t.includes('revert to original'))).toBe(true);
  });

  it('picking a category calls onTag; nothing maps to null; revert calls onRevert', () => {
    const c = comment();
    const context = ctx({ correction: correction('question') });
    applyResult(c, flagged, DEFAULT_SETTINGS, context);
    const open = (): HTMLElement[] => {
      (c.element.querySelector('.lsf-badge') as HTMLElement).click();
      return [...document.querySelectorAll<HTMLElement>('.lsf-picker-row')];
    };
    open().find((b) => b.textContent?.includes('engagement bait'))!.click();
    expect(context.onTag).toHaveBeenCalledWith('engagement-bait');
    open().find((b) => b.textContent?.includes('nothing'))!.click();
    expect(context.onTag).toHaveBeenCalledWith(null);
    open().find((b) => b.textContent?.includes('revert'))!.click();
    expect(context.onRevert).toHaveBeenCalled();
  });

  it('the dim row still toggles dimming', () => {
    const c = comment();
    applyResult(c, flagged, DEFAULT_SETTINGS, ctx());
    (c.element.querySelector('.lsf-badge') as HTMLElement).click();
    [...document.querySelectorAll<HTMLElement>('.lsf-picker-row')]
      .find((b) => b.textContent?.includes('dim'))!
      .click();
    expect(c.element.classList.contains('lsf-dim')).toBe(false);
  });

  it('tag button opens the picker for an untagged comment', () => {
    const c = comment();
    const context = ctx();
    applyResult(c, substantive, DEFAULT_SETTINGS, context);
    (c.element.querySelector('.lsf-tagbtn') as HTMLElement).click();
    expect(document.querySelector('.lsf-picker')).not.toBeNull();
    [...document.querySelectorAll<HTMLElement>('.lsf-picker-row')]
      .find((b) => b.textContent?.includes('generic praise'))!
      .click();
    expect(context.onTag).toHaveBeenCalledWith('generic-praise');
  });

  it('suppress mode adds a tag affordance next to the stub when collecting', () => {
    const c = comment();
    applyResult(c, flagged, { ...DEFAULT_SETTINGS, mode: 'suppress' }, ctx());
    expect(document.querySelector('.lsf-tagbtn--stub')).not.toBeNull();
    (document.querySelector('.lsf-tagbtn--stub') as HTMLElement).click();
    expect(document.querySelector('.lsf-picker')).not.toBeNull();
  });

  it('allowlisted authors get no decoration and no tag button even with a correction', () => {
    const c = comment();
    const s: Settings = { ...DEFAULT_SETTINGS, allowlist: ['alice example'] };
    applyResult(c, flagged, s, ctx({ correction: correction('question') }));
    expect(c.element.querySelector('.lsf-badge')).toBeNull();
    expect(c.element.querySelector('.lsf-tagbtn')).toBeNull();
  });

  it('undecorate removes tag buttons on re-apply', () => {
    const c = comment();
    applyResult(c, substantive, DEFAULT_SETTINGS, ctx());
    applyResult(c, substantive, DEFAULT_SETTINGS); // collect now off
    expect(c.element.querySelectorAll('.lsf-tagbtn').length).toBe(0);
  });
});
