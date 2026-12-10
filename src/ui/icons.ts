/**
 * Hand-drawn 2D icons as inline SVG (no image files). Each uses `currentColor`
 * for its main shape so buttons can tint them; details keep their own colors.
 */
const svg = (body: string, view = '0 0 48 48'): string =>
  `<svg viewBox="${view}" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = {
  play: svg('<path d="M15 9.5c0-2 2.2-3.2 3.9-2.1l20.2 12.9c1.6 1 1.6 3.3 0 4.3L18.9 37.5C17.2 38.6 15 37.4 15 35.4z" fill="currentColor"/>'),
  map: svg(
    '<path d="M5 11l11-4 16 5 11-4v29l-11 4-16-5-11 4z" fill="currentColor"/>' +
      '<path d="M16 7v29M32 12v29" stroke="rgba(0,0,0,.25)" stroke-width="2.5"/>' +
      '<path d="M10 30c4-1 5-7 10-6s6 5 10 3 4-6 8-6" fill="none" stroke="#fff" stroke-width="2.6" stroke-dasharray="3 3" stroke-linecap="round"/>' +
      '<circle cx="38" cy="21" r="3.4" fill="#e8392e"/>',
  ),
  upgrade: svg(
    '<path d="M24 5l15 15h-9v9H18v-9H9z" fill="currentColor"/>' +
      '<rect x="18" y="32" width="12" height="4" rx="1.5" fill="currentColor" opacity=".75"/>' +
      '<rect x="18" y="39" width="12" height="4" rx="1.5" fill="currentColor" opacity=".5"/>',
  ),
  gear: svg(
    '<path d="M27.5 4l1.3 5.1a15 15 0 013.9 2.2l5-1.6 3.5 6-3.8 3.6a15 15 0 010 4.5l3.8 3.6-3.5 6-5-1.6a15 15 0 01-3.9 2.2L27.5 44h-7l-1.3-5.1a15 15 0 01-3.9-2.2l-5 1.6-3.5-6 3.8-3.6a15 15 0 010-4.5L6.8 20.6l3.5-6 5 1.6a15 15 0 013.9-2.2L20.5 4z" fill="currentColor"/>' +
      '<circle cx="24" cy="24" r="6.5" fill="rgba(0,0,0,.35)"/>',
  ),
  soundOn: svg(
    '<path d="M7 18h8l10-8v28l-10-8H7z" fill="currentColor"/>' +
      '<path d="M31 17a9 9 0 010 14M35.5 12.5a15 15 0 010 23" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  ),
  soundOff: svg(
    '<path d="M7 18h8l10-8v28l-10-8H7z" fill="currentColor"/>' +
      '<path d="M31 18l10 12M41 18L31 30" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>',
  ),
  back: svg('<path d="M29 9L14 24l15 15" fill="none" stroke="currentColor" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>'),
  close: svg('<path d="M13 13l22 22M35 13L13 35" stroke="currentColor" stroke-width="6.5" stroke-linecap="round"/>'),
  lock: svg(
    '<path d="M15 21v-5a9 9 0 0118 0v5" fill="none" stroke="currentColor" stroke-width="5"/>' +
      '<rect x="10" y="20" width="28" height="22" rx="5" fill="currentColor"/>' +
      '<circle cx="24" cy="29.5" r="3.2" fill="rgba(0,0,0,.4)"/><rect x="22.6" y="30" width="2.8" height="7" rx="1.2" fill="rgba(0,0,0,.4)"/>',
  ),
  star: svg(
    '<path d="M24 4.5l5.9 12 13.2 1.9-9.6 9.3 2.3 13.1L24 34.6l-11.8 6.2 2.3-13.1-9.6-9.3 13.2-1.9z" fill="currentColor" stroke="rgba(90,40,0,.55)" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M24 10l3.6 7.4" stroke="#fff" stroke-width="2.4" stroke-linecap="round" opacity=".7"/>',
  ),
  coin: svg(
    '<circle cx="24" cy="24" r="19" fill="#f5b81f" stroke="#a86b06" stroke-width="3"/>' +
      '<circle cx="24" cy="24" r="12.5" fill="none" stroke="#ffe48a" stroke-width="2.5"/>' +
      '<path d="M24 15l3 9-3 9-3-9z" fill="#a86b06"/>',
  ),
  skull: svg(
    '<path d="M24 5c-9.4 0-16 6.6-16 15.5 0 5.4 2.6 9.3 6 11.4V38a3 3 0 003 3h14a3 3 0 003-3v-6.1c3.4-2.1 6-6 6-11.4C40 11.6 33.4 5 24 5z" fill="currentColor"/>' +
      '<circle cx="17.5" cy="21.5" r="4.6" fill="#2a1414"/><circle cx="30.5" cy="21.5" r="4.6" fill="#2a1414"/>' +
      '<path d="M24 26.5l-2.6 5h5.2z" fill="#2a1414"/><path d="M19 41v-5M24 41v-5M29 41v-5" stroke="#2a1414" stroke-width="2"/>',
  ),
  /** Guard's head in a batik blangkon (squad count badge). */
  guard: svg(
    '<circle cx="24" cy="27.5" r="12.5" fill="#e3a877" stroke="#1b0e14" stroke-width="2.6"/>' +
      '<path d="M10.5 25.5c0-9.5 6-15 13.5-15s13.5 5.5 13.5 15c-4-2.2-9-3.2-13.5-3.2s-9.5 1-13.5 3.2z" fill="#6b3b1c" stroke="#1b0e14" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M15.5 19.5l3 3M22.5 15.5l3 3M29.5 17.5l3 3" stroke="#f0b64a" stroke-width="2.2" stroke-linecap="round"/>' +
      '<circle cx="19.5" cy="29.5" r="1.9" fill="#1b0e14"/><circle cx="28.5" cy="29.5" r="1.9" fill="#1b0e14"/>' +
      '<path d="M20.5 34.5q3.5 2 7 0" fill="none" stroke="#1b0e14" stroke-width="1.8" stroke-linecap="round"/>',
  ),
} as const;

export type IconId = keyof typeof ICONS;

/** An element holding one icon (sized by CSS: `.icon`). */
export function icon(id: IconId, className = ''): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = `icon ${className}`.trim();
  span.innerHTML = ICONS[id];
  return span;
}
