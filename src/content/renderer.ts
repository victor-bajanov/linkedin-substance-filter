import { CATEGORIES, Category, Correction, ScoreResult, Settings } from '../shared/types';
import { ExtractedComment } from './dom-adapter';
import { CATEGORY_ICONS } from './icons';
import { openPicker, PickerRow } from './picker';

export const BADGE_LABELS: Partial<Record<Category, string>> = {
  restatement: 'restates the post',
  'generic-praise': 'generic praise',
  'engagement-bait': 'engagement bait',
};

export interface CorrectionContext {
  collect: boolean; // collectCorrections setting
  correction: Correction | null; // existing correction for this comment's hash
  onTag: (category: Category | null) => void; // null = "nothing"
  onRevert: () => void;
}

export function shouldFlag(result: ScoreResult, settings: Settings, author: string): boolean {
  if (isAllowlisted(settings, author)) return false;
  return settings.flaggedCategories.includes(result.category) && result.score < settings.threshold;
}

function isAllowlisted(settings: Settings, author: string): boolean {
  return settings.allowlist.some((a) => a.toLowerCase() === author.toLowerCase());
}

function undecorate(el: HTMLElement): void {
  el.classList.remove('lsf-dim', 'lsf-hidden', 'lsf-marked', 'lsf-taggable');
  el.querySelectorAll('.lsf-badge, .lsf-tagbtn').forEach((n) => n.remove());
  // Suppress mode leaves up to two preceding siblings: the stub and its tag button.
  let prev = el.previousElementSibling;
  while (prev && (prev.classList.contains('lsf-stub') || prev.classList.contains('lsf-tagbtn--stub'))) {
    const gone = prev;
    prev = prev.previousElementSibling;
    gone.remove();
  }
}

function makeBadge(category: Category, label: string): HTMLSpanElement {
  const badge = document.createElement('span');
  badge.className = 'lsf-badge';
  const icon = CATEGORY_ICONS[category];
  if (icon) {
    badge.classList.add('lsf-badge--icon');
    badge.title = `${label} — flagged as low-substance. Click to toggle.`;
    badge.setAttribute('aria-label', label);
    badge.insertAdjacentHTML('beforeend', icon); // static string from icons.ts
    const labelSpan = document.createElement('span');
    labelSpan.className = 'lsf-badge-label';
    labelSpan.textContent = label;
    badge.append(labelSpan);
  } else {
    badge.textContent = `≈ ${label}`;
    badge.title = 'Flagged as low-substance. Click to toggle.';
  }
  return badge;
}

function pickerRows(current: Category | null, hasCorrection: boolean, withDim: boolean, dimmed: boolean): PickerRow[] {
  const rows: PickerRow[] = CATEGORIES.map((c) => ({
    key: c,
    label: BADGE_LABELS[c] ?? c,
    current: current === c,
  }));
  rows.push({ key: 'nothing', label: 'nothing — not low-substance', current: current === null });
  if (hasCorrection) rows.push({ key: 'revert', label: 'revert to original' });
  if (withDim) rows.push({ key: 'dim', label: dimmed ? 'undim' : 'dim' });
  return rows;
}

function handlePick(ctx: CorrectionContext, el: HTMLElement): (key: string) => void {
  return (key) => {
    if (key === 'revert') ctx.onRevert();
    else if (key === 'dim') el.classList.toggle('lsf-dim');
    else if (key === 'nothing') ctx.onTag(null);
    else ctx.onTag(key as Category);
  };
}

function attachPicker(
  anchor: HTMLElement,
  el: HTMLElement,
  ctx: CorrectionContext,
  current: Category | null,
  withDim: boolean,
): void {
  anchor.addEventListener('click', (e) => {
    e.stopPropagation();
    openPicker(anchor, pickerRows(current, ctx.correction !== null, withDim, el.classList.contains('lsf-dim')), handlePick(ctx, el));
  });
}

// Faint pencil button on undecorated comments; visible on hover (CSS).
function attachTagButton(el: HTMLElement, ctx: CorrectionContext, current: Category | null): void {
  el.classList.add('lsf-taggable');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'lsf-tagbtn';
  btn.title = 'Tag this comment';
  btn.setAttribute('aria-label', 'Tag this comment');
  btn.textContent = '✎';
  attachPicker(btn, el, ctx, current, false);
  el.prepend(btn);
}

// Manual corrections render a marked badge in both modes, regardless of
// threshold and flagged categories — the user explicitly chose the tag.
function renderManual(el: HTMLElement, ctx: CorrectionContext, category: Category): void {
  el.classList.add('lsf-dim', 'lsf-marked');
  const badge = makeBadge(category, BADGE_LABELS[category] ?? category);
  badge.classList.add('lsf-badge--manual');
  attachPicker(badge, el, ctx, category, false);
  el.prepend(badge);
}

function renderFlagged(el: HTMLElement, result: ScoreResult, settings: Settings, ctx: CorrectionContext | undefined): void {
  const label = BADGE_LABELS[result.category] ?? result.category;
  if (settings.mode === 'mark') {
    el.classList.add('lsf-dim', 'lsf-marked');
    const badge = makeBadge(result.category, label);
    if (ctx?.collect) attachPicker(badge, el, ctx, result.category, true);
    else badge.addEventListener('click', () => el.classList.toggle('lsf-dim'));
    el.prepend(badge);
  } else {
    el.classList.add('lsf-hidden');
    const stub = document.createElement('button');
    stub.className = 'lsf-stub';
    stub.type = 'button';
    const icon = CATEGORY_ICONS[result.category];
    if (icon) {
      stub.title = label;
      stub.setAttribute('aria-label', `${label} comment hidden`);
      stub.insertAdjacentHTML('beforeend', icon); // static string from icons.ts
      stub.append(' comment hidden — show');
    } else {
      stub.textContent = `Low-substance comment hidden (${label}) — show`;
    }
    stub.addEventListener('click', () => {
      el.classList.remove('lsf-hidden');
      stub.remove();
    });
    el.before(stub);
    if (ctx?.collect) {
      const tag = document.createElement('button');
      tag.type = 'button';
      tag.className = 'lsf-tagbtn lsf-tagbtn--stub';
      tag.title = 'Tag this comment';
      tag.setAttribute('aria-label', 'Tag this comment');
      tag.textContent = '✎';
      attachPicker(tag, el, ctx, result.category, false);
      el.before(tag);
    }
  }
}

export function applyResult(
  comment: ExtractedComment,
  result: ScoreResult | null,
  settings: Settings,
  ctx?: CorrectionContext,
): void {
  const el = comment.element;
  undecorate(el);
  if (isAllowlisted(settings, comment.author)) return;

  if (ctx?.collect && ctx.correction) {
    if (ctx.correction.corrected !== null) renderManual(el, ctx, ctx.correction.corrected);
    else attachTagButton(el, ctx, null);
    return;
  }
  if (result && shouldFlag(result, settings, comment.author)) {
    renderFlagged(el, result, settings, ctx);
    return;
  }
  if (ctx?.collect) attachTagButton(el, ctx, result?.category ?? null);
}

export function clearAll(root: ParentNode): void {
  root.querySelectorAll('.lsf-badge, .lsf-stub, .lsf-tagbtn, .lsf-picker').forEach((n) => n.remove());
  root.querySelectorAll('.lsf-dim, .lsf-hidden, .lsf-marked, .lsf-taggable').forEach((n) => {
    n.classList.remove('lsf-dim', 'lsf-hidden', 'lsf-marked', 'lsf-taggable');
  });
}
