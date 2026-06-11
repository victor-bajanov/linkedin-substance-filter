import { Category } from '../shared/types';

// Static compile-time SVG strings. The renderer injects these with
// insertAdjacentHTML — safe only while no dynamic value is ever
// interpolated into them. Keep them as plain literals.
export const CATEGORY_ICONS: Partial<Record<Category, string>> = {
  // Speech bubble with echo waves radiating out: "saying it again".
  restatement: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 4.5A1.5 1.5 0 0 1 3 3h4.5A1.5 1.5 0 0 1 9 4.5V8a1.5 1.5 0 0 1-1.5 1.5h-2l-2 2v-2H3A1.5 1.5 0 0 1 1.5 8z"/><path d="M11 4a3.8 3.8 0 0 1 0 4.8"/><path d="M13.2 2.6a7 7 0 0 1 0 7.6"/></svg>`,
  // Sparkles: decorative fluff.
  'generic-praise': `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 2.5l1.1 2.9 2.9 1.1-2.9 1.1-1.1 2.9-1.1-2.9-2.9-1.1 2.9-1.1z"/><path d="M12 9l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor" stroke="none"/></svg>`,
  // Fishing hook with eyelet: bait.
  'engagement-bait': `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v6a3.5 3.5 0 0 0 7 .5"/><path d="M15 7l-1.5 2L12 7.5"/><circle cx="8" cy="2.5" r="1.2"/></svg>`,
};
