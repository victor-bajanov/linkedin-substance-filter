import { loadSettings, onSettingsChanged } from '../shared/settings';
import { CommentInput, ScoreRequest, ScoreResponse, Settings } from '../shared/types';
import { BatchQueue } from './batch-queue';
import { ExtractedComment, extractComments, extractPostText, findPosts, SELECTORS, sentinelOk } from './dom-adapter';
import { applyResult, clearAll } from './renderer';

const PROCESSED_ATTR = 'lsfState'; // dataset flag: 'done' once sent for scoring

async function main(): Promise<void> {
  let settings: Settings = await loadSettings();

  // Sentinel: if LinkedIn's markup changed, stay dormant rather than mis-render.
  setTimeout(() => {
    if (!sentinelOk(document)) {
      console.warn('[lsf] sentinel selectors matched nothing; staying dormant this session');
    }
  }, 10_000);

  // Relies on dataset.lsfKey stability: re-extracting the same element yields the same key.
  const byKey = new Map<string, ExtractedComment>();

  async function scorePost(post: HTMLElement): Promise<void> {
    if (settings.paused || !settings.apiKey) return;
    const fresh = extractComments(post).filter(
      (c) =>
        c.text.length > 0 &&
        c.element.dataset[PROCESSED_ATTR] !== 'done' &&
        !settings.allowlist.some((a) => a.toLowerCase() === c.author.toLowerCase()),
    );
    if (fresh.length === 0) return;
    for (const c of fresh) {
      c.element.dataset[PROCESSED_ATTR] = 'done';
      byKey.set(c.key, c);
    }
    const req: ScoreRequest = {
      kind: 'score',
      postText: extractPostText(post),
      comments: fresh.map(
        (c): CommentInput => ({ id: c.key, text: c.text, isReply: c.isReply, parentText: c.parentText }),
      ),
    };
    let res: ScoreResponse | undefined;
    try {
      res = (await chrome.runtime.sendMessage(req)) as ScoreResponse;
    } catch {
      res = undefined; // service worker asleep/unreachable — fail open
    }
    if (!res?.ok) {
      for (const c of fresh) delete c.element.dataset[PROCESSED_ATTR]; // retry on a later pass
      return;
    }
    for (const r of res.results) {
      const c = byKey.get(r.id);
      if (c && c.element.isConnected) applyResult(c, r, settings);
    }
  }

  const queue = new BatchQueue<HTMLElement>(700, (posts) => {
    for (const post of new Set(posts)) void scorePost(post);
  });

  onSettingsChanged((s) => {
    const prev = settings;
    settings = s;
    if (s.paused) {
      clearAll(document);
      return;
    }
    const renderingChanged =
      prev.paused !== s.paused ||
      prev.mode !== s.mode ||
      prev.threshold !== s.threshold ||
      prev.flaggedCategories.join() !== s.flaggedCategories.join() ||
      prev.allowlist.join() !== s.allowlist.join();
    if (renderingChanged) {
      // Re-render from scratch: clear decoration and processed flags, then
      // re-queue visible posts (cached scores make this nearly free).
      clearAll(document);
      for (const el of document.querySelectorAll<HTMLElement>('[data-lsf-state]')) {
        delete el.dataset[PROCESSED_ATTR];
      }
      for (const post of findPosts(document)) queue.add(post);
    }
  });

  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) if (e.isIntersecting) queue.add(e.target as HTMLElement);
    },
    { rootMargin: '200px' },
  );

  const seenPosts = new WeakSet<HTMLElement>();
  function observeNewPosts(): void {
    for (const post of findPosts(document)) {
      if (!seenPosts.has(post)) {
        seenPosts.add(post);
        io.observe(post);
      }
    }
  }

  observeNewPosts();
  new MutationObserver((mutations) => {
    observeNewPosts();
    // Comments lazy-load inside already-visible posts; re-queue their post.
    for (const m of mutations) {
      const target = m.target instanceof HTMLElement ? m.target : null;
      const post = target?.closest<HTMLElement>(SELECTORS.post);
      if (post && m.addedNodes.length > 0) queue.add(post);
    }
  }).observe(document.body, { childList: true, subtree: true });
}

void main();
