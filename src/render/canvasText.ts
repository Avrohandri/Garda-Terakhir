/**
 * Shared look for numbers and labels painted on canvases in the 3D world
 * (damage numbers, gate operators, barrel HP): the UI's display font with a
 * thick ink outline and a hard drop shadow, like a sticker.
 */
export const GAME_FONT = '"Lilita One", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const INK = '#1b0e14';

export interface StickerStyle {
  fill: string | CanvasGradient;
  /** Outer outline width in canvas pixels. */
  outline: number;
  /** Optional colored ring between the outline and the fill. */
  ring?: string;
  /** Drop shadow offset (down) in canvas pixels. */
  shadow?: number;
  maxWidth?: number;
}

export function stickerText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, style: StickerStyle): void {
  const { outline, maxWidth } = style;
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  if (style.shadow) {
    ctx.lineWidth = outline;
    ctx.strokeText(text, x, y + style.shadow, maxWidth);
    ctx.fillText(text, x, y + style.shadow, maxWidth);
  }
  ctx.lineWidth = outline;
  ctx.strokeText(text, x, y, maxWidth);
  if (style.ring) {
    ctx.strokeStyle = style.ring;
    ctx.lineWidth = outline * 0.5;
    ctx.strokeText(text, x, y, maxWidth);
  }
  ctx.fillStyle = style.fill;
  ctx.fillText(text, x, y, maxWidth);
}
