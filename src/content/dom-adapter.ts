// The ONLY module that knows LinkedIn's markup. When LinkedIn changes its
// DOM, fix this table, refresh test/fixtures/feed.html, and nothing else.
export const SELECTORS = {
  post: 'div.feed-shared-update-v2',
  postText: '.update-components-text',
  comment: 'article.comments-comment-entity',
  commentText: '.comments-comment-item__main-content',
  commentAuthor: '.comments-comment-meta__description-title',
  replyClass: 'comments-comment-entity--reply',
};

export interface ExtractedComment {
  key: string;
  text: string;
  author: string;
  isReply: boolean;
  parentText?: string;
  element: HTMLElement;
}

let nextKey = 0;

export function findPosts(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(SELECTORS.post)];
}

export function extractPostText(post: HTMLElement): string {
  // First match in document order is the post body (comments render below it).
  return post.querySelector(SELECTORS.postText)?.textContent?.trim() ?? '';
}

export function extractComments(post: HTMLElement): ExtractedComment[] {
  const out: ExtractedComment[] = [];
  let lastTopLevelText: string | undefined;
  for (const el of post.querySelectorAll<HTMLElement>(SELECTORS.comment)) {
    if (!el.dataset.lsfKey) el.dataset.lsfKey = `c${nextKey++}`;
    const isReply = el.classList.contains(SELECTORS.replyClass);
    const text = el.querySelector(SELECTORS.commentText)?.textContent?.trim() ?? '';
    if (!isReply) lastTopLevelText = text;
    out.push({
      key: el.dataset.lsfKey,
      text,
      author: el.querySelector(SELECTORS.commentAuthor)?.textContent?.trim() ?? '',
      isReply,
      parentText: isReply ? lastTopLevelText : undefined,
      element: el,
    });
  }
  return out;
}

export function sentinelOk(doc: Document): boolean {
  return doc.querySelector(SELECTORS.post) !== null;
}
