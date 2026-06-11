// The ONLY module that knows LinkedIn's markup. When LinkedIn changes its
// DOM, fix this module, refresh test/fixtures/feed.html, and nothing else.
//
// LinkedIn's 2026 frontend ships build-hashed class names, so no class is
// safe to target. Stable hooks instead:
//   - feed root: [data-testid="mainFeed"]; each direct child div is one post
//     slot (a few non-post slots like the composer match too — they contain
//     no comments, so they fall through harmlessly)
//   - post/comment body text: [data-testid="expandable-text-box"]
//   - comments: componentkey="replaceableComment_<comment URN>". Each comment
//     renders as SEVERAL nested wrappers sharing one componentkey, so we
//     dedupe by URN and keep the innermost (it owns the text box and author
//     link). A real reply nests inside its parent comment's wrappers under a
//     DIFFERENT URN.
export const SELECTORS = {
  post: '[data-testid="mainFeed"] > div',
  text: '[data-testid="expandable-text-box"]',
  comment: '[componentkey^="replaceableComment_"]',
  authorLink: 'a[href*="/in/"]',
};

export interface ExtractedComment {
  key: string;
  text: string;
  author: string;
  isReply: boolean;
  parentText?: string;
  element: HTMLElement;
}

export function findPosts(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(SELECTORS.post)];
}

function urnOf(el: Element): string {
  return el.getAttribute('componentkey') ?? '';
}

// Text of the comment itself, skipping text boxes that belong to nested replies.
function ownText(el: HTMLElement): string {
  for (const box of el.querySelectorAll(SELECTORS.text)) {
    if (box.closest(SELECTORS.comment) === el) return box.textContent?.trim() ?? '';
  }
  return '';
}

function ownAuthor(el: HTMLElement): string {
  for (const link of el.querySelectorAll<HTMLElement>(SELECTORS.authorLink)) {
    if (link.closest(SELECTORS.comment) !== el) continue;
    // The screen-reader span holds "Name • 2nd"; visible spans append badge
    // text like "Premium Profile", so prefer the hidden one.
    const hidden = link.querySelector('span[aria-hidden="true"]');
    const name = ((hidden ?? link).textContent ?? '').split('•')[0].trim();
    if (name) return name;
  }
  return '';
}

export function extractPostText(post: HTMLElement): string {
  for (const box of post.querySelectorAll(SELECTORS.text)) {
    if (!box.closest(SELECTORS.comment)) return box.textContent?.trim() ?? '';
  }
  return '';
}

export function extractComments(post: HTMLElement): ExtractedComment[] {
  // Document order puts outer wrappers first, so the last element per URN is
  // the innermost wrapper.
  const byUrn = new Map<string, HTMLElement>();
  for (const el of post.querySelectorAll<HTMLElement>(SELECTORS.comment)) {
    byUrn.set(urnOf(el), el);
  }
  const out: ExtractedComment[] = [];
  for (const [urn, el] of byUrn) {
    if (!el.dataset.lsfKey) el.dataset.lsfKey = urn;
    // Walk past this comment's own outer wrappers; a different-URN ancestor
    // means this comment is a reply to it.
    let ancestor = el.parentElement?.closest<HTMLElement>(SELECTORS.comment) ?? null;
    while (ancestor && urnOf(ancestor) === urn) {
      ancestor = ancestor.parentElement?.closest<HTMLElement>(SELECTORS.comment) ?? null;
    }
    const parent = ancestor ? byUrn.get(urnOf(ancestor)) : undefined;
    out.push({
      key: el.dataset.lsfKey,
      text: ownText(el),
      author: ownAuthor(el),
      isReply: ancestor !== null,
      parentText: parent ? ownText(parent) : undefined,
      element: el,
    });
  }
  return out;
}

export function sentinelOk(doc: Document): boolean {
  return doc.querySelector(SELECTORS.post) !== null;
}
