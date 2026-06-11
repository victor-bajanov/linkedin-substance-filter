import { describe, expect, it } from 'vitest';
import { FLAGGED_DEFAULT } from '../shared/types';
import { CATEGORY_ICONS } from './icons';

describe('CATEGORY_ICONS', () => {
  it('covers every default-flagged category', () => {
    for (const c of FLAGGED_DEFAULT) {
      expect(CATEGORY_ICONS[c], `missing icon for ${c}`).toBeTruthy();
    }
  });

  it('each icon is a single decorative svg with no script content', () => {
    for (const [name, markup] of Object.entries(CATEGORY_ICONS)) {
      const host = document.createElement('div');
      host.innerHTML = markup;
      expect(host.children.length, name).toBe(1);
      const svg = host.firstElementChild!;
      expect(svg.tagName.toLowerCase(), name).toBe('svg');
      expect(svg.getAttribute('aria-hidden'), name).toBe('true');
      expect(host.querySelector('script'), name).toBeNull();
    }
  });
});
