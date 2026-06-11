import { Category, ScoreResult, Settings } from '../shared/types';
import { ExtractedComment } from './dom-adapter';

export const BADGE_LABELS: Partial<Record<Category, string>> = {
  restatement: 'restates the post',
  'generic-praise': 'generic praise',
  'engagement-bait': 'engagement bait',
};

export function shouldFlag(result: ScoreResult, settings: Settings, author: string): boolean {
  if (settings.allowlist.some((a) => a.toLowerCase() === author.toLowerCase())) return false;
  return settings.flaggedCategories.includes(result.category) && result.score < settings.threshold;
}

function undecorate(el: HTMLElement): void {
  el.classList.remove('lsf-dim', 'lsf-hidden', 'lsf-marked');
  el.querySelector('.lsf-badge')?.remove();
  const prev = el.previousElementSibling;
  if (prev?.classList.contains('lsf-stub')) prev.remove();
}

export function applyResult(comment: ExtractedComment, result: ScoreResult, settings: Settings): void {
  const el = comment.element;
  undecorate(el);
  if (!shouldFlag(result, settings, comment.author)) return;

  const label = BADGE_LABELS[result.category] ?? result.category;
  if (settings.mode === 'mark') {
    el.classList.add('lsf-dim', 'lsf-marked');
    const badge = document.createElement('span');
    badge.className = 'lsf-badge';
    badge.textContent = `≈ ${label}`;
    badge.title = 'Flagged as low-substance. Click to toggle.';
    badge.addEventListener('click', () => el.classList.toggle('lsf-dim'));
    el.prepend(badge);
  } else {
    el.classList.add('lsf-hidden');
    const stub = document.createElement('button');
    stub.className = 'lsf-stub';
    stub.type = 'button';
    stub.textContent = `Low-substance comment hidden (${label}) — show`;
    stub.addEventListener('click', () => {
      el.classList.remove('lsf-hidden');
      stub.remove();
    });
    el.before(stub);
  }
}

export function clearAll(root: ParentNode): void {
  root.querySelectorAll('.lsf-badge, .lsf-stub').forEach((n) => n.remove());
  root.querySelectorAll('.lsf-dim, .lsf-hidden, .lsf-marked').forEach((n) => {
    n.classList.remove('lsf-dim', 'lsf-hidden', 'lsf-marked');
  });
}
