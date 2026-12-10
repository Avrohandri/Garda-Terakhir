import type { SaveData, SettingId } from '../save/SaveData';
import { el, iconButton, screen } from './dom';

const LABELS: Record<SettingId, string> = { sound: 'Suara', music: 'Musik', vibration: 'Getar' };

/** Sound, music and vibration switches (PRD 6). Audio itself arrives in M7. */
export class SettingsScreen {
  readonly root: HTMLDivElement;
  private readonly inputs = new Map<SettingId, HTMLInputElement>();

  constructor(uiRoot: HTMLElement, save: SaveData, changed: () => void, back: () => void) {
    this.root = screen(uiRoot, 'settings');
    const top = el('div', 'menu-top');
    top.append(iconButton('back', 'Kembali', back, 'btn-round small'));
    const list = el('div', 'card-list');
    for (const id of Object.keys(LABELS) as SettingId[]) {
      const row = el('label', 'card toggle');
      const input = el('input');
      input.type = 'checkbox';
      input.role = 'switch';
      input.setAttribute('aria-label', LABELS[id]);
      input.checked = save.settings[id];
      input.addEventListener('change', () => {
        save.settings[id] = input.checked;
        changed();
      });
      row.append(el('span', '', LABELS[id]), input);
      list.append(row);
      this.inputs.set(id, input);
    }
    this.root.append(top, el('h1', 'screen-title', 'Pengaturan'), list);
  }
}
