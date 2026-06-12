import { beforeEach, describe, expect, it, vi } from 'vitest';
import { closePicker, openPicker, PickerRow } from './picker';

const rows: PickerRow[] = [
  { key: 'restatement', label: 'restates the post', current: true },
  { key: 'nothing', label: 'nothing — not low-substance' },
  { key: 'revert', label: 'revert to original' },
];

function anchor(): HTMLElement {
  const el = document.createElement('span');
  document.body.appendChild(el);
  return el;
}

beforeEach(() => {
  closePicker();
  document.body.innerHTML = '';
});

describe('picker', () => {
  it('renders one button per row and marks the current one', () => {
    openPicker(anchor(), rows, () => {});
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('.lsf-picker-row')];
    expect(buttons.map((b) => b.textContent)).toEqual([
      '✓ restates the post',
      'nothing — not low-substance',
      'revert to original',
    ]);
    expect(buttons[0].classList.contains('lsf-picker-row--current')).toBe(true);
  });

  it('reports the picked key and closes', () => {
    const onPick = vi.fn();
    openPicker(anchor(), rows, onPick);
    [...document.querySelectorAll<HTMLButtonElement>('.lsf-picker-row')][1].click();
    expect(onPick).toHaveBeenCalledWith('nothing');
    expect(document.querySelector('.lsf-picker')).toBeNull();
  });

  it('only one picker is open at a time', () => {
    openPicker(anchor(), rows, () => {});
    openPicker(anchor(), rows, () => {});
    expect(document.querySelectorAll('.lsf-picker').length).toBe(1);
  });

  it('closes on Escape', async () => {
    openPicker(anchor(), rows, () => {});
    await new Promise((r) => setTimeout(r, 0)); // listeners attach on a timeout
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(document.querySelector('.lsf-picker')).toBeNull();
  });

  it('closes on outside click without reporting a pick', async () => {
    const onPick = vi.fn();
    openPicker(anchor(), rows, onPick);
    await new Promise((r) => setTimeout(r, 0));
    document.body.click();
    expect(document.querySelector('.lsf-picker')).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
  });
});
