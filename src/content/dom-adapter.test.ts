import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { extractComments, extractPostText, findPosts, sentinelOk } from './dom-adapter';

const html = readFileSync('test/fixtures/feed.html', 'utf8');

beforeEach(() => {
  document.body.innerHTML = html;
});

describe('dom-adapter', () => {
  it('finds feed slots and the sentinel passes', () => {
    // 3 slots: composer + 2 posts. Non-post slots carry no comments.
    const posts = findPosts(document);
    expect(posts).toHaveLength(3);
    expect(extractComments(posts[0])).toHaveLength(0);
    expect(sentinelOk(document)).toBe(true);
  });

  it('sentinel fails on unknown markup', () => {
    document.body.innerHTML = '<div class="totally-new-linkedin"></div>';
    expect(sentinelOk(document)).toBe(false);
  });

  it('extracts post text, skipping comment text boxes', () => {
    const [, post1, post2] = findPosts(document);
    expect(extractPostText(post1)).toContain('Remote work boosts productivity');
    expect(extractPostText(post2)).toContain('Thrilled to announce my promotion');
  });

  it('dedupes nested same-URN wrappers to one comment each', () => {
    const [, post] = findPosts(document);
    expect(extractComments(post)).toHaveLength(2);
  });

  it('extracts comments with author, reply flag, parent text, and stable keys', () => {
    const [, post] = findPosts(document);
    const comments = extractComments(post);
    expect(comments[0].author).toBe('Alice Example');
    expect(comments[0].isReply).toBe(false);
    expect(comments[0].text).toContain('So true!');
    expect(comments[1].author).toBe('Bob Sample');
    expect(comments[1].isReply).toBe(true);
    expect(comments[1].text).toContain('Disagree');
    expect(comments[1].parentText).toContain('So true!');
    // keys are stable across repeated extraction
    expect(extractComments(post)[0].key).toBe(comments[0].key);
    // and unique across comments
    expect(comments[0].key).not.toBe(comments[1].key);
  });
});
