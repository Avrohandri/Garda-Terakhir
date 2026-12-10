/** Tiny DOM helpers for the HTML overlay screens. */
import { icon, type IconId } from './icons';

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function button(label: string, onClick: () => void, className = 'btn'): HTMLButtonElement {
  const b = el('button', className, label);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

/** Full-screen overlay panel, hidden until shown. */
export function screen(uiRoot: HTMLElement, className: string): HTMLDivElement {
  const s = el('div', `screen ${className}`);
  s.hidden = true;
  uiRoot.append(s);
  return s;
}

export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** Coin amount with a dot as thousands separator (Indonesian style). */
export function formatCoins(n: number): string {
  return Math.floor(n).toLocaleString('id-ID');
}

/** Round glossy button with an icon and an optional caption under it. */
export function iconButton(id: IconId, label: string, onClick: () => void, className = 'btn-round'): HTMLButtonElement {
  const b = el('button', className);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.append(icon(id));
  b.addEventListener('click', onClick);
  return b;
}

/** Pill with an icon and a value (coins, stars). */
export function statPill(id: IconId, className = ''): { root: HTMLDivElement; value: HTMLElement } {
  const root = el('div', `stat-pill ${className}`.trim());
  const value = el('b');
  root.append(icon(id), value);
  return { root, value };
}
