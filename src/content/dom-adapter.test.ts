import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { extractComments, extractPostText, findPosts, sentinelOk } from './dom-adapter';

const html = readFileSync('test/fixtures/feed.html', 'utf8');

beforeEach(() => {
  document.body.innerHTML = html;
});

describe('dom-adapter', () => {
  it('finds both posts and the sentinel passes', () => {
    expect(findPosts(document)).toHaveLength(2);
    expect(sentinelOk(document)).toBe(true);
  });

  it('sentinel fails on unknown markup', () => {
    document.body.innerHTML = '<div class="totally-new-linkedin"></div>';
    expect(sentinelOk(document)).toBe(false);
  });

  it('extracts post text', () => {
    const [post] = findPosts(document);
    expect(extractPostText(post)).toContain('Remote work boosts productivity');
  });

  it('extracts comments with author, reply flag, parent text, and stable keys', () => {
    const [post] = findPosts(document);
    const comments = extractComments(post);
    expect(comments).toHaveLength(2);
    expect(comments[0].author).toBe('Alice Example');
    expect(comments[0].isReply).toBe(false);
    expect(comments[1].isReply).toBe(true);
    expect(comments[1].parentText).toContain('So true!');
    // keys are stable across repeated extraction
    expect(extractComments(post)[0].key).toBe(comments[0].key);
    // and unique across comments
    expect(comments[0].key).not.toBe(comments[1].key);
  });
});
