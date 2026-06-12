// Singleton popover menu. Dumb on purpose: rows in, picked key out.
export interface PickerRow {
  key: string;
  label: string;
  current?: boolean;
}

let openMenu: HTMLElement | null = null;
let teardown: (() => void) | null = null;

export function closePicker(): void {
  openMenu?.remove();
  openMenu = null;
  teardown?.();
  teardown = null;
}

export function openPicker(anchor: HTMLElement, rows: PickerRow[], onPick: (key: string) => void): void {
  closePicker();
  const menu = document.createElement('div');
  menu.className = 'lsf-picker';
  menu.setAttribute('role', 'menu');
  for (const row of rows) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lsf-picker-row';
    btn.setAttribute('role', 'menuitem');
    if (row.current) btn.classList.add('lsf-picker-row--current');
    btn.textContent = row.current ? `✓ ${row.label}` : row.label;
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closePicker();
      onPick(row.key);
    });
    menu.append(btn);
  }
  document.body.append(menu);
  const r = anchor.getBoundingClientRect();
  menu.style.top = `${r.bottom + window.scrollY + 4}px`;
  menu.style.left = `${r.left + window.scrollX}px`;

  const onDocClick = (e: MouseEvent): void => {
    if (!menu.contains(e.target as Node)) closePicker();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') closePicker();
  };
  // Defer so the click that opened the menu doesn't immediately close it.
  const timer = setTimeout(() => {
    document.addEventListener('click', onDocClick);
    document.addEventListener('keydown', onKey);
  }, 0);
  teardown = () => {
    clearTimeout(timer);
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onKey);
  };
  openMenu = menu;
}
