import { button, el, screen } from './dom';

export interface PauseActions {
  resume(): void;
  restart(): void;
  quit(): void;
}

export class PauseScreen {
  readonly root: HTMLDivElement;
  private readonly resume: HTMLButtonElement;

  constructor(uiRoot: HTMLElement, actions: PauseActions) {
    this.root = screen(uiRoot, 'pause');
    this.resume = button('Lanjut', () => actions.resume(), 'btn btn-primary btn-big');
    this.root.append(
      el('strong', '', 'Jeda'),
      this.resume,
      button('Ulangi level', () => actions.restart()),
      button('Ke menu', () => actions.quit()),
    );
  }

  show(visible: boolean): void {
    if (this.root.hidden !== visible) return;
    this.root.hidden = !visible;
    if (visible) this.resume.focus({ preventScroll: true });
  }
}
