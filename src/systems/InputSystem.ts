import { dragPixelsToMeters } from '../logic/movement';

/** What the simulation reads from input each tick (lets tests use a fake). */
export interface InputSource {
  /** Meters of horizontal drag since the last call; resets to 0. */
  consumeDragMeters(): number;
  /** −1 (left), 0 or +1 (right) from the keyboard. */
  readonly keyAxis: number;
}

interface InputConfig {
  roadWidth: number;
  dragSensitivity: number;
}

/**
 * Collects pointer drags (touch or mouse) on the game view and A/D / arrow keys.
 * Only one pointer steers at a time; additional fingers are ignored.
 */
export class InputSystem implements InputSource {
  private activePointer: number | null = null;
  private lastX = 0;
  private pendingPixels = 0;
  private left = false;
  private right = false;

  constructor(
    private readonly surface: HTMLElement,
    private readonly cfg: () => InputConfig,
  ) {
    surface.addEventListener('pointerdown', this.onPointerDown);
    surface.addEventListener('pointermove', this.onPointerMove);
    surface.addEventListener('pointerup', this.onPointerUp);
    surface.addEventListener('pointercancel', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  get keyAxis(): number {
    return (this.right ? 1 : 0) - (this.left ? 1 : 0);
  }

  consumeDragMeters(): number {
    const { roadWidth, dragSensitivity } = this.cfg();
    const meters = dragPixelsToMeters(this.pendingPixels, this.surface.clientWidth, roadWidth, dragSensitivity);
    this.pendingPixels = 0;
    return meters;
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    if (this.activePointer !== null) return;
    this.activePointer = e.pointerId;
    this.lastX = e.clientX;
    this.surface.setPointerCapture(e.pointerId);
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointer) return;
    this.pendingPixels += e.clientX - this.lastX;
    this.lastX = e.clientX;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.pointerId !== this.activePointer) return;
    this.activePointer = null;
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.setKey(e.code, true)) e.preventDefault();
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    if (this.setKey(e.code, false)) e.preventDefault();
  };

  private readonly onBlur = (): void => {
    this.left = false;
    this.right = false;
    this.activePointer = null;
  };

  private setKey(code: string, down: boolean): boolean {
    switch (code) {
      case 'KeyA':
      case 'ArrowLeft':
        this.left = down;
        return true;
      case 'KeyD':
      case 'ArrowRight':
        this.right = down;
        return true;
      default:
        return false;
    }
  }
}
